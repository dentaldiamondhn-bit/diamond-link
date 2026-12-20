-- Migration: Digital Gift Certificates — schema and atomic RPCs
-- Date: 2026-12-20
-- Description: Creates the gift certificate tables (fail-closed RLS), the folio
-- counter, and the service-only SECURITY DEFINER RPCs used for issuance and
-- redemption. No RLS policies are created: access is mediated exclusively by
-- the service role through these functions.

-- 1. Enums
CREATE TYPE public.gift_certificate_status AS ENUM ('active', 'redeemed', 'expired', 'cancelled');
CREATE TYPE public.gift_certificate_coverage_type AS ENUM ('treatment', 'fixed_amount');

-- 2. Folio counter (one row per calendar year, America/Tegucigalpa)
CREATE TABLE public.gift_certificate_folio_counters (
    year integer PRIMARY KEY,
    last_value integer NOT NULL DEFAULT 0 CHECK (last_value BETWEEN 0 AND 9999),
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- 3. Gift certificates
CREATE TABLE public.gift_certificates (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    token text NOT NULL UNIQUE,
    folio text NOT NULL UNIQUE,
    status public.gift_certificate_status NOT NULL DEFAULT 'active',
    coverage_type public.gift_certificate_coverage_type NOT NULL,
    treatment_id integer REFERENCES public.tratamientos(id) ON DELETE RESTRICT,
    treatment_name text,
    coverage_amount_hnl numeric(10,2) NOT NULL CHECK (coverage_amount_hnl > 0),
    beneficiary_name text NOT NULL,
    purchaser_name text NOT NULL,
    dedication text,
    payment_method text NOT NULL,
    issued_by text NOT NULL,
    issued_at timestamptz NOT NULL,
    expires_at timestamptz NOT NULL,
    issuance_payment_id uuid NOT NULL UNIQUE REFERENCES public.payments(id) ON DELETE RESTRICT,
    redeemed_at timestamptz,
    redemption_patient_id uuid REFERENCES public.patients(paciente_id) ON DELETE RESTRICT,
    redemption_patient_name text,
    redemption_treatment_id uuid REFERENCES public.tratamientos_completados(id) ON DELETE RESTRICT,
    redemption_treatment_name text,
    redemption_payment_id uuid UNIQUE REFERENCES public.payments(id) ON DELETE RESTRICT,
    redeemed_by text,
    extended_at timestamptz,
    extended_by text,
    cancelled_at timestamptz,
    cancelled_by text,
    cancellation_reason text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT gift_certificates_token_format CHECK (token ~ '^[A-Za-z0-9_-]{43}$'),
    CONSTRAINT gift_certificates_folio_format CHECK (folio ~ '^CDD-GIFT-[0-9]{4}-[0-9]{4}$' AND folio = upper(folio)),
    CONSTRAINT gift_certificates_coverage_shape CHECK (
        (coverage_type = 'treatment'
            AND treatment_id IS NOT NULL
            AND treatment_name IS NOT NULL
            AND btrim(treatment_name) <> ''
            AND treatment_name = btrim(treatment_name))
        OR (coverage_type = 'fixed_amount'
            AND treatment_id IS NULL
            AND treatment_name IS NULL)
    ),
    CONSTRAINT gift_certificates_beneficiary_name CHECK (
        char_length(beneficiary_name) BETWEEN 1 AND 120
        AND beneficiary_name = btrim(beneficiary_name)
    ),
    CONSTRAINT gift_certificates_purchaser_name CHECK (
        char_length(purchaser_name) BETWEEN 1 AND 120
        AND purchaser_name = btrim(purchaser_name)
    ),
    CONSTRAINT gift_certificates_dedication_length CHECK (dedication IS NULL OR char_length(dedication) <= 240),
    CONSTRAINT gift_certificates_payment_method CHECK (payment_method IN ('efectivo', 'transferencia', 'tarjeta_pos')),
    CONSTRAINT gift_certificates_expiry_order CHECK (expires_at > issued_at),
    CONSTRAINT gift_certificates_redeemed_shape CHECK (
        (status = 'redeemed') = (
            redeemed_at IS NOT NULL
            AND redemption_patient_id IS NOT NULL
            AND redemption_patient_name IS NOT NULL
            AND btrim(redemption_patient_name) <> ''
            AND redemption_treatment_id IS NOT NULL
            AND redemption_treatment_name IS NOT NULL
            AND btrim(redemption_treatment_name) <> ''
            AND redemption_payment_id IS NOT NULL
            AND redeemed_by IS NOT NULL
        )
    ),
    CONSTRAINT gift_certificates_cancelled_shape CHECK (
        (status = 'cancelled') = (
            cancelled_at IS NOT NULL
            AND cancelled_by IS NOT NULL
            AND cancellation_reason IS NOT NULL
            AND btrim(cancellation_reason) <> ''
        )
    )
);

CREATE INDEX idx_gift_certificates_status_expires_at ON public.gift_certificates(status, expires_at);
CREATE INDEX idx_gift_certificates_issued_at_desc ON public.gift_certificates(issued_at DESC);

-- 4. Fail-closed row level security (no policies: service role only)
ALTER TABLE public.gift_certificates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gift_certificate_folio_counters ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.gift_certificates FROM PUBLIC;
REVOKE ALL ON TABLE public.gift_certificates FROM anon, authenticated;
REVOKE ALL ON TABLE public.gift_certificate_folio_counters FROM PUBLIC;
REVOKE ALL ON TABLE public.gift_certificate_folio_counters FROM anon, authenticated;

GRANT SELECT ON TABLE public.gift_certificates TO service_role;
GRANT SELECT ON TABLE public.gift_certificate_folio_counters TO service_role;

-- 5. updated_at trigger
CREATE OR REPLACE FUNCTION public.set_gift_certificate_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_set_gift_certificate_updated_at ON public.gift_certificates;
CREATE TRIGGER trigger_set_gift_certificate_updated_at
    BEFORE UPDATE ON public.gift_certificates
    FOR EACH ROW EXECUTE FUNCTION public.set_gift_certificate_updated_at();

-- 6. Issuance RPC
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
    p_issued_at timestamptz DEFAULT NULL
)
RETURNS public.gift_certificates
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_actor_id text;
    v_token text;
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

-- 7. Redemption RPC
CREATE OR REPLACE FUNCTION public.redeem_gift_certificate(
    p_certificate_id uuid,
    p_actor_id text,
    p_patient_id uuid,
    p_treatment_catalog_id integer,
    p_doctor_id uuid,
    p_treatment_total_hnl numeric,
    p_fee_splits jsonb,
    p_redeemed_at timestamptz DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_actor_id text;
    v_redeemed_at timestamptz;
    v_certificate public.gift_certificates%ROWTYPE;
    v_treatment_catalog public.tratamientos%ROWTYPE;
    v_patient_name text;
    v_doctor_name text;
    v_appointment_date date;
    v_treatment_id uuid;
    v_payment_id uuid;
    v_applied numeric;
    v_excess numeric;
    v_split jsonb;
    v_split_doctor uuid;
    v_split_mode text;
    v_split_percentage numeric;
    v_specialist_amount numeric;
    v_clinic_amount numeric;
BEGIN
    IF p_actor_id IS NULL OR btrim(p_actor_id) = '' THEN
        RAISE EXCEPTION 'invalid_actor: actor id is required';
    END IF;
    v_actor_id := btrim(p_actor_id);

    IF p_treatment_total_hnl IS NULL OR p_treatment_total_hnl <= 0 THEN
        RAISE EXCEPTION 'invalid_treatment_total: treatment total must be positive';
    END IF;
    IF p_treatment_total_hnl <> round(p_treatment_total_hnl, 2) THEN
        RAISE EXCEPTION 'invalid_treatment_total: treatment total must have at most two decimals';
    END IF;

    v_redeemed_at := COALESCE(p_redeemed_at, now());

    SELECT * INTO v_certificate FROM public.gift_certificates WHERE id = p_certificate_id FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'gift_certificate_not_found';
    END IF;
    IF v_certificate.status <> 'active' THEN
        RAISE EXCEPTION 'gift_certificate_not_active';
    END IF;
    IF v_certificate.expires_at <= v_redeemed_at THEN
        RAISE EXCEPTION 'gift_certificate_expired';
    END IF;

    SELECT * INTO v_treatment_catalog FROM public.tratamientos WHERE id = p_treatment_catalog_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'invalid_treatment: catalog treatment not found';
    END IF;
    IF v_certificate.coverage_type = 'treatment' AND v_certificate.treatment_id <> p_treatment_catalog_id THEN
        RAISE EXCEPTION 'certificate_treatment_mismatch: certificate is not valid for this treatment';
    END IF;

    SELECT nombre_completo INTO v_patient_name FROM public.patients WHERE paciente_id = p_patient_id;
    IF NOT FOUND OR v_patient_name IS NULL OR btrim(v_patient_name) = '' THEN
        RAISE EXCEPTION 'invalid_patient: patient not found';
    END IF;

    SELECT name INTO v_doctor_name FROM public.doctors WHERE id = p_doctor_id;
    IF NOT FOUND OR v_doctor_name IS NULL OR btrim(v_doctor_name) = '' THEN
        RAISE EXCEPTION 'invalid_doctor: doctor not found';
    END IF;

    v_applied := LEAST(v_certificate.coverage_amount_hnl, p_treatment_total_hnl);
    v_excess := GREATEST(0, v_certificate.coverage_amount_hnl - p_treatment_total_hnl);

    -- Validate the optional fee split before writing anything.
    v_split := NULL;
    IF p_fee_splits IS NOT NULL THEN
        IF jsonb_typeof(p_fee_splits) = 'array' THEN
            IF jsonb_array_length(p_fee_splits) > 1 THEN
                RAISE EXCEPTION 'invalid_fee_splits: at most one split is allowed';
            END IF;
            IF jsonb_array_length(p_fee_splits) = 1 THEN
                v_split := p_fee_splits -> 0;
            END IF;
        ELSIF jsonb_typeof(p_fee_splits) = 'object' THEN
            v_split := p_fee_splits;
        ELSE
            RAISE EXCEPTION 'invalid_fee_splits: expected an object or an array of at most one split';
        END IF;
    END IF;

    IF v_split IS NOT NULL THEN
        IF jsonb_typeof(v_split) <> 'object' THEN
            RAISE EXCEPTION 'invalid_fee_splits: split must be an object';
        END IF;

        v_split_doctor := p_doctor_id;
        IF v_split ? 'doctor_id' THEN
            BEGIN
                v_split_doctor := (v_split ->> 'doctor_id')::uuid;
            EXCEPTION WHEN invalid_text_representation THEN
                RAISE EXCEPTION 'invalid_fee_splits: doctor_id is not a valid uuid';
            END;
            IF v_split_doctor <> p_doctor_id THEN
                RAISE EXCEPTION 'invalid_fee_splits: doctor_id does not match the performing doctor';
            END IF;
        END IF;

        v_split_mode := v_split ->> 'split_mode';
        IF v_split_mode IS NULL OR v_split_mode NOT IN ('percentage', 'fixed_amount') THEN
            RAISE EXCEPTION 'invalid_fee_splits: split_mode must be percentage or fixed_amount';
        END IF;

        BEGIN
            v_split_percentage := COALESCE((v_split ->> 'percentage')::numeric, 0);
            v_specialist_amount := (v_split ->> 'specialist_amount_hnl')::numeric;
            v_clinic_amount := (v_split ->> 'clinic_amount_hnl')::numeric;
        EXCEPTION WHEN invalid_text_representation THEN
            RAISE EXCEPTION 'invalid_fee_splits: numeric fields must be valid numbers';
        END;

        IF v_split_percentage < 0 OR v_split_percentage > 100 THEN
            RAISE EXCEPTION 'invalid_fee_splits: percentage must be between 0 and 100';
        END IF;
        IF v_specialist_amount IS NULL OR v_clinic_amount IS NULL THEN
            RAISE EXCEPTION 'invalid_fee_splits: specialist_amount_hnl and clinic_amount_hnl are required';
        END IF;
        IF v_specialist_amount < 0 OR v_clinic_amount < 0 THEN
            RAISE EXCEPTION 'invalid_fee_splits: amounts must be nonnegative';
        END IF;
        IF v_specialist_amount <> round(v_specialist_amount, 2) OR v_clinic_amount <> round(v_clinic_amount, 2) THEN
            RAISE EXCEPTION 'invalid_fee_splits: amounts must have at most two decimals';
        END IF;
        IF round(v_specialist_amount + v_clinic_amount, 2) <> round(v_applied, 2) THEN
            RAISE EXCEPTION 'invalid_fee_splits: specialist plus clinic amounts must equal the applied amount';
        END IF;
    END IF;

    v_appointment_date := (v_redeemed_at AT TIME ZONE 'America/Tegucigalpa')::date;

    INSERT INTO public.tratamientos_completados (
        paciente_id,
        fecha_cita,
        total_original,
        total_descuento,
        total_final,
        moneda,
        tipo_descuento,
        valor_descuento,
        notas_doctor,
        especialidad,
        estado,
        creado_en,
        actualizado_en
    ) VALUES (
        p_patient_id,
        v_appointment_date,
        p_treatment_total_hnl,
        0,
        p_treatment_total_hnl,
        'HNL',
        'ninguno',
        0,
        format('Canje Tarjeta de Regalo %s', v_certificate.folio),
        v_treatment_catalog.especialidad,
        'pendiente_firma',
        v_redeemed_at,
        v_redeemed_at
    ) RETURNING id INTO v_treatment_id;

    INSERT INTO public.tratamientos_realizados (
        tratamiento_completado_id,
        tratamiento_id,
        nombre_tratamiento,
        codigo_tratamiento,
        precio_original,
        precio_final,
        moneda,
        cantidad,
        doctor_id,
        doctor_name,
        creado_en,
        actualizado_en
    ) VALUES (
        v_treatment_id,
        p_treatment_catalog_id,
        v_treatment_catalog.nombre,
        v_treatment_catalog.codigo,
        p_treatment_total_hnl,
        p_treatment_total_hnl,
        'HNL',
        1,
        p_doctor_id::text,
        v_doctor_name,
        v_redeemed_at,
        v_redeemed_at
    );

    UPDATE public.tratamientos
    SET veces_realizado = COALESCE(veces_realizado, 0) + 1,
        actualizado_en = v_redeemed_at
    WHERE id = p_treatment_catalog_id;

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
        v_treatment_id,
        p_patient_id,
        v_applied,
        'HNL',
        v_redeemed_at,
        'gift_certificate',
        format('Canje Tarjeta de Regalo %s', v_certificate.folio),
        v_actor_id,
        v_redeemed_at,
        v_redeemed_at
    ) RETURNING id INTO v_payment_id;

    IF v_excess > 0 THEN
        INSERT INTO public.patient_credits (
            paciente_id,
            monto,
            moneda,
            origen_pago_id,
            tratamiento_completado_id,
            estado,
            notas,
            creado_en,
            actualizado_en
        ) VALUES (
            p_patient_id,
            v_excess,
            'HNL',
            v_payment_id,
            v_treatment_id,
            'disponible',
            format('Saldo positivo por Tarjeta de Regalo %s', v_certificate.folio),
            v_redeemed_at,
            v_redeemed_at
        );
    END IF;

    IF v_split IS NOT NULL THEN
        INSERT INTO public.doctor_fee_splits (
            payment_id,
            tratamiento_completado_id,
            doctor_id,
            doctor_name,
            split_mode,
            percentage,
            specialist_amount_hnl,
            clinic_amount_hnl,
            payout_status,
            payout_method
        ) VALUES (
            v_payment_id,
            v_treatment_id,
            v_split_doctor,
            v_doctor_name,
            v_split_mode,
            v_split_percentage,
            v_specialist_amount,
            v_clinic_amount,
            'pendiente',
            'pendiente'
        )
        ON CONFLICT (payment_id, doctor_id) DO UPDATE SET
            tratamiento_completado_id = EXCLUDED.tratamiento_completado_id,
            split_mode = EXCLUDED.split_mode,
            percentage = EXCLUDED.percentage,
            specialist_amount_hnl = EXCLUDED.specialist_amount_hnl,
            clinic_amount_hnl = EXCLUDED.clinic_amount_hnl,
            payout_status = 'pendiente',
            payout_method = 'pendiente';
    END IF;

    UPDATE public.gift_certificates
    SET status = 'redeemed',
        redeemed_at = v_redeemed_at,
        redemption_patient_id = p_patient_id,
        redemption_patient_name = v_patient_name,
        redemption_treatment_id = v_treatment_id,
        redemption_treatment_name = v_treatment_catalog.nombre,
        redemption_payment_id = v_payment_id,
        redeemed_by = v_actor_id
    WHERE id = v_certificate.id;

    RETURN jsonb_build_object(
        'certificate_id', v_certificate.id,
        'treatment_id', v_treatment_id,
        'payment_id', v_payment_id,
        'applied_amount_hnl', v_applied,
        'excess_credit_hnl', v_excess
    );
END;
$$;

-- 8. Expiry RPC
CREATE OR REPLACE FUNCTION public.expire_gift_certificates(p_now timestamptz DEFAULT NULL)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_count integer;
BEGIN
    UPDATE public.gift_certificates
    SET status = 'expired'
    WHERE status = 'active'
      AND expires_at <= COALESCE(p_now, now());

    GET DIAGNOSTICS v_count = ROW_COUNT;
    RETURN v_count;
END;
$$;

-- 9. Function privileges: service role only
REVOKE ALL ON FUNCTION public.set_gift_certificate_updated_at() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.issue_gift_certificate(text, public.gift_certificate_coverage_type, integer, text, numeric, text, text, text, text, text, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.redeem_gift_certificate(uuid, text, uuid, integer, uuid, numeric, jsonb, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.expire_gift_certificates(timestamptz) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.set_gift_certificate_updated_at() TO service_role;
GRANT EXECUTE ON FUNCTION public.issue_gift_certificate(text, public.gift_certificate_coverage_type, integer, text, numeric, text, text, text, text, text, timestamptz) TO service_role;
GRANT EXECUTE ON FUNCTION public.redeem_gift_certificate(uuid, text, uuid, integer, uuid, numeric, jsonb, timestamptz) TO service_role;
GRANT EXECUTE ON FUNCTION public.expire_gift_certificates(timestamptz) TO service_role;

COMMENT ON TABLE public.gift_certificates IS 'Digital gift certificates. Access is service-role only through SECURITY DEFINER RPCs; no anon/authenticated access.';
COMMENT ON TABLE public.gift_certificate_folio_counters IS 'Yearly atomic folio sequence for CDD-GIFT-<year>-<sequence> folios.';
