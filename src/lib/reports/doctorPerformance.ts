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

function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function roundPercent(value: number): number {
  return Math.round((value + Number.EPSILON) * 10) / 10;
}

function buildDoctorShares(
  treatment: DoctorPerformanceTreatment,
  convertToHNL: (amount: number, currency?: string) => number
): Map<string, number> {
  const details = Array.isArray(treatment.vista_tratamientos_realizados_detalles)
    ? treatment.vista_tratamientos_realizados_detalles
    : [];
  const weights = new Map<string, number>();

  for (const detail of details) {
    const name = normalizeDoctorName(detail.doctor_name);
    const lineAmount =
      convertToHNL(Number(detail.precio_final) || 0, treatment.moneda || undefined) *
      (Number(detail.cantidad) || 1);
    weights.set(name, (weights.get(name) || 0) + Math.max(0, lineAmount));
  }

  if (weights.size === 0) {
    weights.set(UNASSIGNED_DOCTOR, 1);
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
