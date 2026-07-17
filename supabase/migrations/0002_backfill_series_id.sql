-- ===========================================================================
-- Migración 0002 — backfill de series_id para tareas recurrentes existentes
-- Ejecuta SOLO este script en el SQL Editor de Supabase sobre una BD ya creada.
--
-- Las series creadas antes de la migración 0001 quedaron con series_id = NULL
-- (cada ocurrencia como fila suelta). Este backfill las reagrupa por HEURÍSTICA:
-- se consideran la misma serie las tareas (aún sin series_id) que comparten
--   · title
--   · person_id
--   · category_id
--   · duration_min
--   · hora del día (HH:MI) de scheduled_at
-- y de las que existe más de una ocurrencia.
--
-- ⚠️ Es aproximado: podría agrupar de más (dos tareas iguales a la misma hora
-- que en realidad eran independientes) o de menos (si algún campo se editó en
-- una ocurrencia). Revisa antes con la consulta de PREVIEW de abajo.
--
-- Idempotente: solo toca filas con series_id NULL, así que puede re-ejecutarse.
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- PREVIEW (opcional): ejecuta SOLO este SELECT primero para ver qué grupos se
-- formarían y cuántas tareas abarca cada uno, sin modificar nada.
-- ---------------------------------------------------------------------------
-- select
--   title,
--   person_id,
--   category_id,
--   duration_min,
--   to_char(scheduled_at, 'HH24:MI') as hora,
--   count(*)                          as ocurrencias,
--   min(scheduled_at)                 as desde,
--   max(scheduled_at)                 as hasta
-- from public.tasks
-- where series_id is null
-- group by title, person_id, category_id, duration_min, to_char(scheduled_at, 'HH24:MI')
-- having count(*) > 1
-- order by ocurrencias desc, title;

-- ---------------------------------------------------------------------------
-- BACKFILL: asigna un series_id nuevo y compartido a cada grupo detectado.
-- ---------------------------------------------------------------------------
with grupos as (
  select
    array_agg(id)      as ids,
    gen_random_uuid()  as new_series_id
  from public.tasks
  where series_id is null
  group by
    title,
    person_id,
    category_id,
    duration_min,
    to_char(scheduled_at, 'HH24:MI')
  having count(*) > 1
)
update public.tasks t
set series_id = g.new_series_id
from grupos g
where t.id = any(g.ids)
  and t.series_id is null;
