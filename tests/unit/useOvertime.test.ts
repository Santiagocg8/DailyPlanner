// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from "vitest";
import { renderHook, act } from "@testing-library/react";

// Aislamos el hook del backend para ejercitar la rama localStorage.
vi.mock("@/lib/supabase", () => ({
  supabase: null,
  isSupabaseEnabled: false,
}));

import { useOvertime } from "@/lib/useOvertime";
import { fortnightFor } from "@/lib/time";

const LS_ENTRIES = "overtime_entries";
const LS_SETTLEMENTS = "overtime_settlements";

const quincena = fortnightFor(new Date(2026, 7, 5)); // 1–15 ago 2026

function nuevaEntrada(workedOn: string, hours: number) {
  return { worked_on: workedOn, hours, notes: null, settlement_id: null };
}

beforeEach(() => {
  localStorage.clear();
});

describe("useOvertime (modo local)", () => {
  it("inicia vacío cuando no hay nada guardado", () => {
    const { result } = renderHook(() => useOvertime());

    expect(result.current.entries).toEqual([]);
    expect(result.current.settlements).toEqual([]);
    expect(result.current.loading).toBe(false);
  });

  it("carga los registros existentes de localStorage", () => {
    localStorage.setItem(
      LS_ENTRIES,
      JSON.stringify([{ ...nuevaEntrada("2026-08-03", 2), id: "e1", created_at: "" }])
    );

    const { result } = renderHook(() => useOvertime());

    expect(result.current.entries).toHaveLength(1);
    expect(result.current.entries[0].hours).toBe(2);
  });

  it("ignora datos corruptos en localStorage", () => {
    localStorage.setItem(LS_ENTRIES, "{{no es json");

    const { result } = renderHook(() => useOvertime());

    expect(result.current.entries).toEqual([]);
  });

  it("addEntry agrega un registro pendiente y lo persiste", async () => {
    const { result } = renderHook(() => useOvertime());

    await act(async () => {
      await result.current.addEntry(nuevaEntrada("2026-08-05", 3));
    });

    expect(result.current.entries).toHaveLength(1);
    expect(result.current.entries[0].hours).toBe(3);
    expect(result.current.entries[0].settlement_id).toBeNull();
    expect(JSON.parse(localStorage.getItem(LS_ENTRIES) ?? "[]")).toHaveLength(1);
  });

  it("updateEntry modifica solo el registro indicado", async () => {
    const { result } = renderHook(() => useOvertime());

    await act(async () => {
      await result.current.addEntry(nuevaEntrada("2026-08-05", 1));
      await result.current.addEntry(nuevaEntrada("2026-08-06", 1));
    });
    const id = result.current.entries[0].id;

    await act(async () => {
      await result.current.updateEntry(id, { hours: 3, notes: "Se quedó tarde" });
    });

    expect(result.current.entries[0].hours).toBe(3);
    expect(result.current.entries[0].notes).toBe("Se quedó tarde");
    expect(result.current.entries[1].hours).toBe(1);
  });

  it("removeEntry elimina el registro correcto", async () => {
    const { result } = renderHook(() => useOvertime());

    await act(async () => {
      await result.current.addEntry(nuevaEntrada("2026-08-05", 1));
      await result.current.addEntry(nuevaEntrada("2026-08-06", 4));
    });
    const id = result.current.entries[0].id;

    await act(async () => {
      await result.current.removeEntry(id);
    });

    expect(result.current.entries).toHaveLength(1);
    expect(result.current.entries[0].hours).toBe(4);
  });

  it("settle marca los registros elegidos y guarda el total de la quincena", async () => {
    const { result } = renderHook(() => useOvertime());

    await act(async () => {
      await result.current.addEntry(nuevaEntrada("2026-08-05", 2));
      await result.current.addEntry(nuevaEntrada("2026-08-06", 1));
    });
    const [primera, segunda] = result.current.entries;

    await act(async () => {
      await result.current.settle(quincena, [primera.id], "papa");
    });

    const settlement = result.current.settlements[0];
    expect(settlement.total_hours).toBe(2);
    expect(settlement.period_start).toBe("2026-08-01");
    expect(settlement.period_end).toBe("2026-08-15");
    expect(settlement.settled_by).toBe("papa");

    const entries = result.current.entries;
    expect(entries.find((e) => e.id === primera.id)?.settlement_id).toBe(settlement.id);
    // La no seleccionada sigue pendiente: se arrastra a la próxima quincena.
    expect(entries.find((e) => e.id === segunda.id)?.settlement_id).toBeNull();
  });

  it("settle no hace nada si no se seleccionó ningún registro", async () => {
    const { result } = renderHook(() => useOvertime());

    await act(async () => {
      await result.current.addEntry(nuevaEntrada("2026-08-05", 2));
      await result.current.settle(quincena, [], "papa");
    });

    expect(result.current.settlements).toHaveLength(0);
  });

  it("las liquidaciones persisten en localStorage", async () => {
    const { result } = renderHook(() => useOvertime());

    await act(async () => {
      await result.current.addEntry(nuevaEntrada("2026-08-05", 2));
    });
    await act(async () => {
      await result.current.settle(quincena, [result.current.entries[0].id], null);
    });

    expect(JSON.parse(localStorage.getItem(LS_SETTLEMENTS) ?? "[]")).toHaveLength(1);
  });

  it("undoSettlement devuelve los registros a pendientes", async () => {
    const { result } = renderHook(() => useOvertime());

    await act(async () => {
      await result.current.addEntry(nuevaEntrada("2026-08-05", 2));
    });
    await act(async () => {
      await result.current.settle(quincena, [result.current.entries[0].id], "papa");
    });
    const settlementId = result.current.settlements[0].id;

    await act(async () => {
      await result.current.undoSettlement(settlementId);
    });

    expect(result.current.settlements).toHaveLength(0);
    expect(result.current.entries[0].settlement_id).toBeNull();
  });
});
