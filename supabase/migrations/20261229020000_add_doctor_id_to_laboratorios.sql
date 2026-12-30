-- Migration: Add doctor_id to laboratorios for per-doctor treatment gating
-- Date: 2026-12-29
-- Description: Adds a nullable doctor_id column to the laboratorios table so
-- prosthetic/lab works can be scoped to a specific doctor. Admin and tech_support
-- retain full access to any laboratory work. NULL doctor_id means the work is
-- visible to all doctors (legacy/global behavior).
--
-- doctor_id stores the Clerk user id (sub claim) of the owning doctor. It is a
-- plain TEXT column (no foreign key) because users.id is not the Clerk sub --
-- Clerk ids live in users.clerk_id and doctors.user_id. The app references
-- Clerk ids directly as text (e.g. auth.jwt() ->> 'sub'), consistent with the
-- tratamientos table.

ALTER TABLE public.laboratorios
  ADD COLUMN IF NOT EXISTS doctor_id TEXT;

COMMENT ON COLUMN public.laboratorios.doctor_id IS
  'Clerk user id (sub claim) of the doctor who owns this laboratory work. NULL = visible to all doctors. Admin and tech_support see all laboratory work regardless.';

CREATE INDEX IF NOT EXISTS idx_laboratorios_doctor_id ON public.laboratorios(doctor_id);
