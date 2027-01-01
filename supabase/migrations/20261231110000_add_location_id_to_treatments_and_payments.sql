-- 20261231110000: Add location_id to tratamientos_completados and payments
--
-- Supports per-clinic/branch separation in /reports. Both tables get a nullable
-- location_id FK to clinic_locations(id). Existing rows are backfilled:
--   * tratamientos_completados.location_id -> oldest clinic location
--   * payments.location_id -> their treatment's location_id, or oldest clinic
--     for walk-in/advance payments (tratamiento_completado_id IS NULL) so no
--     historical payment is orphaned or dropped in the Financiero tab.
-- Idempotent and safe to re-run.

-- 1. tratamientos_completados
ALTER TABLE public.tratamientos_completados
  ADD COLUMN IF NOT EXISTS location_id uuid REFERENCES public.clinic_locations(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_tratamientos_completados_location_id
  ON public.tratamientos_completados(location_id);

COMMENT ON COLUMN public.tratamientos_completados.location_id IS
  'Clinic location that owned this completed treatment at completion time. Saved records keep this identity even when the active location changes.';

-- 2. payments
ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS location_id uuid REFERENCES public.clinic_locations(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_payments_location_id
  ON public.payments(location_id);

COMMENT ON COLUMN public.payments.location_id IS
  'Clinic location that issued this payment. Saved payments keep this identity even when the active location changes.';

-- 3. Backfill tratamientos_completados to the oldest clinic location (historical single-clinic era)
UPDATE public.tratamientos_completados
SET location_id = (
  SELECT id FROM public.clinic_locations ORDER BY created_at ASC LIMIT 1
)
WHERE location_id IS NULL;

-- 4. Backfill payments: link to their treatment's location_id, or fall back to
--    the oldest clinic location for unlinked/walk-in payments.
UPDATE public.payments
SET location_id = (
  SELECT tc.location_id
  FROM public.tratamientos_completados tc
  WHERE tc.id = payments.tratamiento_completado_id
)
WHERE tratamiento_completado_id IS NOT NULL
  AND location_id IS NULL;

UPDATE public.payments
SET location_id = (
  SELECT id FROM public.clinic_locations ORDER BY created_at ASC LIMIT 1
)
WHERE location_id IS NULL;
