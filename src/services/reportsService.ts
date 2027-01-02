import { supabase as browserSupabase, createServiceClient } from '../lib/supabase';
import { fetchAllPages } from '../lib/supabase/pagination';
import {
  aggregateDoctorPerformance,
  aggregateFeeSplitsByDoctor,
  buildDoctorShares,
  countTodayActivityPerDoctor,
  normalizeDoctorNameForMatch,
  selectFeeSplitPaymentIds,
  type DoctorPerformanceAppointment,
  type DoctorPerformancePayment,
  type DoctorPerformanceSeed,
  type DoctorPerformanceSummary,
  type DoctorPerformanceTreatment,
  type FeeSplitDoctorTotals,
} from '../lib/reports/doctorPerformance';
import {
  isAdvanceConceptEntry,
  isCashLedgerEntry,
  isGiftCertificateSettlementEntry,
  isNonCashSettlementEntry
} from './paymentAdvance';
import { getClinicTodayKey } from '../lib/reports/dateRange';
import {
  applyOptionalLocationFilter,
  dedupeById,
  fetchDoctorAssociatedPaymentIds,
  fetchDoctorAssociatedTreatmentIds,
  fetchTreatmentsByIds,
  type TreatmentStatusRow,
} from '../lib/reports/doctorScope';
import {
  calculateCardProcessingFee,
  calculateNetFlow,
  getCardProcessingFeeRate,
  type NetFlowTotals,
} from '../lib/reports/netFlow';

const supabase = typeof window === 'undefined' ? createServiceClient() : browserSupabase;

const CLINIC_TIME_ZONE = 'America/Tegucigalpa';

function toClinicDateKey(value: unknown): string {
  const raw = String(value || '').trim();
  if (!raw) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return raw.slice(0, 10);
  return parsed.toLocaleDateString('en-CA', { timeZone: CLINIC_TIME_ZONE });
}

function toDateOnlyKey(value: unknown): string {
  const raw = String(value || '').trim();
  const match = raw.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : toClinicDateKey(raw);
}

function addDateKeyDays(dateKey: string, days: number): string {
  const date = new Date(`${dateKey}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function resolvePatientPeriodBounds(startDate?: string, endDate?: string): { periodStart: string; periodEnd: string } {
  const periodEnd = toClinicDateKey(endDate) || getClinicTodayKey();
  const periodStart = toClinicDateKey(startDate) || addDateKeyDays(periodEnd, -30);
  return { periodStart, periodEnd };
}

function isDateWithinPeriod(value: string | null | undefined, periodStart: string, periodEnd: string): boolean {
  if (!value) return false;
  const dateKey = toClinicDateKey(value);
  return Boolean(dateKey) && dateKey >= periodStart && dateKey <= periodEnd;
}

function enumerateDateKeys(startDate: string, endDate: string): string[] {
  const keys: string[] = [];
  const start = new Date(`${startDate}T00:00:00.000Z`);
  const end = new Date(`${endDate}T00:00:00.000Z`);
  for (let d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
    keys.push(d.toISOString().slice(0, 10));
  }
  return keys;
}

function formatOverviewLabel(dateKey: string): string {
  const date = new Date(`${dateKey}T12:00:00.000Z`);
  return date.toLocaleDateString('es-HN', { day: '2-digit', month: 'short', timeZone: 'UTC' });
}

function formatHnl(value: number): string {
  return new Intl.NumberFormat('es-HN', {
    style: 'currency',
    currency: 'HNL',
    maximumFractionDigits: 0,
  }).format(Number(value) || 0);
}

// --- Supabase row shapes ---

interface TreatmentCompletadoRow {
  id: string;
  fecha_cita: string;
  total_final: number;
  monto_pagado: number;
  moneda?: string;
  paciente_id: string;
  patients?: { doctor: string }[];
  vista_tratamientos_realizados_detalles?: TreatmentDetailRow[];
}

interface TreatmentDetailRow {
  doctor_name: string;
  nombre_tratamiento: string;
  precio_final: number;
  cantidad: number;
  tratamiento_completado_id: string;
  creado_en: string;
}

interface TreatmentAttributionRow extends DoctorPerformanceTreatment {
  patients?: Array<{ doctor?: string | null }> | { doctor?: string | null } | null;
}

interface PatientRow {
  paciente_id: string;
  nombre_completo: string;
  numero_identidad: string;
  telefono: string;
  doctor: string;
  fecha_inicio: string;
  edad?: number;
  sexo?: string;
  /** FK to public.doctors(id) (uuid). Doctor who owns this patient record. */
  doctor_id?: string | null;
  /** FK to public.clinic_locations(id) (uuid). Clinic location where registered. */
  location_id?: string | null;
}

interface PaymentRow {
  id?: string;
  fecha_pago: string;
  monto_pago: number;
  metodo_pago: string;
  tratamiento_completado_id: string | null;
  paciente_id?: string;
  moneda_original?: string;
  moneda?: string;
  monto_convertido?: number;
  moneda_conversion?: string;
  tasa_conversion?: number;
  esSaldoPositivo?: boolean;
  esTarjetaDeRegalo?: boolean;
  location_id?: string | null;
}

interface PresupuestoRow {
  patient_id: string;
  total_amount: number;
  status: string;
  quote_date: string;
}

interface DoctorFeeSplitRow {
  doctor_name: string;
  specialist_amount_hnl: number;
  clinic_amount_hnl: number;
  payout_status: string;
}

interface OverviewTreatmentRow {
  id: string;
  fecha_cita: string;
  paciente_id: string | null;
}

interface OverviewBilledDetailRow {
  id?: string;
  precio_final?: number | null;
  cantidad?: number | null;
  doctor_name?: string | null;
  tratamiento_completado_id?: string | null;
  tratamientos_completados?:
    | { fecha_cita?: string | null; location_id?: string | null }
    | Array<{ fecha_cita?: string | null; location_id?: string | null }>
    | null;
}

// --- Internal accumulator types ---

interface ReportGroup {
  date: string;
  patients: Set<string>;
  treatments: number;
  revenue: number;
  doctors: Set<string>;
}

// --- Exported interface types ---

export interface ReportData {
  date: string;
  patients: number;
  treatments: number;
  revenue: number;
  doctors: number;
}

export type DoctorPerformance = DoctorPerformanceSummary;

export interface TreatmentType {
  name: string;
  count: number;
  revenue: number;
  percentage: number;
}

export interface BudgetData {
  category: string;
  budgeted: number;
  actual: number;
  variance: number;
}

export interface PatientStats {
  totalPatients: number;
  newPatients: number;
  returningPatients: number;
  activePatients: number;
}

export interface RevenueStats {
  totalRevenue: number;
  totalTreatments: number;
  averageRevenuePerTreatment: number;
}

export interface AgeCategories {
  '0-17': number;
  '18-25': number;
  '26-35': number;
  '36-45': number;
  '46-55': number;
  '56-65': number;
  '65+': number;
}

export interface PatientDemographics {
  averageAge: number;
  genderDistribution: { masculino: number; femenino: number };
  ageCategories: AgeCategories;
}

export interface PatientAnalytics {
  paciente_id: string;
  nombre: string;
  identidad: string;
  telefono: string;
  doctor: string;
  fechaInicio: string;
  totalTreatments: number;
  totalSpent: number;
  totalPaid: number;
  outstandingBalance: number;
  paymentPercentage: number;
  averageSpent: number;
  lastVisit: string;
  pendingBudgets: number;
  acceptedBudgets: number;
  status: string;
  edad?: number;
  sexo?: string;
}

export interface TreatmentFinancialSummaryItem {
  nombre: string;
  cantidad: number;
  totalIngresos: number;
  promedioPorTratamiento: number;
}

export interface FinancialTransaction {
  fecha: string;
  paciente: string;
  totalPagado: number;
  totalNeto: number;
  monedaOriginal: string;
  moneda: string;
  metodoPago: string;
  tratamiento: string;
  esSaldoPositivo?: boolean;
  esTarjetaDeRegalo?: boolean;
  esPagoAdelantado?: boolean;
}

export interface PaymentStatusSummary {
  paidFully: { count: number; total: number };
  partiallyPaid: { count: number; total: number };
  unpaid: { count: number; total: number };
  total: number;
  totalRevenue: number;
}

export interface OverviewSummaryDeltaKpi {
  value: number;
  deltaPercent: number | null;
}

export interface OverviewSummaryTratamientosKpi extends OverviewSummaryDeltaKpi {
  promedio: number;
}

export interface OverviewSummaryInsight {
  type: 'opportunity' | 'optimization' | 'info';
  title: string;
  description: string;
}

export interface OverviewSummaryPoint {
  date: string;
  label: string;
  ingresos: number;
  facturado: number;
  pacientesAtendidos: number;
  pacientesRegistrados?: number;
  tratamientosCompletados: number;
  tratamientosIndividuales: number;
  citasProgramadas: number;
}

export interface OverviewSummary {
  kpis: {
    ingresos: OverviewSummaryDeltaKpi;
    pacientes: OverviewSummaryDeltaKpi;
    tratamientos: OverviewSummaryTratamientosKpi;
    netFlow?: NetFlowTotals;
    outstandingBalances?: {
      value: number;
      totalOutstandingHNL: number;
      patientsWithBalance: number;
    };
  };
  series: OverviewSummaryPoint[];
  insights: OverviewSummaryInsight[];
}

export class ReportsService {
  /** Fallback USD → HNL exchange rate used when no stored rate is available. */
  private static readonly USD_TO_HNL_RATE = 26.83;

  /** Convert an amount from its source currency to HNL for reporting. */
  private static toHNL(amount: number, currency?: string, rate?: number): number {
    const amt = Number(amount) || 0;
    const cur = (currency || 'HNL').toUpperCase();
    if (amt === 0 || cur === 'HNL') return amt;
    if (cur === 'USD') {
      const r = rate && rate > 0 ? rate : this.USD_TO_HNL_RATE;
      return amt * r;
    }
    return amt;
  }

  /**
   * Convert a payment's amount to HNL.
   * Prefers computing from (monto_pago, moneda, tasa_conversion) rather than trusting
   * the stored monto_convertido, which may be recorded unconverted (e.g. 200 USD stored
   * as 200 with moneda_conversion=HNL instead of 5,366).
   */
  private static paymentToHNL(
    montoPago: number,
    moneda?: string,
    _montoConvertido?: number,
    monedaConversion?: string,
    tasaConversion?: number
  ): number {
    const monto = Number(montoPago) || 0;
    const original = (moneda || 'HNL').toUpperCase();
    const target = (monedaConversion || '').toUpperCase() || 'HNL';
    if (original === target) return monto;
    if (original === 'USD' && target === 'HNL') {
      const tasa = Number(tasaConversion) || 0;
      return tasa > 0 ? monto * tasa : monto * this.USD_TO_HNL_RATE;
    }
    return this.toHNL(monto, original, Number(tasaConversion) || undefined);
  }

  /** Resolve doctor display name from email or user ID. Returns null if not found. */
  private static async resolveDoctorName(doctorEmail?: string, doctorUserId?: string): Promise<string | null> {
    if (!doctorEmail && !doctorUserId) return null;
    let doctorName: string | null = null;
    if (doctorEmail) {
      const { data } = await supabase.from('doctors').select('name').eq('user_email', doctorEmail).single();
      if (data) doctorName = data.name;
    }
    if (!doctorName && doctorUserId) {
      const { data } = await supabase.from('doctors').select('name').eq('user_id', doctorUserId).single();
      if (data) doctorName = data.name;
    }
    return doctorName;
  }

  /** Resolve doctors.id from email or user ID for RPC doctor scoping. */
  private static async resolveDoctorId(doctorEmail?: string, doctorUserId?: string): Promise<string | null> {
    if (!doctorEmail && !doctorUserId) return null;
    let doctorId: string | null = null;
    if (doctorEmail) {
      const { data } = await supabase.from('doctors').select('id').eq('user_email', doctorEmail).single();
      if (data) doctorId = data.id;
    }
    if (!doctorId && doctorUserId) {
      const { data } = await supabase.from('doctors').select('id').eq('user_id', doctorUserId).single();
      if (data) doctorId = data.id;
    }
    return doctorId;
  }

  /**
   * Resolve full doctor context for payment scoping: display name, doctors.id
   * (uuid), and patient IDs where this doctor is the patient's primary doctor.
   * Returns null name when the doctor cannot be resolved (fail-closed).
   */
  private static async resolveDoctorContext(
    doctorEmail?: string,
    doctorUserId?: string
  ): Promise<{ doctorName: string | null; doctorId: string | null; patientIds: string[] }> {
    let doctorName: string | null = null;
    let doctorId: string | null = null;
    let patientIds: string[] = [];

    if (doctorEmail) {
      const { data } = await supabase.from('doctors').select('id, name').eq('user_email', doctorEmail).single();
      if (data) {
        doctorId = data.id;
        doctorName = data.name;
      }
    }
    if (!doctorId && doctorUserId) {
      const { data } = await supabase.from('doctors').select('id, name').eq('user_id', doctorUserId).single();
      if (data) {
        doctorId = data.id;
        doctorName = data.name;
      }
    }

    if (doctorName) {
      const { data: patients } = await supabase
        .from('patients')
        .select('paciente_id')
        .eq('doctor', doctorName);
      patientIds = (patients || []).map((p: { paciente_id: string }) => p.paciente_id);
    }

    return { doctorName, doctorId, patientIds };
  }

  /**
   * Get treatment IDs associated with a doctor: treatments where this doctor is
   * the patient's primary doctor, plus treatments where this doctor performed
   * procedures (via vista_tratamientos_realizados_detalles.doctor_name). A
   * doctor may perform procedures on a patient whose primary doctor is someone
   * else, so both sources are combined.
   */
  private static async getDoctorAssociatedTreatmentIds(doctorName?: string | null): Promise<string[]> {
    return fetchDoctorAssociatedTreatmentIds(supabase, doctorName);
  }

  /**
   * Get payment IDs that have doctor_fee_splits belonging to this doctor
   * (doctors.id uuid). Covers payments where the doctor earned a specialist
   * split even if they are not the patient's primary doctor.
   */
  private static async getDoctorAssociatedPaymentIds(doctorId?: string | null): Promise<string[]> {
    return fetchDoctorAssociatedPaymentIds(supabase, doctorId);
  }

  private static async getPatientRegistrationStats(
    startDate: string,
    endDate: string,
    doctorId?: string | null,
    doctorName?: string | null,
    locationId?: string
  ): Promise<{ total: number; byDay: Map<string, number> }> {
    const rows = await fetchAllPages<{ paciente_id: string; fecha_inicio: string | null }>(
      async (from, to) => {
        let q = supabase
          .from('patients')
          .select('paciente_id, fecha_inicio')
          .gte('fecha_inicio', startDate)
          .lte('fecha_inicio', endDate)
          .order('paciente_id', { ascending: true })
          .range(from, to);
        if (locationId) {
          q = q.eq('location_id', locationId);
        }
        if (doctorId) {
          q = q.eq('doctor_id', doctorId);
        } else if (doctorName) {
          q = q.eq('doctor', doctorName);
        }
        const { data, error } = await q;
        if (error) throw error;
        return (data || []) as { paciente_id: string; fecha_inicio: string | null }[];
      }
    );

    const byDay = new Map<string, number>();
    let total = 0;
    for (const row of rows) {
      const dateKey = toClinicDateKey(row.fecha_inicio);
      if (!dateKey || dateKey < startDate || dateKey > endDate) continue;
      total++;
      byDay.set(dateKey, (byDay.get(dateKey) || 0) + 1);
    }
    return { total, byDay };
  }

  private static async getOverviewTreatmentRows(
    startDate: string,
    endDate: string,
    doctorId?: string | null,
    doctorName?: string | null,
    locationId?: string
  ): Promise<OverviewTreatmentRow[]> {
    const hasDoctorFilter = Boolean(doctorId || doctorName);
    const select = hasDoctorFilter
      ? 'id, fecha_cita, paciente_id, patients!inner(doctor_id, doctor)'
      : 'id, fecha_cita, paciente_id';
    const endExclusive = `${addDateKeyDays(endDate, 1)}T00:00:00.000Z`;
    const rows = await fetchAllPages<OverviewTreatmentRow>(async (from, to) => {
      let q = supabase
        .from('tratamientos_completados')
        .select(select)
        .gte('fecha_cita', `${startDate}T00:00:00.000Z`)
        .lt('fecha_cita', endExclusive)
        .order('id', { ascending: true })
        .range(from, to);
      if (doctorId) {
        q = q.eq('patients.doctor_id', doctorId);
      } else if (doctorName) {
        q = q.eq('patients.doctor', doctorName);
      }
      if (locationId) {
        q = q.eq('location_id', locationId);
      }
      const { data, error } = await q;
      if (error) throw error;
      return (data || []) as unknown as OverviewTreatmentRow[];
    });
    return rows.filter((row) => {
      const dateKey = toDateOnlyKey(row.fecha_cita);
      return dateKey >= startDate && dateKey <= endDate;
    });
  }

  private static async getOverviewBilledDetails(
    startDate: string,
    endDate: string,
    doctorName?: string | null,
    locationId?: string
  ): Promise<OverviewBilledDetailRow[]> {
    const endExclusive = `${addDateKeyDays(endDate, 1)}T00:00:00.000Z`;
    const rows = await fetchAllPages<OverviewBilledDetailRow>(async (from, to) => {
      let q = supabase
        .from('vista_tratamientos_realizados_detalles')
        .select('id, precio_final, cantidad, doctor_name, tratamiento_completado_id, tratamientos_completados!inner(fecha_cita, location_id)')
        .gte('tratamientos_completados.fecha_cita', `${startDate}T00:00:00.000Z`)
        .lt('tratamientos_completados.fecha_cita', endExclusive)
        .order('id', { ascending: true })
        .range(from, to);
      if (locationId) {
        q = q.eq('tratamientos_completados.location_id', locationId);
      }
      if (doctorName) {
        q = q.eq('doctor_name', doctorName);
      }
      const { data, error } = await q;
      if (error) throw error;
      return (data || []) as unknown as OverviewBilledDetailRow[];
    });
    return rows.filter((row) => {
      const treatment = Array.isArray(row.tratamientos_completados)
        ? row.tratamientos_completados[0]
        : row.tratamientos_completados;
      const dateKey = toDateOnlyKey(treatment?.fecha_cita);
      return dateKey >= startDate && dateKey <= endDate;
    });
  }

  /**
   * Read-only RPC wrapper for the overview summary. Falls back to null on any
   * error so callers can keep using the TypeScript implementation.
   */
  private static async callOverviewSummaryRpc(
    startDate: string,
    endDate: string,
    doctorId: string | null,
    locationId: string | null
  ): Promise<{
    ingresos: number;
    facturado: number;
    pacientes: number;
    tratamientos: number;
    promedio: number;
    prior_ingresos: number;
    prior_pacientes: number;
    prior_tratamientos: number;
    cuentas_por_cobrar: number;
    pacientes_con_saldo: number;
    series: Array<{
      date: string;
      label: string;
      ingresos: number;
      facturado: number;
      pacientes_atendidos: number;
      tratamientos_completados: number;
      citas_programadas: number;
    }>;
  } | null> {
    try {
      const { data, error } = await supabase.rpc('get_reports_overview_summary', {
        p_start: startDate,
        p_end: endDate,
        p_doctor_id: doctorId ?? null,
        p_location_id: locationId ?? null,
      });
      if (error) throw error;
      const payload = data as {
        ingresos?: number;
        facturado?: number;
        pacientes?: number;
        tratamientos?: number;
        promedio?: number;
        prior_ingresos?: number;
        prior_pacientes?: number;
        prior_tratamientos?: number;
        cuentas_por_cobrar?: number;
        pacientes_con_saldo?: number;
        series?: Array<{
          date: string;
          label: string;
          ingresos?: number;
          facturado?: number;
          pacientes_atendidos?: number;
          tratamientos_completados?: number;
          citas_programadas?: number;
        }>;
      } | null;
      if (!payload) return null;
      return {
        ingresos: Number(payload.ingresos || 0),
        facturado: Number(payload.facturado || 0),
        pacientes: Number(payload.pacientes || 0),
        tratamientos: Number(payload.tratamientos || 0),
        promedio: Number(payload.promedio || 0),
        prior_ingresos: Number(payload.prior_ingresos || 0),
        prior_pacientes: Number(payload.prior_pacientes || 0),
        prior_tratamientos: Number(payload.prior_tratamientos || 0),
        cuentas_por_cobrar: Number(payload.cuentas_por_cobrar || 0),
        pacientes_con_saldo: Number(payload.pacientes_con_saldo || 0),
        series: (payload.series || []).map((s) => ({
          date: s.date,
          label: s.label,
          ingresos: Number(s.ingresos || 0),
          facturado: Number(s.facturado || 0),
          pacientes_atendidos: Number(s.pacientes_atendidos || 0),
          tratamientos_completados: Number(s.tratamientos_completados || 0),
          citas_programadas: Number(s.citas_programadas || 0),
        })),
      };
    } catch (error) {
      console.error('Overview summary RPC unavailable, falling back to JS:', error);
      return null;
    }
  }

  /**
   * Read-only RPC wrapper for doctor performance. Falls back to null on any
   * error so callers can keep using the TypeScript implementation.
   */
  private static async callDoctorPerformanceRpc(
    startDate: string,
    endDate: string,
    locationId: string | null
  ): Promise<
    Array<{
      doctorId: string;
      doctorName: string;
      specialty: string | null;
      citasCompletadas: number;
      pacientes: number;
      tratamientos: number;
      facturado: number;
      cobrado: number;
      honorariosTotalHnl: number;
      honorariosPagadoHnl: number;
      honorariosPendienteHnl: number;
      retencionClinicaHnl: number;
    }> | null
  > {
    try {
      const { data, error } = await supabase.rpc('get_reports_doctor_performance', {
        p_start: startDate,
        p_end: endDate,
        p_location_id: locationId,
      });
      if (error) throw error;
      const rows = (data as Array<{
        doctorId?: string;
        doctorName: string;
        specialty?: string | null;
        citasCompletadas?: number;
        pacientes?: number;
        tratamientos?: number;
        facturado?: number;
        cobrado?: number;
        honorariosTotalHnl?: number;
        honorariosPagadoHnl?: number;
        honorariosPendienteHnl?: number;
        retencionClinicaHnl?: number;
      }> | null) || [];
      return rows.map((r) => ({
        doctorId: r.doctorId ?? '',
        doctorName: r.doctorName ?? '',
        specialty: r.specialty ?? null,
        citasCompletadas: Number(r.citasCompletadas || 0),
        pacientes: Number(r.pacientes || 0),
        tratamientos: Number(r.tratamientos || 0),
        facturado: Number(r.facturado || 0),
        cobrado: Number(r.cobrado || 0),
        honorariosTotalHnl: Number(r.honorariosTotalHnl || 0),
        honorariosPagadoHnl: Number(r.honorariosPagadoHnl || 0),
        honorariosPendienteHnl: Number(r.honorariosPendienteHnl || 0),
        retencionClinicaHnl: Number(r.retencionClinicaHnl || 0),
      }));
    } catch (error) {
      console.error('Doctor performance RPC unavailable, falling back to JS:', error);
      return null;
    }
  }

  /**
   * Fetch payments within a date range, optionally restricted to one doctor's
   * treatments. cashOnly=true applies isCashLedgerEntry (Cobrado/income
   * figures exclude saldo_positivo / advance-concept entries); cashOnly=false
   * returns every in-range payment including saldo_positivo credit
   * applications — used to scope doctor_fee_splits (honorarios), which must
   * count credit-backed specialist payouts.
   */
  private static async fetchPaymentsInRange(
    startDate: string,
    endDate: string,
    cashOnly: boolean,
    doctorEmail?: string,
    doctorUserId?: string,
    locationId?: string
  ): Promise<PaymentRow[]> {
    const hasDoctorScope = Boolean(doctorEmail || doctorUserId);
    const isDateKey = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);
    const dateKeyRange = isDateKey(startDate) && isDateKey(endDate);
    // Date-key ranges are inclusive clinic-local days. fecha_pago is timestamptz,
    // so compare against [local midnight, next local midnight) in UTC (UTC-6).
    const startFilter = dateKeyRange
      ? new Date(`${startDate}T06:00:00.000Z`).toISOString()
      : startDate;
    const endFilter = dateKeyRange
      ? new Date(`${addDateKeyDays(endDate, 1)}T06:00:00.000Z`).toISOString()
      : endDate;
    let treatmentIds: string[] | null = null;
    let directPaymentIds: string[] | null = null;
    let doctorPatientIds: string[] = [];
    if (hasDoctorScope) {
      const ctx = await this.resolveDoctorContext(doctorEmail, doctorUserId);
      if (!ctx.doctorName) return [];
      treatmentIds = await this.getDoctorAssociatedTreatmentIds(ctx.doctorName);
      directPaymentIds = await this.getDoctorAssociatedPaymentIds(ctx.doctorId);
      doctorPatientIds = ctx.patientIds || [];
      if (treatmentIds.length === 0 && directPaymentIds.length === 0 && doctorPatientIds.length === 0) return [];
    }

    if (!treatmentIds && !directPaymentIds) {
      // No doctor scope: admin / tech_support see all payments (location-filtered).
      const rows = await fetchAllPages<PaymentRow>(async (from, to) => {
        let query = supabase
          .from('payments')
          .select('id, paciente_id, fecha_pago, monto_pago, metodo_pago, tratamiento_completado_id, moneda, monto_convertido, moneda_conversion, tasa_conversion')
          .gte('fecha_pago', startFilter);
        query = dateKeyRange
          ? query.lt('fecha_pago', endFilter)
          : query.lte('fecha_pago', endFilter);
        if (locationId) {
          query = query.eq('location_id', locationId);
        }
        const { data, error } = await query
          .order('id', { ascending: true })
          .range(from, to);
        if (error) throw error;
        return (data || []) as PaymentRow[];
      });
      return cashOnly ? rows.filter(isCashLedgerEntry) : rows;
    }

    // Doctor scope: fetch payments for associated treatments AND directly-linked
    // fee-split payments, then merge. Both paths are location-filtered.
    const treatmentPayments: PaymentRow[] = treatmentIds && treatmentIds.length > 0
      ? await this.batchInQuery<PaymentRow>(
        'payments',
        'id, paciente_id, fecha_pago, monto_pago, metodo_pago, tratamiento_completado_id, moneda, monto_convertido, moneda_conversion, tasa_conversion',
        'tratamiento_completado_id',
        treatmentIds,
        (q) => {
          const withStart = q.gte('fecha_pago', startFilter);
          let filtered = dateKeyRange
            ? withStart.lt('fecha_pago', endFilter)
            : withStart.lte('fecha_pago', endFilter);
          if (locationId) {
            filtered = filtered.eq('location_id', locationId);
          }
          return filtered;
        }
      )
      : [];

    const directPayments: PaymentRow[] = directPaymentIds && directPaymentIds.length > 0
      ? await (async () => {
        const allRows: PaymentRow[] = [];
        const batchSize = 50;
        for (let i = 0; i < directPaymentIds.length; i += batchSize) {
          const batch = directPaymentIds.slice(i, i + batchSize);
          const { data, error } = await supabase
            .from('payments')
            .select('id, paciente_id, fecha_pago, monto_pago, metodo_pago, tratamiento_completado_id, moneda, monto_convertido, moneda_conversion, tasa_conversion, location_id')
            .in('id', batch)
            .gte('fecha_pago', startFilter);
          if (error) throw error;
          const filtered = (data || []).filter((p: PaymentRow) => {
            const fp = new Date(p.fecha_pago).getTime();
            return fp >= new Date(startFilter).getTime() &&
              (!dateKeyRange || fp < new Date(endFilter).getTime()) &&
              (!locationId || p.location_id === locationId);
          });
          allRows.push(...filtered);
        }
        return allRows;
      })()
      : [];

    const advancePayments: PaymentRow[] = hasDoctorScope && doctorPatientIds.length > 0
      ? await this.batchInQuery<PaymentRow>(
        'payments',
        'id, paciente_id, fecha_pago, monto_pago, metodo_pago, tratamiento_completado_id, moneda, monto_convertido, moneda_conversion, tasa_conversion',
        'paciente_id',
        doctorPatientIds,
        (q) => {
          const withStart = q.is('tratamiento_completado_id', null).gte('fecha_pago', startFilter);
          let filtered = dateKeyRange
            ? withStart.lt('fecha_pago', endFilter)
            : withStart.lte('fecha_pago', endFilter);
          if (locationId) {
            filtered = filtered.eq('location_id', locationId);
          }
          return filtered;
        }
      )
      : [];

    const payments = [...treatmentPayments, ...directPayments, ...advancePayments];
    const uniquePayments = dedupeById(payments);
    uniquePayments.sort((a, b) => new Date(b.fecha_pago).getTime() - new Date(a.fecha_pago).getTime());

    return cashOnly ? uniquePayments.filter(isCashLedgerEntry) : uniquePayments;
  }

  /**
   * Cash payments only (excludes saldo_positivo / advance-concept entries)
   * within a date range, optionally restricted to one doctor's treatments.
   */
  private static async getCashPaymentsInRange(
    startDate: string,
    endDate: string,
    doctorEmail?: string,
    doctorUserId?: string,
    locationId?: string
  ): Promise<PaymentRow[]> {
    return this.fetchPaymentsInRange(startDate, endDate, true, doctorEmail, doctorUserId, locationId);
  }

  /** Cash actually received (HNL) within a date range — used by income figures. */
  static async getCashReceivedInRange(startDate: string, endDate: string): Promise<number> {
    try {
      const payments = await this.getCashPaymentsInRange(startDate, endDate);
      return payments.reduce(
        (sum, p) => sum + this.paymentToHNL(p.monto_pago, p.moneda, p.monto_convertido, p.moneda_conversion, p.tasa_conversion),
        0
      );
    } catch (error) {
      console.error('Error fetching cash received in range:', error);
      return 0;
    }
  }

  /**
   * Daily cash received (HNL) series for dashboards.
   * Reuses the same cash-ledger rules as reports (isCashLedgerEntry + paymentToHNL).
   */
  static async getDailyCashFlowSeries(
    startDate: string,
    endDate: string,
    doctorEmail?: string,
    doctorUserId?: string
  ): Promise<Array<{ date: string; ingresos: number }>> {
    try {
      const payments = await this.getCashPaymentsInRange(startDate, endDate, doctorEmail, doctorUserId);
      const byDate = new Map<string, number>();

      for (const payment of payments) {
        // Date-only values stay on their stored date. Timestamps are bucketed
        // by the clinic-local day so a late-evening payment cannot shift into
        // the next UTC day.
        const rawFecha = String(payment.fecha_pago || '').trim();
        const date = /^\d{4}-\d{2}-\d{2}$/.test(rawFecha)
          ? rawFecha
          : new Date(payment.fecha_pago).toLocaleDateString('en-CA', { timeZone: CLINIC_TIME_ZONE });
        const amount = this.paymentToHNL(
          payment.monto_pago,
          payment.moneda,
          payment.monto_convertido,
          payment.moneda_conversion,
          payment.tasa_conversion
        );
        byDate.set(date, (byDate.get(date) || 0) + amount);
      }

      const series: Array<{ date: string; ingresos: number }> = [];
      const cursor = new Date(`${startDate.slice(0, 10)}T00:00:00.000Z`);
      const end = new Date(`${endDate.slice(0, 10)}T00:00:00.000Z`);
      for (let d = new Date(cursor); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
        const key = d.toISOString().split('T')[0];
        series.push({ date: key, ingresos: Number((byDate.get(key) || 0).toFixed(2)) });
      }

      return series;
    } catch (error) {
      console.error('Error fetching daily cash flow series:', error);
      return [];
    }
  }

  /**
   * Cash income (HNL) for the clinic-local month containing `clinicTodayKey`
   * ('2026-12-15' → [2026-12-01, 2027-01-01)). Reuses the same cash-ledger rules
   * as reports (isCashLedgerEntry + paymentToHNL), optionally restricted to one
   * doctor's treatments.
   */
  static async getMonthlyCashIncome(
    clinicTodayKey: string,
    doctorEmail?: string,
    doctorUserId?: string
  ): Promise<number> {
    try {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(clinicTodayKey || '').slice(0, 10));
      if (!m) return 0;
      const monthStart = `${m[1]}-${m[2]}-01`;
      const nextMonthStart = new Date(Date.UTC(Number(m[1]), Number(m[2]), 1)).toISOString().split('T')[0];
      const clinicMonthStart = new Date(`${monthStart}T06:00:00.000Z`).toISOString();
      const clinicMonthEnd = new Date(`${nextMonthStart}T06:00:00.000Z`).toISOString();

      const hasDoctorScope = Boolean(doctorEmail || doctorUserId);
      let treatmentIds: string[] | null = null;
      if (hasDoctorScope) {
        const doctorName = await this.resolveDoctorName(doctorEmail, doctorUserId);
        if (!doctorName) return 0;
        const { data: treatments, error: treatmentsError } = await supabase
          .from('tratamientos_completados')
          .select('id, patients!inner(doctor)')
          .eq('patients.doctor', doctorName);
        if (treatmentsError) throw treatmentsError;
        treatmentIds = treatments?.map((t: { id: string }) => t.id) || [];
        if (treatmentIds.length === 0) return 0;
      }

      const reduceToHNL = (rows: PaymentRow[]) =>
        rows.filter(isCashLedgerEntry).reduce(
          (sum, p) => sum + this.paymentToHNL(p.monto_pago, p.moneda, p.monto_convertido, p.moneda_conversion, p.tasa_conversion),
          0
        );

      // metodo_pago must be selected: isCashLedgerEntry/isNonCashSettlementEntry
      // read it to exclude non-cash references (saldo_positivo credit
      // applications and gift-certificate settlements), which were already
      // counted as cash when the value originally entered the clinic.
      if (!treatmentIds) {
        const { data, error } = await supabase
          .from('payments')
          .select('monto_pago, metodo_pago, moneda, monto_convertido, moneda_conversion, tasa_conversion')
          .gte('fecha_pago', clinicMonthStart)
          .lt('fecha_pago', clinicMonthEnd);
        if (error) throw error;
        return reduceToHNL((data || []) as PaymentRow[]);
      }

      const payments = await this.batchInQuery<PaymentRow>(
        'payments',
        'monto_pago, metodo_pago, moneda, monto_convertido, moneda_conversion, tasa_conversion',
        'tratamiento_completado_id',
        treatmentIds,
        (q) => q.gte('fecha_pago', clinicMonthStart).lt('fecha_pago', clinicMonthEnd)
      );
      return reduceToHNL(payments);
    } catch (error) {
      console.error('Error fetching monthly cash income:', error);
      return 0;
    }
  }

  /**
   * Revenue (HNL) during the clinic-local month containing `clinicTodayKey`,
   * attributed to the doctor who actually performed each treatment item
   * (`vista_tratamientos_realizados_detalles.doctor_name`, the "Tratado por"
   * field), proportional to each item's share of the treatment total. Items
   * without a performing doctor — and treatments with no items at all — fall
   * back to the parent record's doctor (`patients.doctor`).
   *
    * Cash payments use the same cash-ledger rules as getMonthlyCashIncome
    * (isCashLedgerEntry + paymentToHNL). Non-cash references (saldo_positivo
    * credit applications and gift-certificate settlements) are included like
    * the /reports honorarios rule: the underlying value was already counted as
    * clinic cash when it entered the clinic, so only the doctor's earned split
    * fee (doctor_fee_splits.specialist_amount_hnl) is attributed — the
    * settlement amount itself is never double-counted.
   * Returns a map keyed by trimmed doctor name; payments not linked to a
   * treatment cannot be attributed to a performing doctor and are skipped.
   */
  static async getMonthlyCashIncomeByPerformingDoctor(clinicTodayKey: string): Promise<Map<string, number>> {
    const byDoctor = new Map<string, number>();
    try {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(clinicTodayKey || '').slice(0, 10));
      if (!m) return byDoctor;
      const monthStart = `${m[1]}-${m[2]}-01`;
      const lastDayOfMonth = new Date(Date.UTC(Number(m[1]), Number(m[2]), 0)).getUTCDate();
      const monthEnd = `${m[1]}-${m[2]}-${String(lastDayOfMonth).padStart(2, '0')}`;

      // cashOnly=false: non-cash references (saldo_positivo, gift_certificate)
      // must be seen so visiting specialists' honorarios are not lost (see
      // /reports rule).
      const allPayments = await this.fetchPaymentsInRange(monthStart, monthEnd, false);
      const linkedPayments = allPayments.filter((payment) => Boolean(payment.tratamiento_completado_id));
      const cashPayments = linkedPayments.filter(isCashLedgerEntry);
      const nonCashPayments = linkedPayments.filter(isNonCashSettlementEntry);
      if (cashPayments.length === 0 && nonCashPayments.length === 0) return byDoctor;

      if (cashPayments.length > 0) {
        const treatmentIds = [...new Set(cashPayments.map((payment) => payment.tratamiento_completado_id as string))];
        const treatments = await this.batchInQuery<TreatmentAttributionRow>(
          'tratamientos_completados',
          'id, total_final, moneda, patients!left(doctor), vista_tratamientos_realizados_detalles(doctor_name, precio_final, cantidad)',
          'id',
          treatmentIds
        );

        const sharesByTreatment = new Map<string, Map<string, number>>();
        for (const treatment of treatments) {
          const joinedPatients = Array.isArray(treatment.patients) ? treatment.patients[0] : treatment.patients;
          const parentDoctor = String(joinedPatients?.doctor || '').trim();
          sharesByTreatment.set(
            treatment.id,
            buildDoctorShares(
              treatment,
              (amount, currency) => this.toHNL(amount, currency),
              parentDoctor || null
            )
          );
        }

        for (const payment of cashPayments) {
          const shares = sharesByTreatment.get(payment.tratamiento_completado_id as string);
          if (!shares) continue;
          const amount = this.paymentToHNL(
            payment.monto_pago,
            payment.moneda,
            payment.monto_convertido,
            payment.moneda_conversion,
            payment.tasa_conversion
          );
          for (const [name, share] of shares) {
            byDoctor.set(name, (byDoctor.get(name) || 0) + amount * share);
          }
        }
      }

      if (nonCashPayments.length > 0) {
        const nonCashPaymentIds = nonCashPayments
          .map((payment) => payment.id)
          .filter((id): id is string => Boolean(id));
        if (nonCashPaymentIds.length > 0) {
          const splits = await this.batchInQuery<DoctorFeeSplitRow>(
            'doctor_fee_splits',
            'doctor_name, specialist_amount_hnl, clinic_amount_hnl, payout_status',
            'payment_id',
            nonCashPaymentIds
          );
          for (const split of splits) {
            const name = String(split.doctor_name || '').trim();
            if (!name) continue;
            byDoctor.set(name, (byDoctor.get(name) || 0) + (Number(split.specialist_amount_hnl) || 0));
          }
        }
      }

      for (const [name, amount] of byDoctor) {
        byDoctor.set(name, Number(amount.toFixed(2)));
      }
      return byDoctor;
    } catch (error) {
      console.error('Error fetching monthly cash income by performing doctor:', error);
      return byDoctor;
    }
  }

  /**
   * Count of individual treatment items (vista_tratamientos_realizados_detalles)
   * recorded on the given clinic-local day (America/Tegucigalpa, UTC-6 all year),
   * optionally restricted to one doctor's items.
   */
  static async getIndividualTreatmentsCountOnDate(
    clinicTodayKey: string,
    doctorEmail?: string,
    doctorUserId?: string
  ): Promise<number> {
    try {
      const dayKey = String(clinicTodayKey || '').slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dayKey)) return 0;
      // Tegucigalpa is UTC-6 without DST: clinic-local midnight == 06:00 UTC.
      const clinicDayStart = new Date(`${dayKey}T06:00:00.000Z`);
      const clinicDayEnd = new Date(clinicDayStart.getTime() + 24 * 60 * 60 * 1000);

      let query = supabase
        .from('vista_tratamientos_realizados_detalles')
        .select('id', { count: 'exact', head: true })
        .gte('creado_en', clinicDayStart.toISOString())
        .lt('creado_en', clinicDayEnd.toISOString());

      if (doctorEmail || doctorUserId) {
        const doctorName = await this.resolveDoctorName(doctorEmail, doctorUserId);
        if (doctorName) query = query.eq('doctor_name', doctorName);
      }

      const { count, error } = await query;
      if (error) throw error;
      return count || 0;
    } catch (error) {
      console.error('Error fetching individual treatments count for date:', error);
      return 0;
    }
  }

  /**
   * Count of new patients whose `fecha_inicio` falls within the current clinic-local month
   * ([monthStart, nextMonthStart) in America/Tegucigalpa time), optionally restricted to one doctor.
   */
  static async getMonthlyNewPatients(
    clinicTodayKey: string,
    doctorName?: string
  ): Promise<number> {
    try {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(clinicTodayKey || '').slice(0, 10));
      if (!m) return 0;
      const monthStart = `${m[1]}-${m[2]}-01`;
      const nextMonthStart = new Date(Date.UTC(Number(m[1]), Number(m[2]), 1)).toISOString().split('T')[0];

      let query = supabase
        .from('patients')
        .select('paciente_id', { count: 'exact', head: true })
        .gte('fecha_inicio', monthStart)
        .lt('fecha_inicio', nextMonthStart);

      if (doctorName) {
        query = query.eq('doctor', doctorName);
      }

      const { count, error } = await query;
      if (error) throw error;
      return count || 0;
    } catch (error) {
      console.error('Error fetching monthly new patients:', error);
      return 0;
    }
  }

  /**
   * Count of distinct returning patients with >= 2 tratamientos_completados
   * within the current clinic-local month ([monthStart, nextMonthStart) in America/Tegucigalpa time),
   * optionally restricted to one doctor.
   */
  static async getMonthlyReturningPatients(
    clinicTodayKey: string,
    doctorName?: string
  ): Promise<number> {
    try {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(clinicTodayKey || '').slice(0, 10));
      if (!m) return 0;
      const monthStart = `${m[1]}-${m[2]}-01`;
      const nextMonthStart = new Date(Date.UTC(Number(m[1]), Number(m[2]), 1)).toISOString().split('T')[0];

      // Build the base query for tratamientos_completados in the month
      let treatmentQuery = supabase
        .from('tratamientos_completados')
        .select('paciente_id, patients!inner(doctor)')
        .gte('fecha_cita', monthStart)
        .lt('fecha_cita', nextMonthStart);

      if (doctorName) {
        // Filter by doctor via the joined patients table
        treatmentQuery = treatmentQuery.eq('patients.doctor', doctorName);
      }

      const { data: treatments, error } = await treatmentQuery;
      if (error) throw error;

      // Count treatments per patient
      const patientTreatmentCounts = new Map<string, number>();
      for (const t of treatments || []) {
        if (t.paciente_id) {
          patientTreatmentCounts.set(t.paciente_id, (patientTreatmentCounts.get(t.paciente_id) || 0) + 1);
        }
      }

      // Count patients with >= 2 treatments
      let returningCount = 0;
      for (const count of patientTreatmentCounts.values()) {
        if (count >= 2) returningCount++;
      }

      return returningCount;
    } catch (error) {
      console.error('Error fetching monthly returning patients:', error);
      return 0;
    }
  }

  /**
   * Count of completed treatments (tratamientos_completados) within the current clinic-local month
   * ([monthStart, nextMonthStart) in America/Tegucigalpa time), optionally restricted to one doctor.
   */
  static async getMonthlyCompletedTreatmentsCount(
    clinicTodayKey: string,
    doctorEmail?: string,
    doctorUserId?: string
  ): Promise<number> {
    try {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(clinicTodayKey || '').slice(0, 10));
      if (!m) return 0;
      const monthStart = `${m[1]}-${m[2]}-01`;
      const nextMonthStart = new Date(Date.UTC(Number(m[1]), Number(m[2]), 1)).toISOString().split('T')[0];

      let query = supabase
        .from('tratamientos_completados')
        .select('id, patients!inner(doctor)', { count: 'exact', head: true })
        .gte('fecha_cita', monthStart)
        .lt('fecha_cita', nextMonthStart);

      if (doctorEmail || doctorUserId) {
        const doctorName = await this.resolveDoctorName(doctorEmail, doctorUserId);
        if (doctorName) query = query.eq('patients.doctor', doctorName);
      }

      const { count, error } = await query;
      if (error) throw error;
      return count || 0;
    } catch (error) {
      console.error('Error fetching monthly completed treatments count:', error);
      return 0;
    }
  }

  /**
   * Count of individual treatment items (vista_tratamientos_realizados_detalles)
   * recorded within the current clinic-local month ([monthStart, nextMonthStart) in America/Tegucigalpa time),
   * optionally restricted to one doctor's items.
   */
  static async getMonthlyIndividualTreatmentsCount(
    clinicTodayKey: string,
    doctorEmail?: string,
    doctorUserId?: string
  ): Promise<number> {
    try {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(clinicTodayKey || '').slice(0, 10));
      if (!m) return 0;
      const monthStart = `${m[1]}-${m[2]}-01`;
      const nextMonthStart = new Date(Date.UTC(Number(m[1]), Number(m[2]), 1)).toISOString().split('T')[0];
      // Tegucigalpa is UTC-6 without DST: clinic-local midnight == 06:00 UTC.
      const clinicMonthStart = new Date(`${monthStart}T06:00:00.000Z`);
      const clinicMonthEnd = new Date(`${nextMonthStart}T06:00:00.000Z`);

      let query = supabase
        .from('vista_tratamientos_realizados_detalles')
        .select('id', { count: 'exact', head: true })
        .gte('creado_en', clinicMonthStart.toISOString())
        .lt('creado_en', clinicMonthEnd.toISOString());

      if (doctorEmail || doctorUserId) {
        const doctorName = await this.resolveDoctorName(doctorEmail, doctorUserId);
        if (doctorName) query = query.eq('doctor_name', doctorName);
      }

      const { count, error } = await query;
      if (error) throw error;
      return count || 0;
    } catch (error) {
      console.error('Error fetching monthly individual treatments count:', error);
      return 0;
    }
  }

  /**
   * Cash actually received (HNL) per patient — excludes saldo_positivo / advance-concept entries.
   * Includes standalone "Pago Adelantado" payments (tratamiento_completado_id NULL) via payments.paciente_id.
   */
  static async getCashPaidByPatient(patientIds: string[]): Promise<Record<string, number>> {
    try {
      if (!patientIds || patientIds.length === 0) return {};

      const { data: treatments } = await supabase
        .from('tratamientos_completados')
        .select('id, paciente_id')
        .in('paciente_id', patientIds);

      const treatmentIds = treatments?.map((t: { id: string }) => t.id) || [];
      const patientByTreatment = new Map<string, string>((treatments || []).map((t: { id: string; paciente_id: string }) => [t.id, t.paciente_id]));

      const byPatient: Record<string, number> = {};
      let payments: PaymentRow[] = [];

      if (treatmentIds.length > 0) {
        payments = await this.batchInQuery<PaymentRow>(
          'payments',
          'id, paciente_id, tratamiento_completado_id, monto_pago, moneda, metodo_pago, monto_convertido, moneda_conversion, tasa_conversion',
          'tratamiento_completado_id',
          treatmentIds
        );
      }

      const { data: advancePayments, error: advanceError } = await supabase
        .from('payments')
        .select('id, paciente_id, tratamiento_completado_id, monto_pago, moneda, metodo_pago, monto_convertido, moneda_conversion, tasa_conversion')
        .in('paciente_id', patientIds)
        .is('tratamiento_completado_id', null);

      if (advanceError) throw advanceError;

      if (advancePayments) payments = payments.concat(advancePayments as PaymentRow[]);

      for (const p of payments) {
        if (!isCashLedgerEntry(p)) continue;
        const pacienteId = p.tratamiento_completado_id ? patientByTreatment.get(p.tratamiento_completado_id) : p.paciente_id;
        if (!pacienteId) continue;
        const amount = this.paymentToHNL(p.monto_pago, p.moneda, p.monto_convertido, p.moneda_conversion, p.tasa_conversion);
        byPatient[pacienteId] = (byPatient[pacienteId] || 0) + amount;
      }

      return byPatient;
    } catch (error) {
      console.error('Error fetching cash paid by patient:', error);
      return {};
    }
  }

  static async getReportData(timeRange: 'daily' | 'weekly' | 'monthly' | 'yearly', startDate?: string, endDate?: string, doctorEmail?: string, doctorUserId?: string, locationId?: string): Promise<ReportData[]> {
    try {
      const queryStartDate = startDate || this.getDateRangeStart(timeRange);
      const queryEndDate = endDate || new Date().toISOString();

      const payments = await this.getCashPaymentsInRange(queryStartDate, queryEndDate, doctorEmail, doctorUserId, locationId);

      if (!payments || payments.length === 0) return [];

      const allTreatmentIds = payments.map((p: PaymentRow) => p.tratamiento_completado_id).filter(Boolean);

      const treatmentsMap = new Map<string, string>();
      if (allTreatmentIds.length > 0) {
        let treatmentsQuery = supabase
          .from('tratamientos_completados')
          .select('id, paciente_id')
          .in('id', allTreatmentIds);
        if (locationId) {
          treatmentsQuery = treatmentsQuery.eq('location_id', locationId);
        }
        const { data: treatments } = await treatmentsQuery;
        if (treatments) {
          treatments.forEach((t: { id: string; paciente_id: string }) => treatmentsMap.set(t.id, t.paciente_id));
        }
      }

      const doctorsMap = new Map<string, Set<string>>();
      if (allTreatmentIds.length > 0) {
        const { data: items } = await supabase
          .from('vista_tratamientos_realizados_detalles')
          .select('tratamiento_completado_id, doctor_name')
          .in('tratamiento_completado_id', allTreatmentIds);
        if (items) {
          items.forEach((i: { tratamiento_completado_id: string; doctor_name: string }) => {
            if (!doctorsMap.has(i.tratamiento_completado_id)) {
              doctorsMap.set(i.tratamiento_completado_id, new Set());
            }
            doctorsMap.get(i.tratamiento_completado_id)!.add(i.doctor_name || 'Desconocido');
          });
        }
      }

      // Group by receipt date (collection-date basis)
      const groupedData = payments.reduce<Record<string, ReportGroup>>((acc, payment) => {
        const date = new Date(payment.fecha_pago).toISOString().split('T')[0];

        if (!acc[date]) {
          acc[date] = {
            date: new Date(payment.fecha_pago).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
            patients: new Set(),
            treatments: 0,
            revenue: 0,
            doctors: new Set()
          };
        }

        const pacienteId = payment.tratamiento_completado_id
          ? treatmentsMap.get(payment.tratamiento_completado_id)
          : payment.paciente_id;
        if (pacienteId) acc[date].patients.add(pacienteId);
        acc[date].treatments += 1;
        acc[date].revenue += this.paymentToHNL(payment.monto_pago, payment.moneda, payment.monto_convertido, payment.moneda_conversion, payment.tasa_conversion);
        doctorsMap.get(payment.tratamiento_completado_id)?.forEach((doctorName) => acc[date].doctors.add(doctorName));

        return acc;
      }, {});

      const reportData: ReportData[] = Object.values(groupedData).map((group: ReportGroup) => ({
        date: group.date,
        patients: group.patients.size,
        treatments: group.treatments,
        revenue: group.revenue,
        doctors: group.doctors.size
      }));

      return reportData;
    } catch (error) {
      console.error('Error fetching report data:', error);
      throw error;
    }
  }

  // Helper method to get date range start
  private static getDateRangeStart(timeRange: 'daily' | 'weekly' | 'monthly' | 'yearly'): string {
    const now = new Date();
    switch (timeRange) {
      case 'daily':
        return new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
      case 'weekly':
        return new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
      case 'monthly':
        return new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();
      case 'yearly':
        return new Date(now.getTime() - 365 * 24 * 60 * 60 * 1000).toISOString();
      default:
        return new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();
    }
  }

  /**
   * Sums doctor_fee_splits (specialist fee payouts) whose parent payment falls
   * inside the reporting window. Splits are scoped by payment id only — every
   * in-range payment is eligible, including saldo_positivo credit applications:
   * a specialist payout is a real honorario/egreso even when the patient paid
   * with credit (the cash-ledger filter applies to Cobrado, not honorarios).
   * Grouped by trimmed doctor_name. Returns an empty map when the table does
   * not exist yet (42P01) so doctor performance never fails on a fresh database.
   */
  private static async getFeeSplitsByDoctor(
    paymentsInRange: PaymentRow[],
    doctorName?: string | null
  ): Promise<Map<string, FeeSplitDoctorTotals>> {
    const paymentIds = selectFeeSplitPaymentIds(paymentsInRange);
    if (paymentIds.length === 0) return new Map();

    let splits: DoctorFeeSplitRow[];
    try {
      splits = await this.batchInQuery<DoctorFeeSplitRow>(
        'doctor_fee_splits',
        'doctor_name, specialist_amount_hnl, clinic_amount_hnl, payout_status',
        'payment_id',
        paymentIds,
        doctorName ? (q) => q.eq('doctor_name', doctorName) : undefined
      );
    } catch (error) {
      if ((error as { code?: string })?.code === '42P01') {
        console.warn('doctor_fee_splits table not found; returning doctor performance without fee splits');
        return new Map();
      }
      throw error;
    }

    return aggregateFeeSplitsByDoctor(splits);
  }

  static async getDoctorPerformance(startDate?: string, endDate?: string, doctorEmail?: string, doctorUserId?: string, locationId?: string): Promise<DoctorPerformance[]> {
    try {
      const todayKey = new Date().toLocaleDateString('en-CA', { timeZone: CLINIC_TIME_ZONE });
      const providedStart = String(startDate || '').slice(0, 10);
      const providedEnd = String(endDate || '').slice(0, 10);
      const startKey = /^\d{4}-\d{2}-\d{2}$/.test(providedStart)
        ? providedStart
        : `${todayKey.slice(0, 7)}-01`;
      const endKey = /^\d{4}-\d{2}-\d{2}$/.test(providedEnd) ? providedEnd : todayKey;
      const start = new Date(`${startKey}T00:00:00.000Z`);
      const end = new Date(`${endKey}T00:00:00.000Z`);
      if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || startKey > endKey) {
        throw new Error('Invalid date range');
      }
      const nextAfterEndKey = addDateKeyDays(endKey, 1);

      let doctorScopeName: string | null = null;
      if (doctorEmail || doctorUserId) {
        doctorScopeName = await this.resolveDoctorName(doctorEmail, doctorUserId);
        if (!doctorScopeName) return [];
      }

      // Fast path: read-only SQL RPC computes per-doctor aggregations
      // server-side (citas, pacientes, tratamientos, facturado, cash-only
      // cobrado, and honorarios from doctor_fee_splits regardless of
      // saldo_positivo) so wide ranges never hit the 1,000-row truncation.
      const rpcPerformance = await this.callDoctorPerformanceRpc(startKey, endKey, locationId);
      if (rpcPerformance) {
        let rows = rpcPerformance;
        if (doctorScopeName) {
          const scopeKey = normalizeDoctorNameForMatch(doctorScopeName);
          rows = rows.filter(
            (r) =>
              r.doctorName === doctorScopeName ||
              (scopeKey && normalizeDoctorNameForMatch(r.doctorName) === scopeKey)
          );
        }
        return rows.map((r) => ({
          name: r.doctorName,
          specialty: r.specialty ?? '',
          pacientes: r.pacientes,
          tratamientos: r.tratamientos,
          facturado: r.facturado,
          cobrado: r.cobrado,
          pendiente: 0,
          citasAsignadas: 0,
          citasCompletadas: r.citasCompletadas,
          citasCanceladas: 0,
          tasaCumplimiento: null,
          ticketPromedio: r.tratamientos > 0 ? r.facturado / r.tratamientos : 0,
          topProcedimiento: '',
          participacionPct: 0,
          honorariosTotalHnl: r.honorariosTotalHnl,
          honorariosPagadoHnl: r.honorariosPagadoHnl,
          honorariosPendienteHnl: r.honorariosPendienteHnl,
          retencionClinicaHnl: r.retencionClinicaHnl,
        }) as DoctorPerformanceSummary);
      }

      const pageSize = 1000;
      const treatmentSelect = `
        id,
        paciente_id,
        fecha_cita,
        total_final,
        moneda,
        vista_tratamientos_realizados_detalles (
          doctor_name,
          precio_final,
          cantidad,
          nombre_tratamiento
        )
      `;

      const treatmentRows: DoctorPerformanceTreatment[] = [];
      for (let from = 0; ; from += pageSize) {
        const treatmentQuery = applyOptionalLocationFilter(
          supabase
            .from('tratamientos_completados')
            .select(treatmentSelect)
            .gte('fecha_cita', startKey)
            .lt('fecha_cita', nextAfterEndKey)
            .order('fecha_cita', { ascending: true })
            .order('id', { ascending: true }),
          locationId
        );
        const { data, error } = await treatmentQuery.range(from, from + pageSize - 1);

        if (error) throw error;

        const page = (data || []) as unknown as DoctorPerformanceTreatment[];
        treatmentRows.push(...page);
        if (page.length < pageSize) break;
      }

      const treatments = treatmentRows.filter((row) => {
        const key = toDateOnlyKey(row.fecha_cita);
        return key >= startKey && key <= endKey;
      });

      // Fee splits (honorarios) must include non-cash references
      // (saldo_positivo and gift_certificate settlements), so fetch every
      // in-range payment (cashOnly=false) and keep the cash subset
      // (isCashLedgerEntry) for Cobrado figures only.
      const paymentsInRange = await this.fetchPaymentsInRange(startKey, endKey, false, doctorEmail, doctorUserId, locationId);
      const rawPayments = paymentsInRange.filter(isCashLedgerEntry);
      const payments: DoctorPerformancePayment[] = rawPayments
        .filter((payment) => Boolean(payment.tratamiento_completado_id))
        .map((payment) => ({
          tratamiento_completado_id: payment.tratamiento_completado_id,
          amountHNL: this.paymentToHNL(
            payment.monto_pago,
            payment.moneda,
            payment.monto_convertido,
            payment.moneda_conversion,
            payment.tasa_conversion
          ),
        }));

      const periodTreatmentIds = new Set(treatments.map((treatment) => treatment.id));
      const missingPaymentTreatmentIds = [
        ...new Set(
          rawPayments
            .map((payment) => payment.tratamiento_completado_id)
            .filter((id): id is string => Boolean(id) && !periodTreatmentIds.has(id))
        ),
      ];
      const paymentTreatments = missingPaymentTreatmentIds.length > 0
        ? await this.batchInQuery<DoctorPerformanceTreatment>(
            'tratamientos_completados',
            treatmentSelect,
            'id',
            missingPaymentTreatmentIds
          )
        : [];

      const eventRows: DoctorPerformanceAppointment[] = [];
      for (let from = 0; ; from += pageSize) {
        const eventQuery = applyOptionalLocationFilter(
          supabase
            .from('events')
            .select('date, status, dentist')
            .gte('date', startKey)
            .lt('date', nextAfterEndKey)
            .order('date', { ascending: true })
            .order('id', { ascending: true }),
          locationId
        );
        const { data, error } = await eventQuery.range(from, from + pageSize - 1);

        if (error) throw error;

        const page = (data || []) as unknown as DoctorPerformanceAppointment[];
        eventRows.push(...page);
        if (page.length < pageSize) break;
      }

      const appointments = eventRows.filter((event) => {
        const key = toClinicDateKey(event.date);
        return key >= startKey && key <= endKey;
      });

      const { data: doctors, error: doctorsError } = await supabase
        .from('doctors')
        .select('name, specialty, is_owner')
        .order('name');

      if (doctorsError) throw doctorsError;

      const doctorRows = (doctors || []) as Array<{
        name: string;
        specialty: string | null;
        is_owner?: boolean | null;
      }>;
      const ownerDoctorNames = new Set(
        doctorRows
          .filter((doctor) => doctor.is_owner === true)
          .map((doctor) => String(doctor.name || '').trim())
      );
      const feeSplitsByDoctor = await this.getFeeSplitsByDoctor(paymentsInRange, doctorScopeName);

      const summaries = aggregateDoctorPerformance(
        treatments,
        payments,
        appointments,
        doctorRows as DoctorPerformanceSeed[],
        (amount, currency) => this.toHNL(amount, currency),
        {
          doctorScopeName,
          paymentTreatments,
        }
      );

      return summaries.map((summary) => {
        const key = String(summary.name || '').trim();
        const splits = feeSplitsByDoctor.get(key);
        return {
          ...summary,
          honorariosTotalHnl: splits?.total ?? 0,
          honorariosPagadoHnl: splits?.paid ?? 0,
          honorariosPendienteHnl: splits?.pending ?? 0,
          retencionClinicaHnl: ownerDoctorNames.has(key)
            ? summary.cobrado
            : splits?.clinic ?? 0,
        };
      });
    } catch (error) {
      console.error('Error fetching doctor performance:', error);
      throw error;
    }
  }

  static async getTreatmentTypes(startDate?: string, endDate?: string, doctorEmail?: string, doctorUserId?: string, locationId?: string): Promise<TreatmentType[]> {
    try {
      let query = supabase
        .from('tratamientos_completados')
        .select(`
          fecha_cita,
          total_final,
          vista_tratamientos_realizados_detalles!inner (
            nombre_tratamiento,
            precio_final,
            doctor_name
          ),
          patients!inner(doctor)
        `)
        .gte('fecha_cita', startDate || this.getDateRangeStart('monthly'))
        .lte('fecha_cita', endDate || new Date().toISOString());

      if (locationId) {
        query = query.eq('location_id', locationId);
      }

      if (doctorEmail || doctorUserId) {
        const doctorName = await this.resolveDoctorName(doctorEmail, doctorUserId);
        if (doctorName) {
          query = query.eq('vista_tratamientos_realizados_detalles.doctor_name', doctorName);
        }
      }

      const { data: treatmentsData, error } = await query;

      if (error) throw error;

      const treatments = treatmentsData as unknown as TreatmentCompletadoRow[] | null;

      // Group by treatment name
      const treatmentMap = new Map<string, { count: number; revenue: number }>();

      treatments?.forEach((item) => {
        const details = (item as TreatmentCompletadoRow).vista_tratamientos_realizados_detalles;
        if (details && Array.isArray(details)) {
          details.forEach((detail: TreatmentDetailRow) => {
            const name = detail.nombre_tratamiento || 'Sin nombre';
            const existing = treatmentMap.get(name) || { count: 0, revenue: 0 };
            existing.count += 1;
            existing.revenue += detail.precio_final || 0;
            treatmentMap.set(name, existing);
          });
        }
      });

      const totalCount = Array.from(treatmentMap.values()).reduce((sum, t) => sum + t.count, 0);

      const treatmentTypes: TreatmentType[] = Array.from(treatmentMap.entries())
        .map(([name, data]) => ({
          name,
          count: data.count,
          revenue: data.revenue,
          percentage: totalCount > 0 ? Math.round((data.count / totalCount) * 100) : 0
        }))
        .sort((a, b) => b.count - a.count);

      return treatmentTypes;
    } catch (error) {
      console.error('Error fetching treatment types:', error);
      throw error;
    }
  }

  static async getBudgetData(): Promise<BudgetData[]> {
    try {
      // This would connect to a budget/expenses table
      // For now, return mock data
      const mockBudgetData: BudgetData[] = [
        { category: 'Personal', budgeted: 15000, actual: 14800, variance: -200 },
        { category: 'Materiales', budgeted: 8000, actual: 8500, variance: 500 },
        { category: 'Marketing', budgeted: 3000, actual: 2800, variance: -200 },
        { category: 'Equipamiento', budgeted: 5000, actual: 5200, variance: 200 },
        { category: 'Operaciones', budgeted: 10000, actual: 9800, variance: -200 }
      ];
      
      return mockBudgetData;
    } catch (error) {
      console.error('Error fetching budget data:', error);
      throw error;
    }
  }

  static async getPatientStats(startDate?: string, endDate?: string, doctorEmail?: string, doctorUserId?: string, locationId?: string): Promise<PatientStats> {
    try {
      // Compute clinic-local period bounds as date-only strings (YYYY-MM-DD)
      // for comparison against patients.fecha_inicio (also stored as YYYY-MM-DD).
      const { periodStart, periodEnd } = resolvePatientPeriodBounds(startDate, endDate);

      // Query patients table directly, filtered by location_id, doctor_id, and
      // fecha_inicio within [periodStart, periodEnd].
      let patientsQuery = supabase
        .from('patients')
        .select('paciente_id, fecha_inicio, doctor_id, doctor')
        .gte('fecha_inicio', periodStart)
        .lte('fecha_inicio', periodEnd)
        .order('paciente_id', { ascending: true });

      if (locationId) {
        patientsQuery = patientsQuery.eq('location_id', locationId);
      }


      // Doctor scoping: prefer doctor_id (UUID -> doctors.id) for accuracy;
      // fall back to doctor name text match for backward compatibility.
      let doctorId: string | null = null;
      let doctorName: string | null = null;
      if (doctorEmail || doctorUserId) {
        const ctx = await this.resolveDoctorContext(doctorEmail, doctorUserId);
        doctorName = ctx.doctorName;
        doctorId = ctx.doctorId;
        if (doctorId) {
          patientsQuery = patientsQuery.eq('doctor_id', doctorId);
        } else if (doctorName) {
          patientsQuery = patientsQuery.eq('doctor', doctorName);
        }
      }

      const { data: allPatients, error: patientsError } = await patientsQuery;

      if (patientsError) throw patientsError;

      // Filter by period using fecha_inicio within [periodStart, periodEnd].
      // New vs returning depends on whether fecha_inicio falls within the range.
      const filteredPatients = (allPatients || []).filter((p) => {
        return isDateWithinPeriod(p.fecha_inicio, periodStart, periodEnd);
      });

      const totalPatients = filteredPatients.length;

      // Classify patients by their registration date (fecha_inicio).
      let newPatients = 0;
      let returningPatients = 0;

      for (const p of filteredPatients) {
        const regDate = p.fecha_inicio;
        if (regDate && regDate >= periodStart && regDate <= periodEnd) {
          newPatients++;
        } else {
          returningPatients++;
        }
      }

      return {
        totalPatients,
        newPatients,
        returningPatients,
        activePatients: totalPatients
      };
    } catch (error) {
      console.error('Error fetching patient stats:', error);
      throw error;
    }
  }

  static async getPatientDemographics(startDate?: string, endDate?: string, doctorEmail?: string, doctorUserId?: string, locationId?: string) {
    try {
      // Compute clinic-local period bounds as date-only strings (YYYY-MM-DD)
      // for comparison against patients.fecha_inicio (also stored as YYYY-MM-DD).
      const { periodStart, periodEnd } = resolvePatientPeriodBounds(startDate, endDate);

      // Query patients table directly (consistent with getDetailedPatientAnalytics),
      // filtered by location_id, doctor_id, and fecha_inicio within [periodStart, periodEnd].
      let patientsQuery = supabase
        .from('patients')
        .select('paciente_id, edad, sexo, doctor_id, doctor, fecha_inicio')
        .gte('fecha_inicio', periodStart)
        .lte('fecha_inicio', periodEnd)
        .order('paciente_id', { ascending: true });

      if (locationId) {
        patientsQuery = patientsQuery.eq('location_id', locationId);
      }


      // Doctor scoping: prefer doctor_id (UUID -> doctors.id) for accuracy;
      // fall back to doctor name text match for backward compatibility.
      let doctorId: string | null = null;
      let doctorName: string | null = null;
      if (doctorEmail || doctorUserId) {
        const ctx = await this.resolveDoctorContext(doctorEmail, doctorUserId);
        doctorName = ctx.doctorName;
        doctorId = ctx.doctorId;
        if (doctorId) {
          patientsQuery = patientsQuery.eq('doctor_id', doctorId);
        } else if (doctorName) {
          patientsQuery = patientsQuery.eq('doctor', doctorName);
        }
      }

      const { data: patientsData, error } = await patientsQuery;

      if (error) throw error;

      const patients = patientsData as unknown as {
        paciente_id: string;
        edad?: number;
        sexo?: string;
        fecha_inicio: string | null;
      }[] | null;

      // Filter by period using fecha_inicio within [periodStart, periodEnd].
      const filteredPatients = (patients || []).filter((p) => {
        return isDateWithinPeriod(p.fecha_inicio, periodStart, periodEnd);
      });

      if (!filteredPatients.length) {
        return {
          averageAge: 0,
          genderDistribution: { masculino: 0, femenino: 0 },
          ageCategories: {
            '0-17': 0,
            '18-25': 0,
            '26-35': 0,
            '36-45': 0,
            '46-55': 0,
            '56-65': 0,
            '65+': 0
          }
        };
      }

      // Calculate average age
      const validAges = filteredPatients.filter(p => p.edad && !isNaN(p.edad));
      const averageAge = validAges.length > 0
        ? Math.round(validAges.reduce((sum, p) => sum + p.edad, 0) / validAges.length)
        : 0;

      // Calculate gender distribution
      const genderCount = filteredPatients.reduce((acc, patient) => {
        const gender = patient.sexo?.toLowerCase() || '';
        if (gender.includes('m') && !gender.includes('f')) {
          acc.masculino++;
        } else if (gender.includes('f')) {
          acc.femenino++;
        }
        return acc;
      }, { masculino: 0, femenino: 0 });

      // Calculate age categories
      const ageCategories = validAges.reduce((acc, patient) => {
        const age = patient.edad;
        if (age <= 17) acc['0-17']++;
        else if (age <= 25) acc['18-25']++;
        else if (age <= 35) acc['26-35']++;
        else if (age <= 45) acc['36-45']++;
        else if (age <= 55) acc['46-55']++;
        else if (age <= 65) acc['56-65']++;
        else acc['65+']++;
        return acc;
      }, {
        '0-17': 0,
        '18-25': 0,
        '26-35': 0,
        '36-45': 0,
        '46-55': 0,
        '56-65': 0,
        '65+': 0
      });

      return { averageAge, genderDistribution: genderCount, ageCategories };
    } catch (error) {
      console.error('Error fetching patient demographics:', error);
      throw error;
    }
  }

  static async getRevenueStats(startDate?: string, endDate?: string, doctorEmail?: string, doctorUserId?: string, locationId?: string): Promise<RevenueStats> {
    try {
      // If custom dates are provided, use them exactly as provided
      // Only use defaults if no dates are specified
      const queryStartDate = startDate || new Date(new Date().setDate(new Date().getDate() - 30)).toISOString();
      const queryEndDate = endDate || new Date().toISOString();

      const payments = await this.getCashPaymentsInRange(queryStartDate, queryEndDate, doctorEmail, doctorUserId, locationId);

      const totalRevenue = payments.reduce(
        (sum, p) => sum + this.paymentToHNL(p.monto_pago, p.moneda, p.monto_convertido, p.moneda_conversion, p.tasa_conversion),
        0
      );
      const totalPayments = payments.length;

      return {
        totalRevenue,
        totalTreatments: totalPayments,
        averageRevenuePerTreatment: totalPayments > 0 ? totalRevenue / totalPayments : 0
      };
    } catch (error) {
      console.error('Error fetching revenue stats:', error);
      throw error;
    }
  }

  static async getDetailedPatientAnalytics(
    startDate?: string,
    endDate?: string,
    doctorEmail?: string,
    doctorUserId?: string,
    locationId?: string
  ): Promise<PatientAnalytics[]> {
    return this.buildDetailedPatientAnalytics(startDate, endDate, doctorEmail, doctorUserId, locationId, true);
  }

  private static async getAllPatientsAnalytics(locationId?: string, asOfDate?: string): Promise<PatientAnalytics[]> {
    return this.buildDetailedPatientAnalytics(undefined, undefined, undefined, undefined, locationId, false, asOfDate);
  }

  private static async buildDetailedPatientAnalytics(
    startDate?: string,
    endDate?: string,
    doctorEmail?: string,
    doctorUserId?: string,
    locationId?: string,
    applyPeriodFilter = true,
    asOfDate?: string
  ): Promise<PatientAnalytics[]> {
    try {
      const { periodStart, periodEnd } = resolvePatientPeriodBounds(startDate, endDate);
      const effectiveAsOfDate = asOfDate ? toClinicDateKey(asOfDate) : null;

      // Doctor scoping: prefer doctor_id (UUID -> doctors.id) for accuracy;
      // fall back to doctor name text match for backward compatibility.
      let doctorId: string | null = null;
      let doctorName: string | null = null;
      
      if (doctorEmail || doctorUserId) {
        const ctx = await this.resolveDoctorContext(doctorEmail, doctorUserId);
        doctorName = ctx.doctorName;
        doctorId = ctx.doctorId;
        if (!doctorName) return [];
      }

      const patients = await fetchAllPages<PatientRow>(async (from, to) => {
        let q = supabase
          .from('patients')
          .select('paciente_id, nombre_completo, numero_identidad, telefono, doctor, doctor_id, fecha_inicio, edad, sexo, location_id')
          .order('paciente_id', { ascending: true })
          .range(from, to);
        if (locationId) {
          q = q.eq('location_id', locationId);
        }
        if (doctorId) {
          q = q.eq('doctor_id', doctorId);
        } else if (doctorName) {
          q = q.eq('doctor', doctorName);
        }
        if (applyPeriodFilter) {
          q = q.gte('fecha_inicio', periodStart).lte('fecha_inicio', periodEnd);
        }
        const { data, error } = await q;
        if (error) throw error;
        const rows = (data || []) as PatientRow[];
        if (!applyPeriodFilter) return rows;
        // Defensive clinic-date guard on top of the database range filter.
        return rows.filter((p) => isDateWithinPeriod(p.fecha_inicio, periodStart, periodEnd));
      });

      const treatments = await fetchAllPages<{ id: string; paciente_id: string; total_final: number; moneda?: string; monto_pagado: number; fecha_cita: string }>(
        async (from, to) => {
          let q = supabase
            .from('tratamientos_completados')
            .select('id, paciente_id, total_final, moneda, monto_pagado, fecha_cita')
            .order('id', { ascending: true })
            .range(from, to);
          if (effectiveAsOfDate) {
            q = q.lt('fecha_cita', `${addDateKeyDays(effectiveAsOfDate, 1)}T00:00:00.000Z`);
          }
          const { data, error } = await q;
          if (error) throw error;
          return (data || []) as { id: string; paciente_id: string; total_final: number; moneda?: string; monto_pagado: number; fecha_cita: string }[];
        }
      );

      const presupuestos = await fetchAllPages<PresupuestoRow>(async (from, to) => {
        const { data, error } = await supabase
          .from('presupuestos')
          .select('patient_id, total_amount, status, quote_date')
          .order('patient_id', { ascending: true })
          .range(from, to);
        if (error) throw error;
        return (data || []) as PresupuestoRow[];
      });

      const allPayments = await fetchAllPages<PaymentRow>(async (from, to) => {
        let q = supabase
          .from('payments')
          .select('id, paciente_id, tratamiento_completado_id, fecha_pago, monto_pago, moneda, metodo_pago, monto_convertido, moneda_conversion, tasa_conversion')
          .order('id', { ascending: true })
          .range(from, to);
        if (effectiveAsOfDate) {
          q = q.lt('fecha_pago', `${addDateKeyDays(effectiveAsOfDate, 1)}T06:00:00.000Z`);
        }
        const { data, error } = await q;
        if (error) throw error;
        return (data || []) as PaymentRow[];
      });

      const cashByTreatment = new Map<string, number>();
      const cashByPatient = new Map<string, number>();
      for (const p of (allPayments || []) as PaymentRow[]) {
        if (effectiveAsOfDate && toClinicDateKey(p.fecha_pago) > effectiveAsOfDate) continue;
        if (!isCashLedgerEntry(p)) continue;
        const amount = this.paymentToHNL(p.monto_pago, p.moneda, p.monto_convertido, p.moneda_conversion, p.tasa_conversion);
        if (p.tratamiento_completado_id) {
          cashByTreatment.set(
            p.tratamiento_completado_id,
            (cashByTreatment.get(p.tratamiento_completado_id) || 0) + amount
          );
        } else if (p.paciente_id) {
          cashByPatient.set(
            p.paciente_id,
            (cashByPatient.get(p.paciente_id) || 0) + amount
          );
        }
      }

      const patientAnalytics = patients?.map((patient: PatientRow) => {
        const patientTreatments = treatments?.filter((t: { id: string; paciente_id: string; total_final: number; monto_pagado: number; fecha_cita: string }) =>
          t.paciente_id === patient.paciente_id &&
          (!effectiveAsOfDate || toDateOnlyKey(t.fecha_cita) <= effectiveAsOfDate)
        ) || [];
        const patientPresupuestos = presupuestos?.filter((p: PresupuestoRow) => p.patient_id === patient.paciente_id) || [];

        const totalSpent = patientTreatments.reduce((sum: number, t: { total_final: number; moneda?: string }) => sum + this.toHNL(t.total_final || 0, t.moneda), 0);
        const totalPaid = patientTreatments.reduce((sum: number, t: { id: string }) => sum + (cashByTreatment.get(t.id) || 0), 0)
          + (cashByPatient.get(patient.paciente_id) || 0);
        const outstandingBalance = totalSpent - totalPaid;

        const pendingBudgets = patientPresupuestos.filter((p: PresupuestoRow) => p.status === 'pending');
        const acceptedBudgets = patientPresupuestos.filter((p: PresupuestoRow) => p.status === 'accepted');

        const latestTreatment = patientTreatments.length > 0
          ? new Date(Math.max(...patientTreatments.map((t: { fecha_cita: string }) => new Date(t.fecha_cita).getTime())))
          : null;

        const treatmentCount = patientTreatments.length;
        const averageSpentPerTreatment = treatmentCount > 0 ? totalSpent / treatmentCount : 0;

        return {
          paciente_id: patient.paciente_id,
          nombre: patient.nombre_completo,
          identidad: patient.numero_identidad,
          telefono: patient.telefono,
          doctor: patient.doctor,
          fechaInicio: patient.fecha_inicio,
          totalTreatments: treatmentCount,
          totalSpent,
          totalPaid,
          outstandingBalance,
          paymentPercentage: totalSpent > 0 ? (totalPaid / totalSpent) * 100 : 0,
          averageSpent: averageSpentPerTreatment,
          lastVisit: latestTreatment ? latestTreatment.toISOString().split('T')[0] : 'N/A',
          pendingBudgets: pendingBudgets.length,
          acceptedBudgets: acceptedBudgets.length,
          status: outstandingBalance > 0 ? 'Con Saldo' : totalSpent > 0 ? 'Al Día' : 'Sin Tratamientos',
          edad: patient.edad,
          sexo: patient.sexo,
        };
      }) || [];

      return patientAnalytics;
    } catch (error) {
      console.error('Error fetching detailed patient analytics:', error);
      throw error;
    }
  }

  static async getFinancialSummaryByTreatment(startDate?: string, endDate?: string, doctorEmail?: string, doctorUserId?: string): Promise<TreatmentFinancialSummaryItem[]> {
    try {
      const queryStartDate = startDate || new Date(new Date().setDate(new Date().getDate() - 30)).toISOString();
      const queryEndDate = endDate || new Date().toISOString();

      let query = supabase
        .from('vista_tratamientos_realizados_detalles')
        .select('nombre_tratamiento, precio_final, cantidad, doctor_name')
        .gte('creado_en', queryStartDate)
        .lte('creado_en', queryEndDate);

      if (doctorEmail || doctorUserId) {
        const doctorName = await this.resolveDoctorName(doctorEmail, doctorUserId);
        if (doctorName) {
          query = query.eq('doctor_name', doctorName);
        }
      }

      const { data: treatments, error } = await query;

      if (error) throw error;

      const treatmentSummary: Record<string, TreatmentFinancialSummaryItem> = {};

      treatments?.forEach((treatment: TreatmentDetailRow) => {
        const treatmentName = treatment.nombre_tratamiento || 'Sin clasificar';
        const cantidad = treatment.cantidad || 1;
        const precio = treatment.precio_final || 0;

        if (!treatmentSummary[treatmentName]) {
          treatmentSummary[treatmentName] = {
            nombre: treatmentName,
            cantidad: 0,
            totalIngresos: 0,
            promedioPorTratamiento: 0
          };
        }

        treatmentSummary[treatmentName].cantidad += cantidad;
        treatmentSummary[treatmentName].totalIngresos += precio;
      });

      const result = Object.values(treatmentSummary).map((summary: TreatmentFinancialSummaryItem) => ({
        ...summary,
        promedioPorTratamiento: summary.cantidad > 0 ? summary.totalIngresos / summary.cantidad : 0
      }));

      return result.sort((a: TreatmentFinancialSummaryItem, b: TreatmentFinancialSummaryItem) => b.totalIngresos - a.totalIngresos);
    } catch (error) {
      console.error('Error fetching financial summary by treatment:', error);
      throw error;
    }
  }

  private static async batchInQuery<T>(
    table: string,
    selectFields: string,
    column: string,
    values: string[],
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    extraFilters?: (q: any) => any,
    batchSize = 50
  ): Promise<T[]> {
    const allResults: T[] = [];
    for (let i = 0; i < values.length; i += batchSize) {
      const batch = values.slice(i, i + batchSize);
      let q = supabase.from(table).select(selectFields).in(column, batch);
      if (extraFilters) q = extraFilters(q);
      const { data, error } = await q;
      if (error) throw error;
      if (data) allResults.push(...(data as T[]));
    }
    return allResults;
  }

  static async getFinancialTransactions(startDate?: string, endDate?: string, doctorEmail?: string, doctorUserId?: string, locationId?: string): Promise<FinancialTransaction[]> {
    try {
      const queryStartDate = startDate || new Date(new Date().setDate(new Date().getDate() - 30)).toISOString();
      const queryEndDate = endDate || new Date().toISOString();

      const hasDoctorScope = Boolean(doctorEmail || doctorUserId);
      let treatmentIds: string[] | null = null;
      let directPaymentIds: string[] | null = null;
      let doctorPatientIds: string[] | null = null;
      let doctorName: string | null = null;
      
      if (hasDoctorScope) {
        const ctx = await this.resolveDoctorContext(doctorEmail, doctorUserId);
        doctorName = ctx.doctorName;
        if (!doctorName) return [];
        treatmentIds = await this.getDoctorAssociatedTreatmentIds(doctorName);
        directPaymentIds = await this.getDoctorAssociatedPaymentIds(ctx.doctorId);
        doctorPatientIds = ctx.patientIds;
        if (treatmentIds.length === 0 && directPaymentIds.length === 0 && doctorPatientIds.length === 0) return [];
      }

      let payments: PaymentRow[] = [];

      // Payments linked to treatments the doctor is associated with
      // (primary doctor or performed procedures), location-filtered.
      if (treatmentIds && treatmentIds.length > 0) {
        payments = await this.batchInQuery<PaymentRow>(
          'payments',
          'id, paciente_id, fecha_pago, monto_pago, metodo_pago, tratamiento_completado_id, moneda, monto_convertido, moneda_original, moneda_conversion, tasa_conversion',
          'tratamiento_completado_id',
          treatmentIds,
          (q) => applyOptionalLocationFilter(q.gte('fecha_pago', queryStartDate).lte('fecha_pago', queryEndDate), locationId)
        );
      }

      // Payments directly tied to this doctor via doctor_fee_splits, location-filtered.
      if (directPaymentIds && directPaymentIds.length > 0) {
        const splitPayments = await this.batchInQuery<PaymentRow>(
          'payments',
          'id, paciente_id, fecha_pago, monto_pago, metodo_pago, tratamiento_completado_id, moneda, monto_convertido, moneda_original, moneda_conversion, tasa_conversion',
          'id',
          directPaymentIds,
          (q) => applyOptionalLocationFilter(q.gte('fecha_pago', queryStartDate).lte('fecha_pago', queryEndDate), locationId)
        );
        payments = [...payments, ...splitPayments];
      }

      // Advance payments (no treatment linked) for this doctor's patients.
      if (doctorName && doctorPatientIds && doctorPatientIds.length > 0) {
        const advances = await this.batchInQuery<PaymentRow>(
          'payments',
          'id, paciente_id, fecha_pago, monto_pago, metodo_pago, tratamiento_completado_id, moneda, monto_convertido, moneda_original, moneda_conversion, tasa_conversion',
          'paciente_id',
          doctorPatientIds,
          (q) => applyOptionalLocationFilter(q.is('tratamiento_completado_id', null).gte('fecha_pago', queryStartDate).lte('fecha_pago', queryEndDate), locationId)
        );
        payments = [...payments, ...advances];
      }

      if (!hasDoctorScope) {
        // Admin / tech_support: all payments (location-filtered).
        const paymentsQuery = applyOptionalLocationFilter(
          supabase
            .from('payments')
            .select('id, paciente_id, fecha_pago, monto_pago, metodo_pago, tratamiento_completado_id, moneda, monto_convertido, moneda_original, moneda_conversion, tasa_conversion')
            .gte('fecha_pago', queryStartDate)
            .lte('fecha_pago', queryEndDate),
          locationId
        );
        const { data, error } = await paymentsQuery.order('fecha_pago', { ascending: false });
        if (error) throw error;
        payments = (data || []) as PaymentRow[];
      }

      payments = dedupeById(payments);
      payments.sort((a, b) => new Date(b.fecha_pago).getTime() - new Date(a.fecha_pago).getTime());

      payments = (payments || []).filter((p) => !isAdvanceConceptEntry(p)).map((p) => ({
        ...p,
        esSaldoPositivo: String(p.metodo_pago || '').toLowerCase() === 'saldo_positivo',
        esTarjetaDeRegalo: isGiftCertificateSettlementEntry(p)
      }));

      if (!payments || payments.length === 0) return [];

      const allTreatmentIds = payments.map((p: PaymentRow) => p.tratamiento_completado_id).filter(Boolean);
      
      const treatmentsMap = new Map<string, { id: string; paciente_id: string }>();
      if (allTreatmentIds.length > 0) {
        const treatments = await this.batchInQuery<{ id: string; paciente_id: string }>(
          'tratamientos_completados',
          'id, paciente_id',
          'id',
          allTreatmentIds
        );
        treatments.forEach((t) => treatmentsMap.set(t.id, t));
      }

      const patientIds = [
        ...Array.from(treatmentsMap.values()).map((t) => t.paciente_id).filter(Boolean),
        ...payments.filter((p: PaymentRow) => !p.tratamiento_completado_id && p.paciente_id).map((p: PaymentRow) => p.paciente_id as string)
      ];
      
      const patientsMap = new Map<string, string>();
      if (patientIds.length > 0) {
        const patients = await this.batchInQuery<{ paciente_id: string; nombre_completo: string }>(
          'patients',
          'paciente_id, nombre_completo',
          'paciente_id',
          patientIds
        );
        patients.forEach((p) => patientsMap.set(p.paciente_id, p.nombre_completo));
      }

      const treatmentItemsMap = new Map<string, string>();
      if (allTreatmentIds.length > 0) {
        const items = await this.batchInQuery<{ tratamiento_completado_id: string; nombre_tratamiento: string }>(
          'vista_tratamientos_realizados_detalles',
          'tratamiento_completado_id, nombre_tratamiento',
          'tratamiento_completado_id',
          allTreatmentIds
        );
        items.forEach((i) => {
          if (!treatmentItemsMap.has(i.tratamiento_completado_id)) {
            treatmentItemsMap.set(i.tratamiento_completado_id, i.nombre_tratamiento);
          }
        });
      }

      return payments.map((p: PaymentRow) => {
        const esPagoAdelantado = !p.tratamiento_completado_id;
        const tc = p.tratamiento_completado_id ? treatmentsMap.get(p.tratamiento_completado_id) : undefined;
        const pacienteId = tc?.paciente_id || p.paciente_id;
        const tratamiento = esPagoAdelantado ? 'Pago Adelantado' : (tc ? (treatmentItemsMap.get(tc.id) || 'Tratamiento') : 'Tratamiento');
        const amount = this.paymentToHNL(p.monto_pago, p.moneda, p.monto_convertido, p.moneda_conversion, p.tasa_conversion);
        const totalNeto = amount * (1 - getCardProcessingFeeRate(p.metodo_pago));
        const monedaOriginal = p.moneda_original || p.moneda || 'HNL';
        const moneda = p.moneda || 'HNL';
        return {
          fecha: p.fecha_pago,
          paciente: patientsMap.get(pacienteId) || pacienteId || 'N/A',
          totalPagado: amount,
          totalNeto,
          monedaOriginal,
          moneda,
          metodoPago: p.metodo_pago || 'Efectivo',
          tratamiento,
          esSaldoPositivo: Boolean(p.esSaldoPositivo),
          esTarjetaDeRegalo: Boolean(p.esTarjetaDeRegalo),
          esPagoAdelantado
        };
      });
    } catch (error) {
      console.error('Error fetching financial transactions:', error);
      return [];
    }
  }

  static async getAllFinancialTransactions(doctorEmail?: string, doctorUserId?: string, locationId?: string): Promise<FinancialTransaction[]> {
    try {
      const hasDoctorScope = Boolean(doctorEmail || doctorUserId);
      let treatmentIds: string[] | null = null;
      let directPaymentIds: string[] | null = null;
      let doctorPatientIds: string[] | null = null;
      let doctorName: string | null = null;
      
      if (hasDoctorScope) {
        const ctx = await this.resolveDoctorContext(doctorEmail, doctorUserId);
        doctorName = ctx.doctorName;
        if (!doctorName) return [];
        treatmentIds = await this.getDoctorAssociatedTreatmentIds(doctorName);
        directPaymentIds = await this.getDoctorAssociatedPaymentIds(ctx.doctorId);
        doctorPatientIds = ctx.patientIds;
        if (treatmentIds.length === 0 && directPaymentIds.length === 0 && doctorPatientIds.length === 0) return [];
      }

      let payments: PaymentRow[] = [];

      // Payments linked to treatments the doctor is associated with
      // (primary doctor or performed procedures), location-filtered.
      if (treatmentIds && treatmentIds.length > 0) {
        payments = await this.batchInQuery<PaymentRow>(
          'payments',
          'id, paciente_id, fecha_pago, monto_pago, metodo_pago, tratamiento_completado_id, moneda_original, moneda, monto_convertido, moneda_conversion, tasa_conversion',
          'tratamiento_completado_id',
          treatmentIds,
          (q) => applyOptionalLocationFilter(q, locationId)
        );
      }

      // Payments directly tied to this doctor via doctor_fee_splits, location-filtered.
      if (directPaymentIds && directPaymentIds.length > 0) {
        const splitPayments = await this.batchInQuery<PaymentRow>(
          'payments',
          'id, paciente_id, fecha_pago, monto_pago, metodo_pago, tratamiento_completado_id, moneda_original, moneda, monto_convertido, moneda_conversion, tasa_conversion',
          'id',
          directPaymentIds,
          (q) => applyOptionalLocationFilter(q, locationId)
        );
        payments = [...payments, ...splitPayments];
      }

      // Advance payments (no treatment linked) for this doctor's patients.
      if (doctorName && doctorPatientIds && doctorPatientIds.length > 0) {
        const advances = await this.batchInQuery<PaymentRow>(
          'payments',
          'id, paciente_id, fecha_pago, monto_pago, metodo_pago, tratamiento_completado_id, moneda_original, moneda, monto_convertido, moneda_conversion, tasa_conversion',
          'paciente_id',
          doctorPatientIds,
          (q) => applyOptionalLocationFilter(q.is('tratamiento_completado_id', null), locationId)
        );
        payments = [...payments, ...advances];
      }

      if (!hasDoctorScope) {
        // Admin / tech_support: all payments (location-filtered).
        const paymentsQuery = applyOptionalLocationFilter(
          supabase
            .from('payments')
            .select('id, paciente_id, fecha_pago, monto_pago, metodo_pago, tratamiento_completado_id, moneda_original, moneda, monto_convertido, moneda_conversion, tasa_conversion'),
          locationId
        );
        const { data, error } = await paymentsQuery.order('fecha_pago', { ascending: false });
        if (error) throw error;
        payments = (data || []) as PaymentRow[];
      }

      payments = dedupeById(payments);
      payments.sort((a, b) => new Date(b.fecha_pago).getTime() - new Date(a.fecha_pago).getTime());

      payments = (payments || []).filter((p) => !isAdvanceConceptEntry(p)).map((p) => ({
        ...p,
        esSaldoPositivo: String(p.metodo_pago || '').toLowerCase() === 'saldo_positivo',
        esTarjetaDeRegalo: isGiftCertificateSettlementEntry(p)
      }));

      if (!payments || payments.length === 0) return [];

      const allTreatmentIds = payments.map((p: PaymentRow) => p.tratamiento_completado_id).filter(Boolean);
      
      const treatmentsMap = new Map<string, { id: string; paciente_id: string }>();
      if (allTreatmentIds.length > 0) {
        const treatments = await this.batchInQuery<{ id: string; paciente_id: string }>(
          'tratamientos_completados',
          'id, paciente_id',
          'id',
          allTreatmentIds
        );
        treatments.forEach((t) => treatmentsMap.set(t.id, t));
      }

      const patientIds = [
        ...Array.from(treatmentsMap.values()).map((t) => t.paciente_id).filter(Boolean),
        ...payments.filter((p: PaymentRow) => !p.tratamiento_completado_id && p.paciente_id).map((p: PaymentRow) => p.paciente_id as string)
      ];
      
      const patientsMap = new Map<string, string>();
      if (patientIds.length > 0) {
        const patients = await this.batchInQuery<{ paciente_id: string; nombre_completo: string }>(
          'patients',
          'paciente_id, nombre_completo',
          'paciente_id',
          patientIds
        );
        patients.forEach((p) => patientsMap.set(p.paciente_id, p.nombre_completo));
      }

      const treatmentItemsMap = new Map<string, string>();
      if (allTreatmentIds.length > 0) {
        const items = await this.batchInQuery<{ tratamiento_completado_id: string; nombre_tratamiento: string }>(
          'vista_tratamientos_realizados_detalles',
          'tratamiento_completado_id, nombre_tratamiento',
          'tratamiento_completado_id',
          allTreatmentIds
        );
        items.forEach((i) => {
          if (!treatmentItemsMap.has(i.tratamiento_completado_id)) {
            treatmentItemsMap.set(i.tratamiento_completado_id, i.nombre_tratamiento);
          }
        });
      }

      return payments.map((p: PaymentRow) => {
        const esPagoAdelantado = !p.tratamiento_completado_id;
        const tc = p.tratamiento_completado_id ? treatmentsMap.get(p.tratamiento_completado_id) : undefined;
        const pacienteId = tc?.paciente_id || p.paciente_id;
        const tratamiento = esPagoAdelantado ? 'Pago Adelantado' : (tc ? (treatmentItemsMap.get(tc.id) || 'Tratamiento') : 'Tratamiento');
        const amount = this.paymentToHNL(p.monto_pago, p.moneda, p.monto_convertido, p.moneda_conversion, p.tasa_conversion);
        const totalNeto = amount * (1 - getCardProcessingFeeRate(p.metodo_pago));
        const monedaOriginal = p.moneda_original || p.moneda || 'HNL';
        const moneda = p.moneda || 'HNL';
        return {
          fecha: p.fecha_pago,
          paciente: patientsMap.get(pacienteId) || pacienteId || 'N/A',
          totalPagado: amount,
          totalNeto,
          monedaOriginal,
          moneda,
          metodoPago: p.metodo_pago || 'Efectivo',
          tratamiento,
          esSaldoPositivo: Boolean(p.esSaldoPositivo),
          esTarjetaDeRegalo: Boolean(p.esTarjetaDeRegalo),
          esPagoAdelantado
        };
      });
    } catch (error) {
      console.error('Error fetching all financial transactions:', error);
      return [];
    }
  }

  static async getPaymentStatusSummary(doctorEmail?: string, doctorUserId?: string, locationId?: string): Promise<PaymentStatusSummary> {
    try {
      const hasDoctorScope = Boolean(doctorEmail || doctorUserId);
      let doctorTreatmentIds: string[] | null = null;
      let doctorName: string | null = null;
      
      if (hasDoctorScope) {
        const ctx = await this.resolveDoctorContext(doctorEmail, doctorUserId);
        doctorName = ctx.doctorName;
        if (!doctorName) {
          return {
            paidFully: { count: 0, total: 0 },
            partiallyPaid: { count: 0, total: 0 },
            unpaid: { count: 0, total: 0 },
            total: 0,
            totalRevenue: 0,
          };
        }
        doctorTreatmentIds = await this.getDoctorAssociatedTreatmentIds(doctorName);
        if (doctorTreatmentIds.length === 0) {
          return {
            paidFully: { count: 0, total: 0 },
            partiallyPaid: { count: 0, total: 0 },
            unpaid: { count: 0, total: 0 },
            total: 0,
            totalRevenue: 0,
          };
        }
      }

      let treatments: TreatmentStatusRow[];
      if (doctorTreatmentIds && doctorTreatmentIds.length > 0) {
        treatments = await fetchTreatmentsByIds(supabase, doctorTreatmentIds, locationId);
      } else {
        treatments = await fetchAllPages<TreatmentStatusRow>(async (from, to) => {
          let q = supabase
            .from('tratamientos_completados')
            .select('total_final, monto_pagado, paciente_id')
            .order('paciente_id', { ascending: true })
            .order('id', { ascending: true })
            .range(from, to);
          if (locationId) {
            q = q.eq('location_id', locationId);
          }
          const { data, error } = await q;
          if (error) throw error;
          return (data || []) as TreatmentStatusRow[];
        });
      }

      const categories = {
        paid: { count: 0, total: 0 },
        partial: { count: 0, total: 0 },
        unpaid: { count: 0, total: 0 }
      };

      treatments?.forEach((treatment: { total_final: number; monto_pagado: number }) => {
        const total = treatment.total_final || 0;
        const paid = treatment.monto_pagado || 0;

        if (paid >= total) {
          categories.paid.count++;
          categories.paid.total += total;
        } else if (paid > 0) {
          categories.partial.count++;
          categories.partial.total += total;
        } else {
          categories.unpaid.count++;
          categories.unpaid.total += total;
        }
      });

      return {
        paidFully: categories.paid,
        partiallyPaid: categories.partial,
        unpaid: categories.unpaid,
        total: treatments?.length || 0,
        totalRevenue: treatments?.reduce((sum: number, t: { total_final: number }) => sum + (t.total_final || 0), 0) || 0
      };
    } catch (error) {
      console.error('Error fetching payment status summary:', error);
      throw error;
    }
  }

  static async exportPatientAnalyticsToCSV(patientAnalytics: PatientAnalytics[]): Promise<string> {
    if (!patientAnalytics || patientAnalytics.length === 0) {
      return 'No data available';
    }

    const headers = [
      'Paciente',
      'Identidad',
      'Teléfono',
      'Doctor',
      'Tratamientos',
      'Gasto Total',
      'Pagado',
      'Pendiente',
      '% Pago',
      'Última Visita',
      'Estado'
    ];

    const rows = patientAnalytics.map(p => [
      p.nombre || '',
      p.identidad || '',
      p.telefono || '',
      p.doctor || '',
      p.totalTreatments || 0,
      p.totalSpent || 0,
      p.totalPaid || 0,
      p.outstandingBalance || 0,
      p.paymentPercentage?.toFixed(1) || '0.0',
      p.lastVisit || '',
      p.status || ''
    ]);

    const csvContent = [
      headers.join(','),
      ...rows.map(row => row.map(v => {
        const str = String(v);
        if (str.includes(',') || str.includes('"') || str.includes('\n')) {
          return `"${str.replace(/"/g, '""')}"`;
        }
        return str;
      }).join(','))
    ].join('\n');

    return csvContent;
  }

  /**
   * Clinic-wide outstanding balances summary (Admin only).
   * Returns total unpaid HNL and count of patients with pending balances.
   * Reuses same logic as getDetailedPatientAnalytics: totalSpent (tratamientos_completados.total_final via toHNL)
   * minus totalPaid (cash-only via isCashLedgerEntry + paymentToHNL).
   */
  static async getOutstandingBalancesSummary(locationId?: string, asOfDate?: string): Promise<{ totalOutstandingHNL: number; patientsWithBalance: number }> {
    const analytics = await this.getAllPatientsAnalytics(locationId, asOfDate);
    let totalOutstandingHNL = 0;
    let patientsWithBalance = 0;
    for (const p of analytics) {
      if (p.outstandingBalance > 0) {
        totalOutstandingHNL += p.outstandingBalance;
        patientsWithBalance++;
      }
    }
    return { totalOutstandingHNL: Number(totalOutstandingHNL.toFixed(2)), patientsWithBalance };
  }

  private static async getOverviewNetFlow(
    grossIncome: number,
    cashPayments: PaymentRow[],
    allScopedPayments: PaymentRow[],
    options: { hasDoctorScope: boolean; doctorId?: string | null; doctorName?: string | null }
  ): Promise<NetFlowTotals> {
    const cardFees = cashPayments.reduce((sum, payment) => {
      const amount = this.paymentToHNL(
        payment.monto_pago,
        payment.moneda,
        payment.monto_convertido,
        payment.moneda_conversion,
        payment.tasa_conversion
      );
      return sum + calculateCardProcessingFee(amount, payment.metodo_pago);
    }, 0);

    const paymentIds = Array.from(new Set(selectFeeSplitPaymentIds(allScopedPayments)));
    let specialistFees = 0;
    const hasSplitScope = !options.hasDoctorScope || Boolean(options.doctorId || options.doctorName);
    if (paymentIds.length > 0 && hasSplitScope) {
      try {
        const splits = await this.batchInQuery<{ specialist_amount_hnl: number | string | null }>(
          'doctor_fee_splits',
          'specialist_amount_hnl',
          'payment_id',
          paymentIds,
          options.hasDoctorScope
            ? (q) => (
                options.doctorId
                  ? q.eq('doctor_id', options.doctorId)
                  : q.eq('doctor_name', options.doctorName)
              )
            : undefined
        );
        specialistFees = splits.reduce(
          (sum, split) => sum + (Number(split.specialist_amount_hnl) || 0),
          0
        );
      } catch (error) {
        const code = (error as { code?: string } | null)?.code;
        if (code === '42P01') {
          console.warn('doctor_fee_splits table not found; excluding honorarios from net flow');
        } else {
          console.error('Error fetching fee splits for net flow:', error);
        }
      }
    }

    return calculateNetFlow({ grossIncome, cardFees, specialistFees });
  }

  /**
   * Consolidated Resumen overview: inclusive current/prior KPI windows,
   * ascending daily series, and three deterministic live insights.
   * Doctor callers are fail-closed when the doctor cannot be resolved.
   */
  static async getOverviewSummary(
    startDate: string,
    endDate: string,
    doctorEmail?: string,
    doctorUserId?: string,
    locationId?: string
  ): Promise<OverviewSummary> {
    const currentStart = String(startDate || '').slice(0, 10);
    const currentEnd = String(endDate || '').slice(0, 10);
    const start = new Date(`${currentStart}T00:00:00.000Z`);
    const end = new Date(`${currentEnd}T00:00:00.000Z`);
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(currentStart) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(currentEnd) ||
      Number.isNaN(start.getTime()) ||
      Number.isNaN(end.getTime()) ||
      start > end
    ) {
      throw new Error('Invalid date range');
    }

    const dateKeys = enumerateDateKeys(currentStart, currentEnd);
    const dayCount = dateKeys.length;
    const priorEnd = addDateKeyDays(currentStart, -1);
    const priorStart = addDateKeyDays(priorEnd, -(dayCount - 1));
    const nextAfterCurrent = addDateKeyDays(currentEnd, 1);

    const hasDoctorScope = Boolean(doctorEmail || doctorUserId);
    const doctorName = hasDoctorScope
      ? await this.resolveDoctorName(doctorEmail, doctorUserId)
      : null;
    const doctorId = hasDoctorScope ? await this.resolveDoctorId(doctorEmail, doctorUserId) : null;

    if (hasDoctorScope && !doctorName) {
      return {
        kpis: {
          ingresos: { value: 0, deltaPercent: null },
          pacientes: { value: 0, deltaPercent: null },
          tratamientos: { value: 0, deltaPercent: null, promedio: 0 },
          netFlow: calculateNetFlow({ grossIncome: 0, cardFees: 0, specialistFees: 0 }),
        },
        series: dateKeys.map((date) => ({
          date,
          label: formatOverviewLabel(date),
          ingresos: 0,
          facturado: 0,
          pacientesAtendidos: 0,
          pacientesRegistrados: 0,
          tratamientosCompletados: 0,
          tratamientosIndividuales: 0,
          citasProgramadas: 0,
        })),
        insights: [],
      };
    }

    // Fast path: read-only SQL RPC computes KPIs + daily series server-side so
    // wide ranges (e.g. Año) never hit the 1,000-row PostgREST truncation.
    // Falls back to the TypeScript implementation when the RPC is unavailable.
    const rpcPayload = !hasDoctorScope || doctorId
      ? await this.callOverviewSummaryRpc(currentStart, currentEnd, doctorId, locationId)
      : null;
    if (rpcPayload) {
      const deltaPercent = (current: number, prior: number): number | null =>
        prior > 0 ? Number((((current - prior) / prior) * 100).toFixed(1)) : null;

      const [
        currentRegistrations,
        priorRegistrations,
        overviewTreatmentRows,
        billedDetails,
        currentScopedPayments,
        doctorPriorPayments,
        outstandingResult,
      ] = await Promise.all([
        this.getPatientRegistrationStats(currentStart, currentEnd, doctorId, doctorName, locationId),
        this.getPatientRegistrationStats(priorStart, priorEnd, doctorId, doctorName, locationId),
        this.getOverviewTreatmentRows(priorStart, currentEnd, doctorId, doctorName, locationId),
        this.getOverviewBilledDetails(currentStart, currentEnd, doctorName, locationId),
        this.fetchPaymentsInRange(currentStart, currentEnd, false, doctorEmail, doctorUserId, locationId),
        hasDoctorScope ? this.getCashPaymentsInRange(priorStart, priorEnd, doctorEmail, doctorUserId, locationId) : Promise.resolve(null),
        !hasDoctorScope ? this.getOutstandingBalancesSummary(locationId, currentEnd) : Promise.resolve(null),
      ]);
      const currentCashPayments = currentScopedPayments.filter(isCashLedgerEntry);

      const pacientesValue = currentRegistrations.total;
      const priorPacientesValue = priorRegistrations.total;

      const currentTreatmentRows = overviewTreatmentRows.filter((row) => {
        const key = toDateOnlyKey(row.fecha_cita);
        return key >= currentStart && key <= currentEnd;
      });
      const priorTreatmentRows = overviewTreatmentRows.filter((row) => {
        const key = toDateOnlyKey(row.fecha_cita);
        return key >= priorStart && key <= priorEnd;
      });
      const treatmentPatientByTreatmentId = new Map<string, string>();
      for (const row of overviewTreatmentRows) {
        if (row.id && row.paciente_id) treatmentPatientByTreatmentId.set(row.id, row.paciente_id);
      }

      const treatmentCountsByDay = new Map<string, number>();
      const treatmentPatientsByDay = new Map<string, Set<string>>();
      for (const row of currentTreatmentRows) {
        const date = toDateOnlyKey(row.fecha_cita);
        if (!date) continue;
        treatmentCountsByDay.set(date, (treatmentCountsByDay.get(date) || 0) + 1);
        if (row.paciente_id) {
          const patients = treatmentPatientsByDay.get(date) || new Set<string>();
          patients.add(row.paciente_id);
          treatmentPatientsByDay.set(date, patients);
        }
      }

      const facturadoByDay = new Map<string, number>();
      const individualTreatmentsByDay = new Map<string, number>();
      for (const detail of billedDetails) {
        const treatment = Array.isArray(detail.tratamientos_completados)
          ? detail.tratamientos_completados[0]
          : detail.tratamientos_completados;
        const date = toDateOnlyKey(treatment?.fecha_cita);
        if (!date || date < currentStart || date > currentEnd) continue;
        const amount = this.toHNL(Number(detail.precio_final) || 0) * (Number(detail.cantidad) || 1);
        facturadoByDay.set(date, (facturadoByDay.get(date) || 0) + amount);
        individualTreatmentsByDay.set(date, (individualTreatmentsByDay.get(date) || 0) + 1);
      }

      let ingresosValue = rpcPayload.ingresos;
      let priorIngresosValue = rpcPayload.prior_ingresos;
      const doctorCashByDay = new Map<string, number>();
      if (hasDoctorScope) {
        ingresosValue = 0;
        priorIngresosValue = 0;
        for (const payment of currentCashPayments) {
          const date = toClinicDateKey(payment.fecha_pago);
          if (date < currentStart || date > currentEnd) continue;
          const amount = this.paymentToHNL(
            payment.monto_pago,
            payment.moneda,
            payment.monto_convertido,
            payment.moneda_conversion,
            payment.tasa_conversion
          );
          doctorCashByDay.set(date, (doctorCashByDay.get(date) || 0) + amount);
          ingresosValue += amount;
        }
        for (const payment of doctorPriorPayments || []) {
          const date = toClinicDateKey(payment.fecha_pago);
          if (date < priorStart || date > priorEnd) continue;
          priorIngresosValue += this.paymentToHNL(
            payment.monto_pago,
            payment.moneda,
            payment.monto_convertido,
            payment.moneda_conversion,
            payment.tasa_conversion
          );
        }
      }

      const seriesByDate = new Map(rpcPayload.series.map((s) => [s.date, s]));
      const series: OverviewSummaryPoint[] = dateKeys.map((date) => {
        const s = seriesByDate.get(date);
        return {
          date,
          label: formatOverviewLabel(date),
          ingresos: hasDoctorScope ? Number((doctorCashByDay.get(date) || 0).toFixed(2)) : (s ? s.ingresos : 0),
          facturado: Number((facturadoByDay.get(date) || 0).toFixed(2)),
          pacientesAtendidos: treatmentPatientsByDay.get(date)?.size || 0,
          pacientesRegistrados: currentRegistrations.byDay.get(date) || 0,
          tratamientosCompletados: treatmentCountsByDay.get(date) || 0,
          tratamientosIndividuales: individualTreatmentsByDay.get(date) || 0,
          citasProgramadas: s ? s.citas_programadas : 0,
        };
      });
      const totalFacturado = series.reduce((sum, point) => sum + point.facturado, 0);
      const collectionInsight: OverviewSummaryInsight = totalFacturado > 0
        ? {
            type: 'opportunity',
            title: 'Efectividad de Cobranza',
            description: `Se ha cobrado el ${((ingresosValue / totalFacturado) * 100).toFixed(1)}% de lo facturado en el período (${formatHnl(ingresosValue)} cobrado de ${formatHnl(totalFacturado)} facturado).`,
          }
        : {
            type: 'opportunity',
            title: 'Efectividad de Cobranza',
            description: 'No hay facturación registrada en el período seleccionado; no es posible calcular la efectividad de cobranza.',
          };

      let agendaInsight: OverviewSummaryInsight;
      if (!hasDoctorScope) {
        agendaInsight = {
          type: 'optimization',
          title: 'Distribución de Agenda',
          description: 'Consulte el detalle de agenda por día en la vista de informes.',
        };
      } else {
        let eventsQuery = supabase
          .from('events')
          .select('date, status, patient_id, dentist')
          .gte('date', currentStart)
          .lt('date', nextAfterCurrent)
          .neq('status', 'cancelled')
          .eq('dentist', doctorName || '');
        if (locationId) {
          eventsQuery = eventsQuery.eq('location_id', locationId);
        }
        const { data: eventsResult } = await eventsQuery;
        const weekdayNames = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
        const weekdayCounts = new Map<number, number>();
        const eventRows = (eventsResult || []) as Array<{ date?: string; status?: string }>;
        const attendedStatuses = new Set(['completed', 'attended']);
        for (const event of eventRows) {
          if (!attendedStatuses.has(String(event.status || '').toLowerCase())) continue;
          const date = toClinicDateKey(event.date);
          if (!date) continue;
          const dayOfWeek = new Date(`${date}T00:00:00.000Z`).getUTCDay();
          if (dayOfWeek >= 1 && dayOfWeek <= 6 && !weekdayCounts.has(dayOfWeek)) {
            weekdayCounts.set(dayOfWeek, 0);
          }
        }
        for (const event of eventRows) {
          if (!attendedStatuses.has(String(event.status || '').toLowerCase())) continue;
          const date = toClinicDateKey(event.date);
          if (!date) continue;
          const dayOfWeek = new Date(`${date}T00:00:00.000Z`).getUTCDay();
          if (weekdayCounts.has(dayOfWeek)) {
            weekdayCounts.set(dayOfWeek, (weekdayCounts.get(dayOfWeek) || 0) + 1);
          }
        }
        let lowestDay: number | null = null;
        let lowestCount = Number.POSITIVE_INFINITY;
        for (const dayOfWeek of [1, 2, 3, 4, 5, 6]) {
          if (!weekdayCounts.has(dayOfWeek)) continue;
          const count = weekdayCounts.get(dayOfWeek) || 0;
          if (count < lowestCount) {
            lowestCount = count;
            lowestDay = dayOfWeek;
          }
        }
        agendaInsight = {
          type: 'optimization',
          title: 'Distribución de Agenda',
          description: lowestDay !== null
            ? `El día con menor demanda es ${weekdayNames[lowestDay]} con ${lowestCount} ${lowestCount === 1 ? 'cita programada' : 'citas programadas'}.`
            : 'No hay días de lunes a sábado en el período seleccionado.',
        };
      }

      const outstandingBalances = outstandingResult || { totalOutstandingHNL: 0, patientsWithBalance: 0 };
      const currentTreatmentCount = currentTreatmentRows.length;
      const priorTreatmentCount = priorTreatmentRows.length;
      const paidPatients = new Set<string>();
      for (const payment of currentCashPayments) {
        const date = toClinicDateKey(payment.fecha_pago);
        if (date < currentStart || date > currentEnd) continue;
        const patientId = payment.paciente_id
          || (payment.tratamiento_completado_id ? treatmentPatientByTreatmentId.get(payment.tratamiento_completado_id) : undefined);
        if (patientId) paidPatients.add(String(patientId));
      }

      const thirdInsight: OverviewSummaryInsight = !hasDoctorScope
        ? {
            type: 'info',
            title: 'Cartera por Cobrar',
            description: outstandingBalances.patientsWithBalance > 0
              ? `${outstandingBalances.patientsWithBalance} ${outstandingBalances.patientsWithBalance === 1 ? 'paciente tiene' : 'pacientes tienen'} un saldo pendiente total de ${formatHnl(outstandingBalances.totalOutstandingHNL)}.`
              : 'No hay pacientes con saldos pendientes por cobrar.',
          }
        : {
            type: 'info',
            title: 'Resumen de Actividad',
            description: `${currentTreatmentCount} ${currentTreatmentCount === 1 ? 'tratamiento completado' : 'tratamientos completados'} y ${paidPatients.size} ${paidPatients.size === 1 ? 'paciente con pagos' : 'pacientes con pagos'} en el período.`,
          };

      const netFlow = await this.getOverviewNetFlow(
        Number(ingresosValue.toFixed(2)),
        currentCashPayments,
        currentScopedPayments,
        { hasDoctorScope, doctorId, doctorName }
      );

      return {
        kpis: {
          ingresos: { value: Number(ingresosValue.toFixed(2)), deltaPercent: deltaPercent(ingresosValue, priorIngresosValue) },
          pacientes: { value: pacientesValue, deltaPercent: deltaPercent(pacientesValue, priorPacientesValue) },
          tratamientos: {
            value: currentTreatmentCount,
            deltaPercent: deltaPercent(currentTreatmentCount, priorTreatmentCount),
            promedio: currentTreatmentCount > 0 ? Number((ingresosValue / currentTreatmentCount).toFixed(2)) : 0,
          },
          netFlow,
          ...(!hasDoctorScope
            ? {
                outstandingBalances: {
                  value: Number(outstandingBalances.totalOutstandingHNL.toFixed(2)),
                  totalOutstandingHNL: Number(outstandingBalances.totalOutstandingHNL.toFixed(2)),
                  patientsWithBalance: outstandingBalances.patientsWithBalance,
                },
              }
            : {}),
        },
        series,
        insights: [collectionInsight, agendaInsight, thirdInsight],
      };
    }

    let eventsQuery = supabase
      .from('events')
      .select('date, status, patient_id, dentist')
      .gte('date', priorStart)
      .lt('date', nextAfterCurrent)
      .neq('status', 'cancelled');
    if (doctorName) {
      eventsQuery = eventsQuery.eq('dentist', doctorName);
    }
    if (locationId) {
      eventsQuery = eventsQuery.eq('location_id', locationId);
    }

    const [
      currentScopedPayments,
      priorPayments,
      treatmentRows,
      eventsResult,
      billedDetails,
      outstandingResult,
      currentRegistrations,
      priorRegistrations,
    ] = await Promise.all([
      this.fetchPaymentsInRange(currentStart, currentEnd, false, doctorEmail, doctorUserId, locationId),
      this.getCashPaymentsInRange(priorStart, priorEnd, doctorEmail, doctorUserId, locationId),
      this.getOverviewTreatmentRows(priorStart, currentEnd, doctorId, doctorName, locationId),
      eventsQuery,
      this.getOverviewBilledDetails(currentStart, currentEnd, doctorName, locationId),
      hasDoctorScope ? Promise.resolve(null) : this.getOutstandingBalancesSummary(locationId, currentEnd),
      this.getPatientRegistrationStats(currentStart, currentEnd, doctorId, doctorName, locationId),
      this.getPatientRegistrationStats(priorStart, priorEnd, doctorId, doctorName, locationId),
    ]);
    const currentPayments = currentScopedPayments.filter(isCashLedgerEntry);

    if (eventsResult.error) {
      console.error('Error fetching overview events:', eventsResult.error);
      throw eventsResult.error;
    }

    const paymentAmount = (p: PaymentRow) =>
      this.paymentToHNL(p.monto_pago, p.moneda, p.monto_convertido, p.moneda_conversion, p.tasa_conversion);

    const cashByDay = new Map<string, number>();
    for (const payment of currentPayments) {
      const date = toClinicDateKey(payment.fecha_pago);
      cashByDay.set(date, (cashByDay.get(date) || 0) + paymentAmount(payment));
    }
    const priorByDay = new Map<string, number>();
    for (const payment of priorPayments) {
      const date = toClinicDateKey(payment.fecha_pago);
      priorByDay.set(date, (priorByDay.get(date) || 0) + paymentAmount(payment));
    }

    const facturadoByDay = new Map<string, number>();
    const individualTreatmentsByDay = new Map<string, number>();
    for (const detail of billedDetails) {
      const treatment = Array.isArray(detail.tratamientos_completados)
        ? detail.tratamientos_completados[0]
        : detail.tratamientos_completados;
      const date = toDateOnlyKey(treatment?.fecha_cita);
      if (!date || date < currentStart || date > currentEnd) continue;
      const amount = this.toHNL(Number(detail.precio_final) || 0) * (Number(detail.cantidad) || 1);
      facturadoByDay.set(date, (facturadoByDay.get(date) || 0) + amount);
      individualTreatmentsByDay.set(date, (individualTreatmentsByDay.get(date) || 0) + 1);
    }

    const eventRows = (eventsResult.data || []) as Array<{
      date?: string;
      status?: string;
      patient_id?: string;
      dentist?: string;
    }>;

    const currentTreatments = treatmentRows.filter((row) => {
      const key = toDateOnlyKey(row.fecha_cita);
      return key >= currentStart && key <= currentEnd;
    });
    const priorTreatments = treatmentRows.filter((row) => {
      const key = toDateOnlyKey(row.fecha_cita);
      return key >= priorStart && key <= priorEnd;
    });
    const currentEvents = eventRows.filter((row) => {
      const key = toClinicDateKey(row.date);
      return key >= currentStart && key <= currentEnd;
    });

    const treatmentPatientByTreatmentId = new Map<string, string>();
    const currentTreatmentCounts = new Map<string, number>();
    const currentPatientsByDay = new Map<string, Set<string>>();
    const addCurrentPatient = (date: string, patientId: string) => {
      const patients = currentPatientsByDay.get(date) || new Set<string>();
      patients.add(patientId);
      currentPatientsByDay.set(date, patients);
    };
    for (const row of treatmentRows) {
      if (row.id && row.paciente_id) {
        treatmentPatientByTreatmentId.set(row.id, row.paciente_id);
      }
    }
    for (const row of currentTreatments) {
      const date = toDateOnlyKey(row.fecha_cita);
      if (!date) continue;
      currentTreatmentCounts.set(date, (currentTreatmentCounts.get(date) || 0) + 1);
      if (row.paciente_id) addCurrentPatient(date, String(row.paciente_id));
    }

    const attendedStatuses = new Set(['completed', 'attended']);
    for (const event of currentEvents) {
      if (!attendedStatuses.has(String(event.status || '').toLowerCase())) continue;
      const date = toClinicDateKey(event.date);
      if (!date || !event.patient_id) continue;
      addCurrentPatient(date, String(event.patient_id));
    }

    const currentAppointmentsByDay = new Map<string, number>();
    for (const event of currentEvents) {
      if (String(event.status || '').toLowerCase() === 'cancelled') continue;
      const date = toClinicDateKey(event.date);
      if (!date) continue;
      currentAppointmentsByDay.set(date, (currentAppointmentsByDay.get(date) || 0) + 1);
    }

    const currentIngresos = dateKeys.reduce((sum, key) => sum + (cashByDay.get(key) || 0), 0);
    const priorIngresos = enumerateDateKeys(priorStart, priorEnd).reduce(
      (sum, key) => sum + (priorByDay.get(key) || 0),
      0
    );
    const currentPacientes = currentRegistrations.total;
    const priorPacientes = priorRegistrations.total;
    const currentTratamientos = currentTreatments.length;
    const priorTratamientos = priorTreatments.length;
    const promedioTratamiento = currentTratamientos > 0
      ? Number((currentIngresos / currentTratamientos).toFixed(2))
      : 0;

    const deltaPercent = (current: number, prior: number): number | null =>
      prior > 0 ? Number((((current - prior) / prior) * 100).toFixed(1)) : null;

    const series: OverviewSummaryPoint[] = dateKeys.map((date) => ({
      date,
      label: formatOverviewLabel(date),
      ingresos: Number((cashByDay.get(date) || 0).toFixed(2)),
      facturado: Number((facturadoByDay.get(date) || 0).toFixed(2)),
      pacientesAtendidos: currentPatientsByDay.get(date)?.size || 0,
      pacientesRegistrados: currentRegistrations.byDay.get(date) || 0,
      tratamientosCompletados: currentTreatmentCounts.get(date) || 0,
      tratamientosIndividuales: individualTreatmentsByDay.get(date) || 0,
      citasProgramadas: currentAppointmentsByDay.get(date) || 0,
    }));

    const totalFacturado = series.reduce((sum, point) => sum + point.facturado, 0);
    const collectionInsight: OverviewSummaryInsight = totalFacturado > 0
      ? {
          type: 'opportunity',
          title: 'Efectividad de Cobranza',
          description: `Se ha cobrado el ${((currentIngresos / totalFacturado) * 100).toFixed(1)}% de lo facturado en el período (${formatHnl(currentIngresos)} cobrado de ${formatHnl(totalFacturado)} facturado).`,
        }
      : {
          type: 'opportunity',
          title: 'Efectividad de Cobranza',
          description: 'No hay facturación registrada en el período seleccionado; no es posible calcular la efectividad de cobranza.',
        };

    const weekdayNames = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
    const weekdayCounts = new Map<number, number>();
    for (const date of dateKeys) {
      const dayOfWeek = new Date(`${date}T00:00:00.000Z`).getUTCDay();
      if (dayOfWeek >= 1 && dayOfWeek <= 6 && !weekdayCounts.has(dayOfWeek)) {
        weekdayCounts.set(dayOfWeek, 0);
      }
    }
    for (const event of currentEvents) {
      const date = toClinicDateKey(event.date);
      if (!date) continue;
      const dayOfWeek = new Date(`${date}T00:00:00.000Z`).getUTCDay();
      if (weekdayCounts.has(dayOfWeek)) {
        weekdayCounts.set(dayOfWeek, (weekdayCounts.get(dayOfWeek) || 0) + 1);
      }
    }
    let lowestDay: number | null = null;
    let lowestCount = Number.POSITIVE_INFINITY;
    for (const dayOfWeek of [1, 2, 3, 4, 5, 6]) {
      if (!weekdayCounts.has(dayOfWeek)) continue;
      const count = weekdayCounts.get(dayOfWeek) || 0;
      if (count < lowestCount) {
        lowestCount = count;
        lowestDay = dayOfWeek;
      }
    }
    const agendaInsight: OverviewSummaryInsight = {
      type: 'optimization',
      title: 'Distribución de Agenda',
      description: lowestDay !== null
        ? `El día con menor demanda es ${weekdayNames[lowestDay]} con ${lowestCount} ${lowestCount === 1 ? 'cita programada' : 'citas programadas'}.`
        : 'No hay días de lunes a sábado en el período seleccionado.',
    };

    const outstanding = outstandingResult || { totalOutstandingHNL: 0, patientsWithBalance: 0 };
    let thirdInsight: OverviewSummaryInsight;
    if (!hasDoctorScope) {
      thirdInsight = {
        type: 'info',
        title: 'Cartera por Cobrar',
        description: outstanding.patientsWithBalance > 0
          ? `${outstanding.patientsWithBalance} ${outstanding.patientsWithBalance === 1 ? 'paciente tiene' : 'pacientes tienen'} un saldo pendiente total de ${formatHnl(outstanding.totalOutstandingHNL)}.`
          : 'No hay pacientes con saldos pendientes por cobrar.',
      };
    } else {
      const paidPatients = new Set<string>();
      for (const payment of currentPayments) {
        const date = toClinicDateKey(payment.fecha_pago);
        if (date < currentStart || date > currentEnd) continue;
        const patientId = payment.paciente_id
          || (payment.tratamiento_completado_id ? treatmentPatientByTreatmentId.get(payment.tratamiento_completado_id) : undefined);
        if (patientId) paidPatients.add(String(patientId));
      }
      thirdInsight = {
        type: 'info',
        title: 'Resumen de Actividad',
        description: `${currentTratamientos} ${currentTratamientos === 1 ? 'tratamiento completado' : 'tratamientos completados'} y ${paidPatients.size} ${paidPatients.size === 1 ? 'paciente con pagos' : 'pacientes con pagos'} en el período.`,
      };
    }

    const netFlow = await this.getOverviewNetFlow(
      Number(currentIngresos.toFixed(2)),
      currentPayments,
      currentScopedPayments,
      { hasDoctorScope, doctorId, doctorName }
    );
    const kpis: OverviewSummary['kpis'] = {
      ingresos: {
        value: Number(currentIngresos.toFixed(2)),
        deltaPercent: deltaPercent(currentIngresos, priorIngresos),
      },
      pacientes: {
        value: currentPacientes,
        deltaPercent: deltaPercent(currentPacientes, priorPacientes),
      },
      tratamientos: {
        value: currentTratamientos,
        deltaPercent: deltaPercent(currentTratamientos, priorTratamientos),
        promedio: promedioTratamiento,
      },
      netFlow,
    };
    if (!hasDoctorScope) {
      kpis.outstandingBalances = {
        value: Number(outstanding.totalOutstandingHNL.toFixed(2)),
        totalOutstandingHNL: Number(outstanding.totalOutstandingHNL.toFixed(2)),
        patientsWithBalance: outstanding.patientsWithBalance,
      };
    }

    return {
      kpis,
      series,
      insights: [collectionInsight, agendaInsight, thirdInsight],
    };
  }

  /**
   * Daily Cobrado vs Facturado series for a range.
   * facturado = sum of vista_tratamientos_realizados_detalles.precio_final * cantidad (converted via toHNL) grouped by clinic-local creado_en date.
   * cobrado = cash received via getDailyCashFlowSeries (isCashLedgerEntry + paymentToHNL) grouped by fecha_pago.
   * Accepts doctor scope (email/userId) and fails closed when it cannot be resolved.
   */
  static async getCobradoVsFacturadoSeries(
    startDate: string,
    endDate: string,
    doctorEmail?: string,
    doctorUserId?: string
  ): Promise<Array<{ date: string; cobrado: number; facturado: number }>> {
    try {
      const hasDoctorScope = Boolean(doctorEmail || doctorUserId);
      let doctorName: string | null = null;
      if (hasDoctorScope) {
        doctorName = await this.resolveDoctorName(doctorEmail, doctorUserId);
        if (!doctorName) return [];
      }

      // 1. Get cobrado (cash received) daily series
      const cobradoSeries = await this.getDailyCashFlowSeries(startDate, endDate, doctorEmail, doctorUserId);

      // 2. Get facturado (billed treatments) daily series
      let facturadoQuery = supabase
        .from('vista_tratamientos_realizados_detalles')
        .select('precio_final, cantidad, creado_en, doctor_name')
        .gte('creado_en', startDate)
        .lte('creado_en', endDate);

      if (doctorName) {
        facturadoQuery = facturadoQuery.eq('doctor_name', doctorName);
      }

      const { data: facturadoItems, error } = await facturadoQuery;
      if (error) throw error;

      const facturadoByDate = new Map<string, number>();
      for (const item of facturadoItems || []) {
        const date = String(item.creado_en || '').slice(0, 10);
        if (!date) continue;
        const amount = this.toHNL(item.precio_final || 0) * (item.cantidad || 1);
        facturadoByDate.set(date, (facturadoByDate.get(date) || 0) + amount);
      }

      // 3. Merge into daily series
      const series: Array<{ date: string; cobrado: number; facturado: number }> = [];
      const cursor = new Date(`${startDate}T00:00:00.000Z`);
      const end = new Date(`${endDate}T00:00:00.000Z`);
      for (let d = new Date(cursor); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
        const key = d.toISOString().split('T')[0];
        series.push({
          date: key,
          cobrado: Number((cobradoSeries.find(s => s.date === key)?.ingresos || 0).toFixed(2)),
          facturado: Number((facturadoByDate.get(key) || 0).toFixed(2)),
        });
      }
      return series;
    } catch (error) {
      console.error('Error fetching Cobrado vs Facturado series:', error);
      return [];
    }
  }

  /**
   * Honorarios Egresos (Specialist Fee Splits) for a date range.
   * Splits are scoped by the parent payment's fecha_pago (clinic-local date
   * boundaries) across every payment method — a specialist payout against a
   * saldo_positivo credit application is still a real clinic egreso. The
   * cash-ledger filter stays on income figures only.
   * Returns total egresos, pendiente, pagado, and breakdown by doctor.
   * Gracefully handles missing table (42P01) by returning empty results.
   */
  static async getHonorariosEgresosInRange(
    startDate: string,
    endDate: string,
    doctorEmail?: string,
    doctorUserId?: string
  ): Promise<{
    totalEgresosHNL: number;
    pendienteHNL: number;
    pagadoHNL: number;
    byDoctor: Array<{
      doctorId: string;
      doctorName: string;
      specialty: string | null;
      egresosHNL: number;
      pendienteHNL: number;
      pagadoHNL: number;
      payoutCount: number;
    }>;
  }> {
    try {
      const hasDoctorScope = Boolean(doctorEmail || doctorUserId);
      let doctorName: string | null = null;
      if (hasDoctorScope) {
        doctorName = await this.resolveDoctorName(doctorEmail, doctorUserId);
        if (!doctorName) return { totalEgresosHNL: 0, pendienteHNL: 0, pagadoHNL: 0, byDoctor: [] };
      }

      // Every in-range payment method is eligible for honorarios egresos;
      // isCashLedgerEntry() exclusion of non-cash references (saldo_positivo,
      // gift_certificate) applies to Cobrado only.
      const payments = await this.fetchPaymentsInRange(startDate, endDate, false, doctorEmail, doctorUserId);
      if (payments.length === 0) {
        return { totalEgresosHNL: 0, pendienteHNL: 0, pagadoHNL: 0, byDoctor: [] };
      }

      const paymentIds = payments.map(p => p.id);

      // Get fee splits for these payments
      let splitsQuery = supabase
        .from('doctor_fee_splits')
        .select('*')
        .in('payment_id', paymentIds);

      if (doctorName) {
        splitsQuery = splitsQuery.eq('doctor_name', doctorName);
      }

      const { data: splits, error } = await splitsQuery;
      if (error) {
        // Handle missing table gracefully (42P01 = undefined_table)
        if (error.code === '42P01') {
          console.warn('doctor_fee_splits table not found; returning empty honorarios egresos');
          return { totalEgresosHNL: 0, pendienteHNL: 0, pagadoHNL: 0, byDoctor: [] };
        }
        console.error('Error fetching fee splits:', error);
        throw error;
      }

      if (!splits || splits.length === 0) {
        return { totalEgresosHNL: 0, pendienteHNL: 0, pagadoHNL: 0, byDoctor: [] };
      }

      // Aggregate by doctor
      const byDoctorMap = new Map<string, {
        doctorId: string;
        doctorName: string;
        specialty: string | null;
        egresosHNL: number;
        pendienteHNL: number;
        pagadoHNL: number;
        payoutCount: number;
      }>();

      for (const split of splits) {
        const key = split.doctor_id;
        const existing = byDoctorMap.get(key) || {
          doctorId: split.doctor_id,
          doctorName: split.doctor_name,
          specialty: null,
          egresosHNL: 0,
          pendienteHNL: 0,
          pagadoHNL: 0,
          payoutCount: 0,
        };
        existing.egresosHNL += Number(split.specialist_amount_hnl) || 0;
        if (split.payout_status === 'pagado') {
          existing.pagadoHNL += Number(split.specialist_amount_hnl) || 0;
          existing.payoutCount += 1;
        } else {
          existing.pendienteHNL += Number(split.specialist_amount_hnl) || 0;
        }
        byDoctorMap.set(key, existing);
      }

      const byDoctor = Array.from(byDoctorMap.values()).sort((a, b) => b.egresosHNL - a.egresosHNL);

      const totalEgresosHNL = byDoctor.reduce((sum, d) => sum + d.egresosHNL, 0);
      const pendienteHNL = byDoctor.reduce((sum, d) => sum + d.pendienteHNL, 0);
      const pagadoHNL = byDoctor.reduce((sum, d) => sum + d.pagadoHNL, 0);

      return {
        totalEgresosHNL: Number(totalEgresosHNL.toFixed(2)),
        pendienteHNL: Number(pendienteHNL.toFixed(2)),
        pagadoHNL: Number(pagadoHNL.toFixed(2)),
        byDoctor,
      };
    } catch (error) {
      console.error('Error fetching honorarios egresos:', error);
      return { totalEgresosHNL: 0, pendienteHNL: 0, pagadoHNL: 0, byDoctor: [] };
    }
  }

  /**
   * Per-doctor productivity for today (activity) and monthly (revenue).
   * Returns array per active doctor: { doctorName, specialty, appointmentsToday, monthlyRevenueHNL }.
   * appointmentsToday = clinic-local today's DISTINCT treatments performed
   * (one per tratamiento_completado_id, not per procedure item row) plus
   * non-cancelled calendar events, deduped by patient slot, matched against
   * doctors by normalized name (case-insensitive, trimmed, Dr./Dra. prefix ignored).
   * monthlyRevenueHNL = this month's revenue attributed to the item-level performing
   * doctor via getMonthlyCashIncomeByPerformingDoctor (parent doctor only as fallback;
   * credit-backed settlements contribute the specialist's split fee).
   * `clinicTodayKey` ('YYYY-MM-DD') may be passed by the caller to reuse its clinic-local day.
   */
  static async getDoctorProductivityTodayAndMonthly(
    clinicTodayKey?: string
  ): Promise<Array<{ doctorName: string; specialty: string; appointmentsToday: number; monthlyRevenueHNL: number }>> {
    try {
      // Get all active doctors
      const { data: doctors, error: doctorsError } = await supabase
        .from('doctors')
        .select('name, specialty')
        .eq('is_active', true);

      if (doctorsError) throw doctorsError;
      if (!doctors || doctors.length === 0) return [];

      // Clinic-local today (America/Tegucigalpa), reusing the caller's key when given
      const todayKey = /^\d{4}-\d{2}-\d{2}$/.test(String(clinicTodayKey || ''))
        ? String(clinicTodayKey).slice(0, 10)
        : new Date().toLocaleDateString('en-CA', { timeZone: CLINIC_TIME_ZONE });

      // Today's non-cancelled calendar events (dentist, patient slot, status)
      const { data: todayEvents, error: eventsError } = await supabase
        .from('events')
        .select('dentist, patient_id, status')
        .eq('date', todayKey)
        .neq('status', 'cancelled');

      if (eventsError) throw eventsError;

      // Treatment items performed today (vista_tratamientos_realizados_detalles),
      // bucketed by clinic-local day. Tegucigalpa is UTC-6 without DST:
      // clinic-local midnight == 06:00 UTC.
      const dayStart = new Date(`${todayKey}T06:00:00.000Z`);
      const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);
      const { data: todayItems, error: itemsError } = await supabase
        .from('vista_tratamientos_realizados_detalles')
        .select('tratamiento_completado_id, doctor_name, paciente_id')
        .gte('creado_en', dayStart.toISOString())
        .lt('creado_en', dayEnd.toISOString());

      if (itemsError) throw itemsError;

      // The detail view leaves paciente_id null — backfill it from the parent
      // treatment so calendar events can be deduped against treatments by
      // patient slot (an event for a patient the doctor already treated today
      // is the same visit and counts once).
      const itemRows = (todayItems || []) as Array<{
        tratamiento_completado_id?: string | null;
        doctor_name?: string | null;
        paciente_id?: string | null;
      }>;
      const treatmentIdsToday = [
        ...new Set(
          itemRows
            .map((item) => item.tratamiento_completado_id)
            .filter((id): id is string => Boolean(id))
        ),
      ];
      const patientById = new Map<string, string>();
      if (treatmentIdsToday.length > 0) {
        const treatmentRows = await this.batchInQuery<{ id: string; paciente_id?: string | null }>(
          'tratamientos_completados',
          'id, paciente_id',
          'id',
          treatmentIdsToday
        );
        for (const row of treatmentRows) {
          if (row.paciente_id) patientById.set(row.id, String(row.paciente_id));
        }
      }
      const enrichedItems = itemRows.map((item) => ({
        ...item,
        paciente_id:
          item.paciente_id ||
          (item.tratamiento_completado_id ? patientById.get(item.tratamiento_completado_id) : null) ||
          null,
      }));

      // Distinct treatments + deduped events
      const activityByDoctor = countTodayActivityPerDoctor(enrichedItems, todayEvents || []);

      // Monthly cash revenue attributed to the item-level performing doctor
      const revenueByDoctor = await this.getMonthlyCashIncomeByPerformingDoctor(todayKey);
      const revenueByNormalizedName = new Map<string, number>();
      for (const [name, amount] of revenueByDoctor) {
        const key = normalizeDoctorNameForMatch(name);
        if (!key) continue;
        revenueByNormalizedName.set(key, (revenueByNormalizedName.get(key) || 0) + amount);
      }

      return doctors.map(doc => {
        const matchKey = normalizeDoctorNameForMatch(doc.name);
        return {
          doctorName: doc.name,
          specialty: doc.specialty || 'No especificada',
          appointmentsToday: activityByDoctor.get(matchKey) || 0,
          monthlyRevenueHNL: revenueByNormalizedName.get(matchKey) || 0,
        };
      });
    } catch (error) {
      console.error('Error fetching doctor productivity:', error);
      return [];
    }
  }

  /**
   * Cobros pendientes hoy: today's completed/attended appointments where patient has outstandingBalance > 0.
   * Returns { count: number; totalOutstandingHNL: number }.
   */
  static async getCobrosPendientesHoy(): Promise<{ count: number; totalOutstandingHNL: number }> {
    try {
      const clinicTodayKey = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Tegucigalpa' });
      
      // Get today's completed/attended events
      const { data: todayEvents, error: eventsError } = await supabase
        .from('events')
        .select('patient_id')
        .eq('date', clinicTodayKey)
        .in('status', ['completed', 'attended']);

      if (eventsError) throw eventsError;

      const patientIds = [...new Set((todayEvents || []).map(e => e.patient_id).filter(Boolean))];
      if (patientIds.length === 0) return { count: 0, totalOutstandingHNL: 0 };

      // Get outstanding balances for these patients
      const analytics = await this.getAllPatientsAnalytics();
      const patientAnalyticsMap = new Map(analytics.map(p => [p.paciente_id, p]));
      
      let count = 0;
      let totalOutstandingHNL = 0;
      for (const pid of patientIds) {
        const p = patientAnalyticsMap.get(pid);
        if (p && p.outstandingBalance > 0) {
          count++;
          totalOutstandingHNL += p.outstandingBalance;
        }
      }
      return { count, totalOutstandingHNL: Number(totalOutstandingHNL.toFixed(2)) };
    } catch (error) {
      console.error('Error fetching cobros pendientes hoy:', error);
      return { count: 0, totalOutstandingHNL: 0 };
    }
  }

  /**
   * Citas sin confirmar mañana: tomorrow's events with status !== 'confirmed'.
   * Returns { count: number }.
   */
  static async getCitasSinConfirmarManana(): Promise<{ count: number }> {
    try {
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);
      const tomorrowKey = tomorrow.toLocaleDateString('en-CA', { timeZone: 'America/Tegucigalpa' });
      
      const { count, error } = await supabase
        .from('events')
        .select('id', { count: 'exact', head: true })
        .eq('date', tomorrowKey)
        .neq('status', 'confirmed')
        .neq('status', 'cancelled');

      if (error) throw error;
      return { count: count || 0 };
    } catch (error) {
      console.error('Error fetching citas sin confirmar mañana:', error);
      return { count: 0 };
    }
  }

  /**
   * Cubicle utilization today: % of clinic hours (08:00-18:00 = 600 min) occupied by appointments in Cubículo 1 and 2.
   * Returns { cubiculo1: { occupiedMinutes, totalMinutes: 600, percent }, cubiculo2: { ... } }.
   */
  static async getCubicleUtilizationToday(): Promise<{
    cubiculo1: { occupiedMinutes: number; totalMinutes: number; percent: number };
    cubiculo2: { occupiedMinutes: number; totalMinutes: number; percent: number };
  }> {
    try {
      const clinicTodayKey = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Tegucigalpa' });
      const CLINIC_HOURS_START = 8 * 60; // 08:00 in minutes
      const CLINIC_HOURS_END = 18 * 60;  // 18:00 in minutes
      const totalMinutes = CLINIC_HOURS_END - CLINIC_HOURS_START; // 600 minutes

      const { data: events, error } = await supabase
        .from('events')
        .select('cubiculo, start_time, end_time')
        .eq('date', clinicTodayKey)
        .in('cubiculo', [1, 2])
        .neq('status', 'cancelled');

      if (error) throw error;

      let cubiculo1Occupied = 0;
      let cubiculo2Occupied = 0;

      for (const event of events || []) {
        if (!event.start_time) continue;
        const startParts = event.start_time.split(':').map(Number);
        const endParts = event.end_time ? event.end_time.split(':').map(Number) : [startParts[0] + 1, startParts[1]];
        const startMin = startParts[0] * 60 + startParts[1];
        const endMin = endParts[0] * 60 + endParts[1];
        const clampedStart = Math.max(startMin, CLINIC_HOURS_START);
        const clampedEnd = Math.min(endMin, CLINIC_HOURS_END);
        const occupiedInClinicHours = Math.max(0, clampedEnd - clampedStart);
        
        if (event.cubiculo === 1) {
          cubiculo1Occupied += occupiedInClinicHours;
        } else if (event.cubiculo === 2) {
          cubiculo2Occupied += occupiedInClinicHours;
        }
      }

      return {
        cubiculo1: {
          occupiedMinutes: cubiculo1Occupied,
          totalMinutes,
          percent: totalMinutes > 0 ? Number(((cubiculo1Occupied / totalMinutes) * 100).toFixed(1)) : 0,
        },
        cubiculo2: {
          occupiedMinutes: cubiculo2Occupied,
          totalMinutes,
          percent: totalMinutes > 0 ? Number(((cubiculo2Occupied / totalMinutes) * 100).toFixed(1)) : 0,
        },
      };
    } catch (error) {
      console.error('Error fetching cubicle utilization:', error);
      const totalMinutes = 600;
      return {
        cubiculo1: { occupiedMinutes: 0, totalMinutes, percent: 0 },
        cubiculo2: { occupiedMinutes: 0, totalMinutes, percent: 0 },
      };
    }
  }
}
