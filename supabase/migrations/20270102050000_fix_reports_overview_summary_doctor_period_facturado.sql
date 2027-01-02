-- 20270102050000: Fix get_reports_overview_summary doctor scoping, treatment
-- period boundaries, facturado quantity, and prior_treatments location filter.
--
-- Root causes:
-- 1. Doctor payment scoping only required a treatment_id on the payment, so every
--    doctor saw all treatment-linked payments.
-- 2. tratamiento_completados.fecha_cita stores the clinic date as midnight UTC.
--    Applying clinic-day T06:00Z payment bounds and America/Tegucigalpa date
--    conversion shifted treatment counts/facturado/patients by one day.
-- 3. current_facturado/current_series summed precio_final without cantidad.
-- 4. prior_treatments had no p_location_id filter.
-- 5. A legacy 3-argument overload caused PostgREST ambiguity for callers that
--    omitted p_location_id. Drop it so the 4-argument defaulted signature wins.

DROP FUNCTION IF EXISTS public.get_reports_overview_summary(date, date, uuid);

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
    (p_start::text || 'T00:00:00.000Z')::timestamptz AS treatment_start_ts,
    (((p_end + 1)::text || 'T00:00:00.000Z')::timestamptz) AS treatment_end_ts,
    ((p_start - (p_end - p_start) - 1)::date) AS prior_start,
    (p_start - 1)::date AS prior_end,
    (((p_start - (p_end - p_start) - 1)::date)::text || 'T00:00:00.000Z')::timestamptz AS prior_treatment_start_ts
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
  SELECT d.id AS doctor_id, d.name AS doctor_name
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
    AND lower(coalesce(p.metodo_pago, '')) NOT IN ('saldo_positivo', 'gift_certificate')
    AND (
      p_doctor_id IS NULL
      OR (
        d.doctor_id IS NOT NULL
        AND (
          EXISTS (
            SELECT 1 FROM public.patients pt
            WHERE pt.paciente_id = p.paciente_id
              AND (
                pt.doctor_id = d.doctor_id
                OR (pt.doctor_id IS NULL AND pt.doctor = d.doctor_name)
              )
          )
          OR (
            p.paciente_id IS NULL
            AND p.tratamiento_completado_id IS NOT NULL
            AND EXISTS (
              SELECT 1
              FROM public.tratamientos_completados tc
              JOIN public.patients pt ON pt.paciente_id = tc.paciente_id
              WHERE tc.id = p.tratamiento_completado_id
                AND (
                  pt.doctor_id = d.doctor_id
                  OR (pt.doctor_id IS NULL AND pt.doctor = d.doctor_name)
                )
            )
          )
        )
      )
    )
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
  WHERE tc.fecha_cita >= b.treatment_start_ts
    AND tc.fecha_cita < b.treatment_end_ts
    AND (
      p_doctor_id IS NULL
      OR (
        d.doctor_id IS NOT NULL
        AND EXISTS (
          SELECT 1 FROM public.patients pt
          WHERE pt.paciente_id = tc.paciente_id
            AND (
              pt.doctor_id = d.doctor_id
              OR (pt.doctor_id IS NULL AND pt.doctor = d.doctor_name)
            )
        )
      )
    )
    AND (p_location_id IS NULL OR tc.location_id = p_location_id)
),
current_treatment_count AS (
  SELECT count(*) AS tratamientos, count(DISTINCT paciente_id) AS pacientes
  FROM current_treatments
),
current_facturado AS (
  SELECT
    sum(v.precio_final * coalesce(nullif(v.cantidad, 0), 1)) AS facturado,
    count(DISTINCT v.tratamiento_completado_id) AS tratamientos_individuales
  FROM deduplicated_details v
  INNER JOIN public.tratamientos_completados tc ON tc.id = v.tratamiento_completado_id
  CROSS JOIN bounds b
  LEFT JOIN doctor d ON true
  WHERE tc.fecha_cita >= b.treatment_start_ts
    AND tc.fecha_cita < b.treatment_end_ts
    AND (
      p_doctor_id IS NULL
      OR (
        d.doctor_id IS NOT NULL
        AND EXISTS (
          SELECT 1 FROM public.patients pt
          WHERE pt.paciente_id = tc.paciente_id
            AND (
              pt.doctor_id = d.doctor_id
              OR (pt.doctor_id IS NULL AND pt.doctor = d.doctor_name)
            )
        )
      )
    )
    AND (p_location_id IS NULL OR tc.location_id = p_location_id)
),
current_series AS (
  SELECT
    (tc.fecha_cita AT TIME ZONE 'UTC')::date AS fecha,
    sum(v.precio_final * coalesce(nullif(v.cantidad, 0), 1)) AS facturado,
    count(DISTINCT v.tratamiento_completado_id) AS tratamientos_completados
  FROM deduplicated_details v
  INNER JOIN public.tratamientos_completados tc ON tc.id = v.tratamiento_completado_id
  CROSS JOIN bounds b
  LEFT JOIN doctor d ON true
  WHERE tc.fecha_cita >= b.treatment_start_ts
    AND tc.fecha_cita < b.treatment_end_ts
    AND (
      p_doctor_id IS NULL
      OR (d.doctor_id IS NOT NULL AND v.doctor_name = d.doctor_name)
    )
    AND (p_location_id IS NULL OR tc.location_id = p_location_id)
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
    (tc.fecha_cita AT TIME ZONE 'UTC')::date AS fecha,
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
    AND (
      p_doctor_id IS NULL
      OR (d.doctor_id IS NOT NULL AND e.dentist = d.doctor_name)
    )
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
    AND lower(coalesce(p.metodo_pago, '')) NOT IN ('saldo_positivo', 'gift_certificate')
    AND (
      p_doctor_id IS NULL
      OR (
        d.doctor_id IS NOT NULL
        AND (
          EXISTS (
            SELECT 1 FROM public.patients pt
            WHERE pt.paciente_id = p.paciente_id
              AND (
                pt.doctor_id = d.doctor_id
                OR (pt.doctor_id IS NULL AND pt.doctor = d.doctor_name)
              )
          )
          OR (
            p.paciente_id IS NULL
            AND p.tratamiento_completado_id IS NOT NULL
            AND EXISTS (
              SELECT 1
              FROM public.tratamientos_completados tc
              JOIN public.patients pt ON pt.paciente_id = tc.paciente_id
              WHERE tc.id = p.tratamiento_completado_id
                AND (
                  pt.doctor_id = d.doctor_id
                  OR (pt.doctor_id IS NULL AND pt.doctor = d.doctor_name)
                )
            )
          )
        )
      )
    )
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
  WHERE tc.fecha_cita >= b.prior_treatment_start_ts
    AND tc.fecha_cita < b.treatment_start_ts
    AND (
      p_doctor_id IS NULL
      OR (
        d.doctor_id IS NOT NULL
        AND EXISTS (
          SELECT 1 FROM public.patients pt
          WHERE pt.paciente_id = tc.paciente_id
            AND (
              pt.doctor_id = d.doctor_id
              OR (pt.doctor_id IS NULL AND pt.doctor = d.doctor_name)
            )
        )
      )
    )
    AND (p_location_id IS NULL OR tc.location_id = p_location_id)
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

REVOKE ALL ON FUNCTION public.get_reports_overview_summary(date, date, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_reports_overview_summary(date, date, uuid, uuid) TO anon, authenticated, service_role;
