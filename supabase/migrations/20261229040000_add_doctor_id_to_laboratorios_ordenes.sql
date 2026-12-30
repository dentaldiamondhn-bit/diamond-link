-- Migration: Add doctor_id to laboratorios_ordenes for per-doctor order gating
-- Date: 2026-12-29
-- Description: Adds a nullable doctor_id column to the laboratorios_ordenes table
-- so lab work orders can be scoped to a specific doctor. Admin and tech_support
-- retain full access to any order. NULL doctor_id means the order is visible
-- to all doctors (legacy/global behavior).

ALTER TABLE public.laboratorios_ordenes
  ADD COLUMN IF NOT EXISTS doctor_id TEXT;

COMMENT ON COLUMN public.laboratorios_ordenes.doctor_id IS
  'Clerk user id (sub claim) of the doctor who owns this laboratory order. NULL = visible to all doctors. Admin and tech_support see all orders regardless.';

CREATE INDEX IF NOT EXISTS idx_laboratorios_ordenes_doctor_id ON public.laboratorios_ordenes(doctor_id);
