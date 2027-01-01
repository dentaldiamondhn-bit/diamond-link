-- 20270101010000: Add location_id to contacts for per-clinic contact scoping
--
-- Adds a nullable location_id FK to clinic_locations on the contacts master
-- table, backfilled to Clinica Dental Diamond for historical rows. Existing
-- user_id-based scoping (RLS + route-layer authorization) is unchanged: the
-- column is purely additive and optional. Idempotent and safe to re-run.

ALTER TABLE public.contacts
  ADD COLUMN IF NOT EXISTS location_id uuid REFERENCES public.clinic_locations(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_contacts_location_id ON public.contacts(location_id);

COMMENT ON COLUMN public.contacts.location_id IS
  'Clinic location this contact belongs to. NULL = not assigned to a specific clinic. Existing user_id scoping is unaffected.';

-- Backfill legacy contacts to Clinica Dental Diamond (historical single-clinic era).
UPDATE public.contacts
SET location_id = (
  SELECT id FROM public.clinic_locations WHERE name = 'Clinica Dental Diamond' LIMIT 1
)
WHERE location_id IS NULL;
