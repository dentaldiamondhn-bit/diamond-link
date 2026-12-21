-- Migration: Gift certificate purchaser phone
-- Date: 2026-12-20
-- Description: Adds an optional E.164 purchaser phone to gift certificates so
-- the admin can share the certificate directly to the buyer on WhatsApp.
-- Recreates issue_gift_certificate with a trailing p_purchaser_phone parameter
-- and re-applies the service-only privileges (DROP/CREATE resets them).

-- 1. Column + format check
ALTER TABLE public.gift_certificates
    ADD COLUMN IF NOT EXISTS purchaser_phone text;

ALTER TABLE public.gift_certificates
    ADD CONSTRAINT gift_certificates_purchaser_phone_format
    CHECK (purchaser_phone IS NULL OR purchaser_phone ~ '^\+[1-9]\d{6,14}$');

-- 2. Recreate the issuance RPC with the phone parameter.
DROP FUNCTION IF EXISTS public.issue_gift_certificate(text, public.gift_certificate_coverage_type, integer, text, numeric, text, text, text, text, text, timestamptz);

CREATE OR REPLACE FUNCTION public.issue_gift_certificate(
    p_token text,
    p_coverage_type public.gift_certificate_coverage_type,
    p_treatment_id integer,
    p_treatment_name text,
    p_coverage_amount_hnl numeric,
    p_beneficiary_name text,
    p_purchaser_name text,
    p_dedication text,
    p_payment_method text,
    p_actor_id text,
    p_issued_at timestamptz DEFAULT NULL,
    p_purchaser_phone text DEFAULT NULL
)
RETURNS public.gift_certificates
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_actor_id text;
    v_token text;
    v_purchaser_phone text;
    v_issued_at timestamptz;
    v_year integer;
    v_sequence integer;
    v_folio text;
    v_payment_id uuid;
    v_certificate public.gift_certificates%ROWTYPE;
BEGIN
    IF p_actor_id IS NULL OR btrim(p_actor_id) = '' THEN
        RAISE EXCEPTION 'invalid_actor: actor id is required';
    END IF;
    v_actor_id := btrim(p_actor_id);

    IF p_token IS NULL OR p_token !~ '^[A-Za-z0-9_-]{43}$' THEN
        RAISE EXCEPTION 'invalid_token: token must be 43 base64url characters';
    END IF;
    v_token := p_token;

    IF p_coverage_amount_hnl IS NULL OR p_coverage_amount_hnl <= 0 THEN
        RAISE EXCEPTION 'invalid_amount: coverage amount must be positive';
    END IF;
    IF p_coverage_amount_hnl <> round(p_coverage_amount_hnl, 2) THEN
        RAISE EXCEPTION 'invalid_amount: coverage amount must have at most two decimals';
    END IF;

    IF p_payment_method IS NULL OR p_payment_method NOT IN ('efectivo', 'transferencia', 'tarjeta_pos') THEN
        RAISE EXCEPTION 'invalid_payment_method: accepted methods are efectivo, transferencia, tarjeta_pos';
    END IF;

    IF p_coverage_type = 'treatment' THEN
        IF p_treatment_id IS NULL OR p_treatment_name IS NULL OR btrim(p_treatment_name) = '' THEN
            RAISE EXCEPTION 'invalid_coverage: treatment certificates require treatment_id and treatment_name';
        END IF;
    ELSIF p_coverage_type = 'fixed_amount' THEN
        IF p_treatment_id IS NOT NULL OR (p_treatment_name IS NOT NULL AND btrim(p_treatment_name) <> '') THEN
            RAISE EXCEPTION 'invalid_coverage: fixed_amount certificates must not reference a treatment';
        END IF;
    ELSE
        RAISE EXCEPTION 'invalid_coverage: coverage_type is required';
    END IF;

    IF p_beneficiary_name IS NULL OR char_length(btrim(p_beneficiary_name)) < 1 OR char_length(btrim(p_beneficiary_name)) > 120 THEN
        RAISE EXCEPTION 'invalid_beneficiary_name: beneficiary name must be 1-120 characters';
    END IF;
    IF p_purchaser_name IS NULL OR char_length(btrim(p_purchaser_name)) < 1 OR char_length(btrim(p_purchaser_name)) > 120 THEN
        RAISE EXCEPTION 'invalid_purchaser_name: purchaser name must be 1-120 characters';
    END IF;
    IF p_dedication IS NOT NULL AND char_length(btrim(p_dedication)) > 240 THEN
        RAISE EXCEPTION 'invalid_dedication: dedication must be at most 240 characters';
    END IF;

    v_purchaser_phone := NULLIF(btrim(p_purchaser_phone), '');
    IF v_purchaser_phone IS NOT NULL AND v_purchaser_phone !~ '^\+[1-9]\d{6,14}$' THEN
        RAISE EXCEPTION 'invalid_phone: purchaser phone must be a valid E.164 international number';
    END IF;

    v_issued_at := COALESCE(p_issued_at, now());
    v_year := EXTRACT(YEAR FROM v_issued_at AT TIME ZONE 'America/Tegucigalpa')::integer;

    INSERT INTO public.gift_certificate_folio_counters (year, last_value)
    VALUES (v_year, 1)
    ON CONFLICT (year) DO UPDATE
    SET last_value = public.gift_certificate_folio_counters.last_value + 1,
        updated_at = now()
    WHERE public.gift_certificate_folio_counters.last_value < 9999
    RETURNING last_value INTO v_sequence;

    IF v_sequence IS NULL THEN
        RAISE EXCEPTION 'folio_exhausted: no folios remain for year %', v_year;
    END IF;

    v_folio := format('CDD-GIFT-%s-%s', v_year, lpad(v_sequence::text, 4, '0'));

    INSERT INTO public.payments (
        tratamiento_completado_id,
        paciente_id,
        monto_pago,
        moneda,
        fecha_pago,
        metodo_pago,
        notas_pago,
        creado_por,
        creado_en,
        actualizado_en
    ) VALUES (
        NULL,
        NULL,
        p_coverage_amount_hnl,
        'HNL',
        v_issued_at,
        p_payment_method,
        format('Emisión Tarjeta de Regalo %s', v_folio),
        v_actor_id,
        v_issued_at,
        v_issued_at
    ) RETURNING id INTO v_payment_id;

    INSERT INTO public.gift_certificates (
        token,
        folio,
        status,
        coverage_type,
        treatment_id,
        treatment_name,
        coverage_amount_hnl,
        beneficiary_name,
        purchaser_name,
        purchaser_phone,
        dedication,
        payment_method,
        issued_by,
        issuance_payment_id,
        issued_at,
        expires_at,
        created_at,
        updated_at
    ) VALUES (
        v_token,
        v_folio,
        'active',
        p_coverage_type,
        p_treatment_id,
        NULLIF(btrim(p_treatment_name), ''),
        p_coverage_amount_hnl,
        btrim(p_beneficiary_name),
        btrim(p_purchaser_name),
        v_purchaser_phone,
        NULLIF(btrim(p_dedication), ''),
        p_payment_method,
        v_actor_id,
        v_payment_id,
        v_issued_at,
        v_issued_at + interval '90 days',
        v_issued_at,
        v_issued_at
    ) RETURNING * INTO v_certificate;

    RETURN v_certificate;
END;
$$;

-- 3. Function privileges: service role only (re-applied after recreation)
REVOKE ALL ON FUNCTION public.issue_gift_certificate(text, public.gift_certificate_coverage_type, integer, text, numeric, text, text, text, text, text, timestamptz, text) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.issue_gift_certificate(text, public.gift_certificate_coverage_type, integer, text, numeric, text, text, text, text, text, timestamptz, text) TO service_role;

COMMENT ON COLUMN public.gift_certificates.purchaser_phone IS 'Optional E.164 phone of the purchaser, used for direct WhatsApp sharing. Never exposed on the public verification DTO.';
