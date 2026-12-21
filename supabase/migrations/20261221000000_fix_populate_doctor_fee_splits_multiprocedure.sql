-- Fix duplicate-key failures when a treatment has multiple procedure lines for
-- the same specialist doctor. The trigger previously used ON CONFLICT DO UPDATE
-- over a SELECT that could emit the same (payment_id, doctor_id) more than once,
-- which PostgreSQL rejects with SQLSTATE 21000.

CREATE OR REPLACE FUNCTION public.populate_doctor_fee_splits()
RETURNS TRIGGER AS $$
DECLARE
    v_total_final NUMERIC;
    v_specialist_count INT;
BEGIN
    IF NEW.tratamiento_completado_id IS NOT NULL THEN
        SELECT total_final INTO v_total_final
        FROM public.tratamientos_completados
        WHERE id = NEW.tratamiento_completado_id;

        SELECT COUNT(DISTINCT d.id) INTO v_specialist_count
        FROM public.vista_tratamientos_realizados_detalles v
        JOIN public.doctors d ON d.id::text = v.doctor_id
        WHERE v.tratamiento_completado_id = NEW.tratamiento_completado_id
        AND v.doctor_id IS NOT NULL
        AND d.is_owner = FALSE
        AND COALESCE(d.default_fee_percentage, 0) > 0;

        IF v_specialist_count > 0 THEN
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
            )
            SELECT DISTINCT ON (d.id)
                NEW.id,
                NEW.tratamiento_completado_id,
                d.id,
                d.name,
                'percentage',
                COALESCE(d.default_fee_percentage, 0),
                0,
                0,
                'pendiente',
                'pendiente'
            FROM public.vista_tratamientos_realizados_detalles v
            JOIN public.doctors d ON d.id::text = v.doctor_id
            WHERE v.tratamiento_completado_id = NEW.tratamiento_completado_id
            AND v.doctor_id IS NOT NULL
            AND d.is_owner = FALSE
            AND COALESCE(d.default_fee_percentage, 0) > 0
            ORDER BY d.id;
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;
