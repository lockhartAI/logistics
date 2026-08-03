-- Adds model, fuel/battery level, and operational status to the existing
-- public.vehicles table. Safe to run multiple times: each column is only
-- added if missing, nothing is dropped or recreated, and existing rows
-- (rego, type, capacity_kg, driver_id, etc.) are untouched.

alter table public.vehicles
  add column if not exists model text;

alter table public.vehicles
  add column if not exists fuel_level_pct smallint not null default 100
    check (fuel_level_pct between 0 and 100);

alter table public.vehicles
  add column if not exists status text not null default 'available'
    check (status in ('available', 'active', 'maintenance', 'offline'));

-- vehicles.rego already carries a UNIQUE constraint (vehicles_rego_key) from
-- 0001_init.sql, so duplicate registration plates are already rejected at
-- the database level — nothing to add there.
