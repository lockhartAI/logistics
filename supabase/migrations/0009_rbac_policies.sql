-- Phase 3.5: role- and ownership-aware RLS policies, replacing the
-- "public read everything" / "any authenticated user can write anything"
-- policies from 0001/0002. This is the actual enforcement layer — API
-- route checks are defense in depth, not a substitute for this file.
--
-- Every previous "select using (true)" policy applied to BOTH anon and
-- authenticated (no `to` clause was given), so unauthenticated requests
-- using only the publishable key could currently read the entire
-- deliveries/drivers table. That's closed here: anon gets nothing on any
-- operational table from this point on.

-- ─────────────────────────────────────────────────────────────────────────
-- Column-restriction triggers — RLS alone is row-level only, so a driver's
-- own session could otherwise still overwrite fields like name, rating or
-- another delivery's every column via a direct REST/RPC call that never
-- goes through the app's own API validation. These triggers make that
-- impossible at the database level, regardless of which client is used.
-- No-ops for agents and for the service-role/raw-DATABASE_URL connection
-- (auth.uid() is null there, so current_role() is null, not 'driver').
-- ─────────────────────────────────────────────────────────────────────────
create or replace function public.enforce_driver_self_update()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if public.current_role() = 'driver' then
    new.name := old.name;
    new.initials := old.initials;
    new.phone := old.phone;
    new.rating := old.rating;
    new.depot_id := old.depot_id;
    new.capacity_used_pct := old.capacity_used_pct;
    new.auth_user_id := old.auth_user_id;
    new.created_at := old.created_at;
  end if;
  return new;
end;
$$;

drop trigger if exists enforce_driver_self_update on public.drivers;
create trigger enforce_driver_self_update
  before update on public.drivers
  for each row execute function public.enforce_driver_self_update();

create or replace function public.enforce_driver_delivery_update()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if public.current_role() = 'driver' then
    new.reference := old.reference;
    new.priority := old.priority;
    new.depot_id := old.depot_id;
    new.driver_id := old.driver_id;
    new.vehicle_id := old.vehicle_id;
    new.customer := old.customer;
    new.destination_address := old.destination_address;
    new.suburb := old.suburb;
    new.state := old.state;
    new.lat := old.lat;
    new.lng := old.lng;
    new.distance_km := old.distance_km;
    new.eta_minutes := old.eta_minutes;
    new.scheduled_window := old.scheduled_window;
    new.weight_kg := old.weight_kg;
    new.items := old.items;
    new.delay_reason := old.delay_reason;
    new.pickup_address := old.pickup_address;
    new.pickup_suburb := old.pickup_suburb;
    new.pickup_lat := old.pickup_lat;
    new.pickup_lng := old.pickup_lng;
    new.caller_phone := old.caller_phone;
    new.passenger_count := old.passenger_count;
    new.special_instructions := old.special_instructions;
    new.distance_to_pickup_km := old.distance_to_pickup_km;
    new.requested_pickup_at := old.requested_pickup_at;
    new.source := old.source;
    new.inbound_call_sid := old.inbound_call_sid;
    new.created_at := old.created_at;
  end if;
  return new;
end;
$$;

drop trigger if exists enforce_driver_delivery_update on public.deliveries;
create trigger enforce_driver_delivery_update
  before update on public.deliveries
  for each row execute function public.enforce_driver_delivery_update();

-- ─────────────────────────────────────────────────────────────────────────
-- profiles
-- ─────────────────────────────────────────────────────────────────────────
drop policy if exists "read own profile" on public.profiles;
drop policy if exists "profiles select" on public.profiles;
create policy "profiles select" on public.profiles
  for select to authenticated
  using (public.is_agent() or id = auth.uid());

-- "update own profile" (own row, role immutable) already correct from
-- 0003_profiles_role.sql — left as-is.

-- ─────────────────────────────────────────────────────────────────────────
-- depots — low sensitivity, just base-station locations; tightened from
-- fully public to "any signed-in user" for consistency with every other
-- table (no anon access anywhere).
-- ─────────────────────────────────────────────────────────────────────────
drop policy if exists "public read depots" on public.depots;
drop policy if exists "depots select" on public.depots;
create policy "depots select" on public.depots
  for select to authenticated using (true);

-- ─────────────────────────────────────────────────────────────────────────
-- drivers
-- ─────────────────────────────────────────────────────────────────────────
drop policy if exists "public read drivers" on public.drivers;
drop policy if exists "drivers select" on public.drivers;
create policy "drivers select" on public.drivers
  for select to authenticated
  using (public.is_agent() or auth_user_id = auth.uid());

drop policy if exists "authenticated insert drivers" on public.drivers;
drop policy if exists "drivers insert" on public.drivers;
create policy "drivers insert" on public.drivers
  for insert to authenticated with check (public.is_agent());

drop policy if exists "authenticated update drivers" on public.drivers;
drop policy if exists "drivers update" on public.drivers;
create policy "drivers update" on public.drivers
  for update to authenticated
  using (public.is_agent() or auth_user_id = auth.uid())
  with check (public.is_agent() or auth_user_id = auth.uid());

-- ─────────────────────────────────────────────────────────────────────────
-- vehicles
-- ─────────────────────────────────────────────────────────────────────────
drop policy if exists "public read vehicles" on public.vehicles;
drop policy if exists "vehicles select" on public.vehicles;
create policy "vehicles select" on public.vehicles
  for select to authenticated
  using (public.is_agent() or driver_id = public.current_driver_id());

drop policy if exists "authenticated insert vehicles" on public.vehicles;
drop policy if exists "vehicles insert" on public.vehicles;
create policy "vehicles insert" on public.vehicles
  for insert to authenticated with check (public.is_agent());

drop policy if exists "authenticated update vehicles" on public.vehicles;
drop policy if exists "vehicles update" on public.vehicles;
create policy "vehicles update" on public.vehicles
  for update to authenticated using (public.is_agent()) with check (public.is_agent());

-- ─────────────────────────────────────────────────────────────────────────
-- deliveries (taxi bookings)
-- ─────────────────────────────────────────────────────────────────────────
drop policy if exists "public read deliveries" on public.deliveries;
drop policy if exists "deliveries select" on public.deliveries;
create policy "deliveries select" on public.deliveries
  for select to authenticated
  using (public.is_agent() or driver_id = public.current_driver_id());

drop policy if exists "authenticated insert deliveries" on public.deliveries;
drop policy if exists "deliveries insert" on public.deliveries;
create policy "deliveries insert" on public.deliveries
  for insert to authenticated with check (public.is_agent());

drop policy if exists "authenticated update deliveries" on public.deliveries;
drop policy if exists "deliveries update" on public.deliveries;
create policy "deliveries update" on public.deliveries
  for update to authenticated
  using (public.is_agent() or driver_id = public.current_driver_id())
  with check (public.is_agent() or driver_id = public.current_driver_id());

-- ─────────────────────────────────────────────────────────────────────────
-- delivery_status_history — agent-only read (System Logs); insert allowed
-- for an agent, or a driver inserting a history row for their own booking.
-- ─────────────────────────────────────────────────────────────────────────
drop policy if exists "public read delivery_status_history" on public.delivery_status_history;
drop policy if exists "delivery_status_history select" on public.delivery_status_history;
create policy "delivery_status_history select" on public.delivery_status_history
  for select to authenticated using (public.is_agent());

drop policy if exists "authenticated insert delivery_status_history" on public.delivery_status_history;
drop policy if exists "delivery_status_history insert" on public.delivery_status_history;
create policy "delivery_status_history insert" on public.delivery_status_history
  for insert to authenticated
  with check (
    public.is_agent()
    or exists (
      select 1 from public.deliveries d
      where d.id = delivery_id and d.driver_id = public.current_driver_id()
    )
  );

-- ─────────────────────────────────────────────────────────────────────────
-- system_events — agent-only read (System Logs); insert stays broad (any
-- signed-in actor can log an operational event, matching existing
-- behavior — this table is an append-only audit trail, not sensitive to
-- write from either role).
-- ─────────────────────────────────────────────────────────────────────────
drop policy if exists "public read system_events" on public.system_events;
drop policy if exists "system_events select" on public.system_events;
create policy "system_events select" on public.system_events
  for select to authenticated using (public.is_agent());

-- "authenticated insert system_events" (with check (true)) already correct
-- from 0002_auth_and_write_access.sql — left as-is.

-- ─────────────────────────────────────────────────────────────────────────
-- booking_driver_offers — agent sees every offer; a driver sees only
-- offers made to them.
-- ─────────────────────────────────────────────────────────────────────────
drop policy if exists "public read booking_driver_offers" on public.booking_driver_offers;
drop policy if exists "booking_driver_offers select" on public.booking_driver_offers;
create policy "booking_driver_offers select" on public.booking_driver_offers
  for select to authenticated
  using (public.is_agent() or driver_id = public.current_driver_id());
