import { describe, it, expect } from "vitest";
import {
  rangeFor,
  weekDays,
  monthGridDays,
  offsetForDate,
  isTaskActive,
  headerLabel,
  timelineHours,
  toDateKey,
  parseDateKey,
  fortnightFor,
  shiftFortnight,
  fortnightLabel,
  formatDuration,
  DAY_START_HOUR,
  DAY_END_HOUR,
  HOUR_HEIGHT,
} from "@/lib/time";
import type { Task } from "@/lib/types";

const makeTask = (scheduledAt: string, durationMin: number): Task => ({
  id: "t1",
  title: "Test",
  notes: null,
  scheduled_at: scheduledAt,
  duration_min: durationMin,
  person_id: null,
  category_id: null,
  status: "pending",
  created_at: scheduledAt,
});

describe("timelineHours", () => {
  it("starts at DAY_START_HOUR and ends at DAY_END_HOUR", () => {
    const hours = timelineHours();
    expect(hours[0]).toBe(DAY_START_HOUR);
    expect(hours[hours.length - 1]).toBe(DAY_END_HOUR);
  });

  it("contains consecutive integers", () => {
    const hours = timelineHours();
    for (let i = 1; i < hours.length; i++) {
      expect(hours[i]).toBe(hours[i - 1] + 1);
    }
  });
});

describe("offsetForDate", () => {
  it("returns 0 for DAY_START_HOUR:00", () => {
    const d = new Date(2024, 0, 1, DAY_START_HOUR, 0);
    expect(offsetForDate(d)).toBe(0);
  });

  it("returns HOUR_HEIGHT for one hour after start", () => {
    const d = new Date(2024, 0, 1, DAY_START_HOUR + 1, 0);
    expect(offsetForDate(d)).toBe(HOUR_HEIGHT);
  });

  it("calculates partial hours correctly", () => {
    const d = new Date(2024, 0, 1, DAY_START_HOUR, 30);
    expect(offsetForDate(d)).toBe(HOUR_HEIGHT / 2);
  });
});

describe("rangeFor", () => {
  const anchor = new Date(2024, 5, 15); // 15 jun 2024

  it("day range from is start-of-day and to is end-of-day", () => {
    const { from, to } = rangeFor("day", anchor);
    // from debe ser 00:00:00 del día, to debe ser 23:59:59 del mismo día local
    const fromDate = new Date(from);
    const toDate = new Date(to);
    // La diferencia debe ser menor a 24h (mismo día)
    const diffMs = toDate.getTime() - fromDate.getTime();
    expect(diffMs).toBeLessThan(24 * 60 * 60 * 1000);
    expect(diffMs).toBeGreaterThan(0);
  });

  it("week range abarca exactamente 7 días", () => {
    const { from, to } = rangeFor("week", anchor);
    const diff =
      (new Date(to).getTime() - new Date(from).getTime()) /
      (1000 * 60 * 60 * 24);
    // De lunes 00:00 a domingo 23:59:59 son ~7 días
    expect(Math.round(diff)).toBe(7);
  });

  it("month range stays within june 2024", () => {
    const { from } = rangeFor("month", anchor);
    expect(from.startsWith("2024-06")).toBe(true);
    // El fin puede ser de la semana de relleno, pero el mes empieza en junio
    expect(new Date(from).getFullYear()).toBe(2024);
  });
});

describe("weekDays", () => {
  it("returns 7 days", () => {
    expect(weekDays(new Date(2024, 5, 15))).toHaveLength(7);
  });

  it("first day is Monday", () => {
    const days = weekDays(new Date(2024, 5, 15)); // sábado
    expect(days[0].getDay()).toBe(1); // lunes
  });

  it("last day is Sunday", () => {
    const days = weekDays(new Date(2024, 5, 15));
    expect(days[6].getDay()).toBe(0); // domingo
  });
});

describe("monthGridDays", () => {
  it("always returns a multiple of 7", () => {
    const days = monthGridDays(new Date(2024, 5, 1));
    expect(days.length % 7).toBe(0);
  });

  it("contains all days of the month", () => {
    const anchor = new Date(2024, 5, 1); // junio 2024 tiene 30 días
    const days = monthGridDays(anchor);
    const junioDays = days.filter((d) => d.getMonth() === 5);
    expect(junioDays).toHaveLength(30);
  });
});

describe("isTaskActive", () => {
  it("returns true when now is within task duration", () => {
    const task = makeTask("2024-06-15T10:00:00.000Z", 60);
    const now = new Date("2024-06-15T10:30:00.000Z");
    expect(isTaskActive(task, now)).toBe(true);
  });

  it("returns false when now is before the task starts", () => {
    const task = makeTask("2024-06-15T10:00:00.000Z", 60);
    const now = new Date("2024-06-15T09:59:00.000Z");
    expect(isTaskActive(task, now)).toBe(false);
  });

  it("returns false when now is after the task ends", () => {
    const task = makeTask("2024-06-15T10:00:00.000Z", 60);
    const now = new Date("2024-06-15T11:01:00.000Z");
    expect(isTaskActive(task, now)).toBe(false);
  });

  it("returns false when task is on a different day", () => {
    const task = makeTask("2024-06-15T10:00:00.000Z", 60);
    const now = new Date("2024-06-16T10:30:00.000Z");
    expect(isTaskActive(task, now)).toBe(false);
  });
});

describe("headerLabel", () => {
  it("day label includes day number and month", () => {
    const label = headerLabel("day", new Date(2024, 5, 15));
    expect(label.toLowerCase()).toContain("15");
    expect(label.toLowerCase()).toContain("junio");
  });

  it("week label shows a date range", () => {
    const label = headerLabel("week", new Date(2024, 5, 15));
    expect(label).toContain("–");
  });

  it("month label includes month name and year", () => {
    const label = headerLabel("month", new Date(2024, 5, 1));
    expect(label.toLowerCase()).toContain("junio");
    expect(label).toContain("2024");
  });
});

describe("toDateKey / parseDateKey", () => {
  it("convierte un Date a clave local yyyy-MM-dd", () => {
    expect(toDateKey(new Date(2026, 7, 5))).toBe("2026-08-05");
  });

  it("parseDateKey devuelve el mismo día en hora local (no corre por UTC)", () => {
    const d = parseDateKey("2026-08-05");
    expect(d.getFullYear()).toBe(2026);
    expect(d.getMonth()).toBe(7);
    expect(d.getDate()).toBe(5);
  });

  it("es reversible", () => {
    expect(toDateKey(parseDateKey("2026-01-31"))).toBe("2026-01-31");
  });
});

describe("fortnightFor", () => {
  it("el día 1 cae en la primera quincena", () => {
    const f = fortnightFor(new Date(2026, 7, 1));
    expect(toDateKey(f.start)).toBe("2026-08-01");
    expect(toDateKey(f.end)).toBe("2026-08-15");
  });

  it("el día 15 sigue siendo la primera quincena", () => {
    expect(toDateKey(fortnightFor(new Date(2026, 7, 15)).end)).toBe("2026-08-15");
  });

  it("el día 16 abre la segunda quincena", () => {
    const f = fortnightFor(new Date(2026, 7, 16));
    expect(toDateKey(f.start)).toBe("2026-08-16");
    expect(toDateKey(f.end)).toBe("2026-08-31");
  });

  it("el último día del mes cae en la segunda quincena", () => {
    expect(toDateKey(fortnightFor(new Date(2026, 7, 31)).start)).toBe("2026-08-16");
  });

  it("cierra en 30 los meses de 30 días", () => {
    expect(toDateKey(fortnightFor(new Date(2026, 3, 20)).end)).toBe("2026-04-30");
  });

  it("cierra en 28 en febrero de año no bisiesto", () => {
    expect(toDateKey(fortnightFor(new Date(2026, 1, 20)).end)).toBe("2026-02-28");
  });

  it("cierra en 29 en febrero de año bisiesto", () => {
    expect(toDateKey(fortnightFor(new Date(2024, 1, 20)).end)).toBe("2024-02-29");
  });

  it("cierra en 31 en diciembre", () => {
    expect(toDateKey(fortnightFor(new Date(2026, 11, 31)).end)).toBe("2026-12-31");
  });
});

describe("shiftFortnight", () => {
  it("avanza de la primera a la segunda quincena del mismo mes", () => {
    const f = shiftFortnight(fortnightFor(new Date(2026, 7, 5)), 1);
    expect(toDateKey(f.start)).toBe("2026-08-16");
    expect(toDateKey(f.end)).toBe("2026-08-31");
  });

  it("avanza de la segunda quincena al mes siguiente", () => {
    const f = shiftFortnight(fortnightFor(new Date(2026, 7, 20)), 1);
    expect(toDateKey(f.start)).toBe("2026-09-01");
    expect(toDateKey(f.end)).toBe("2026-09-15");
  });

  it("retrocede cruzando de enero a diciembre del año anterior", () => {
    const f = shiftFortnight(fortnightFor(new Date(2026, 0, 5)), -1);
    expect(toDateKey(f.start)).toBe("2025-12-16");
    expect(toDateKey(f.end)).toBe("2025-12-31");
  });

  it("avanza cruzando de diciembre a enero del año siguiente", () => {
    const f = shiftFortnight(fortnightFor(new Date(2026, 11, 20)), 1);
    expect(toDateKey(f.start)).toBe("2027-01-01");
  });

  it("desplazar y volver devuelve la quincena original", () => {
    const original = fortnightFor(new Date(2026, 1, 20));
    const back = shiftFortnight(shiftFortnight(original, 3), -3);
    expect(toDateKey(back.start)).toBe(toDateKey(original.start));
    expect(toDateKey(back.end)).toBe(toDateKey(original.end));
  });
});

describe("fortnightLabel", () => {
  it("describe el rango y el mes de la primera quincena", () => {
    const label = fortnightLabel(fortnightFor(new Date(2026, 7, 5)));
    expect(label).toBe("1 – 15 de agosto 2026");
  });

  it("usa el último día real del mes en la segunda quincena", () => {
    expect(fortnightLabel(fortnightFor(new Date(2026, 1, 20)))).toBe("16 – 28 de febrero 2026");
  });
});

describe("formatDuration", () => {
  it("muestra horas y minutos", () => {
    expect(formatDuration(150)).toBe("2 h 30 min");
  });

  it("omite los minutos en horas exactas", () => {
    expect(formatDuration(120)).toBe("2 h");
  });

  it("muestra solo minutos por debajo de una hora", () => {
    expect(formatDuration(45)).toBe("45 min");
  });

  it("muestra 0 min cuando no hay tiempo", () => {
    expect(formatDuration(0)).toBe("0 min");
  });
});
