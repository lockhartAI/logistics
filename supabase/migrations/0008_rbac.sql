-- Phase 3.5: strict two-role RBAC (agent / driver) enforced through
-- Postgres Row Level Security, not just application code. Additive and
-- idempotent — extends the existing profiles/drivers tables, never drops
-- or truncates operational data. Existing profiles (previously
-- 'operator'/'dispatcher'/'admin') all map to 'agent', since every
-- account created before this migration was dashboard/staff access —
-- driver accounts never existed until this migration introduces the link.

-- ─────────────────────────────────────────────────────────────────────────
-- 1. app_role enum
-- ─────────────────────────────────────────────────────────────────────────
do $$
begin
  if not exists (select 1 from pg_type where typname = 'app_role') then
    create type public.app_role as enum ('agent', 'driver');
  end if;
end $$;

-- ─────────────────────────────────────────────────────────────────────────
-- 2. profiles — migrate role text -> app_role, add active flag
-- ─────────────────────────────────────────────────────────────────────────
alter table public.profiles drop constraint if exists profiles_role_check;

-- "update own profile" (from 0003_profiles_role.sql) references role in its
-- WITH CHECK clause, which blocks an ALTER COLUMN TYPE on that column —
-- drop it here and recreate (unchanged logic) once the column is the new
-- enum type, further down.
drop policy if exists "update own profile" on public.profiles;

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'profiles'
      and column_name = 'role' and data_type = 'text'
  ) then
    alter table public.profiles alter column role drop default;
    alter table public.profiles alter column role type public.app_role
      using (case when role = 'driver' then 'driver' else 'agent' end)::public.app_role;
  end if;
end $$;

alter table public.profiles alter column role set default 'agent';
alter table public.profiles alter column role set not null;

create policy "update own profile" on public.profiles
  for update to authenticated
  using (auth.uid() = id)
  with check (
    auth.uid() = id
    and role = (select p.role from public.profiles p where p.id = auth.uid())
  );

alter table public.profiles add column if not exists active boolean not null default true;

-- (full_name, created_at, updated_at already exist from 0002_auth_and_write_access.sql)

-- ─────────────────────────────────────────────────────────────────────────
-- 3. drivers — one-to-one link to the auth user who logs in as that driver
-- ─────────────────────────────────────────────────────────────────────────
alter table public.drivers add column if not exists auth_user_id uuid references auth.users(id) on delete set null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'drivers_auth_user_id_key' and conrelid = 'public.drivers'::regclass
  ) then
    alter table public.drivers add constraint drivers_auth_user_id_key unique (auth_user_id);
  end if;
end $$;

create index if not exists drivers_auth_user_id_idx on public.drivers(auth_user_id);

-- ─────────────────────────────────────────────────────────────────────────
-- 4. Role assignment on signup — never trusts client-supplied role. Reads
-- it only from raw_app_meta_data, which end users cannot set themselves
-- (only a service-role/direct-DB process can write app_metadata — see
-- scripts/create-agent-user.mjs and scripts/create-driver-user.mjs).
-- Defaults to 'agent' if absent/invalid rather than failing the insert.
-- ─────────────────────────────────────────────────────────────────────────
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  requested_role text := new.raw_app_meta_data ->> 'role';
  resolved_role public.app_role;
begin
  resolved_role := case when requested_role = 'driver' then 'driver'::public.app_role else 'agent'::public.app_role end;
  insert into public.profiles (id, email, full_name, role)
  values (new.id, new.email, new.raw_user_meta_data ->> 'full_name', resolved_role)
  on conflict (id) do nothing;
  return new;
end;
$$;

-- ─────────────────────────────────────────────────────────────────────────
-- 5. Mirror profiles.role into auth.users.raw_app_meta_data so proxy.ts can
-- do cheap, optimistic route redirects straight from the session's JWT
-- without a database round-trip on every request. profiles.role stays the
-- single source of truth — this is a read-only convenience mirror, kept in
-- sync automatically, never written to directly by client code.
-- ─────────────────────────────────────────────────────────────────────────
create or replace function public.sync_role_to_auth_metadata()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  update auth.users
  set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || jsonb_build_object('role', new.role::text)
  where id = new.id;
  return new;
end;
$$;

drop trigger if exists sync_profile_role on public.profiles;
create trigger sync_profile_role
  after insert or update of role on public.profiles
  for each row execute function public.sync_role_to_auth_metadata();

-- Backfill: mirror every existing profile's role right now, so accounts
-- created before this migration don't need a manual profile update to
-- pick up the optimistic proxy.ts check.
update auth.users u
set raw_app_meta_data = coalesce(u.raw_app_meta_data, '{}'::jsonb) || jsonb_build_object('role', p.role::text)
from public.profiles p
where p.id = u.id;

-- ─────────────────────────────────────────────────────────────────────────
-- 6. RLS helper functions — security definer so they can read profiles/
-- drivers regardless of the calling user's own row-level restrictions on
-- those tables (avoids recursive-policy issues), stable so the planner
-- can cache the result within one statement.
-- ─────────────────────────────────────────────────────────────────────────
create or replace function public.current_role()
returns public.app_role
language sql stable security definer set search_path = public
as $$
  select role from public.profiles where id = auth.uid();
$$;

create or replace function public.current_driver_id()
returns uuid
language sql stable security definer set search_path = public
as $$
  select id from public.drivers where auth_user_id = auth.uid();
$$;

create or replace function public.is_agent()
returns boolean
language sql stable security definer set search_path = public
as $$
  select public.current_role() = 'agent';
$$;
