-- Scope calendar events to a clinic branch and remove the legacy 1|2 cubicle
-- check so each branch validates cubicles against its own `cubicles` JSONB.

ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS location_id uuid REFERENCES public.clinic_locations(id) ON DELETE SET NULL;

ALTER TABLE public.events
  DROP CONSTRAINT IF EXISTS events_cubiculo_check;

CREATE INDEX IF NOT EXISTS idx_events_location_date
  ON public.events (location_id, date);

COMMENT ON COLUMN public.events.location_id IS
  'Clinic branch (clinic_locations.id) this event belongs to';

-- Manual backfill (run after applying the migration): all 372 existing events
-- were created before HP Dental existed, so they belong to Clinica Dental Diamond.
-- UPDATE public.events
--   SET location_id = '0aa07b5a-b13e-4f16-806f-3568b8aad876'
--   WHERE location_id IS NULL;
