-- Migration: Add default specialist fee split to treatment catalog
-- Date: 2026-12-17
-- Description: Allows each catalog treatment to define an optional default
-- specialist fee split (percentage or fixed HNL amount). The Payment modal
-- uses it to pre-fill and lock the split ("Fijo"), falling back to
-- doctors.default_fee_percentage and then manual entry.

ALTER TABLE public.tratamientos
  ADD COLUMN IF NOT EXISTS default_specialist_split_mode TEXT
    CHECK (default_specialist_split_mode IS NULL OR default_specialist_split_mode IN ('percentage', 'fixed_amount')),
  ADD COLUMN IF NOT EXISTS default_specialist_split_value NUMERIC(12,2)
    CHECK (default_specialist_split_value IS NULL OR default_specialist_split_value >= 0);

COMMENT ON COLUMN public.tratamientos.default_specialist_split_mode IS
  'Optional default split mode for visiting specialists (percentage or fixed_amount). NULL = no treatment-level default.';
COMMENT ON COLUMN public.tratamientos.default_specialist_split_value IS
  'Default specialist fee (% 0-100 when percentage, HNL amount when fixed_amount).';
