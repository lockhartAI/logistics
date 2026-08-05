-- Adds an avatar_url to profiles for the new Admin/Driver Profile pages'
-- "change profile picture" action. Additive and idempotent — no existing
-- column, row or policy is touched.
alter table public.profiles
  add column if not exists avatar_url text;

-- Anyone signed in may view avatars (they're rendered in shared UI like the
-- admin's "view as driver" list) but the existing "update own profile"
-- policy from 0010/0011 already restricts writes to the owning row, and
-- already permits updating arbitrary non-privileged columns (full_name,
-- company_name, ...) — avatar_url falls under that same umbrella, so no
-- policy change is needed here.
