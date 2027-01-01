-- Migration: read-only reporting RPCs for /reports scalability
-- Date: 2026-12-21
-- Description: Adds two STABLE, read-only SQL functions that move the heaviest
-- /reports aggregations into the database so wide ranges (e.g. Año) never hit
-- the 1,000-row PostgREST truncation in the application layer.
--
-- Both functions are read-only (SELECT only) and marked STABLE so they can be
-- used safely by the Supabase anon/client role through PostgREST. They mirror
-- the clinic-local America/Tegucigalpa (UTC-6) day boundary used throughout
-- reportsService.ts: clinic-local date D corresponds to [D 06:00:00Z, D+1 06:00:00Z).
--
-- Currency conversion mirrors paymentToHNL: HNL amounts are taken as-is; USD
-- amounts use tasa_conversion when present, otherwise the 26.83 fallback rate.
-- Cash income strictly excludes metodo_pago = 'saldo_positivo' (the payments
-- table has no verificado column in this schema, so the ledger filter reduces
-- to the metodo_pago exclusion).
--
-- Idempotent: CREATE OR REPLACE FUNCTION. Safe to re-run.

-- Helper expression used by both functions: clinic-local date -> UTC timestamptz
-- bounds. Not a real object, just documentation of the convention:
--   clinic_start(D) = (D::text || 'T06:00:00.000Z')::timestamptz
--   clinic_end_exclusive(D) = ((D + 1)::text || 'T06:00:00.000Z')::timestamptz

-- 1. Overview summary (Resumen) for a clinic-local date range, optionally
--    scoped to one doctor by doctors.id.
--    Returns a single JSON object with current-period KPIs, prior-period KPIs
--    (for deltas), and an ascending daily series.
CREATE OR REPLACE FUNCTION public.get_reports_overview_summary(
  p_start date,
  p_end date,
  p_doctor_id uuid DEFAULT NULL,
  p_location_id uuid DEFAULT NULL
)
RETURNS json
LANGUAGE sql
STABLE
AS $$
WITH bounds AS (
  SELECT
    p_start AS start_date,
    p_end AS end_date,
    (p_start::text || 'T06:00:00.000Z')::timestamptz AS start_ts,
    (((p_end + 1)::text || 'T06:00:00.000Z')::timestamptz) AS end_ts,
    ((p_start - (p_end - p_start) - 1)::date) AS prior_start,
    (p_start - 1)::date AS prior_end
),
deduplicated_details AS (
  SELECT DISTINCT ON (v.id)
    v.id,
    v.tratamiento_completado_id,
    v.doctor_name,
    v.paciente_id,
    v.precio_final,
    v.cantidad,
    v.creado_en
  FROM public.vista_tratamientos_realizados_detalles v
  ORDER BY v.id, v.creado_en DESC
),
doctor AS (
  SELECT d.name AS doctor_name
  FROM public.doctors d
  WHERE d.id = p_doctor_id
),
current_payments AS (
  SELECT
    p.id,
    p.fecha_pago,
    p.monto_pago,
    p.moneda,
    p.moneda_conversion,
    p.tasa_conversion,
    p.metodo_pago,
    p.tratamiento_completado_id,
    p.paciente_id
  FROM public.payments p
  CROSS JOIN bounds b
  LEFT JOIN doctor d ON true
  WHERE p.fecha_pago >= b.start_ts
    AND p.fecha_pago < b.end_ts
    AND lower(coalesce(p.metodo_pago, '')) <> 'saldo_positivo'
    AND (d.doctor_name IS NULL OR p.tratamiento_completado_id IS NOT NULL)
    AND (p_location_id IS NULL OR p.location_id = p_location_id)
),
current_cash AS (
  SELECT
    sum(
      CASE
        WHEN cp.monto_pago = 0 OR upper(coalesce(cp.moneda, 'HNL')) = 'HNL' THEN cp.monto_pago
        WHEN upper(coalesce(cp.moneda, 'HNL')) = 'USD' THEN cp.monto_pago * coalesce(nullif(cp.tasa_conversion, 0), 26.83)
        ELSE cp.monto_pago
      END
    ) AS ingresos
  FROM current_payments cp
),
current_treatments AS (
  SELECT
    tc.id,
    tc.fecha_cita,
    tc.paciente_id,
    tc.total_final
  FROM public.tratamientos_completados tc
  CROSS JOIN bounds b
  LEFT JOIN doctor d ON true
  WHERE tc.fecha_cita >= b.start_ts
    AND tc.fecha_cita < b.end_ts
    AND (d.doctor_name IS NULL OR EXISTS (
      SELECT 1 FROM public.patients pt
      WHERE pt.paciente_id = tc.paciente_id AND pt.doctor = d.doctor_name
    ))
    AND (p_location_id IS NULL OR tc.location_id = p_location_id)
),
current_treatment_count AS (
  SELECT count(*) AS tratamientos, count(DISTINCT paciente_id) AS pacientes
  FROM current_treatments
),
current_facturado AS (
  SELECT
    sum(v.precio_final) AS facturado,
    count(DISTINCT v.tratamiento_completado_id) AS tratamientos_individuales
  FROM deduplicated_details v
  INNER JOIN public.tratamientos_completados tc ON tc.id = v.tratamiento_completado_id
  CROSS JOIN bounds b
  LEFT JOIN doctor d ON true
  WHERE tc.fecha_cita >= b.start_ts
    AND tc.fecha_cita < b.end_ts
    AND (d.doctor_name IS NULL OR EXISTS (
      SELECT 1 FROM public.patients pt
      WHERE pt.paciente_id = tc.paciente_id AND pt.doctor = d.doctor_name
    ))
    AND (p_location_id IS NULL OR tc.location_id = p_location_id)
),
current_series AS (
  SELECT
    (tc.fecha_cita AT TIME ZONE 'America/Tegucigalpa')::date AS fecha,
    sum(v.precio_final) AS facturado,
    count(DISTINCT v.tratamiento_completado_id) AS tratamientos_completados
  FROM deduplicated_details v
  INNER JOIN public.tratamientos_completados tc ON tc.id = v.tratamiento_completado_id
  CROSS JOIN bounds b
  LEFT JOIN doctor d ON true
  WHERE tc.fecha_cita >= b.start_ts
    AND tc.fecha_cita < b.end_ts
    AND (d.doctor_name IS NULL OR v.doctor_name = d.doctor_name)
  GROUP BY 1
),
current_ingresos_by_day AS (
  SELECT
    (cp.fecha_pago AT TIME ZONE 'America/Tegucigalpa')::date AS fecha,
    sum(
      CASE
        WHEN cp.monto_pago = 0 OR upper(coalesce(cp.moneda, 'HNL')) = 'HNL' THEN cp.monto_pago
        WHEN upper(coalesce(cp.moneda, 'HNL')) = 'USD' THEN cp.monto_pago * coalesce(nullif(cp.tasa_conversion, 0), 26.83)
        ELSE cp.monto_pago
      END
    ) AS ingresos
  FROM current_payments cp
  GROUP BY 1
),
current_patients_by_day AS (
  SELECT
    (tc.fecha_cita AT TIME ZONE 'America/Tegucigalpa')::date AS fecha,
    count(DISTINCT tc.paciente_id) AS pacientes_atendidos
  FROM current_treatments tc
  GROUP BY 1
),
current_appointments_by_day AS (
  SELECT
    e.date::date AS fecha,
    count(*) AS citas_programadas
  FROM public.events e
  CROSS JOIN bounds b
  LEFT JOIN doctor d ON true
  WHERE e.date >= b.start_date
    AND e.date <= b.end_date
    AND lower(coalesce(e.status, '')) <> 'cancelled'
    AND (d.doctor_name IS NULL OR e.dentist = d.doctor_name)
    AND (p_location_id IS NULL OR e.location_id = p_location_id)
  GROUP BY 1
),
prior_payments AS (
  SELECT
    p.id,
    p.fecha_pago,
    p.monto_pago,
    p.moneda,
    p.moneda_conversion,
    p.tasa_conversion,
    p.metodo_pago,
    p.tratamiento_completado_id,
    p.paciente_id
  FROM public.payments p
  CROSS JOIN bounds b
  LEFT JOIN doctor d ON true
  WHERE p.fecha_pago >= (b.prior_start::text || 'T06:00:00.000Z')::timestamptz
    AND p.fecha_pago < (b.start_date::text || 'T06:00:00.000Z')::timestamptz
    AND lower(coalesce(p.metodo_pago, '')) <> 'saldo_positivo'
    AND (d.doctor_name IS NULL OR p.tratamiento_completado_id IS NOT NULL)
    AND (p_location_id IS NULL OR p.location_id = p_location_id)
),
prior_cash AS (
  SELECT sum(
    CASE
      WHEN pp.monto_pago = 0 OR upper(coalesce(pp.moneda, 'HNL')) = 'HNL' THEN pp.monto_pago
      WHEN upper(coalesce(pp.moneda, 'HNL')) = 'USD' THEN pp.monto_pago * coalesce(nullif(pp.tasa_conversion, 0), 26.83)
      ELSE pp.monto_pago
    END
  ) AS ingresos
  FROM prior_payments pp
),
prior_treatments AS (
  SELECT count(*) AS tratamientos, count(DISTINCT paciente_id) AS pacientes
  FROM public.tratamientos_completados tc
  CROSS JOIN bounds b
  LEFT JOIN doctor d ON true
  WHERE tc.fecha_cita >= (b.prior_start::text || 'T06:00:00.000Z')::timestamptz
    AND tc.fecha_cita < (b.start_date::text || 'T06:00:00.000Z')::timestamptz
    AND (d.doctor_name IS NULL OR EXISTS (
      SELECT 1 FROM public.patients pt
      WHERE pt.paciente_id = tc.paciente_id AND pt.doctor = d.doctor_name
    ))
)
SELECT json_build_object(
  'ingresos', coalesce(round((SELECT ingresos FROM current_cash)::numeric, 2), 0),
  'facturado', coalesce(round((SELECT facturado FROM current_facturado)::numeric, 2), 0),
  'pacientes', coalesce((SELECT pacientes FROM current_treatment_count), 0),
  'tratamientos', coalesce((SELECT tratamientos FROM current_treatment_count), 0),
  'promedio', CASE WHEN coalesce((SELECT tratamientos FROM current_treatment_count), 0) > 0
    THEN round(coalesce((SELECT ingresos FROM current_cash), 0)::numeric / nullif(coalesce((SELECT tratamientos FROM current_treatment_count), 0), 0), 2)
    ELSE 0 END,
  'prior_ingresos', coalesce(round((SELECT ingresos FROM prior_cash)::numeric, 2), 0),
  'prior_pacientes', coalesce((SELECT pacientes FROM prior_treatments), 0),
  'prior_tratamientos', coalesce((SELECT tratamientos FROM prior_treatments), 0),
  'cuentas_por_cobrar', 0,
  'pacientes_con_saldo', 0,
  'series', (
    SELECT coalesce(json_agg(json_build_object(
      'date', to_char(s.fecha, 'YYYY-MM-DD'),
      'label', to_char(s.fecha, 'DD Mon'),
      'ingresos', round(coalesce(i.ingresos, 0)::numeric, 2),
      'facturado', round(coalesce(f.facturado, 0)::numeric, 2),
      'pacientes_atendidos', coalesce(pd.pacientes_atendidos, 0),
      'tratamientos_completados', coalesce(f.tratamientos_completados, 0),
      'citas_programadas', coalesce(ca.citas_programadas, 0)
    ) ORDER BY s.fecha), '[]'::json)
    FROM (
      SELECT generate_series(b.start_date, b.end_date, '1 day'::interval)::date AS fecha
      FROM bounds b
    ) s
    LEFT JOIN current_ingresos_by_day i ON i.fecha = s.fecha
    LEFT JOIN current_series f ON f.fecha = s.fecha
    LEFT JOIN current_patients_by_day pd ON pd.fecha = s.fecha
    LEFT JOIN current_appointments_by_day ca ON ca.fecha = s.fecha
  )
);
$$;

-- 2. Doctor performance for a clinic-local date range.
--    Returns one row per doctor with: citas_completadas, pacientes,
--    tratamientos, facturado, cash-only cobrado (excluding saldo_positivo),
--    and honorarios (total, pagado, pendiente, clinica) from doctor_fee_splits
--    regardless of saldo_positivo. Clinic owners (is_owner = true) show 0
--    specialist splits (they keep the clinic share).
--
--    citas_completadas / pacientes / tratamientos / facturado are attributed to
--    the performing doctor (vista_tratamientos_realizados_detalles.doctor_name),
--    falling back to patients.doctor when the item's doctor_name is null/empty.
--    This ensures specialists (e.g. Dra. Melissa Escalante, Dr. Gustavo Urtecho)
--    show their own treatments/revenue even when the patient's primary doctor
--    is Dra. Sully Calix.
CREATE OR REPLACE FUNCTION public.get_reports_doctor_performance(
  p_start date,
  p_end date,
  p_location_id uuid DEFAULT NULL
)
RETURNS json
LANGUAGE sql
STABLE
AS $$
WITH bounds AS (
  SELECT
    (p_start::text || 'T06:00:00.000Z')::timestamptz AS start_ts,
    (((p_end + 1)::text || 'T06:00:00.000Z')::timestamptz) AS end_ts
),
deduplicated_details AS (
  SELECT DISTINCT ON (v.id)
    v.id,
    v.tratamiento_completado_id,
    v.doctor_name,
    v.paciente_id,
    v.precio_final,
    v.cantidad,
    v.creado_en
  FROM public.vista_tratamientos_realizados_detalles v
  INNER JOIN public.tratamientos_completados tc ON tc.id = v.tratamiento_completado_id
  CROSS JOIN bounds b
  WHERE tc.fecha_cita >= b.start_ts
    AND tc.fecha_cita < b.end_ts
    AND (p_location_id IS NULL OR tc.location_id = p_location_id)
  ORDER BY v.id, v.creado_en DESC
),
doctors_list AS (
  SELECT d.id, d.name, d.specialty, d.is_owner
  FROM public.doctors d
  WHERE d.is_active IS DISTINCT FROM FALSE
),
doctor_treatments AS (
  SELECT
    dl.id AS doctor_id,
    count(DISTINCT v.tratamiento_completado_id) AS citas_completadas,
    count(DISTINCT coalesce(v.paciente_id, tc.paciente_id)) AS pacientes,
    count(DISTINCT v.tratamiento_completado_id) AS tratamientos,
    coalesce(sum(v.precio_final), 0) AS facturado
  FROM doctors_list dl
  CROSS JOIN bounds b
  LEFT JOIN deduplicated_details v ON true
  LEFT JOIN public.tratamientos_completados tc ON tc.id = v.tratamiento_completado_id
  LEFT JOIN public.patients pt ON pt.paciente_id = coalesce(v.paciente_id, tc.paciente_id)
  WHERE (regexp_replace(
          lower(regexp_replace(trim(coalesce(nullif(v.doctor_name, ''), pt.doctor)), '\s+', ' ', 'g')),
          '^(dra|dr)\.?\s*', '', 'i'
        ) = regexp_replace(
          lower(regexp_replace(trim(dl.name), '\s+', ' ', 'g')),
          '^(dra|dr)\.?\s*', '', 'i'
        )
       OR v.id IS NULL)
    AND (p_location_id IS NULL OR tc.location_id = p_location_id)
  GROUP BY dl.id, dl.name, dl.specialty, dl.is_owner
),
doctor_payments AS (
  SELECT
    pt.doctor AS doctor_name,
    sum(
      CASE
        WHEN py.monto_pago = 0 OR upper(coalesce(py.moneda, 'HNL')) = 'HNL' THEN py.monto_pago
        WHEN upper(coalesce(py.moneda, 'HNL')) = 'USD' THEN py.monto_pago * coalesce(nullif(py.tasa_conversion, 0), 26.83)
        ELSE py.monto_pago
      END
    ) AS cobrado
  FROM public.payments py
  JOIN public.tratamientos_completados tc ON tc.id = py.tratamiento_completado_id
  JOIN public.patients pt ON pt.paciente_id = tc.paciente_id
  CROSS JOIN bounds b
  WHERE py.fecha_pago >= b.start_ts
    AND py.fecha_pago < b.end_ts
    AND lower(coalesce(py.metodo_pago, '')) <> 'saldo_positivo'
    AND py.tratamiento_completado_id IS NOT NULL
    AND (p_location_id IS NULL OR py.location_id = p_location_id)
  GROUP BY pt.doctor
),
doctor_fee_splits AS (
  SELECT
    dfs.doctor_id,
    coalesce(sum(dfs.specialist_amount_hnl), 0) AS honorarios_total,
    coalesce(sum(dfs.specialist_amount_hnl) FILTER (WHERE dfs.payout_status = 'pagado'), 0) AS honorarios_pagado,
    coalesce(sum(dfs.specialist_amount_hnl) FILTER (WHERE dfs.payout_status <> 'pagado'), 0) AS honorarios_pendiente,
    coalesce(sum(dfs.clinic_amount_hnl), 0) AS honorarios_clinica
  FROM public.doctor_fee_splits dfs
  JOIN public.payments py ON py.id = dfs.payment_id
  CROSS JOIN bounds b
  WHERE py.fecha_pago >= b.start_ts
    AND py.fecha_pago < b.end_ts
    AND (p_location_id IS NULL OR py.location_id = p_location_id)
  GROUP BY dfs.doctor_id
)
SELECT coalesce(json_agg(json_build_object(
  'doctorId', dl.id,
  'doctorName', dl.name,
  'specialty', dl.specialty,
  'citasCompletadas', coalesce(dt.citas_completadas, 0),
  'pacientes', coalesce(dt.pacientes, 0),
  'tratamientos', coalesce(dt.tratamientos, 0),
  'facturado', round(coalesce(dt.facturado, 0)::numeric, 2),
  'cobrado', round(coalesce(dp.cobrado, 0)::numeric, 2),
  'honorariosTotalHnl', CASE WHEN dl.is_owner THEN 0 ELSE round(coalesce(dfs.honorarios_total, 0)::numeric, 2) END,
  'honorariosPagadoHnl', CASE WHEN dl.is_owner THEN 0 ELSE round(coalesce(dfs.honorarios_pagado, 0)::numeric, 2) END,
  'honorariosPendienteHnl', CASE WHEN dl.is_owner THEN 0 ELSE round(coalesce(dfs.honorarios_pendiente, 0)::numeric, 2) END,
  'retencionClinicaHnl', CASE WHEN dl.is_owner THEN round(coalesce(dp.cobrado, 0)::numeric, 2) ELSE round(coalesce(dfs.honorarios_clinica, 0)::numeric, 2) END
) ORDER BY dl.name), '[]'::json) AS performance
FROM doctors_list dl
LEFT JOIN doctor_treatments dt ON dt.doctor_id = dl.id
LEFT JOIN doctor_payments dp ON dp.doctor_name = dl.name
LEFT JOIN doctor_fee_splits dfs ON dfs.doctor_id = dl.id;
$$;
