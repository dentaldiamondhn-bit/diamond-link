-- Migration: Gift certificate lifecycle controls (courtesy extension + cancellation)
-- Date: 2026-12-20
-- Description: Service-only RPCs that are the only writers for the
-- certificate lifecycle columns. Both lock the target row FOR UPDATE.
-- Cancellation never deletes or refunds payments/credits automatically.

-- 1. Courtesy extension: one per certificate, 30 days after the later of
--    expiry and now; reactivates effectively expired cards.
CREATE OR REPLACE FUNCTION public.extend_gift_certificate(
    p_certificate_id uuid,
    p_actor_id text,
    p_now timestamptz DEFAULT NULL
)
RETURNS public.gift_certificates
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_actor_id text;
    v_now timestamptz;
    v_certificate public.gift_certificates%ROWTYPE;
BEGIN
    IF p_actor_id IS NULL OR btrim(p_actor_id) = '' THEN
        RAISE EXCEPTION 'invalid_actor: actor id is required';
    END IF;
    v_actor_id := btrim(p_actor_id);

    v_now := COALESCE(p_now, now());

    SELECT * INTO v_certificate FROM public.gift_certificates WHERE id = p_certificate_id FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'gift_certificate_not_found';
    END IF;
    IF v_certificate.status IN ('redeemed', 'cancelled') THEN
        RAISE EXCEPTION 'gift_certificate_not_active';
    END IF;
    IF v_certificate.extended_at IS NOT NULL THEN
        RAISE EXCEPTION 'gift_certificate_extension_used';
    END IF;

    UPDATE public.gift_certificates
    SET status = 'active',
        expires_at = GREATEST(expires_at, v_now) + interval '30 days',
        extended_at = v_now,
        extended_by = v_actor_id
    WHERE id = v_certificate.id
    RETURNING * INTO v_certificate;

    RETURN v_certificate;
END;
$$;

-- 2. Cancellation: active or expired cards only; reason is required and
--    non-blank. The issuance payment (Pago Adelanto) and any related credits
--    or fee splits are removed by migration 20261220030000.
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

    UPDATE public.gift_certificates
    SET status = 'cancelled',
        cancelled_at = v_now,
        cancelled_by = v_actor_id,
        cancellation_reason = v_reason
    WHERE id = v_certificate.id
    RETURNING * INTO v_certificate;

    RETURN v_certificate;
END;
$$;

-- 3. Function privileges: service role only
REVOKE ALL ON FUNCTION public.extend_gift_certificate(uuid, text, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.cancel_gift_certificate(uuid, text, text, timestamptz) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.extend_gift_certificate(uuid, text, timestamptz) TO service_role;
GRANT EXECUTE ON FUNCTION public.cancel_gift_certificate(uuid, text, text, timestamptz) TO service_role;

COMMENT ON FUNCTION public.extend_gift_certificate(uuid, text, timestamptz) IS 'Applies the single courtesy 30-day extension to a gift certificate. Service role only.';
COMMENT ON FUNCTION public.cancel_gift_certificate(uuid, text, text, timestamptz) IS 'Cancels an active or expired gift certificate with a required reason. Service role only.';
