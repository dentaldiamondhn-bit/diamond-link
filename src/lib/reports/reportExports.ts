import type { ReportExportSheet } from '../utils/exportReportToExcel.ts';

// ---------------------------------------------------------------------------
// Pure report-export helpers for /reports. No React, no Supabase, no runtime
// imports — every dependency is type-only so this module stays unit-testable
// under `node --test` and free of side effects.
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
  dateRange?: ExportDateRange;
}

export const EXPORT_TAB_LABELS: Record<string, string> = {
  overview: 'Exportar Resumen',
  doctors: 'Exportar Doctores',
  patients: 'Exportar Pacientes',
  treatments: 'Exportar Tratamientos',
  financial: 'Exportar Financiero',
  promotions: 'Exportar Promociones',
};

const FILE_LABELS: Record<string, string> = {
  overview: 'RESUMEN',
  doctors: 'DOCTORES',
  patients: 'PACIENTES',
  treatments: 'TRATAMIENTAS',
  promotions: 'PROMOCIONES',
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

  const kpiRows: Array<Record<string, unknown>> = kpis
    ? [
        { indicador: 'Ingresos (L.)', valor: kpis.ingresos?.value ?? 0, delta: kpis.ingresos?.deltaPercent ?? null },
        { indicador: 'Pacientes', valor: kpis.pacientes?.value ?? 0, delta: kpis.pacientes?.deltaPercent ?? null },
        { indicador: 'Tratamientos', valor: kpis.tratamientos?.value ?? 0, delta: kpis.tratamientos?.deltaPercent ?? null },
        { indicador: 'Promedio por Tratamiento (L.)', valor: kpis.tratamientos?.promedio ?? 0, delta: null },
      ]
    : [];
  if (balances) {
    kpiRows.push(
      { indicador: 'Cuentas por Cobrar (L.)', valor: balances.value ?? 0, delta: null },
      { indicador: 'Pacientes con Saldo', valor: balances.patientsWithBalance ?? 0, delta: null },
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
    },
    {
      name: 'Serie Diaria',
      columns: [
        { header: 'Fecha', key: 'fecha' },
        { header: 'Ingresos (L.)', key: 'ingresos', currency: true },
        { header: 'Facturado (L.)', key: 'facturado', currency: true },
        { header: 'Pacientes Atendidos', key: 'pacientesAtendidos' },
        { header: 'Tratamientos Completados', key: 'tratamientosCompletados' },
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
        { header: 'Pacientes', key: 'pacientes' },
        { header: 'Tratamientos', key: 'tratamientos' },
        { header: 'Facturado (L.)', key: 'facturado', currency: true },
        { header: 'Cobrado (L.)', key: 'cobrado', currency: true },
        { header: 'Honorarios (L.)', key: 'honorarios', currency: true },
        { header: 'Honorarios Pagados (L.)', key: 'honorariosPagados', currency: true },
        { header: 'Honorarios Pendientes (L.)', key: 'honorariosPendientes', currency: true },
        { header: 'Retención Clínica (L.)', key: 'retencionClinica', currency: true },
        { header: 'Pendiente (L.)', key: 'pendiente', currency: true },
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
        { header: 'Identidad', key: 'identidad' },
        { header: 'Teléfono', key: 'telefono' },
        { header: 'Tratamientos', key: 'tratamientos' },
        { header: 'Gasto Total (L.)', key: 'gastoTotal', currency: true },
        { header: 'Pagado (L.)', key: 'pagado', currency: true },
        { header: 'Pendiente (L.)', key: 'pendiente', currency: true },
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
        { header: 'Pacientes Atendidos', key: 'pacientes' },
        { header: 'Tratamientos', key: 'tratamientos' },
        { header: 'Ingresos (L.)', key: 'revenue', currency: true },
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
        { header: 'Cantidad', key: 'cantidad' },
        { header: 'Ingresos (L.)', key: 'revenue', currency: true },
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
        { header: 'Usos', key: 'usos' },
        { header: 'Ahorro (L.)', key: 'ahorro', currency: true },
        { header: 'Estado', key: 'estado' },
      ],
      rows: PROMOTION_ROWS.map((row) => ({ ...row })),
    },
  ];
}

/**
 * Builds the Excel payload for a /reports tab. Returns null for tabs the
 * caller handles elsewhere ('financial' reuses exportFinancialsToExcel) or
 * unknown tabs. The caller is responsible for passing patientAnalytics
 * already run through filterPatientAnalytics.
 */
export function buildReportExport(
  tab: string,
  ctx: ReportExportContext,
): { fileName: string; sheets: ReportExportSheet[] } | null {
  const fileLabel = FILE_LABELS[tab];
  if (!fileLabel) return null;

  const sheets =
    tab === 'overview' ? buildOverviewSheets(ctx)
    : tab === 'doctors' ? buildDoctorsSheets(ctx)
    : tab === 'patients' ? buildPatientsSheets(ctx)
    : tab === 'treatments' ? buildTreatmentsSheets(ctx)
    : buildPromotionsSheets();

  return {
    fileName: `Reporte_${fileLabel}_Clinica_Dental_${rangeLabel(ctx.dateRange)}.xlsx`,
    sheets,
  };
}