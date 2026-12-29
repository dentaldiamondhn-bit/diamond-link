-- Migration: Add doctor_id to tratamientos for per-doctor treatment gating
-- Date: 2026-12-28
-- Description: Adds a nullable doctor_id column to the tratamientos table so
-- treatments can be scoped to a specific doctor. Admin and tech_support retain
-- full access to any treatment. NULL doctor_id means the treatment is visible
-- to all doctors (legacy/global behavior).
--
-- doctor_id stores the Clerk user id (sub claim) of the owning doctor. It is a
-- plain TEXT column (no foreign key) because users.id is not the Clerk sub --
-- Clerk ids live in users.clerk_id and doctors.user_id. The app references
-- Clerk ids directly as text (e.g. auth.jwt() ->> 'sub'), consistent with this
-- column.

ALTER TABLE public.tratamientos
  ADD COLUMN IF NOT EXISTS doctor_id TEXT;

COMMENT ON COLUMN public.tratamientos.doctor_id IS
  'Clerk user id (sub claim) of the doctor who owns this treatment. NULL = visible to all doctors. Admin and tech_support see all treatments regardless.';

CREATE INDEX IF NOT EXISTS idx_tratamientos_doctor_id ON public.tratamientos(doctor_id);
