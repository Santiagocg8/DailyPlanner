"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { supabase, isSupabaseEnabled } from "./supabase";
import { newId } from "./localStore";
import { toDateKey, type Fortnight } from "./time";
import { totalHours } from "./overtime";
import type { OvertimeEntry, OvertimeEntryInput, OvertimeSettlement } from "./types";

/**
 * Hook de datos de horas extras. Igual que el resto de la app, funciona contra
 * Supabase (con realtime) o contra localStorage cuando no hay backend.
 */

const LS_ENTRIES = "overtime_entries";
const LS_SETTLEMENTS = "overtime_settlements";

function readLocal<T>(key: string): T[] {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "[]") as T[];
  } catch {
    return [];
  }
}

function writeLocal<T>(key: string, rows: T[]): void {
  localStorage.setItem(key, JSON.stringify(rows));
}

export function useOvertime() {
  const [entries, setEntries] = useState<OvertimeEntry[]>([]);
  const [settlements, setSettlements] = useState<OvertimeSettlement[]>([]);
  const [loading, setLoading] = useState(true);
  const channelId = `overtime-changes-${useId()}`;

  // Espejo de los registros para leerlos dentro de las mutaciones sin recrear
  // los callbacks en cada cambio (mismo patrón que tasksRef en usePlanner).
  const entriesRef = useRef<OvertimeEntry[]>([]);
  useEffect(() => {
    entriesRef.current = entries;
  }, [entries]);

  useEffect(() => {
    let cancelled = false;

    async function loadFromSupabase() {
      if (!supabase) return;
      const [e, s] = await Promise.all([
        supabase.from("overtime_entries").select("*").order("worked_on"),
        supabase.from("overtime_settlements").select("*").order("period_start"),
      ]);
      if (cancelled) return;
      setEntries((e.data as OvertimeEntry[]) ?? []);
      setSettlements((s.data as OvertimeSettlement[]) ?? []);
      setLoading(false);
    }

    if (isSupabaseEnabled && supabase) {
      const client = supabase;
      loadFromSupabase();
      const channel = client
        .channel(channelId)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "overtime_entries" },
          loadFromSupabase
        )
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "overtime_settlements" },
          loadFromSupabase
        )
        .subscribe();
      return () => {
        cancelled = true;
        client.removeChannel(channel);
      };
    } else {
      // Carga inicial desde localStorage y sincronización con otras pestañas.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setEntries(readLocal<OvertimeEntry>(LS_ENTRIES));
      setSettlements(readLocal<OvertimeSettlement>(LS_SETTLEMENTS));
      setLoading(false);
      const onStorage = () => {
        setEntries(readLocal<OvertimeEntry>(LS_ENTRIES));
        setSettlements(readLocal<OvertimeSettlement>(LS_SETTLEMENTS));
      };
      window.addEventListener("storage", onStorage);
      return () => {
        cancelled = true;
        window.removeEventListener("storage", onStorage);
      };
    }
  }, [channelId]);

  /** Persiste y refresca los registros en modo local. */
  const commitEntries = useCallback((next: OvertimeEntry[]) => {
    writeLocal(LS_ENTRIES, next);
    setEntries(next);
  }, []);

  const addEntry = useCallback(
    async (input: OvertimeEntryInput) => {
      if (supabase) {
        await supabase.from("overtime_entries").insert(input);
        return;
      }
      const entry: OvertimeEntry = {
        ...input,
        id: newId(),
        created_at: new Date().toISOString(),
      };
      commitEntries([...readLocal<OvertimeEntry>(LS_ENTRIES), entry]);
    },
    [commitEntries]
  );

  const updateEntry = useCallback(
    async (id: string, patch: Partial<Pick<OvertimeEntry, "worked_on" | "hours" | "notes">>) => {
      if (supabase) {
        await supabase.from("overtime_entries").update(patch).eq("id", id);
        return;
      }
      commitEntries(
        readLocal<OvertimeEntry>(LS_ENTRIES).map((e) => (e.id === id ? { ...e, ...patch } : e))
      );
    },
    [commitEntries]
  );

  const removeEntry = useCallback(
    async (id: string) => {
      if (supabase) {
        await supabase.from("overtime_entries").delete().eq("id", id);
        return;
      }
      commitEntries(readLocal<OvertimeEntry>(LS_ENTRIES).filter((e) => e.id !== id));
    },
    [commitEntries]
  );

  /**
   * Cierra un pago: crea la liquidación de la quincena y marca en ella los
   * registros elegidos. Los pendientes que no se incluyan siguen vivos y
   * aparecerán como arrastre en la quincena siguiente.
   */
  const settle = useCallback(
    async (fortnight: Fortnight, entryIds: string[], settledBy: string | null) => {
      if (entryIds.length === 0) return;
      const ids = new Set(entryIds);
      const settlement = {
        period_start: toDateKey(fortnight.start),
        period_end: toDateKey(fortnight.end),
        total_hours: totalHours(entriesRef.current.filter((e) => ids.has(e.id))),
        settled_by: settledBy,
      };

      if (supabase) {
        const { data } = await supabase
          .from("overtime_settlements")
          .insert(settlement)
          .select()
          .single();
        const created = data as OvertimeSettlement | null;
        if (!created) return;
        await supabase
          .from("overtime_entries")
          .update({ settlement_id: created.id })
          .in("id", entryIds);
        return;
      }

      const created: OvertimeSettlement = {
        ...settlement,
        id: newId(),
        settled_at: new Date().toISOString(),
      };
      const nextSettlements = [...readLocal<OvertimeSettlement>(LS_SETTLEMENTS), created];
      writeLocal(LS_SETTLEMENTS, nextSettlements);
      setSettlements(nextSettlements);
      commitEntries(
        readLocal<OvertimeEntry>(LS_ENTRIES).map((e) =>
          ids.has(e.id) ? { ...e, settlement_id: created.id } : e
        )
      );
    },
    [commitEntries]
  );

  /** Deshace un pago: sus registros vuelven a quedar pendientes. */
  const undoSettlement = useCallback(
    async (id: string) => {
      if (supabase) {
        // El ON DELETE SET NULL de overtime_entries.settlement_id libera los registros.
        await supabase.from("overtime_settlements").delete().eq("id", id);
        return;
      }
      const nextSettlements = readLocal<OvertimeSettlement>(LS_SETTLEMENTS).filter(
        (s) => s.id !== id
      );
      writeLocal(LS_SETTLEMENTS, nextSettlements);
      setSettlements(nextSettlements);
      commitEntries(
        readLocal<OvertimeEntry>(LS_ENTRIES).map((e) =>
          e.settlement_id === id ? { ...e, settlement_id: null } : e
        )
      );
    },
    [commitEntries]
  );

  return {
    entries,
    settlements,
    loading,
    addEntry,
    updateEntry,
    removeEntry,
    settle,
    undoSettlement,
  };
}
