-- ===========================================================================
-- Migración 0003 — horas extras (registro por día, quincenas y liquidaciones)
-- Ejecuta SOLO este script en el SQL Editor de Supabase sobre una BD ya creada.
-- Es idempotente: puede correrse más de una vez sin efectos secundarios.
-- ===========================================================================

-- A quién se le lleva registro de horas extras (típicamente la empleada).
alter table public.people
  add column if not exists tracks_overtime boolean not null default false;

update public.people
set tracks_overtime = true
where name = 'Empleada' and tracks_overtime = false;

-- Liquidaciones: un pago cerrado sobre una quincena --------------------------
create table if not exists public.overtime_settlements (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references public.people(id) on delete cascade,
  period_start date not null,
  period_end date not null,
  total_minutes int not null default 0,
  settled_by uuid references public.people(id) on delete set null,
  settled_at timestamptz not null default now()
);

-- Horas extras trabajadas en un día ------------------------------------------
create table if not exists public.overtime_entries (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references public.people(id) on delete cascade,
  worked_on date not null,
  minutes int not null check (minutes > 0),
  notes text,
  -- null = pendiente de pago; se arrastra a la quincena siguiente.
  -- Al borrar la liquidación vuelve a null, es decir, a pendiente.
  settlement_id uuid references public.overtime_settlements(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists overtime_entries_person_idx
  on public.overtime_entries (person_id, worked_on);
create index if not exists overtime_entries_settlement_idx
  on public.overtime_entries (settlement_id);
create index if not exists overtime_settlements_person_idx
  on public.overtime_settlements (person_id, period_start);

-- Realtime (add table falla si ya está en la publicación: lo ignoramos) -------
do $$
begin
  alter publication supabase_realtime add table public.overtime_settlements;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.overtime_entries;
exception when duplicate_object then null;
end $$;

-- RLS: acceso abierto, igual que el resto de tablas de la app ----------------
alter table public.overtime_settlements enable row level security;
alter table public.overtime_entries enable row level security;

drop policy if exists "open overtime settlements" on public.overtime_settlements;
create policy "open overtime settlements" on public.overtime_settlements
  for all using (true) with check (true);

drop policy if exists "open overtime entries" on public.overtime_entries;
create policy "open overtime entries" on public.overtime_entries
  for all using (true) with check (true);
