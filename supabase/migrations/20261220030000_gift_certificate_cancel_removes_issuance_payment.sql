-- Migration: Gift certificate cancellation removes the issuance payment (Pago Adelanto)
-- Date: 2026-12-20
-- Description: When a gift certificate is cancelled, the Pago Adelanto payment
-- created at issuance time must also be removed so it no longer appears in the
-- Financiero reports. The issuance_payment_id column is made nullable so the
-- certificate can drop its reference to the payment before the payment row is
-- deleted (the payments FK uses ON DELETE RESTRICT).

-- 1. Allow issuance_payment_id to be NULL so the certificate can clear its
--    reference to the payment before the payment is deleted.
ALTER TABLE public.gift_certificates
    ALTER COLUMN issuance_payment_id DROP NOT NULL;

-- 2. Replace cancel_gift_certificate so it also removes the issuance payment
--    and cleans up any related patient credits / fee splits.
CREATE OR REPLACE FUNCTION public.cancel_gift_certificate(
    p_certificate_id uuid,
    p_actor_id text,
    p_reason text,
    p_now timestamptz DEFAULT NULL
)
RETURNS public.gift_certificates
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_actor_id text;
    v_reason text;
    v_now timestamptz;
    v_certificate public.gift_certificates%ROWTYPE;
    v_issuance_payment_id uuid;
BEGIN
    IF p_actor_id IS NULL OR btrim(p_actor_id) = '' THEN
        RAISE EXCEPTION 'invalid_actor: actor id is required';
    END IF;
    v_actor_id := btrim(p_actor_id);

    IF p_reason IS NULL OR char_length(btrim(p_reason)) < 3 OR char_length(btrim(p_reason)) > 240 THEN
        RAISE EXCEPTION 'invalid_reason: cancellation reason must be 3-240 characters';
    END IF;
    v_reason := btrim(p_reason);

    v_now := COALESCE(p_now, now());

    SELECT * INTO v_certificate FROM public.gift_certificates WHERE id = p_certificate_id FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'gift_certificate_not_found';
    END IF;
    IF v_certificate.status IN ('redeemed', 'cancelled') THEN
        RAISE EXCEPTION 'gift_certificate_not_active';
    END IF;

    -- Capture the issuance payment id before clearing the reference. The
    -- payments FK uses ON DELETE RESTRICT, so null out the certificate's
    -- issuance_payment_id first, then clean up related credits/fee splits and
    -- finally delete the payment row itself.
    v_issuance_payment_id := v_certificate.issuance_payment_id;

    UPDATE public.gift_certificates
    SET status = 'cancelled',
        cancelled_at = v_now,
        cancelled_by = v_actor_id,
        cancellation_reason = v_reason,
        issuance_payment_id = NULL
    WHERE id = v_certificate.id
    RETURNING * INTO v_certificate;

    -- Remove the Pago Adelanto (issuance payment) created when the certificate
    -- was issued, along with any related credits or fee splits, so it no longer
    -- appears in the Financiero reports.
    IF v_issuance_payment_id IS NOT NULL THEN
        UPDATE public.patient_credits
        SET estado = 'disponible',
            usado_en_pago_id = NULL,
            actualizado_en = v_now
        WHERE usado_en_pago_id = v_issuance_payment_id
          AND estado = 'usado';

        DELETE FROM public.patient_credits
        WHERE origen_pago_id = v_issuance_payment_id;

        DELETE FROM public.doctor_fee_splits
        WHERE payment_id = v_issuance_payment_id;

        DELETE FROM public.payments
        WHERE id = v_issuance_payment_id;
    END IF;

    RETURN v_certificate;
END;
$$;

-- 3. Function privileges: service role only
REVOKE ALL ON FUNCTION public.cancel_gift_certificate(uuid, text, text, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_gift_certificate(uuid, text, text, timestamptz) TO service_role;

COMMENT ON FUNCTION public.cancel_gift_certificate(uuid, text, text, timestamptz) IS 'Cancels an active or expired gift certificate with a required reason. Removes the issuance payment (Pago Adelanto) and related credits/fee splits. Service role only.';
