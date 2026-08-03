-- Adds a role column to the existing public.profiles table.
-- Safe to run multiple times: only adds what's missing, never drops
-- or recreates anything, and preserves all existing rows.

-- 1. Add the column (existing rows get backfilled to 'operator' automatically).
alter table public.profiles
  add column if not exists role text not null default 'operator';

-- 2. Constrain it to known values, without erroring if already present.
-- Guarded on the column still being `text`: 0008_rbac.sql later converts
-- it to the `app_role` enum ('agent'/'driver'), and since scripts/migrate.mjs
-- replays every file from scratch on each run (no "already applied"
-- tracking table), this block must stay a no-op once that conversion has
-- happened, or re-running the full sequence would try to check an enum
-- column against text values ('operator', ...) that aren't valid labels.
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'profiles'
      and column_name = 'role' and data_type = 'text'
  ) and not exists (
    select 1 from pg_constraint
    where conname = 'profiles_role_check'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_role_check
      check (role in ('operator', 'dispatcher', 'admin'));
  end if;
end $$;

-- 3. New-user trigger: always assign 'operator' explicitly. Client-supplied
-- signup metadata is intentionally never trusted for role assignment.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, role)
  values (new.id, new.email, new.raw_user_meta_data ->> 'full_name', 'operator')
  on conflict (id) do nothing;
  return new;
end;
$$;

-- 4. RLS: keep existing read/update-own-profile access, but stop a user
-- from changing their own role through a normal profile update — the
-- new row's role must match whatever is already stored. Direct SQL run
-- as the postgres role (e.g. from the SQL Editor) bypasses RLS as usual,
-- so admin role changes are still possible there.
drop policy if exists "read own profile" on public.profiles;
create policy "read own profile" on public.profiles
  for select using (auth.uid() = id);

drop policy if exists "update own profile" on public.profiles;
create policy "update own profile" on public.profiles
  for update using (auth.uid() = id)
  with check (
    auth.uid() = id
    and role = (select p.role from public.profiles p where p.id = auth.uid())
  );
