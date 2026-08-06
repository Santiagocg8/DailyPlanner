export type TaskStatus = "pending" | "done" | "postponed";

export interface Person {
  id: string;
  name: string;
  color: string; // hex, ej. "#6d5efc"
  avatar_emoji: string | null;
  is_admin: boolean; // los admin pueden editar personas y grupos
}

export interface Category {
  id: string;
  name: string;
  color: string; // hex
}

export interface Task {
  id: string;
  title: string;
  notes: string | null;
  scheduled_at: string; // ISO timestamp
  duration_min: number;
  person_id: string | null;
  category_id: string | null;
  status: TaskStatus;
  /** Agrupa las ocurrencias de una tarea recurrente; null si es una tarea suelta. */
  series_id?: string | null;
  created_at: string;
}

/** Datos para crear/editar una tarea (sin campos generados). */
export type TaskInput = Omit<Task, "id" | "created_at">;

export interface PantryItem {
  id: string;
  name: string;
  is_baby_safe: boolean;
  is_fruit: boolean;
  created_at: string;
}

/**
 * Horas extras trabajadas en un día concreto. El registro es único para la
 * empleada de la casa, así que no lleva persona asociada.
 *
 * Está PENDIENTE de pago mientras `settlement_id` sea null; al liquidarse queda
 * ligada a esa liquidación y deja de sumar al total por pagar.
 */
export interface OvertimeEntry {
  id: string;
  worked_on: string; // fecha local en formato yyyy-MM-dd (sin hora)
  hours: number; // horas enteras, como aparecen en el recibo de pago
  notes: string | null;
  /** Liquidación que la pagó; null = pendiente (se arrastra a la próxima quincena). */
  settlement_id: string | null;
  created_at: string;
}

/** Datos para crear/editar un registro de horas (sin campos generados). */
export type OvertimeEntryInput = Omit<OvertimeEntry, "id" | "created_at">;

/** Pago de horas extras cerrado sobre una quincena. */
export interface OvertimeSettlement {
  id: string;
  period_start: string; // yyyy-MM-dd
  period_end: string; // yyyy-MM-dd
  total_hours: number;
  /** Quién liquidó; null si esa persona fue eliminada después. */
  settled_by: string | null;
  settled_at: string;
}

export type ColorMode = "person" | "category";
export type ViewMode = "day" | "week" | "month";
