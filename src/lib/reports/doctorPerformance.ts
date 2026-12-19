export interface DoctorPerformanceDetailItem {
  doctor_name?: string | null;
  precio_final?: number | null;
  cantidad?: number | null;
  nombre_tratamiento?: string | null;
}

export interface DoctorPerformanceTreatment {
  id: string;
  paciente_id?: string | null;
  fecha_cita?: string | null;
  total_final?: number | null;
  moneda?: string | null;
  vista_tratamientos_realizados_detalles?: DoctorPerformanceDetailItem[] | null;
}

export interface DoctorPerformancePayment {
  tratamiento_completado_id?: string | null;
  amountHNL: number;
}

export interface DoctorPerformanceAppointment {
  date?: string | null;
  status?: string | null;
  dentist?: string | null;
  doctor_name?: string | null;
}

export interface DoctorPerformanceSeed {
  name: string;
  specialty?: string | null;
}

export interface DoctorPerformanceSummary {
  name: string;
  specialty: string;
  pacientes: number;
  tratamientos: number;
  facturado: number;
  cobrado: number;
  pendiente: number;
  citasAsignadas: number;
  citasCompletadas: number;
  citasCanceladas: number;
  tasaCumplimiento: number | null;
  ticketPromedio: number;
  topProcedimiento: string;
  participacionPct: number;
  honorariosTotalHnl?: number;
  honorariosPagadoHnl?: number;
  honorariosPendienteHnl?: number;
  retencionClinicaHnl?: number;
}

export interface DoctorPerformanceAggregationOptions {
  doctorScopeName?: string | null;
  paymentTreatments?: DoctorPerformanceTreatment[];
}

interface DoctorAccumulator {
  name: string;
  specialty: string;
  uniquePatients: Set<string>;
  treatments: number;
  facturado: number;
  cobrado: number;
  citasAsignadas: number;
  citasCompletadas: number;
  citasCanceladas: number;
  procedureCounts: Map<string, number>;
}

const UNASSIGNED_DOCTOR = 'Sin Doctor Asignado';
const ATTENDED_STATUSES = new Set(['completed', 'attended']);
const CANCELLED_STATUSES = new Set(['cancelled', 'canceled']);

function normalizeDoctorName(value?: string | null): string {
  const name = typeof value === 'string' ? value.trim() : '';
  return name || UNASSIGNED_DOCTOR;
}

/**
 * Normalizes a doctor name for cross-source matching (calendar `dentist`,
 * treatment-item `doctor_name`, `doctors.name`): case-insensitive, trimmed,
 * internal whitespace collapsed, and an optional `Dr.`/`Dra.` prefix ignored.
 * Returns '' for blank input so callers can skip unassigned rows.
 */
export function normalizeDoctorNameForMatch(value?: unknown): string {
  const collapsed = typeof value === 'string' ? value.trim().toLowerCase().replace(/\s+/g, ' ') : '';
  return collapsed.replace(/^(?:dra|dr)\.?\s*/, '').trim();
}

function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function roundPercent(value: number): number {
  return Math.round((value + Number.EPSILON) * 10) / 10;
}

/**
 * Per-doctor share (0..1) of a treatment total, weighted by each performed
 * item's `precio_final * cantidad`. Items without a performing doctor — and
 * treatments with no items at all — fall back to `fallbackDoctorName` (e.g.
 * the parent record's doctor); without a fallback they land on
 * `Sin Doctor Asignado`.
 */
export function buildDoctorShares(
  treatment: DoctorPerformanceTreatment,
  convertToHNL: (amount: number, currency?: string) => number,
  fallbackDoctorName?: string | null
): Map<string, number> {
  const fallback =
    (typeof fallbackDoctorName === 'string' && fallbackDoctorName.trim()) || UNASSIGNED_DOCTOR;
  const details = Array.isArray(treatment.vista_tratamientos_realizados_detalles)
    ? treatment.vista_tratamientos_realizados_detalles
    : [];
  const weights = new Map<string, number>();

  for (const detail of details) {
    const rawName = typeof detail.doctor_name === 'string' ? detail.doctor_name.trim() : '';
    const name = rawName || fallback;
    const lineAmount =
      convertToHNL(Number(detail.precio_final) || 0, treatment.moneda || undefined) *
      (Number(detail.cantidad) || 1);
    weights.set(name, (weights.get(name) || 0) + Math.max(0, lineAmount));
  }

  if (weights.size === 0) {
    weights.set(fallback, 1);
  }

  const totalWeight = Array.from(weights.values()).reduce((sum, weight) => sum + weight, 0);
  const shares = new Map<string, number>();
  if (totalWeight > 0) {
    for (const [name, weight] of weights.entries()) {
      shares.set(name, weight / totalWeight);
    }
  } else {
    const equalShare = 1 / weights.size;
    for (const name of weights.keys()) {
      shares.set(name, equalShare);
    }
  }
  return shares;
}

function pickTopProcedure(counts: Map<string, number>): string {
  let topName = '—';
  let topCount = 0;
  for (const [name, count] of counts.entries()) {
    if (count > topCount || (count === topCount && topName !== '—' && name.localeCompare(topName, 'es') < 0)) {
      topName = name;
      topCount = count;
    }
  }
  return topName;
}

export function aggregateDoctorPerformance(
  treatments: DoctorPerformanceTreatment[],
  payments: DoctorPerformancePayment[],
  appointments: DoctorPerformanceAppointment[],
  doctors: DoctorPerformanceSeed[],
  convertToHNL: (amount: number, currency?: string) => number,
  options: DoctorPerformanceAggregationOptions = {}
): DoctorPerformanceSummary[] {
  const groups = new Map<string, DoctorAccumulator>();
  const treatmentShares = new Map<string, Map<string, number>>();

  const ensureGroup = (name: string, specialty?: string | null): DoctorAccumulator => {
    const existing = groups.get(name);
    if (existing) return existing;
    const group: DoctorAccumulator = {
      name,
      specialty: specialty?.trim() || 'No especificada',
      uniquePatients: new Set(),
      treatments: 0,
      facturado: 0,
      cobrado: 0,
      citasAsignadas: 0,
      citasCompletadas: 0,
      citasCanceladas: 0,
      procedureCounts: new Map(),
    };
    groups.set(name, group);
    return group;
  };

  for (const doctor of doctors) {
    const name = normalizeDoctorName(doctor.name);
    const existing = groups.get(name);
    if (existing) {
      if (doctor.specialty?.trim()) existing.specialty = doctor.specialty.trim();
    } else {
      ensureGroup(name, doctor.specialty);
    }
  }

  const scopedName = options.doctorScopeName ? normalizeDoctorName(options.doctorScopeName) : null;
  const registerShares = (treatment: DoctorPerformanceTreatment) => {
    if (!treatmentShares.has(treatment.id)) {
      treatmentShares.set(treatment.id, buildDoctorShares(treatment, convertToHNL));
    }
  };

  for (const treatment of options.paymentTreatments || []) {
    registerShares(treatment);
  }

  let clinicFacturado = 0;

  for (const treatment of treatments) {
    const shares = buildDoctorShares(treatment, convertToHNL);
    treatmentShares.set(treatment.id, shares);
    const treatmentTotalHNL = convertToHNL(Number(treatment.total_final) || 0, treatment.moneda || undefined);
    clinicFacturado += treatmentTotalHNL;

    const details = Array.isArray(treatment.vista_tratamientos_realizados_detalles)
      ? treatment.vista_tratamientos_realizados_detalles
      : [];
    const proceduresByDoctor = new Map<string, Map<string, number>>();
    for (const detail of details) {
      const procedure = detail.nombre_tratamiento?.trim();
      if (!procedure) continue;
      const name = normalizeDoctorName(detail.doctor_name);
      const counts = proceduresByDoctor.get(name) || new Map<string, number>();
      counts.set(procedure, (counts.get(procedure) || 0) + (Number(detail.cantidad) || 1));
      proceduresByDoctor.set(name, counts);
    }

    for (const [name, share] of shares.entries()) {
      if (scopedName && name !== scopedName) continue;
      const group = ensureGroup(name);
      if (treatment.paciente_id) group.uniquePatients.add(String(treatment.paciente_id));
      group.treatments += 1;
      group.facturado += treatmentTotalHNL * share;
      for (const [procedure, count] of proceduresByDoctor.get(name) || []) {
        group.procedureCounts.set(procedure, (group.procedureCounts.get(procedure) || 0) + count);
      }
    }
  }

  for (const payment of payments) {
    const treatmentId = payment.tratamiento_completado_id;
    if (!treatmentId) continue;
    const shares = treatmentShares.get(treatmentId);
    if (!shares) continue;
    for (const [name, share] of shares.entries()) {
      if (scopedName && name !== scopedName) continue;
      const group = ensureGroup(name);
      group.cobrado += (Number(payment.amountHNL) || 0) * share;
    }
  }

  for (const appointment of appointments) {
    const rawDoctor = String(appointment.dentist || appointment.doctor_name || '').trim();
    if (!rawDoctor) continue;
    const name = normalizeDoctorName(rawDoctor);
    if (scopedName && name !== scopedName) continue;
    const group = ensureGroup(name);
    group.citasAsignadas += 1;
    const status = String(appointment.status || '').toLowerCase();
    if (ATTENDED_STATUSES.has(status)) {
      group.citasCompletadas += 1;
    } else if (CANCELLED_STATUSES.has(status)) {
      group.citasCanceladas += 1;
    }
  }

  return Array.from(groups.values())
    .filter((group) => group.uniquePatients.size > 0 || group.treatments > 0 || group.citasAsignadas > 0)
    .map((group) => {
      const facturado = roundMoney(group.facturado);
      const cobrado = roundMoney(group.cobrado);
      const pendiente = roundMoney(Math.max(0, facturado - cobrado));
      const pacientes = group.uniquePatients.size;
      return {
        name: group.name,
        specialty: group.specialty,
        pacientes,
        tratamientos: group.treatments,
        facturado,
        cobrado,
        pendiente,
        citasAsignadas: group.citasAsignadas,
        citasCompletadas: group.citasCompletadas,
        citasCanceladas: group.citasCanceladas,
        tasaCumplimiento:
          group.citasAsignadas > 0
            ? Math.round((group.citasCompletadas / group.citasAsignadas) * 100)
            : null,
        ticketPromedio: pacientes > 0 ? roundMoney(facturado / pacientes) : 0,
        topProcedimiento: pickTopProcedure(group.procedureCounts),
        participacionPct:
          clinicFacturado > 0 ? roundPercent((facturado / clinicFacturado) * 100) : 0,
      };
    })
    .sort((a, b) => {
      if (b.facturado !== a.facturado) return b.facturado - a.facturado;
      if (b.tratamientos !== a.tratamientos) return b.tratamientos - a.tratamientos;
      return a.name.localeCompare(b.name, 'es');
    });
}

export interface TodayActivityTreatmentItem {
  tratamiento_completado_id?: string | null;
  doctor_name?: string | null;
  paciente_id?: string | null;
}

export interface TodayActivityEvent {
  dentist?: string | null;
  patient_id?: string | null;
  status?: string | null;
}

/**
 * Per-doctor activity count for a single clinic-local day: DISTINCT treatments
 * performed (one per `tratamiento_completado_id`, no matter how many procedure
 * items belong to it) plus non-cancelled calendar events assigned to the
 * doctor. Events are deduped against treatments by patient slot — an event for
 * a patient the same doctor already treated that day is the same visit and
 * counts once. Keys are `normalizeDoctorNameForMatch` names.
 */
export function countTodayActivityPerDoctor(
  treatmentItems: ReadonlyArray<TodayActivityTreatmentItem>,
  events: ReadonlyArray<TodayActivityEvent>
): Map<string, number> {
  const treatmentsByDoctor = new Map<string, Set<string>>();
  const treatedPatientsByDoctor = new Map<string, Set<string>>();

  for (const item of treatmentItems) {
    const doctor = normalizeDoctorNameForMatch(item.doctor_name);
    if (!doctor) continue;
    const treatmentId = item.tratamiento_completado_id ? String(item.tratamiento_completado_id) : '';
    if (treatmentId) {
      const treatments = treatmentsByDoctor.get(doctor) || new Set<string>();
      treatments.add(treatmentId);
      treatmentsByDoctor.set(doctor, treatments);
    }
    const patientId = item.paciente_id ? String(item.paciente_id) : '';
    if (patientId) {
      const patients = treatedPatientsByDoctor.get(doctor) || new Set<string>();
      patients.add(patientId);
      treatedPatientsByDoctor.set(doctor, patients);
    }
  }

  const counts = new Map<string, number>();
  for (const [doctor, treatments] of treatmentsByDoctor) {
    counts.set(doctor, treatments.size);
  }
  for (const doctor of treatedPatientsByDoctor.keys()) {
    if (!counts.has(doctor)) counts.set(doctor, 0);
  }

  for (const event of events) {
    const doctor = normalizeDoctorNameForMatch(event.dentist);
    if (!doctor) continue;
    if (CANCELLED_STATUSES.has(String(event.status || '').toLowerCase())) continue;
    const patientId = event.patient_id ? String(event.patient_id) : '';
    if (patientId && treatedPatientsByDoctor.get(doctor)?.has(patientId)) continue;
    counts.set(doctor, (counts.get(doctor) || 0) + 1);
  }

  return counts;
}

export interface FeeSplitAggregationRow {
  payment_id?: string | null;
  doctor_name?: string | null;
  specialist_amount_hnl?: number | string | null;
  clinic_amount_hnl?: number | string | null;
  payout_status?: string | null;
}

export interface FeeSplitDoctorTotals {
  total: number;
  paid: number;
  pending: number;
  clinic: number;
}

/**
 * Payment ids eligible for fee-split (honorarios) aggregation.
 *
 * Every payment inside the reporting window is eligible — including
 * `saldo_positivo` credit applications. The cash-ledger filter
 * (isCashLedgerEntry) applies to Cobrado only: a specialist payout recorded
 * against a credit-backed payment is still a real clinic egreso and an
 * honorario earned, so its doctor_fee_splits row must be summed here.
 */
export function selectFeeSplitPaymentIds(
  payments: ReadonlyArray<{ id?: string | null }>,
): string[] {
  return payments
    .map((payment) => payment.id)
    .filter((id): id is string => Boolean(id));
}

/**
 * Sums doctor_fee_splits rows per trimmed doctor_name into
 * total/paid/pending/clinic HNL amounts. Rows with a blank doctor name are
 * skipped. Numeric strings (Supabase NUMERIC columns) are coerced and the
 * final amounts are rounded to cents.
 */
export function aggregateFeeSplitsByDoctor(
  splits: ReadonlyArray<FeeSplitAggregationRow>,
): Map<string, FeeSplitDoctorTotals> {
  const byDoctor = new Map<string, FeeSplitDoctorTotals>();

  for (const split of splits) {
    const key = String(split.doctor_name || '').trim();
    if (!key) continue;
    const totals = byDoctor.get(key) || { total: 0, paid: 0, pending: 0, clinic: 0 };
    const specialistAmount = Number(split.specialist_amount_hnl) || 0;
    totals.total += specialistAmount;
    if (split.payout_status === 'pagado') {
      totals.paid += specialistAmount;
    } else {
      totals.pending += specialistAmount;
    }
    totals.clinic += Number(split.clinic_amount_hnl) || 0;
    byDoctor.set(key, totals);
  }

  const roundMoney = (value: number) => Number(value.toFixed(2));
  for (const totals of byDoctor.values()) {
    totals.total = roundMoney(totals.total);
    totals.paid = roundMoney(totals.paid);
    totals.pending = roundMoney(totals.pending);
    totals.clinic = roundMoney(totals.clinic);
  }
  return byDoctor;
}
