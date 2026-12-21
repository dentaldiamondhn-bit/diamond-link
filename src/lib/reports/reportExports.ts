import type { ReportExportCellFormat, ReportExportSheet } from '../utils/exportReportToExcel.ts';
import { isCashFinancialTransaction } from './nonCash.ts';

// ---------------------------------------------------------------------------
// Pure report-export helpers for /reports. No React, no Supabase, no runtime
// side effects — dependencies are type-only or pure helper modules so this
// module stays unit-testable under `node --test`.
// ---------------------------------------------------------------------------

export interface PatientAnalyticsRow {
  nombre?: string | null;
  identidad?: string | null;
  telefono?: string | null;
  totalTreatments?: number | null;
  totalSpent?: number | null;
  totalPaid?: number | null;
  outstandingBalance?: number | null;
  paymentPercentage?: number | null;
  lastVisit?: string | null;
  status?: string | null;
  edad?: number | null;
  sexo?: string | null;
}

export type PatientFilterStatus =
  | 'all'
  | 'Con Saldo'
  | 'Al Día'
  | 'Sin Tratamientos'
  | 'Nuevos'
  | 'Recurrentes';

export interface PatientFilterOptions {
  selectedLetter: string | null;
  searchQuery: string;
  filterStatus: PatientFilterStatus;
}

/**
 * Single source of truth for the patient directory filters (alphabetical
 * index rail, search box, quick filter). The table body, the pagination
 * footer and the Excel export all run through this so an export always
 * matches exactly what the user sees.
 *
 * NOTE: letter matching strips diacritics with NFD, which also decomposes Ñ
 * to N — historical behavior preserved deliberately; the Ñ rail button has
 * always matched nothing. Change only with an explicit decision.
 */
export function filterPatientAnalytics(
  patients: readonly PatientAnalyticsRow[],
  options: PatientFilterOptions,
): PatientAnalyticsRow[] {
  let filtered: PatientAnalyticsRow[] = [...patients];

  if (options.selectedLetter) {
    filtered = filtered.filter((p) => {
      const name = p.nombre?.trim() || '';
      if (!name) return false;
      const firstChar = name
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .charAt(0)
        .toUpperCase();
      if (options.selectedLetter === '#') {
        return !/^[A-ZÑ]$/.test(firstChar);
      }
      return firstChar === options.selectedLetter;
    });
  }

  if (options.searchQuery) {
    const q = options.searchQuery.toLowerCase();
    filtered = filtered.filter((p) =>
      p.nombre?.toLowerCase().includes(q) ||
      p.identidad?.toLowerCase().includes(q) ||
      p.telefono?.toLowerCase().includes(q)
    );
  }

  if (options.filterStatus !== 'all') {
    if (options.filterStatus === 'Nuevos' || options.filterStatus === 'Recurrentes') {
      filtered = filtered.filter((p) =>
        options.filterStatus === 'Nuevos' ? p.totalTreatments === 1 : (p.totalTreatments ?? 0) > 1
      );
    } else {
      filtered = filtered.filter((p) => p.status === options.filterStatus);
    }
  }

  return filtered;
}

export interface DoctorExportRow {
  name?: string | null;
  specialty?: string | null;
  pacientes?: number | null;
  tratamientos?: number | null;
  facturado?: number | null;
  cobrado?: number | null;
  pendiente?: number | null;
  citasAsignadas?: number | null;
  citasCompletadas?: number | null;
  tasaCumplimiento?: number | null;
  participacionPct?: number | null;
  honorariosTotalHnl?: number | null;
  honorariosPagadoHnl?: number | null;
  honorariosPendienteHnl?: number | null;
  retencionClinicaHnl?: number | null;
}

export interface ReportDataExportRow {
  date?: string | null;
  patients?: number | null;
  treatments?: number | null;
  revenue?: number | null;
  doctors?: number | null;
}

export interface TreatmentTypeExportRow {
  name?: string | null;
  count?: number | null;
  revenue?: number | null;
  percentage?: number | null;
}

export interface FinancialTransactionExportRow {
  fecha?: string | null;
  paciente?: string | null;
  tratamiento?: string | null;
  metodoPago?: string | null;
  totalPagado?: number | null;
  totalNeto?: number | null;
  esSaldoPositivo?: boolean;
  esTarjetaDeRegalo?: boolean;
}

export interface OverviewExportInput {
  kpis?: {
    ingresos?: { value?: number | null; deltaPercent?: number | null };
    pacientes?: { value?: number | null; deltaPercent?: number | null };
    tratamientos?: { value?: number | null; deltaPercent?: number | null; promedio?: number | null };
    outstandingBalances?: {
      value?: number | null;
      totalOutstandingHNL?: number | null;
      patientsWithBalance?: number | null;
    } | null;
  } | null;
  series?: Array<{
    date?: string | null;
    ingresos?: number | null;
    facturado?: number | null;
    pacientesAtendidos?: number | null;
    tratamientosCompletados?: number | null;
  }> | null;
  insights?: Array<{ type?: string | null; title?: string | null; description?: string | null }> | null;
}

export interface ExportDateRange {
  startDate?: string | null;
  endDate?: string | null;
}

export interface ReportExportContext {
  overviewSummary?: OverviewExportInput | null;
  doctorPerformance?: readonly DoctorExportRow[];
  patientAnalytics?: readonly PatientAnalyticsRow[];
  reportData?: readonly ReportDataExportRow[];
  treatmentTypes?: readonly TreatmentTypeExportRow[];
  /**
   * Cash-only financial transactions for the Financiero sheets. Security rule:
   * non-cash references (`saldo_positivo` credit applications and
   * gift-certificate settlements) must be excluded here (they were already
   * counted as cash when the value entered the clinic) — callers pass rows
   * pre-filtered and the builder filters defensively as well.
   */
  financialTransactions?: readonly FinancialTransactionExportRow[];
  dateRange?: ExportDateRange;
}

export const FILE_LABELS: Record<string, string> = {
  overview: 'RESUMEN',
  doctors: 'DOCTORES',
  patients: 'PACIENTES',
  treatments: 'TRATAMIENTAS',
  financial: 'FINANCIERO',
  promotions: 'PROMOCIONES',
};

const SECTION_TITLES: Record<string, string> = {
  overview: 'Resumen General',
  doctors: 'Doctores / Honorarios',
  patients: 'Pacientes',
  treatments: 'Tratamientos',
  financial: 'Financiero / Egresos',
  promotions: 'Promociones',
};

export interface PromotionRow {
  promocion: string;
  tipo: string;
  descuento: string;
  usos: number;
  ahorro: number;
  estado: string;
}

export const PROMOTION_ROWS: PromotionRow[] = [
  { promocion: 'Limpieza Dental', tipo: 'Porcentaje', descuento: '20%', usos: 45, ahorro: 2250, estado: 'Activa' },
  { promocion: 'Descuento Estudiante', tipo: 'Porcentaje', descuento: '15%', usos: 32, ahorro: 1800, estado: 'Activa' },
  { promocion: 'Paquete Familiar', tipo: 'Porcentaje', descuento: '10%', usos: 28, ahorro: 1400, estado: 'Activa' },
  { promocion: 'Primer Paciente', tipo: 'Porcentaje', descuento: '25%', usos: 22, ahorro: 2750, estado: 'Activa' },
  { promocion: 'Blanqueamiento', tipo: 'Fijo', descuento: 'L. 500', usos: 15, ahorro: 7500, estado: 'Pausada' },
];

const INSIGHT_TYPE_LABELS: Record<string, string> = {
  opportunity: 'Oportunidad',
  optimization: 'Optimización',
  info: 'Información',
};

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

function rangeLabel(dateRange?: ExportDateRange): string {
  const start = String(dateRange?.startDate || '');
  const end = String(dateRange?.endDate || '');
  if (DATE_KEY_RE.test(start) && DATE_KEY_RE.test(end)) {
    return `${start}_${end}`;
  }
  return new Date().toISOString().slice(0, 10);
}

function buildOverviewSheets(ctx: ReportExportContext): ReportExportSheet[] {
  const summary = ctx.overviewSummary;
  const kpis = summary?.kpis;
  const balances = kpis?.outstandingBalances;

  const kpiRows: Array<Record<string, unknown>> = [];
  const kpiRowFormats: Array<Partial<Record<string, ReportExportCellFormat>> | undefined> = [];
  const pushKpiRow = (
    row: Record<string, unknown>,
    valueFormat: ReportExportCellFormat,
  ) => {
    kpiRows.push(row);
    kpiRowFormats.push({ valor: valueFormat });
  };
  if (kpis) {
    pushKpiRow(
      { indicador: 'Ingresos (L.)', valor: kpis.ingresos?.value ?? 0, delta: kpis.ingresos?.deltaPercent ?? null },
      'currency',
    );
    pushKpiRow(
      { indicador: 'Pacientes', valor: kpis.pacientes?.value ?? 0, delta: kpis.pacientes?.deltaPercent ?? null },
      'integer',
    );
    pushKpiRow(
      { indicador: 'Tratamientos', valor: kpis.tratamientos?.value ?? 0, delta: kpis.tratamientos?.deltaPercent ?? null },
      'integer',
    );
    pushKpiRow(
      { indicador: 'Promedio por Tratamiento (L.)', valor: kpis.tratamientos?.promedio ?? 0, delta: null },
      'currency',
    );
  }
  if (balances) {
    pushKpiRow(
      { indicador: 'Cuentas por Cobrar (L.)', valor: balances.value ?? 0, delta: null },
      'currency',
    );
    pushKpiRow(
      { indicador: 'Pacientes con Saldo', valor: balances.patientsWithBalance ?? 0, delta: null },
      'integer',
    );
  }

  return [
    {
      name: 'Resumen',
      columns: [
        { header: 'Indicador', key: 'indicador' },
        { header: 'Valor', key: 'valor' },
        { header: 'Delta %', key: 'delta', percent: true },
      ],
      rows: kpiRows,
      rowFormats: kpiRowFormats,
    },
    {
      name: 'Serie Diaria',
      columns: [
        { header: 'Fecha', key: 'fecha' },
        { header: 'Ingresos (L.)', key: 'ingresos', currency: true, sum: true },
        { header: 'Facturado (L.)', key: 'facturado', currency: true, sum: true },
        { header: 'Pacientes Atendidos', key: 'pacientesAtendidos', sum: true },
        { header: 'Tratamientos Completados', key: 'tratamientosCompletados', sum: true },
      ],
      rows: (summary?.series || []).map((point) => ({
        fecha: point.date || '',
        ingresos: point.ingresos ?? 0,
        facturado: point.facturado ?? 0,
        pacientesAtendidos: point.pacientesAtendidos ?? 0,
        tratamientosCompletados: point.tratamientosCompletados ?? 0,
      })),
    },
    {
      name: 'Insights',
      columns: [
        { header: 'Tipo', key: 'tipo' },
        { header: 'Título', key: 'titulo' },
        { header: 'Descripción', key: 'descripcion' },
      ],
      rows: (summary?.insights || []).map((insight) => ({
        tipo: INSIGHT_TYPE_LABELS[String(insight.type || '')] || String(insight.type || ''),
        titulo: insight.title || '',
        descripcion: insight.description || '',
      })),
    },
  ];
}

function buildDoctorsSheets(ctx: ReportExportContext): ReportExportSheet[] {
  return [
    {
      name: 'Doctores',
      columns: [
        { header: 'Doctor', key: 'doctor' },
        { header: 'Especialidad', key: 'specialty' },
        { header: 'Citas Completadas', key: 'citasCompletadas' },
        { header: 'Citas Asignadas', key: 'citasAsignadas' },
        { header: 'Tasa Cumplimiento (%)', key: 'tasaCumplimiento', percent: true },
        { header: 'Pacientes', key: 'pacientes', sum: true },
        { header: 'Tratamientos', key: 'tratamientos', sum: true },
        { header: 'Facturado (L.)', key: 'facturado', currency: true, sum: true },
        { header: 'Cobrado (L.)', key: 'cobrado', currency: true, sum: true },
        { header: 'Honorarios (L.)', key: 'honorarios', currency: true, margin: true, sum: true },
        { header: 'Honorarios Pagados (L.)', key: 'honorariosPagados', currency: true, margin: true, sum: true },
        { header: 'Honorarios Pendientes (L.)', key: 'honorariosPendientes', currency: true, margin: true, sum: true },
        { header: 'Retención Clínica (L.)', key: 'retencionClinica', currency: true, margin: true, sum: true },
        { header: 'Pendiente (L.)', key: 'pendiente', currency: true, sum: true },
        { header: 'Participación (%)', key: 'participacion', percent: true },
      ],
      rows: (ctx.doctorPerformance || []).map((doctor) => ({
        doctor: doctor.name || 'Sin Doctor Asignado',
        specialty: doctor.specialty || 'General',
        citasCompletadas: doctor.citasCompletadas ?? 0,
        citasAsignadas: doctor.citasAsignadas ?? 0,
        tasaCumplimiento: doctor.tasaCumplimiento ?? null,
        pacientes: doctor.pacientes ?? 0,
        tratamientos: doctor.tratamientos ?? 0,
        facturado: doctor.facturado ?? 0,
        cobrado: doctor.cobrado ?? 0,
        honorarios: doctor.honorariosTotalHnl ?? 0,
        honorariosPagados: doctor.honorariosPagadoHnl ?? 0,
        honorariosPendientes: doctor.honorariosPendienteHnl ?? 0,
        retencionClinica: doctor.retencionClinicaHnl ?? 0,
        pendiente: doctor.pendiente ?? 0,
        participacion: doctor.participacionPct ?? null,
      })),
    },
  ];
}

function buildPatientsSheets(ctx: ReportExportContext): ReportExportSheet[] {
  return [
    {
      name: 'Pacientes',
      columns: [
        { header: 'Paciente', key: 'paciente' },
        { header: 'Identidad', key: 'identidad', pii: true },
        { header: 'Teléfono', key: 'telefono', pii: true },
        { header: 'Tratamientos', key: 'tratamientos', sum: true },
        { header: 'Gasto Total (L.)', key: 'gastoTotal', currency: true, sum: true },
        { header: 'Pagado (L.)', key: 'pagado', currency: true, sum: true },
        { header: 'Pendiente (L.)', key: 'pendiente', currency: true, sum: true },
        { header: '% Pago', key: 'porcentajePago', percent: true },
        { header: 'Última Visita', key: 'ultimaVisita' },
        { header: 'Estado', key: 'estado' },
      ],
      rows: (ctx.patientAnalytics || []).map((p) => ({
        paciente: p.nombre || '',
        identidad: p.identidad || '',
        telefono: p.telefono || 'N/A',
        tratamientos: p.totalTreatments ?? 0,
        gastoTotal: p.totalSpent ?? 0,
        pagado: p.totalPaid ?? 0,
        pendiente: p.outstandingBalance ?? 0,
        porcentajePago: p.paymentPercentage ?? null,
        ultimaVisita: p.lastVisit || '',
        estado: p.status || '',
      })),
    },
  ];
}

function buildTreatmentsSheets(ctx: ReportExportContext): ReportExportSheet[] {
  return [
    {
      name: 'Volumen Diario',
      columns: [
        { header: 'Fecha', key: 'fecha' },
        { header: 'Pacientes Atendidos', key: 'pacientes', sum: true },
        { header: 'Tratamientos', key: 'tratamientos', sum: true },
        { header: 'Ingresos (L.)', key: 'revenue', currency: true, sum: true },
        { header: 'Doctores', key: 'doctors' },
      ],
      rows: (ctx.reportData || []).map((row) => ({
        fecha: row.date || '',
        pacientes: row.patients ?? 0,
        tratamientos: row.treatments ?? 0,
        revenue: row.revenue ?? 0,
        doctors: row.doctors ?? 0,
      })),
    },
    {
      name: 'Tratamientos Populares',
      columns: [
        { header: 'Tratamiento', key: 'tratamiento' },
        { header: 'Cantidad', key: 'cantidad', sum: true },
        { header: 'Ingresos (L.)', key: 'revenue', currency: true, sum: true },
        { header: 'Participación (%)', key: 'participacion', percent: true },
      ],
      rows: (ctx.treatmentTypes || []).map((t) => ({
        tratamiento: t.name || 'Sin nombre',
        cantidad: t.count ?? 0,
        revenue: t.revenue ?? 0,
        participacion: t.percentage ?? null,
      })),
    },
  ];
}

function buildPromotionsSheets(): ReportExportSheet[] {
  return [
    {
      name: 'Promociones',
      columns: [
        { header: 'Promoción', key: 'promocion' },
        { header: 'Tipo', key: 'tipo' },
        { header: 'Descuento', key: 'descuento' },
        { header: 'Usos', key: 'usos', sum: true },
        { header: 'Ahorro (L.)', key: 'ahorro', currency: true, sum: true },
        { header: 'Estado', key: 'estado' },
      ],
      rows: PROMOTION_ROWS.map((row) => ({ ...row })),
    },
  ];
}

/** Human-readable payment method label (shared by the Financiero sheets and the UI table). */
export function mapPaymentMethodLabel(method?: string | null): string {
  const normalized = (method || '').toLowerCase();
  if (normalized.includes('tarjeta')) return 'Tarjeta';
  if (normalized.includes('transferencia')) return 'Transferencia';
  if (normalized.includes('extra') || normalized.includes('deposito') || normalized.includes('depósito')) return 'Seguro';
  return 'Efectivo';
}

function safeIsoDate(value: unknown): string {
  if (!value) return '';
  const parsed = new Date(String(value));
  return Number.isNaN(parsed.getTime()) ? String(value).slice(0, 10) : parsed.toISOString().slice(0, 10);
}

/**
 * Financiero / Egresos sheets. Security rule preserved: only cash rows are
 * aggregated (non-cash references are excluded — saldo_positivo credit
 * applications and gift-certificate settlements were already counted as clinic
 * cash when the value entered the clinic). Callers should pass rows
 * pre-filtered; the filter here is defensive.
 */
function buildFinancialSheets(ctx: ReportExportContext): ReportExportSheet[] {
  const cash = (ctx.financialTransactions || []).filter((t) => isCashFinancialTransaction(t));

  const dailyRows = cash.map((t) => ({
    fecha: safeIsoDate(t.fecha),
    paciente: t.paciente || 'N/A',
    procedimiento: t.tratamiento || 'General',
    metodo: mapPaymentMethodLabel(t.metodoPago),
    monto: Number(t.totalPagado) || 0,
  }));
  const dailyTotal = dailyRows.reduce((sum, row) => sum + row.monto, 0);

  interface Bucket {
    patients: Set<string>;
    gross: number;
    expenses: number;
    net: number;
  }
  const bucketize = (rows: readonly FinancialTransactionExportRow[], keyOf: (fecha: string) => string) => {
    const buckets = new Map<string, Bucket>();
    for (const t of rows) {
      const key = t.fecha ? keyOf(String(t.fecha)) : '';
      if (!key) continue;
      const bucket = buckets.get(key) || { patients: new Set<string>(), gross: 0, expenses: 0, net: 0 };
      bucket.patients.add(t.paciente || '');
      const pagado = Number(t.totalPagado) || 0;
      const neto = Number(t.totalNeto) || 0;
      bucket.gross += pagado;
      bucket.expenses += Math.max(0, pagado - neto);
      bucket.net += neto;
      buckets.set(key, bucket);
    }
    return buckets;
  };

  const monthlyRows = [...bucketize(cash, (f) => f.slice(0, 7)).entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, b]) => ({
      mes: month,
      pacientes: b.patients.size,
      bruto: b.gross,
      egresos: b.expenses,
      neto: b.net,
    }));

  const yearlyRows = [...bucketize(cash, (f) => f.slice(0, 4)).entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([year, b]) => ({
      ano: year,
      ingresos: b.gross,
      gastos: b.expenses,
      neto: b.net,
    }));

  return [
    {
      name: 'Finanzas Diarias',
      columns: [
        { header: 'Fecha', key: 'fecha' },
        { header: 'Nombre del Paciente', key: 'paciente' },
        { header: 'Procedimiento', key: 'procedimiento' },
        { header: 'Método de Pago', key: 'metodo' },
        { header: 'Monto (L.)', key: 'monto', currency: true, sum: true },
      ],
      rows: dailyRows,
      totals: dailyRows.length > 0 ? { label: 'TOTAL:', values: { monto: dailyTotal } } : null,
    },
    {
      name: 'Finanzas Mensuales',
      columns: [
        { header: 'Mes', key: 'mes' },
        { header: 'Pacientes Totales', key: 'pacientes', sum: true },
        { header: 'Ingresos Brutos (L.)', key: 'bruto', currency: true, sum: true },
        { header: 'Egresos / Comisiones (L.)', key: 'egresos', currency: true, sum: true },
        { header: 'Ingresos Netos (L.)', key: 'neto', currency: true, sum: true },
      ],
      rows: monthlyRows,
    },
    {
      name: 'Finanzas Anuales',
      columns: [
        { header: 'Año', key: 'ano' },
        { header: 'Ingresos Totales (L.)', key: 'ingresos', currency: true, sum: true },
        { header: 'Gastos Totales (L.)', key: 'gastos', currency: true, sum: true },
        { header: 'Deducciones Fiscales (L.)', key: 'deducciones', currency: true },
        { header: 'Beneficio Neto (L.)', key: 'neto', currency: true, sum: true },
      ],
      rows: yearlyRows.map((row) => ({ ...row, deducciones: 0 })),
    },
  ];
}

/**
 * Builds the Excel payload for a /reports tab or section id. Returns null for
 * unknown ids. The caller is responsible for passing patientAnalytics already
 * run through filterPatientAnalytics, and financialTransactions cash-only
 * (non-cash references — esSaldoPositivo/esTarjetaDeRegalo — excluded; the
 * builder filters defensively as well).
 */
export function buildReportExport(
  tab: string,
  ctx: ReportExportContext,
): { fileName: string; sheets: ReportExportSheet[] } | null {
  const fileLabel = FILE_LABELS[tab];
  if (!fileLabel) return null;

  const sectionTitle = SECTION_TITLES[tab];
  const sheets =
    tab === 'overview' ? buildOverviewSheets(ctx)
    : tab === 'doctors' ? buildDoctorsSheets(ctx)
    : tab === 'patients' ? buildPatientsSheets(ctx)
    : tab === 'treatments' ? buildTreatmentsSheets(ctx)
    : tab === 'financial' ? buildFinancialSheets(ctx)
    : buildPromotionsSheets();

  return {
    fileName: `Reporte_${fileLabel}_Clinica_Dental_${rangeLabel(ctx.dateRange)}.xlsx`,
    sheets: sheets.map((sheet) => ({ ...sheet, sectionTitle })),
  };
}