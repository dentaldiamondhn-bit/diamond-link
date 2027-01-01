-- 20270102040000: Add doctor_id and location_id to patients table
--
-- Adds doctor_id (UUID FK -> public.doctors(id)) and location_id (UUID FK ->
-- public.clinic_locations(id)) to public.patients for per-doctor and
-- per-location patient scoping, matching the patterns used by
-- doctor_fee_splits.doctor_id (UUID -> doctors.id) and
-- tratamientos_completados.location_id (UUID -> clinic_locations(id)).
--
-- doctor_id is populated by backfilling from patients.doctor (text name like
-- "Dra. Sully Calix") matched against public.doctors.name using the same
-- normalization as normalizeDoctorNameForMatch (strip "Dr."/"Dra." prefix,
-- collapse whitespace, case-insensitive).
--
-- location_id is backfilled to Clinica Dental Diamond for all existing rows,
-- keeping patients.doctor intact for backward compatibility.
--
-- Idempotent and safe to re-run.

-- 1. Add doctor_id column (UUID FK -> doctors.id)
ALTER TABLE public.patients
  ADD COLUMN IF NOT EXISTS doctor_id uuid REFERENCES public.doctors(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_patients_doctor_id ON public.patients(doctor_id);

COMMENT ON COLUMN public.patients.doctor_id IS
  'FK to public.doctors(id) (uuid). Doctor who owns this patient record. Matches doctor_fee_splits.doctor_id pattern.';

-- 2. Add location_id column (UUID FK -> clinic_locations(id))
ALTER TABLE public.patients
  ADD COLUMN IF NOT EXISTS location_id uuid REFERENCES public.clinic_locations(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_patients_location_id ON public.patients(location_id);

COMMENT ON COLUMN public.patients.location_id IS
  'FK to public.clinic_locations(id) (uuid). Clinic location where this patient is registered. Matches tratamientos_completados.location_id pattern.';

-- 3. Backfill location_id to Clinica Dental Diamond for all existing rows
DO $$
DECLARE
    v_diamond_id uuid;
BEGIN
    SELECT id INTO v_diamond_id
    FROM public.clinic_locations
    WHERE name = 'Clinica Dental Diamond'
    LIMIT 1;

    IF v_diamond_id IS NOT NULL THEN
        UPDATE public.patients
        SET location_id = v_diamond_id
        WHERE location_id IS NULL;
    END IF;
END $$;

-- 4. Backfill doctor_id by matching patients.doctor name against doctors.name
--    Normalization: strip "Dra." / "Dr." prefix, collapse whitespace,
--    case-insensitive. Same logic as normalizeDoctorNameForMatch.
DO $$
BEGIN
    UPDATE public.patients p
    SET doctor_id = d.id
    FROM public.doctors d
    WHERE p.doctor_id IS NULL
      AND p.doctor IS NOT NULL
      AND trim(p.doctor) <> ''
      AND trim(p.doctor) <> 'otro'
      AND trim(d.name) <> ''
      AND regexp_replace(
          lower(regexp_replace(trim(p.doctor), '^(dra|dr)\.?\s*', '', 'i')),
          '\s+', ' ', 'g'
        ) = regexp_replace(
          lower(regexp_replace(trim(d.name), '^(dra|dr)\.?\s*', '', 'i')),
          '\s+', ' ', 'g'
        );
END $$;
