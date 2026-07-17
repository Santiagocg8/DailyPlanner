-- ===========================================================================
-- Migración 0001 — series_id en tasks (tareas recurrentes editables por serie)
-- Ejecuta SOLO este script en el SQL Editor de Supabase sobre una BD ya creada.
-- Es idempotente: puede correrse más de una vez sin efectos secundarios.
-- ===========================================================================

-- Agrupa las ocurrencias de una tarea recurrente para poder editarlas o
-- eliminarlas como serie ("esta y las siguientes"). null = tarea suelta.
alter table public.tasks add column if not exists series_id uuid;

create index if not exists tasks_series_id_idx on public.tasks (series_id);
