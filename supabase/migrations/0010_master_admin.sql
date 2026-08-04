-- Adds master-admin support and a direct profiles -> drivers link on top of
-- the existing agent/driver RBAC (0008_rbac.sql / 0009_rbac_policies.sql).
-- Additive and idempotent — only extends public.profiles, never drops or
-- truncates operational data (deliveries, drivers, vehicles, bookings,
-- system_events, call sessions, etc. are untouched).
--
-- Note on driver linkage: the app's actual driver console
-- (app/driver/page.tsx) resolves the signed-in driver via
-- public.drivers.auth_user_id (introduced in 0008_rbac.sql), and every
-- driver-scoped RLS policy reads that same column through
-- public.current_driver_id(). profiles.driver_id added here is an
-- additional, explicitly-requested link in the other direction — kept in
-- sync with drivers.auth_user_id whenever an account is provisioned (see
-- scripts/create-master-and-driver-accounts.mjs) — it does not replace
-- drivers.auth_user_id as the app's source of truth.

-- ─────────────────────────────────────────────────────────────────────────
-- 1. Columns
-- ─────────────────────────────────────────────────────────────────────────
alter table public.profiles
  add column if not exists is_master_admin boolean not null default false;

alter table public.profiles
  add column if not exists driver_id uuid references public.drivers(id) on delete set null;

-- ─────────────────────────────────────────────────────────────────────────
-- 2. Constraints
-- ─────────────────────────────────────────────────────────────────────────

-- is_master_admin can only be true for an agent profile.
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'profiles_master_admin_requires_agent'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_master_admin_requires_agent
      check (not is_master_admin or role = 'agent'::public.app_role);
  end if;
end $$;

-- A profile linked to a drivers row must itself be a driver login.
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'profiles_driver_link_requires_driver_role'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_driver_link_requires_driver_role
      check (driver_id is null or role = 'driver'::public.app_role);
  end if;
end $$;

-- At most one master admin, ever.
create unique index if not exists profiles_single_master_admin_idx
  on public.profiles (is_master_admin)
  where is_master_admin;

-- Case-insensitive unique email, only enforced where an email is present.
create unique index if not exists profiles_email_unique_ci_idx
  on public.profiles (lower(email))
  where email is not null;

-- A drivers row can back at most one login account.
create unique index if not exists profiles_driver_id_unique_idx
  on public.profiles (driver_id)
  where driver_id is not null;

-- ─────────────────────────────────────────────────────────────────────────
-- 3. updated_at trigger — already created by 0002_auth_and_write_access.sql;
-- restated here idempotently since this migration changes profiles' shape.
-- ─────────────────────────────────────────────────────────────────────────
drop trigger if exists set_updated_at on public.profiles;
create trigger set_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

-- ─────────────────────────────────────────────────────────────────────────
-- 4. New-user trigger — safe by default. There is no public self-service
-- signup route in this app today, but this is the backstop: it NEVER
-- produces an agent or master-admin account, and NEVER trusts
-- client-supplied metadata for role, is_master_admin or driver_id.
-- Elevating a login to agent/master-admin, or linking it to a drivers row,
-- only ever happens afterward, out-of-band, via a service-role process
-- upserting public.profiles directly (see
-- scripts/create-master-and-driver-accounts.mjs) — never via this trigger.
-- ─────────────────────────────────────────────────────────────────────────
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, role, is_master_admin, driver_id)
  values (new.id, new.email, new.raw_user_meta_data ->> 'full_name', 'driver'::public.app_role, false, null)
  on conflict (id) do nothing;
  return new;
end;
$$;

-- ─────────────────────────────────────────────────────────────────────────
-- 5. RLS helper — security definer + stable so it can read a user's own
-- profiles row regardless of the calling policy, without recursing.
-- ─────────────────────────────────────────────────────────────────────────
create or replace function public.is_master_admin_user()
returns boolean
language sql stable security definer set search_path = public
as $$
  select coalesce((select p.is_master_admin from public.profiles p where p.id = auth.uid()), false);
$$;

-- ─────────────────────────────────────────────────────────────────────────
-- 6. RLS — select: only the master admin (not every agent) reads every
-- row; everyone else reads only their own. Signed-out (anon) requests match
-- no policy at all, which RLS treats as a default deny.
-- ─────────────────────────────────────────────────────────────────────────
drop policy if exists "read own profile" on public.profiles;
drop policy if exists "profiles select" on public.profiles;
create policy "profiles select" on public.profiles
  for select to authenticated
  using (public.is_master_admin_user() or id = auth.uid());

-- ─────────────────────────────────────────────────────────────────────────
-- 7. RLS — update: a signed-in user may edit their own contact/notification
-- fields, but role, is_master_admin and driver_id are immutable through
-- this policy. Promotion/linking is server-only, done with the
-- service-role key, which bypasses RLS entirely.
-- ─────────────────────────────────────────────────────────────────────────
drop policy if exists "update own profile" on public.profiles;
create policy "update own profile" on public.profiles
  for update to authenticated
  using (auth.uid() = id)
  with check (
    auth.uid() = id
    and role = (select p.role from public.profiles p where p.id = auth.uid())
    and is_master_admin = (select p.is_master_admin from public.profiles p where p.id = auth.uid())
    and driver_id is not distinct from (select p.driver_id from public.profiles p where p.id = auth.uid())
  );
