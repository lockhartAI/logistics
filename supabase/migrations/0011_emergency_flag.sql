-- Adds a per-driver emergency/SOS flag for the fleet-tracking UI upgrade.
-- Additive and idempotent — only extends public.drivers, never drops or
-- truncates operational data. A driver's existing status (available/
-- on-job/on-break/offline) is untouched; emergency is a separate overlay
-- flag so a driver can raise SOS mid-trip without losing their real status.
alter table public.drivers
  add column if not exists emergency boolean not null default false;

alter table public.drivers
  add column if not exists emergency_at timestamptz;
