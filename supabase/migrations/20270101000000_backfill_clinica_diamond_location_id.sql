-- 20270101000000: Backfill historical rows to Clinica Dental Diamond location_id
--
-- Explicitly assigns Clinica Dental Diamond (by name, not by created_at ASC) to
-- every legacy row that still has no location. Idempotent and safe to re-run:
-- once location_id is set, the WHERE NULL clause skips it on subsequent runs.
-- If the clinic named 'Clinica Dental Diamond' does not yet exist, the subquery
-- returns NULL and the UPDATE is a no-op (no rows are corrupted).

-- 1. tratamientos_completados.location_id
UPDATE public.tratamientos_completados
SET location_id = (
  SELECT id FROM public.clinic_locations WHERE name = 'Clinica Dental Diamond' LIMIT 1
)
WHERE location_id IS NULL;

-- 2. payments.location_id
UPDATE public.payments
SET location_id = (
  SELECT id FROM public.clinic_locations WHERE name = 'Clinica Dental Diamond' LIMIT 1
)
WHERE location_id IS NULL;

-- 3. events.location_id
UPDATE public.events
SET location_id = (
  SELECT id FROM public.clinic_locations WHERE name = 'Clinica Dental Diamond' LIMIT 1
)
WHERE location_id IS NULL;

-- 4. presupuestos.clinic_location_id
UPDATE public.presupuestos
SET clinic_location_id = (
  SELECT id FROM public.clinic_locations WHERE name = 'Clinica Dental Diamond' LIMIT 1
)
WHERE clinic_location_id IS NULL;

-- 5. gift_certificates.clinic_location_id
UPDATE public.gift_certificates
SET clinic_location_id = (
  SELECT id FROM public.clinic_locations WHERE name = 'Clinica Dental Diamond' LIMIT 1
)
WHERE clinic_location_id IS NULL;

-- Note: there is no standalone public.documentos table with clinic_location_id;
-- 'documentos' in this codebase is a string[] field on patients, not a locationed
-- table. If a documentos table is added later, extend this migration.
