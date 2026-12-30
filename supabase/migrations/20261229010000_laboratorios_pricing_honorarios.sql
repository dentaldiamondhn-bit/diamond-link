-- Migration: Add pricing and honorarios columns to laboratorios table
-- Date: 2026-12-29
-- Description:
-- Adds specialist fee split columns to laboratorios matching the tratamientos
-- table schema so payment calculations stay consistent across both catalogs.
-- Safe to re-run: uses ADD COLUMN IF NOT EXISTS.

ALTER TABLE public.laboratorios
  ADD COLUMN IF NOT EXISTS default_specialist_split_mode TEXT
    CHECK (default_specialist_split_mode IS NULL OR default_specialist_split_mode IN ('percentage', 'fixed_amount')),
  ADD COLUMN IF NOT EXISTS default_specialist_split_value NUMERIC(12,2)
    CHECK (default_specialist_split_value IS NULL OR default_specialist_split_value >= 0);

COMMENT ON COLUMN public.laboratorios.default_specialist_split_mode IS
  'Optional default split mode for visiting specialists (percentage or fixed_amount). NULL = no treatment-level default.';
COMMENT ON COLUMN public.laboratorios.default_specialist_split_value IS
  'Default specialist fee (% 0-100 when percentage, HNL amount when fixed_amount).';

-- Optional backfill: copy honorarios from original tratamientos rows via tratamiento_origen_id
-- Only for laboratorios rows that were migrated from tratamientos and still have NULL honorarios.
UPDATE public.laboratorios l
SET default_specialist_split_mode = t.default_specialist_split_mode,
    default_specialist_split_value = t.default_specialist_split_value
FROM public.tratamientos t
WHERE l.tratamiento_origen_id = t.id
  AND l.default_specialist_split_mode IS NULL
  AND t.default_specialist_split_mode IS NOT NULL;
