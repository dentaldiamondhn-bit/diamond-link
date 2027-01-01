-- 20270101030000: Backfill paciente_id on payments from linked tratamientos_completados
--
-- Purpose: payments.paciente_id (UUID FK -> patients(paciente_id)) already exists
-- (added by database/migrations/add_advance_payments.sql) but is only populated
-- for standalone "Pago Adelantado" payments via addAdvancePayment. Treatment-linked
-- payments created via PaymentService.addPayment do not carry paciente_id directly;
-- they rely on a join through tratamiento_completado_id.
--
-- This migration backfills paciente_id for every existing treatment-linked payment
-- that still has paciente_id NULL, copying it from the parent
-- tratamientos_completados.paciente_id. Idempotent and safe to re-run: rows that
-- already have paciente_id set are skipped. Does not touch tratamiento_completado_id
-- or location_id.

UPDATE public.payments p
SET paciente_id = tc.paciente_id
FROM public.tratamientos_completados tc
WHERE p.tratamiento_completado_id = tc.id
  AND p.paciente_id IS NULL
  AND tc.paciente_id IS NOT NULL;

-- Verify: no treatment-linked payment should be missing paciente_id after this.
-- Standalone (tratamiento_completado_id IS NULL) payments are intentionally left
-- NULL unless they were created as advance payments with paciente_id set.
