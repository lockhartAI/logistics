-- Dispatch Command Centre: core schema
create extension if not exists pgcrypto;

-- ─────────────────────────────────────────────────────────────────────────
-- depots
-- ─────────────────────────────────────────────────────────────────────────
create table if not exists public.depots (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  address text not null,
  suburb text not null,
  state text not null,
  postcode text,
  lat double precision not null,
  lng double precision not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ─────────────────────────────────────────────────────────────────────────
-- drivers
-- ─────────────────────────────────────────────────────────────────────────
create table if not exists public.drivers (
  id uuid primary key default gen_random_uuid(),
  depot_id uuid references public.depots(id) on delete set null,
  name text not null,
  initials text not null,
  phone text,
  rating numeric(2,1) not null default 5.0,
  status text not null default 'available'
    check (status in ('available', 'on-job', 'on-break', 'offline')),
  location_label text,
  lat double precision,
  lng double precision,
  capacity_used_pct smallint not null default 0
    check (capacity_used_pct between 0 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists drivers_status_idx on public.drivers(status);
create index if not exists drivers_depot_id_idx on public.drivers(depot_id);

-- ─────────────────────────────────────────────────────────────────────────
-- vehicles
-- ─────────────────────────────────────────────────────────────────────────
create table if not exists public.vehicles (
  id uuid primary key default gen_random_uuid(),
  driver_id uuid unique references public.drivers(id) on delete set null,
  rego text not null unique,
  type text not null
    check (type in ('van', 'rigid-truck', 'semi-trailer', 'refrigerated')),
  capacity_kg integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists vehicles_driver_id_idx on public.vehicles(driver_id);

-- ─────────────────────────────────────────────────────────────────────────
-- deliveries
-- ─────────────────────────────────────────────────────────────────────────
create table if not exists public.deliveries (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  status text not null default 'incoming'
    check (status in ('incoming', 'assigned', 'in-transit', 'delayed', 'completed')),
  priority text not null default 'standard'
    check (priority in ('standard', 'express', 'critical')),
  depot_id uuid not null references public.depots(id) on delete restrict,
  driver_id uuid references public.drivers(id) on delete set null,
  vehicle_id uuid references public.vehicles(id) on delete set null,
  customer text not null,
  destination_address text not null,
  suburb text not null,
  state text not null,
  lat double precision not null,
  lng double precision not null,
  distance_km numeric(6,1),
  eta_minutes integer,
  scheduled_window text,
  weight_kg numeric(8,1),
  items integer,
  delay_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists deliveries_status_idx on public.deliveries(status);
create index if not exists deliveries_driver_id_idx on public.deliveries(driver_id);
create index if not exists deliveries_depot_id_idx on public.deliveries(depot_id);

-- ─────────────────────────────────────────────────────────────────────────
-- delivery_status_history
-- ─────────────────────────────────────────────────────────────────────────
create table if not exists public.delivery_status_history (
  id uuid primary key default gen_random_uuid(),
  delivery_id uuid not null references public.deliveries(id) on delete cascade,
  status text not null
    check (status in ('incoming', 'assigned', 'in-transit', 'delayed', 'completed')),
  note text,
  changed_at timestamptz not null default now()
);

create index if not exists delivery_status_history_delivery_id_idx
  on public.delivery_status_history(delivery_id);
create index if not exists delivery_status_history_changed_at_idx
  on public.delivery_status_history(changed_at);

-- ─────────────────────────────────────────────────────────────────────────
-- updated_at triggers
-- ─────────────────────────────────────────────────────────────────────────
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists set_updated_at on public.depots;
create trigger set_updated_at before update on public.depots
  for each row execute function public.set_updated_at();

drop trigger if exists set_updated_at on public.drivers;
create trigger set_updated_at before update on public.drivers
  for each row execute function public.set_updated_at();

drop trigger if exists set_updated_at on public.vehicles;
create trigger set_updated_at before update on public.vehicles
  for each row execute function public.set_updated_at();

drop trigger if exists set_updated_at on public.deliveries;
create trigger set_updated_at before update on public.deliveries
  for each row execute function public.set_updated_at();

-- ─────────────────────────────────────────────────────────────────────────
-- Row Level Security — public read-only (demo dashboard, no auth in Phase 1)
-- ─────────────────────────────────────────────────────────────────────────
alter table public.depots enable row level security;
alter table public.drivers enable row level security;
alter table public.vehicles enable row level security;
alter table public.deliveries enable row level security;
alter table public.delivery_status_history enable row level security;

drop policy if exists "public read depots" on public.depots;
create policy "public read depots" on public.depots
  for select using (true);

drop policy if exists "public read drivers" on public.drivers;
create policy "public read drivers" on public.drivers
  for select using (true);

drop policy if exists "public read vehicles" on public.vehicles;
create policy "public read vehicles" on public.vehicles
  for select using (true);

drop policy if exists "public read deliveries" on public.deliveries;
create policy "public read deliveries" on public.deliveries
  for select using (true);

drop policy if exists "public read delivery_status_history" on public.delivery_status_history;
create policy "public read delivery_status_history" on public.delivery_status_history
  for select using (true);

-- No insert/update/delete policies are defined: RLS default-denies all
-- writes from the anon/authenticated (publishable-key) client. Writes are
-- expected to go through service-role scripts/migrations only.
