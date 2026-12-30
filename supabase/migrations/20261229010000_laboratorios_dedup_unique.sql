-- Migration: Deduplicate laboratorios table and add unique constraint on codigo
-- Date: 2026-12-29
-- Description:
-- 1. Removes duplicate rows from laboratorios table (keeps most recent per codigo,
--    using updated_at as tiebreaker, then id)
-- 2. Adds unique constraint on codigo to prevent future duplicates
-- 3. Fixes the ON CONFLICT DO NOTHING issue from the initial migration which
--    had no unique constraint to conflict against

-- Step 1: Deduplicate existing rows - keep the most recent per codigo
-- Uses updated_at as primary tiebreaker, id as secondary tiebreaker
DELETE FROM public.laboratorios l1
USING public.laboratorios l2
WHERE l1.codigo IS NOT NULL
  AND l2.codigo IS NOT NULL
  AND l1.codigo = l2.codigo
  AND (
    l1.updated_at < l2.updated_at
    OR (l1.updated_at = l2.updated_at AND l1.id > l2.id)
  );

-- Step 2: Add unique constraint on codigo
ALTER TABLE public.laboratorios
  ADD CONSTRAINT laboratorios_codigo_unique UNIQUE (codigo);

-- Step 3: Comment
COMMENT ON CONSTRAINT laboratorios_codigo_unique ON public.laboratorios IS
  'Ensures each laboratorio catalog item has a unique codigo (RO-prefixed code). Duplicates were removed in the same migration (kept most recent by updated_at, then lowest id).';
