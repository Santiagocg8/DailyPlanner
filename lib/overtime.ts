import type { OvertimeEntry, OvertimeSettlement } from "./types";
import { toDateKey, type Fortnight } from "./time";

/**
 * Lógica pura del módulo de horas extras (sin React ni Supabase).
 *
 * Regla central: una entrada está pendiente mientras no tenga liquidación. El
 * arrastre entre quincenas no mueve datos — la quincena mostrada suma TODO lo
 * pendiente con fecha anterior o igual a su último día, así que lo que no se
 * liquidó reaparece por sí solo en el periodo siguiente.
 */

/** Suma de horas de un conjunto de registros. */
export function totalHours(entries: OvertimeEntry[]): number {
  return entries.reduce((sum, e) => sum + e.hours, 0);
}

/** Etiqueta de una cantidad de horas, ej. "1 hora" / "3 horas". */
export function hoursLabel(hours: number): string {
  return hours === 1 ? "1 hora" : `${hours} horas`;
}

export interface PendingSplit {
  /** Pendientes de quincenas anteriores. */
  carried: OvertimeEntry[];
  /** Pendientes dentro de la quincena consultada. */
  inPeriod: OvertimeEntry[];
  carriedHours: number;
  inPeriodHours: number;
  totalHours: number;
}

/**
 * Horas pendientes hasta el final de la quincena dada, separadas en arrastre y
 * periodo actual. Lo posterior al periodo queda fuera: no se liquida el futuro.
 */
export function splitPending(entries: OvertimeEntry[], fortnight: Fortnight): PendingSplit {
  const start = toDateKey(fortnight.start);
  const end = toDateKey(fortnight.end);
  // Las claves yyyy-MM-dd se comparan igual como texto que como fecha.
  const pending = entries
    .filter((e) => !e.settlement_id && e.worked_on <= end)
    .sort((a, b) => a.worked_on.localeCompare(b.worked_on));

  const carried = pending.filter((e) => e.worked_on < start);
  const inPeriod = pending.filter((e) => e.worked_on >= start);
  const carriedHours = totalHours(carried);
  const inPeriodHours = totalHours(inPeriod);

  return {
    carried,
    inPeriod,
    carriedHours,
    inPeriodHours,
    totalHours: carriedHours + inPeriodHours,
  };
}

/** Registros que quedaron incluidos en una liquidación, del más antiguo al más reciente. */
export function entriesOfSettlement(
  entries: OvertimeEntry[],
  settlementId: string
): OvertimeEntry[] {
  return entries
    .filter((e) => e.settlement_id === settlementId)
    .sort((a, b) => a.worked_on.localeCompare(b.worked_on));
}

/** Liquidaciones de la más reciente a la más antigua. */
export function sortedSettlements(settlements: OvertimeSettlement[]): OvertimeSettlement[] {
  return [...settlements].sort((a, b) => b.period_start.localeCompare(a.period_start));
}
