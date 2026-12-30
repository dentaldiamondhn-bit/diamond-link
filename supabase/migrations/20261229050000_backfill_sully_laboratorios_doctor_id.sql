-- Migration: Backfill doctor_id for laboratorios to Dra. Sully Calix
-- Date: 2026-12-29
-- Description: Sets doctor_id on existing laboratorios rows to Dra. Sully Calix's
-- Clerk user id, so she owns those laboratory works under the new per-doctor gating.
-- Admin and tech_support retain full access to any laboratory work. Only rows with
-- doctor_id IS NULL are touched, making this migration idempotent and safe to re-run.
--
-- doctors.user_id stores the Clerk user id (sub claim), which is the value to
-- store on laboratorios.doctor_id. users.id is NOT the Clerk sub claim, so we
-- resolve Sully's id from the doctors registry, not the users table.

DO $$
DECLARE
    v_sully_clerk_id TEXT;
BEGIN
    -- Resolve Dra. Sully Calix's Clerk user id from the doctors registry.
    SELECT d.user_id INTO v_sully_clerk_id
    FROM public.doctors d
    WHERE d.name ILIKE '%sully calix%'
      AND d.user_id IS NOT NULL
    LIMIT 1;

    IF v_sully_clerk_id IS NOT NULL THEN
        UPDATE public.laboratorios
        SET doctor_id = v_sully_clerk_id
        WHERE doctor_id IS NULL;
    END IF;
END $$;
