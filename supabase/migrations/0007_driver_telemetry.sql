-- Driver PWA telemetry: live GPS speed and freshness timestamps for the
-- location a driver's device last reported. Additive + idempotent — never
-- drops or truncates anything.

alter table public.drivers add column if not exists speed double precision;
alter table public.drivers add column if not exists last_seen_at timestamptz;
alter table public.drivers add column if not exists location_updated_at timestamptz;

create index if not exists drivers_last_seen_at_idx on public.drivers(last_seen_at);
