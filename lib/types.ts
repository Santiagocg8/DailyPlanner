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

export type ColorMode = "person" | "category";
export type ViewMode = "day" | "week" | "month";
