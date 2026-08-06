// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";

// ---------------------------------------------------------------------------
// Mock del cliente Supabase para cubrir la rama "remota" de useOvertime: carga
// inicial, realtime y mutaciones (incluida la liquidación en dos pasos).
// ---------------------------------------------------------------------------
type Row = Record<string, unknown>;
type Op = {
  op: string;
  table: string;
  col?: string;
  val?: string;
  vals?: string[];
  row?: Row;
  patch?: Row;
};

const h = vi.hoisted(() => {
  const seed: Record<string, Row[]> = {
    overtime_entries: [
      {
        id: "e1",
        worked_on: "2026-08-03",
        hours: 2,
        notes: null,
        settlement_id: null,
        created_at: "",
      },
    ],
    overtime_settlements: [
      {
        id: "s1",
        period_start: "2026-07-01",
        period_end: "2026-07-15",
        total_hours: 1,
        settled_by: "papa",
        settled_at: "",
      },
    ],
  };
  const ops: Op[] = [];
  const ctrl = { nullData: false, insertReturnsNull: false };

  function builder(table: string) {
    const b = {
      select: vi.fn(() => b),
      order: vi.fn(() =>
        Promise.resolve({ data: ctrl.nullData ? null : seed[table] ?? [], error: null })
      ),
      insert: vi.fn((row: Row) => {
        ops.push({ op: "insert", table, row });
        return {
          // Encadenado usado por settle: .insert(...).select().single()
          select: vi.fn(() => ({
            single: vi.fn(() =>
              Promise.resolve({
                data: ctrl.insertReturnsNull ? null : { ...row, id: "nuevo" },
                error: null,
              })
            ),
          })),
          then: (resolve: (v: { data: null; error: null }) => unknown) =>
            resolve({ data: null, error: null }),
        };
      }),
      update: vi.fn((patch: Row) => ({
        eq: vi.fn((col: string, val: string) => {
          ops.push({ op: "update", table, col, val, patch });
          return Promise.resolve({ data: null, error: null });
        }),
        in: vi.fn((col: string, vals: string[]) => {
          ops.push({ op: "update-in", table, col, vals, patch });
          return Promise.resolve({ data: null, error: null });
        }),
      })),
      delete: vi.fn(() => ({
        eq: vi.fn((col: string, val: string) => {
          ops.push({ op: "delete", table, col, val });
          return Promise.resolve({ data: null, error: null });
        }),
      })),
    };
    return b;
  }

  const channel = {
    on: vi.fn(() => channel),
    subscribe: vi.fn(() => channel),
  };

  const client = {
    from: vi.fn((table: string) => builder(table)),
    channel: vi.fn(() => channel),
    removeChannel: vi.fn(),
  };

  return { client, ops, channel, ctrl };
});

vi.mock("@/lib/supabase", () => ({
  supabase: h.client,
  isSupabaseEnabled: true,
}));

import { useOvertime } from "@/lib/useOvertime";
import { fortnightFor } from "@/lib/time";

const quincena = fortnightFor(new Date(2026, 7, 5)); // 1–15 ago 2026

async function mountReady() {
  const view = renderHook(() => useOvertime());
  await waitFor(() => expect(view.result.current.loading).toBe(false));
  return view;
}

beforeEach(() => {
  h.ops.length = 0;
  h.ctrl.nullData = false;
  h.ctrl.insertReturnsNull = false;
  vi.clearAllMocks();
});

describe("useOvertime (modo Supabase)", () => {
  it("carga registros y liquidaciones al montar", async () => {
    const { result } = await mountReady();

    expect(result.current.entries).toHaveLength(1);
    expect(result.current.entries[0].hours).toBe(2);
    expect(result.current.settlements).toHaveLength(1);
  });

  it("tolera respuestas con data null", async () => {
    h.ctrl.nullData = true;
    const { result } = await mountReady();

    expect(result.current.entries).toEqual([]);
    expect(result.current.settlements).toEqual([]);
  });

  it("se suscribe a las dos tablas y limpia el canal al desmontar", async () => {
    const { unmount } = await mountReady();

    expect(h.client.channel).toHaveBeenCalledTimes(1);
    expect(h.channel.on).toHaveBeenCalledTimes(2);
    expect(h.channel.subscribe).toHaveBeenCalledTimes(1);

    unmount();
    expect(h.client.removeChannel).toHaveBeenCalledTimes(1);
  });

  it("addEntry inserta en overtime_entries", async () => {
    const { result } = await mountReady();

    await act(async () => {
      await result.current.addEntry({
        worked_on: "2026-08-05",
        hours: 3,
        notes: "Cena",
        settlement_id: null,
      });
    });

    const inserted = h.ops.find((o) => o.op === "insert" && o.table === "overtime_entries");
    expect(inserted?.row).toMatchObject({ worked_on: "2026-08-05", hours: 3 });
  });

  it("updateEntry actualiza por id", async () => {
    const { result } = await mountReady();

    await act(async () => {
      await result.current.updateEntry("e1", { hours: 4 });
    });

    expect(h.ops).toContainEqual(
      expect.objectContaining({ op: "update", table: "overtime_entries", col: "id", val: "e1" })
    );
  });

  it("removeEntry elimina por id", async () => {
    const { result } = await mountReady();

    await act(async () => {
      await result.current.removeEntry("e1");
    });

    expect(h.ops).toContainEqual(
      expect.objectContaining({ op: "delete", table: "overtime_entries", col: "id", val: "e1" })
    );
  });

  it("settle crea la liquidación y marca los registros elegidos", async () => {
    const { result } = await mountReady();

    await act(async () => {
      await result.current.settle(quincena, ["e1"], "papa");
    });

    const inserted = h.ops.find((o) => o.op === "insert" && o.table === "overtime_settlements");
    expect(inserted?.row).toMatchObject({
      period_start: "2026-08-01",
      period_end: "2026-08-15",
      total_hours: 2,
      settled_by: "papa",
    });

    expect(h.ops).toContainEqual(
      expect.objectContaining({
        op: "update-in",
        table: "overtime_entries",
        col: "id",
        vals: ["e1"],
        patch: { settlement_id: "nuevo" },
      })
    );
  });

  it("settle no marca nada si la liquidación no se pudo crear", async () => {
    h.ctrl.insertReturnsNull = true;
    const { result } = await mountReady();

    await act(async () => {
      await result.current.settle(quincena, ["e1"], "papa");
    });

    expect(h.ops.some((o) => o.op === "update-in")).toBe(false);
  });

  it("settle sin registros seleccionados no toca la base", async () => {
    const { result } = await mountReady();

    await act(async () => {
      await result.current.settle(quincena, [], "papa");
    });

    expect(h.ops).toHaveLength(0);
  });

  it("undoSettlement borra la liquidación (los registros vuelven a pendientes por FK)", async () => {
    const { result } = await mountReady();

    await act(async () => {
      await result.current.undoSettlement("s1");
    });

    expect(h.ops).toContainEqual(
      expect.objectContaining({
        op: "delete",
        table: "overtime_settlements",
        col: "id",
        val: "s1",
      })
    );
  });
});
