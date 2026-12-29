-- Migration: Drop incorrect FK on tratamientos.doctor_id
-- Date: 2026-12-28
-- Description: The original column-add migration referenced users(id), but
-- users.id is not the Clerk sub claim (Clerk ids live in users.clerk_id and
-- doctors.user_id). Drop the FK so doctor_id can store Clerk user ids as plain
-- text, consistent with the rest of the app (auth.jwt() ->> 'sub'). Idempotent.

DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'tratamientos_doctor_id_fkey'
          AND conrelid = 'public.tratamientos'::regclass
    ) THEN
        ALTER TABLE public.tratamientos
            DROP CONSTRAINT tratamientos_doctor_id_fkey;
    END IF;
END $$;
