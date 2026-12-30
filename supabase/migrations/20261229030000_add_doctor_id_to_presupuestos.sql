-- Migration: Add doctor_id to presupuestos for per-doctor quote gating
-- Date: 2026-12-29
-- Description: Adds a nullable doctor_id column to the presupuestos table so
-- quotes can be scoped to a specific doctor. Admin and tech_support retain
-- full access to any quote. NULL doctor_id means the quote is visible to
-- all doctors (legacy/global behavior).
--
-- doctor_id stores the Clerk user id (sub claim) of the owning doctor. It is a
-- plain TEXT column (no foreign key) because users.id is not the Clerk sub --
-- Clerk ids live in users.clerk_id and doctors.user_id. The app references
-- Clerk ids directly as text (e.g. auth.jwt() ->> 'sub'), consistent with the
-- tratamientos table.

ALTER TABLE public.presupuestos
  ADD COLUMN IF NOT EXISTS doctor_id TEXT;

COMMENT ON COLUMN public.presupuestos.doctor_id IS
  'Clerk user id (sub claim) of the doctor who owns this quote. NULL = visible to all doctors. Admin and tech_support see all quotes regardless.';

CREATE INDEX IF NOT EXISTS idx_presupuestos_doctor_id ON public.presupuestos(doctor_id);
