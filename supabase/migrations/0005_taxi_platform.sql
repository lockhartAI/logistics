-- Converts the delivery/freight data model into a taxi-booking model for
-- Harbour City Cabs. Additive and idempotent: adds only columns that are
-- missing and widens two CHECK constraints — no table is dropped, and
-- auth.users / public.profiles are completely untouched.
--
-- The old freight status/type vocabularies ('in-transit', 'rigid-truck', ...)
-- cannot coexist with the new taxi CHECK constraints, so this migration
-- clears the operational tables (deliveries, delivery_status_history,
-- vehicles, drivers, depots) before widening them — this is the explicit
-- "replace the current delivery records with realistic taxi bookings" step
-- requested, not incidental data loss. Run scripts/seed.mjs immediately
-- after this migration to repopulate with taxi data.
--
-- Guarded so this only fires once: scripts/migrate.mjs re-runs every file
-- in this directory on every invocation (there's no "already applied"
-- tracking table), so an unconditional truncate here would silently wipe
-- live taxi bookings/drivers on every future migration run — including
-- ones adding unrelated tables. Only truncate while the table still holds
-- rows in the old freight-status vocabulary; once it's been converted (or
-- is empty), later runs are no-ops and leave real data alone.
do $$
begin
  if exists (
    select 1 from public.deliveries
    where status not in ('incoming', 'searching', 'assigned', 'en-route', 'collected', 'completed', 'cancelled')
  ) then
    truncate table
      public.delivery_status_history,
      public.deliveries,
      public.vehicles,
      public.drivers,
      public.depots
    restart identity cascade;
  end if;
end $$;

-- ─────────────────────────────────────────────────────────────────────────
-- deliveries → taxi bookings
-- ─────────────────────────────────────────────────────────────────────────
alter table public.deliveries add column if not exists pickup_address text;
alter table public.deliveries add column if not exists pickup_suburb text;
alter table public.deliveries add column if not exists pickup_lat double precision;
alter table public.deliveries add column if not exists pickup_lng double precision;
alter table public.deliveries add column if not exists caller_phone text;
alter table public.deliveries add column if not exists passenger_count integer;
alter table public.deliveries add column if not exists special_instructions text;
alter table public.deliveries add column if not exists distance_to_pickup_km numeric(6, 1);
alter table public.deliveries add column if not exists requested_pickup_at timestamptz;

alter table public.deliveries add column if not exists source text not null default 'operator'
  check (source in ('phone', 'operator', 'online'));

-- Taxi booking lifecycle replaces the freight status vocabulary.
alter table public.deliveries drop constraint if exists deliveries_status_check;
alter table public.deliveries add constraint deliveries_status_check
  check (status in ('incoming', 'searching', 'assigned', 'en-route', 'collected', 'completed', 'cancelled'));

alter table public.deliveries alter column status set default 'incoming';

alter table public.delivery_status_history drop constraint if exists delivery_status_history_status_check;
alter table public.delivery_status_history add constraint delivery_status_history_status_check
  check (status in ('incoming', 'searching', 'assigned', 'en-route', 'collected', 'completed', 'cancelled'));

create index if not exists deliveries_pickup_idx on public.deliveries(pickup_lat, pickup_lng);

-- ─────────────────────────────────────────────────────────────────────────
-- drivers → taxi drivers
-- ─────────────────────────────────────────────────────────────────────────
alter table public.drivers add column if not exists heading numeric(5, 1);

-- ─────────────────────────────────────────────────────────────────────────
-- vehicles → taxis
-- ─────────────────────────────────────────────────────────────────────────
alter table public.vehicles add column if not exists passenger_capacity integer;
alter table public.vehicles add column if not exists wheelchair_accessible boolean not null default false;

-- Taxi body styles replace the freight vehicle-type vocabulary.
alter table public.vehicles drop constraint if exists vehicles_type_check;
alter table public.vehicles add constraint vehicles_type_check
  check (type in ('sedan', 'suv', 'wagon', 'maxi-van', 'wheelchair-accessible'));
