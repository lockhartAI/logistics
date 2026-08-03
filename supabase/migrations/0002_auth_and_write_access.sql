-- Adds auth-linked profile data, a system events log, and write access
-- (authenticated users only) on top of the read-only schema from 0001_init.sql.

-- ─────────────────────────────────────────────────────────────────────────
-- profiles — one row per auth.users, created automatically on sign-up
-- ─────────────────────────────────────────────────────────────────────────
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text,
  company_name text,
  phone text,
  notify_email boolean not null default true,
  notify_sms boolean not null default false,
  integration_webhook_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists set_updated_at on public.profiles;
create trigger set_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

alter table public.profiles enable row level security;

drop policy if exists "read own profile" on public.profiles;
create policy "read own profile" on public.profiles
  for select using (auth.uid() = id);

drop policy if exists "update own profile" on public.profiles;
create policy "update own profile" on public.profiles
  for update using (auth.uid() = id);

-- Auto-create a profile row whenever a new auth user is created.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, new.raw_user_meta_data ->> 'full_name')
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ─────────────────────────────────────────────────────────────────────────
-- system_events — operational log (driver activity, system notices, etc.)
-- ─────────────────────────────────────────────────────────────────────────
create table if not exists public.system_events (
  id uuid primary key default gen_random_uuid(),
  event_type text not null,
  severity text not null default 'info'
    check (severity in ('info', 'warning', 'critical')),
  message text not null,
  driver_id uuid references public.drivers(id) on delete set null,
  delivery_id uuid references public.deliveries(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists system_events_created_at_idx on public.system_events(created_at desc);
create index if not exists system_events_driver_id_idx on public.system_events(driver_id);
create index if not exists system_events_delivery_id_idx on public.system_events(delivery_id);

alter table public.system_events enable row level security;

drop policy if exists "public read system_events" on public.system_events;
create policy "public read system_events" on public.system_events
  for select using (true);

drop policy if exists "authenticated insert system_events" on public.system_events;
create policy "authenticated insert system_events" on public.system_events
  for insert to authenticated with check (true);

-- ─────────────────────────────────────────────────────────────────────────
-- Authenticated write access for dispatch operations
-- (anon/publishable-key clients remain read-only; only signed-in users
-- can assign drivers, change statuses, or manage the fleet registry.)
-- ─────────────────────────────────────────────────────────────────────────
drop policy if exists "authenticated update deliveries" on public.deliveries;
create policy "authenticated update deliveries" on public.deliveries
  for update to authenticated using (true) with check (true);

drop policy if exists "authenticated insert deliveries" on public.deliveries;
create policy "authenticated insert deliveries" on public.deliveries
  for insert to authenticated with check (true);

drop policy if exists "authenticated insert drivers" on public.drivers;
create policy "authenticated insert drivers" on public.drivers
  for insert to authenticated with check (true);

drop policy if exists "authenticated update drivers" on public.drivers;
create policy "authenticated update drivers" on public.drivers
  for update to authenticated using (true) with check (true);

drop policy if exists "authenticated insert vehicles" on public.vehicles;
create policy "authenticated insert vehicles" on public.vehicles
  for insert to authenticated with check (true);

drop policy if exists "authenticated update vehicles" on public.vehicles;
create policy "authenticated update vehicles" on public.vehicles
  for update to authenticated using (true) with check (true);

drop policy if exists "authenticated insert delivery_status_history" on public.delivery_status_history;
create policy "authenticated insert delivery_status_history" on public.delivery_status_history
  for insert to authenticated with check (true);
