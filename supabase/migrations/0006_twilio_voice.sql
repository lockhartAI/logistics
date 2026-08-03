-- Twilio Voice taxi-booking IVR: call-session scratch table, driver-offer
-- escalation chain, a reference-number sequence, and Realtime publication
-- so phone bookings appear live in the dashboard. Additive + idempotent —
-- safe to run multiple times, never drops or truncates existing data.

-- ─────────────────────────────────────────────────────────────────────────
-- deliveries — idempotency guard for retried webhooks
-- ─────────────────────────────────────────────────────────────────────────
alter table public.deliveries add column if not exists inbound_call_sid text;

-- Plain (non-partial) unique index: Postgres already treats NULLs as
-- distinct from each other under a standard UNIQUE index, so every
-- existing operator/online booking (inbound_call_sid = null) is unaffected
-- — this only enforces uniqueness among actual call SIDs. A partial index
-- here would reject `ON CONFLICT (inbound_call_sid) DO NOTHING`, since the
-- conflict target must match the index's predicate exactly.
drop index if exists deliveries_inbound_call_sid_key;
create unique index if not exists deliveries_inbound_call_sid_key
  on public.deliveries(inbound_call_sid);

-- ─────────────────────────────────────────────────────────────────────────
-- booking_reference_seq — generates BKG-#### references for phone bookings
-- without colliding with the manually-seeded demo references.
-- ─────────────────────────────────────────────────────────────────────────
create sequence if not exists public.booking_reference_seq start with 5100 increment by 1;

-- ─────────────────────────────────────────────────────────────────────────
-- inbound_call_sessions — scratch state for an in-progress IVR call.
-- Keyed by Twilio CallSid; never exposed to the browser (no RLS policies,
-- so anon/authenticated clients get zero rows — only the server-side
-- Postgres connection, which bypasses RLS, reads or writes this table).
-- ─────────────────────────────────────────────────────────────────────────
create table if not exists public.inbound_call_sessions (
  call_sid text primary key,
  caller_phone text,
  pickup_text text,
  pickup_lat double precision,
  pickup_lng double precision,
  pickup_suburb text,
  destination_text text,
  destination_lat double precision,
  destination_lng double precision,
  destination_suburb text,
  customer_name text,
  passenger_count integer,
  retry_count integer not null default 0,
  delivery_id uuid references public.deliveries(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists set_updated_at on public.inbound_call_sessions;
create trigger set_updated_at before update on public.inbound_call_sessions
  for each row execute function public.set_updated_at();

alter table public.inbound_call_sessions enable row level security;
-- Intentionally no policies: default-deny for anon/authenticated. Caller
-- phone numbers and names live here only transiently during a call.

-- ─────────────────────────────────────────────────────────────────────────
-- booking_driver_offers — audit trail + escalation chain for "call the
-- nearest driver, press 1 to accept / 2 to reject, else try the next one".
-- ─────────────────────────────────────────────────────────────────────────
create table if not exists public.booking_driver_offers (
  id uuid primary key default gen_random_uuid(),
  delivery_id uuid not null references public.deliveries(id) on delete cascade,
  driver_id uuid not null references public.drivers(id) on delete cascade,
  sequence integer not null,
  distance_km numeric(6, 1),
  status text not null default 'calling'
    check (status in ('calling', 'accepted', 'rejected', 'no-answer', 'expired')),
  call_sid text,
  created_at timestamptz not null default now(),
  responded_at timestamptz
);

create index if not exists booking_driver_offers_delivery_id_idx
  on public.booking_driver_offers(delivery_id);
create index if not exists booking_driver_offers_driver_id_idx
  on public.booking_driver_offers(driver_id);
create index if not exists booking_driver_offers_status_idx
  on public.booking_driver_offers(status);

alter table public.booking_driver_offers enable row level security;

drop policy if exists "public read booking_driver_offers" on public.booking_driver_offers;
create policy "public read booking_driver_offers" on public.booking_driver_offers
  for select using (true);

-- No insert/update policies: only the server-side Postgres connection
-- (DATABASE_URL, bypasses RLS) writes these rows, matching how every other
-- write in this schema is either service-side or `authenticated`-gated.

-- ─────────────────────────────────────────────────────────────────────────
-- Realtime — so a phone booking (inserted by the webhook, not a browser
-- session) shows up in the Booking Queue and on the map immediately.
-- ─────────────────────────────────────────────────────────────────────────
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'deliveries'
    ) then
      alter publication supabase_realtime add table public.deliveries;
    end if;

    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'drivers'
    ) then
      alter publication supabase_realtime add table public.drivers;
    end if;

    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'booking_driver_offers'
    ) then
      alter publication supabase_realtime add table public.booking_driver_offers;
    end if;
  end if;
end $$;
