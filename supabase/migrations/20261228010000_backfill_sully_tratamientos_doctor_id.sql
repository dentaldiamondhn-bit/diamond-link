-- Migration: Backfill doctor_id for Dra. Sully Calix's Odontología General treatments
-- Date: 2026-12-28
-- Description: Sets doctor_id on existing tratamientos of especialidad
-- 'Odontología General' to Dra. Sully Calix's Clerk user id, so she owns those
-- treatments under the new per-doctor gating. Admin and tech_support retain
-- full access to any treatment. Only rows with doctor_id IS NULL are touched,
-- making this migration idempotent and safe to re-run.
--
-- doctors.user_id stores the Clerk user id (sub claim), which is the value to
-- store on tratamientos.doctor_id. users.id is NOT the Clerk sub claim, so we
-- resolve Sully's id from the doctors registry, not the users table.

DO $$
DECLARE
    v_sully_clerk_id TEXT;
BEGIN
    -- Resolve Dra. Sully Calix's Clerk user id from the doctors registry.
    -- doctors.user_id is the Clerk sub claim (text like 'user_...').
    SELECT d.user_id INTO v_sully_clerk_id
    FROM public.doctors d
    WHERE d.name ILIKE '%sully calix%'
      AND d.user_id IS NOT NULL
    LIMIT 1;

    IF v_sully_clerk_id IS NOT NULL THEN
        UPDATE public.tratamientos
        SET doctor_id = v_sully_clerk_id
        WHERE especialidad ILIKE 'odontología general'
          AND doctor_id IS NULL;
    END IF;
END $$;
