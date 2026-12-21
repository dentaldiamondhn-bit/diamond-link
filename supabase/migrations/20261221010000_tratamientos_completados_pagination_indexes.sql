CREATE INDEX IF NOT EXISTS idx_payments_fecha_pago_metodo_pago
  ON public.payments (fecha_pago, metodo_pago);

CREATE INDEX IF NOT EXISTS idx_tratamientos_completados_fecha_cita_id
  ON public.tratamientos_completados (fecha_cita DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_tratamientos_completados_paciente_fecha_cita_id
  ON public.tratamientos_completados (paciente_id, fecha_cita DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_tratamientos_completados_creado_en_doctor_id
  ON public.tratamientos_completados (creado_en, doctor_id);

CREATE INDEX IF NOT EXISTS idx_tratamientos_realizados_tratamiento_doctor
  ON public.tratamientos_realizados (tratamiento_completado_id, doctor_id);

CREATE INDEX IF NOT EXISTS idx_doctor_fee_splits_payment_doctor_status
  ON public.doctor_fee_splits (payment_id, doctor_id, payout_status);

CREATE INDEX IF NOT EXISTS idx_patients_doctor
  ON public.patients (doctor);
