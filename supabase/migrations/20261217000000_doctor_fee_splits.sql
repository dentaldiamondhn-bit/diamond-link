    -- Migration: Add doctor fee splits for Specialist Fee Split feature
    -- Date: 2026-12-17
    -- Description: Adds is_owner flag and default_fee_percentage to doctors table,
    -- creates doctor_fee_splits table for per-payment specialist fee allocation

    -- 1. Add owner flag & default specialist fee percentage to doctors
    ALTER TABLE public.doctors
    ADD COLUMN IF NOT EXISTS is_owner BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS default_fee_percentage NUMERIC(5,2) NOT NULL DEFAULT 0
        CHECK (default_fee_percentage >= 0 AND default_fee_percentage <= 100);

    -- Mark Dra. Sully Calix as clinic owner (adjust name filter if needed)
    UPDATE public.doctors
    SET is_owner = TRUE, default_fee_percentage = 0
    WHERE LOWER(name) LIKE '%sully calix%';

    -- 2. Create per-payment specialist fee split / egreso table
    CREATE TABLE IF NOT EXISTS public.doctor_fee_splits (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    payment_id UUID NOT NULL REFERENCES public.payments(id) ON DELETE CASCADE,
    tratamiento_completado_id UUID REFERENCES public.tratamientos_completados(id) ON DELETE SET NULL,
    doctor_id UUID NOT NULL REFERENCES public.doctors(id) ON DELETE RESTRICT,
    doctor_name TEXT NOT NULL,
    split_mode TEXT NOT NULL DEFAULT 'percentage'
        CHECK (split_mode IN ('percentage', 'fixed_amount')),
    percentage NUMERIC(5,2) NOT NULL DEFAULT 0
        CHECK (percentage >= 0 AND percentage <= 100),
    specialist_amount_hnl NUMERIC(12,2) NOT NULL DEFAULT 0
        CHECK (specialist_amount_hnl >= 0),
    clinic_amount_hnl NUMERIC(12,2) NOT NULL DEFAULT 0
        CHECK (clinic_amount_hnl >= 0),
    payout_status TEXT NOT NULL DEFAULT 'pendiente'
        CHECK (payout_status IN ('pendiente', 'pagado')),
    payout_method TEXT NOT NULL DEFAULT 'pendiente'
        CHECK (payout_method IN ('efectivo', 'transferencia', 'cheque', 'pendiente')),
    paid_at TIMESTAMPTZ NULL,
    notes TEXT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (payment_id, doctor_id)
    );

    CREATE INDEX IF NOT EXISTS idx_doctor_fee_splits_payment ON public.doctor_fee_splits(payment_id);
    CREATE INDEX IF NOT EXISTS idx_doctor_fee_splits_doctor ON public.doctor_fee_splits(doctor_id);
    CREATE INDEX IF NOT EXISTS idx_doctor_fee_splits_status ON public.doctor_fee_splits(payout_status);

    -- 3. Add trigger to auto-populate splits from treating doctors on payment insert
    -- (Only for treatment-linked payments with specialist doctors)
    CREATE OR REPLACE FUNCTION public.populate_doctor_fee_splits()
    RETURNS TRIGGER AS $$
    DECLARE
        v_total_final NUMERIC;
        v_doctor_count INT;
        v_specialist_count INT;
    BEGIN
        -- Only for treatment-linked payments
        IF NEW.tratamiento_completado_id IS NOT NULL THEN
            -- Get total_final of the treatment
            SELECT total_final INTO v_total_final
            FROM public.tratamientos_completados 
            WHERE id = NEW.tratamiento_completado_id;
            
            -- Get treating specialist doctors (non-owners) from detail view
            SELECT COUNT(DISTINCT doctor_id) INTO v_specialist_count
            FROM public.vista_tratamientos_realizados_detalles v
            JOIN public.doctors d ON d.id::text = v.doctor_id
            WHERE v.tratamiento_completado_id = NEW.tratamiento_completado_id
            AND v.doctor_id IS NOT NULL
            AND d.is_owner = FALSE;
            
            IF v_specialist_count > 0 THEN
                -- For each specialist doctor, create a split with their default_fee_percentage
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
                SELECT 
                    NEW.id,
                    NEW.tratamiento_completado_id,
                    d.id,
                    d.name,
                    CASE WHEN d.default_fee_percentage > 0 THEN 'percentage' ELSE 'fixed_amount' END,
                    COALESCE(d.default_fee_percentage, 0),
                    0, -- specialist_amount_hnl calculated by application layer
                    0, -- clinic_amount_hnl calculated by application layer
                    'pendiente',
                    'pendiente'
                FROM public.vista_tratamientos_realizados_detalles v
                JOIN public.doctors d ON d.id::text = v.doctor_id
                WHERE v.tratamiento_completado_id = NEW.tratamiento_completado_id
                AND v.doctor_id IS NOT NULL
                AND d.is_owner = FALSE
                ON CONFLICT (payment_id, doctor_id) DO UPDATE SET
                    split_mode = EXCLUDED.split_mode,
                    percentage = EXCLUDED.percentage,
                    updated_at = NOW();
            END IF;
        END IF;
        RETURN NEW;
    END;
    $$ LANGUAGE plpgsql;

    DROP TRIGGER IF EXISTS trigger_populate_doctor_fee_splits ON public.payments;
    CREATE TRIGGER trigger_populate_doctor_fee_splits
        AFTER INSERT ON public.payments
        FOR EACH ROW EXECUTE FUNCTION public.populate_doctor_fee_splits();

    -- 4. Trigger to update updated_at on doctor_fee_splits
    CREATE OR REPLACE FUNCTION public.update_doctor_fee_splits_updated_at()
    RETURNS TRIGGER AS $$
    BEGIN
        NEW.updated_at = NOW();
        RETURN NEW;
    END;
    $$ LANGUAGE plpgsql;

    DROP TRIGGER IF EXISTS trigger_update_doctor_fee_splits_updated_at ON public.doctor_fee_splits;
    CREATE TRIGGER trigger_update_doctor_fee_splits_updated_at
        BEFORE UPDATE ON public.doctor_fee_splits
        FOR EACH ROW EXECUTE FUNCTION public.update_doctor_fee_splits_updated_at();

    -- 5. Enable Row Level Security on doctor_fee_splits
    ALTER TABLE public.doctor_fee_splits ENABLE ROW LEVEL SECURITY;

    -- 6. RLS Policies for doctor_fee_splits
    -- Admin/owners can view all splits
    DROP POLICY IF EXISTS "Admin can view all fee splits" ON public.doctor_fee_splits;
    CREATE POLICY "Admin can view all fee splits" ON public.doctor_fee_splits
        FOR SELECT USING (
            EXISTS (
                SELECT 1 FROM public.doctors d
                WHERE d.user_id = auth.jwt() ->> 'sub'
                AND d.is_owner = TRUE
            )
        );

    -- Doctors can view their own splits
    DROP POLICY IF EXISTS "Doctor can view own fee splits" ON public.doctor_fee_splits;
    CREATE POLICY "Doctor can view own fee splits" ON public.doctor_fee_splits
        FOR SELECT USING (
            EXISTS (
                SELECT 1 FROM public.doctors d
                WHERE d.user_id = auth.jwt() ->> 'sub'
                AND d.id = doctor_fee_splits.doctor_id
            )
        );

    -- Admin/owners can manage all splits
    DROP POLICY IF EXISTS "Admin can manage all fee splits" ON public.doctor_fee_splits;
    CREATE POLICY "Admin can manage all fee splits" ON public.doctor_fee_splits
        FOR ALL USING (
            EXISTS (
                SELECT 1 FROM public.doctors d
                WHERE d.user_id = auth.jwt() ->> 'sub'
                AND d.is_owner = TRUE
            )
        );

    -- The clinic app talks to doctor_fee_splits through the anon Supabase client
    -- (authorization is enforced in the app with Clerk), matching the permissive
    -- pattern from 20260805000002_allow_anon_write_clinic_tables.sql.
    DROP POLICY IF EXISTS "anon_select_doctor_fee_splits" ON public.doctor_fee_splits;
    DROP POLICY IF EXISTS "anon_insert_doctor_fee_splits" ON public.doctor_fee_splits;
    DROP POLICY IF EXISTS "anon_update_doctor_fee_splits" ON public.doctor_fee_splits;
    DROP POLICY IF EXISTS "anon_delete_doctor_fee_splits" ON public.doctor_fee_splits;
    CREATE POLICY "anon_select_doctor_fee_splits" ON public.doctor_fee_splits
        FOR SELECT USING (auth.role() IN ('authenticated', 'anon'));
    CREATE POLICY "anon_insert_doctor_fee_splits" ON public.doctor_fee_splits
        FOR INSERT WITH CHECK (auth.role() IN ('authenticated', 'anon'));
    CREATE POLICY "anon_update_doctor_fee_splits" ON public.doctor_fee_splits
        FOR UPDATE USING (auth.role() IN ('authenticated', 'anon'));
    CREATE POLICY "anon_delete_doctor_fee_splits" ON public.doctor_fee_splits
        FOR DELETE USING (auth.role() IN ('authenticated', 'anon'));

    -- 7. Add comment for documentation
    COMMENT ON TABLE public.doctor_fee_splits IS 'Per-payment specialist fee splits (egresos por honorarios). Supports percentage or fixed-amount splits, payout tracking, and clinic share calculation.';
    COMMENT ON COLUMN public.doctors.is_owner IS 'True for clinic owner (Dra. Sully Calix). Owner keeps 100% clinic share, 0% specialist fee.';
    COMMENT ON COLUMN public.doctors.default_fee_percentage IS 'Default specialist fee percentage (0-100) for visiting specialists. Used as prefill in Payment Modal.';