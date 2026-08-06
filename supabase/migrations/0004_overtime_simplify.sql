-- ===========================================================================
-- Migración 0004 — horas extras: un solo registro y todo en horas
--
-- El módulo es únicamente para la empleada de la casa, así que se elimina la
-- dimensión de persona, y las cantidades pasan de minutos a horas enteras
-- (como vienen en el recibo de pago).
--
-- Ejecuta SOLO este script en el SQL Editor de Supabase.
-- Es idempotente: puede correrse más de una vez sin efectos secundarios.
-- ===========================================================================

-- Fuera la dimensión de persona ---------------------------------------------
alter table public.overtime_entries     drop column if exists person_id;
alter table public.overtime_settlements drop column if exists person_id;
alter table public.people               drop column if exists tracks_overtime;

create index if not exists overtime_entries_worked_on_idx
  on public.overtime_entries (worked_on);
create index if not exists overtime_settlements_period_idx
  on public.overtime_settlements (period_start);

-- Minutos → horas enteras ----------------------------------------------------
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'overtime_entries'
      and column_name = 'minutes'
  ) then
    alter table public.overtime_entries rename column minutes to hours;
    -- Convierte lo que hubiera registrado en minutos; mínimo 1 hora.
    update public.overtime_entries set hours = greatest(1, round(hours / 60.0));
  end if;
end $$;

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'overtime_settlements'
      and column_name = 'total_minutes'
  ) then
    alter table public.overtime_settlements rename column total_minutes to total_hours;
    update public.overtime_settlements set total_hours = round(total_hours / 60.0);
  end if;
end $$;
