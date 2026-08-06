import { describe, it, expect } from "vitest";
import {
  entriesOfSettlement,
  hoursLabel,
  sortedSettlements,
  splitPending,
  totalHours,
} from "@/lib/overtime";
import { fortnightFor } from "@/lib/time";
import type { OvertimeEntry, OvertimeSettlement } from "@/lib/types";

const makeEntry = (
  id: string,
  workedOn: string,
  hours: number,
  overrides: Partial<OvertimeEntry> = {}
): OvertimeEntry => ({
  id,
  worked_on: workedOn,
  hours,
  notes: null,
  settlement_id: null,
  created_at: "2026-08-01T00:00:00.000Z",
  ...overrides,
});

const makeSettlement = (
  id: string,
  periodStart: string,
  periodEnd: string,
  overrides: Partial<OvertimeSettlement> = {}
): OvertimeSettlement => ({
  id,
  period_start: periodStart,
  period_end: periodEnd,
  total_hours: 2,
  settled_by: "papa",
  settled_at: `${periodEnd}T00:00:00.000Z`,
  ...overrides,
});

// Quincena del 1 al 15 de agosto de 2026.
const primeraDeAgosto = fortnightFor(new Date(2026, 7, 5));

describe("totalHours", () => {
  it("suma las horas de todos los registros", () => {
    expect(totalHours([makeEntry("a", "2026-08-01", 2), makeEntry("b", "2026-08-02", 3)])).toBe(5);
  });

  it("devuelve 0 sin registros", () => {
    expect(totalHours([])).toBe(0);
  });
});

describe("hoursLabel", () => {
  it("usa singular con una sola hora", () => {
    expect(hoursLabel(1)).toBe("1 hora");
  });

  it("usa plural con varias horas", () => {
    expect(hoursLabel(4)).toBe("4 horas");
  });

  it("dice 0 horas cuando no hay nada pendiente", () => {
    expect(hoursLabel(0)).toBe("0 horas");
  });
});

describe("splitPending", () => {
  it("separa el arrastre de quincenas anteriores del periodo actual", () => {
    const entries = [makeEntry("vieja", "2026-07-28", 2), makeEntry("nueva", "2026-08-03", 3)];

    const split = splitPending(entries, primeraDeAgosto);

    expect(split.carried.map((e) => e.id)).toEqual(["vieja"]);
    expect(split.inPeriod.map((e) => e.id)).toEqual(["nueva"]);
    expect(split.carriedHours).toBe(2);
    expect(split.inPeriodHours).toBe(3);
    expect(split.totalHours).toBe(5);
  });

  it("incluye los días límite del periodo (1 y 15)", () => {
    const entries = [makeEntry("a", "2026-08-01", 1), makeEntry("b", "2026-08-15", 1)];

    const split = splitPending(entries, primeraDeAgosto);

    expect(split.inPeriod).toHaveLength(2);
    expect(split.carried).toHaveLength(0);
  });

  it("excluye los registros ya liquidados", () => {
    const entries = [
      makeEntry("pagada", "2026-08-02", 2, { settlement_id: "s1" }),
      makeEntry("pendiente", "2026-08-03", 1),
    ];

    const split = splitPending(entries, primeraDeAgosto);

    expect(split.inPeriod.map((e) => e.id)).toEqual(["pendiente"]);
    expect(split.totalHours).toBe(1);
  });

  it("excluye lo posterior al periodo: no se liquida el futuro", () => {
    const entries = [makeEntry("futura", "2026-08-20", 2), makeEntry("actual", "2026-08-10", 1)];

    const split = splitPending(entries, primeraDeAgosto);

    expect(split.inPeriod.map((e) => e.id)).toEqual(["actual"]);
    expect(split.totalHours).toBe(1);
  });

  it("ordena los registros del más antiguo al más reciente", () => {
    const entries = [
      makeEntry("c", "2026-08-12", 1),
      makeEntry("a", "2026-08-02", 1),
      makeEntry("b", "2026-08-07", 1),
    ];

    const split = splitPending(entries, primeraDeAgosto);

    expect(split.inPeriod.map((e) => e.id)).toEqual(["a", "b", "c"]);
  });

  it("no devuelve nada cuando no hay registros", () => {
    const split = splitPending([], primeraDeAgosto);

    expect(split.carried).toEqual([]);
    expect(split.inPeriod).toEqual([]);
    expect(split.totalHours).toBe(0);
  });

  it("lo no liquidado en una quincena aparece como arrastre en la siguiente", () => {
    const entries = [makeEntry("a", "2026-08-10", 2)];
    const segundaDeAgosto = fortnightFor(new Date(2026, 7, 20));

    const split = splitPending(entries, segundaDeAgosto);

    expect(split.carried.map((e) => e.id)).toEqual(["a"]);
    expect(split.totalHours).toBe(2);
  });
});

describe("entriesOfSettlement", () => {
  it("devuelve los registros de esa liquidación ordenados por fecha", () => {
    const entries = [
      makeEntry("b", "2026-08-10", 1, { settlement_id: "s1" }),
      makeEntry("a", "2026-08-02", 1, { settlement_id: "s1" }),
      makeEntry("otra", "2026-08-03", 1, { settlement_id: "s2" }),
      makeEntry("pendiente", "2026-08-04", 1),
    ];

    expect(entriesOfSettlement(entries, "s1").map((e) => e.id)).toEqual(["a", "b"]);
  });
});

describe("sortedSettlements", () => {
  it("ordena de la liquidación más reciente a la más antigua", () => {
    const settlements = [
      makeSettlement("julio", "2026-07-01", "2026-07-15"),
      makeSettlement("agosto", "2026-08-01", "2026-08-15"),
      makeSettlement("junio", "2026-06-16", "2026-06-30"),
    ];

    expect(sortedSettlements(settlements).map((s) => s.id)).toEqual([
      "agosto",
      "julio",
      "junio",
    ]);
  });

  it("no muta el arreglo original", () => {
    const settlements = [
      makeSettlement("julio", "2026-07-01", "2026-07-15"),
      makeSettlement("agosto", "2026-08-01", "2026-08-15"),
    ];

    sortedSettlements(settlements);

    expect(settlements.map((s) => s.id)).toEqual(["julio", "agosto"]);
  });
});
