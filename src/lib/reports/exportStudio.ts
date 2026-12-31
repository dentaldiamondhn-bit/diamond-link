// ---------------------------------------------------------------------------
// Pure helpers for the Report Export Studio modal. No React, no Supabase and
// no runtime imports beyond the pure report modules — unit-testable under
// `node --test` (mirrors the convention in reportExports.ts).
// ---------------------------------------------------------------------------

import type {
  ReportExportCellFormat,
  ReportExportChart,
  ReportExportColumn,
  ReportExportSheet,
} from '../utils/exportReportToExcel.ts';
import {
  buildReportExport,
  FILE_LABELS,
  PROMOTION_ROWS,
  type DoctorExportRow,
  type ReportExportContext,
} from './reportExports.ts';
import { CLINIC_TIME_ZONE } from './dateRange.ts';
import { isCashFinancialTransaction } from './nonCash.ts';
import { getClinicName, getClinicAddress, getClinicFooter, formatClinicPhone, getClinicLogo, type ClinicLocationDisplay } from '@/lib/clinicDisplay';

export type ExportFormat = 'xlsx' | 'pdf' | 'csv';
export type ExportCurrencyMode = 'hnl' | 'usd' | 'dual';

export type ExportSectionId =
  | 'overview'
  | 'doctors'
  | 'patients'
  | 'treatments'
  | 'financial'
  | 'promotions';

export interface ExportSectionDef {
  id: ExportSectionId;
  label: string;
  /** /api/reports/data section keys required to build this section's sheets. */
  apiSections: string[];
}

export const EXPORT_SECTIONS: readonly ExportSectionDef[] = [
  { id: 'overview', label: 'Resumen General', apiSections: ['overviewSummary'] },
  { id: 'doctors', label: 'Doctores / Honorarios', apiSections: ['doctorPerformance'] },
  { id: 'patients', label: 'Pacientes', apiSections: ['detailedPatientAnalytics'] },
  { id: 'treatments', label: 'Tratamientos', apiSections: ['reportData', 'treatmentTypes'] },
  { id: 'financial', label: 'Financiero / Egresos', apiSections: ['financialTransactions'] },
  { id: 'promotions', label: 'Promociones', apiSections: [] },
];

/** Fallback USD→HNL rate, mirroring ReportsService.USD_TO_HNL_RATE. */
export const USD_TO_HNL_FALLBACK_RATE = 26.83;

/** Mirrors USD_CURRENCY_FORMAT in exportReportToExcel (kept type-free here). */
const USD_FORMAT = '"$"#,##0.00';

export const FORMAT_EXTENSIONS: Record<ExportFormat, string> = {
  xlsx: 'xlsx',
  pdf: 'pdf',
  csv: 'csv',
};

export const FORMAT_LABELS: Record<ExportFormat, string> = {
  xlsx: 'XLSX',
  pdf: 'PDF',
  csv: 'CSV',
};

export const TOTALS_ROW_LABEL = 'TOTAL';

/** UTF-8 BOM so Excel renders Spanish accents and Ñ from CSV exports. */
export const CSV_BOM = '\uFEFF';

export interface StudioExportOptions {
  hidePii?: boolean;
  hideMargins?: boolean;
  currencyMode?: ExportCurrencyMode;
  usdToHnlRate?: number;
}

// ---------------------------------------------------------------------------
// Sheet transforms (preview, XLSX, CSV and print all consume these)
// ---------------------------------------------------------------------------

/** Drops PII columns (Identidad / Teléfono) and margin columns (Honorarios / Retención). */
export function applyExportPrivacy(
  sheet: ReportExportSheet,
  options: Pick<StudioExportOptions, 'hidePii' | 'hideMargins'>,
): ReportExportSheet {
  if (!options.hidePii && !options.hideMargins) return sheet;
  const columns = sheet.columns.filter((column) => {
    if (options.hidePii && column.pii) return false;
    if (options.hideMargins && column.margin) return false;
    return true;
  });
  return { ...sheet, columns };
}

function hnlToUsd(value: number, rate: number): number {
  return rate > 0 ? value / rate : 0;
}

function isCurrencyCell(column: ReportExportColumn, rowFormat?: ReportExportCellFormat): boolean {
  return rowFormat ? rowFormat === 'currency' : Boolean(column.currency);
}

function hasCurrencyCells(sheet: ReportExportSheet): boolean {
  if (sheet.columns.some((column) => column.currency)) return true;
  return Boolean(
    sheet.rowFormats?.some((rowFormat) =>
      rowFormat ? Object.values(rowFormat).some((format) => format === 'currency') : false,
    ),
  );
}

function rowFormatUsd(rowFormats: ReportExportSheet['rowFormats']): ReportExportSheet['rowFormats'] {
  if (!rowFormats) return rowFormats;
  return rowFormats.map((rowFormat) => {
    if (!rowFormat) return rowFormat;
    const next: Partial<Record<string, ReportExportCellFormat>> = {};
    for (const [key, format] of Object.entries(rowFormat)) {
      next[key] = format === 'currency' ? 'usd' : format;
    }
    return next;
  });
}

function convertCurrencyRows(
  rows: ReadonlyArray<Record<string, unknown>>,
  columns: readonly ReportExportColumn[],
  rate: number,
): Array<Record<string, unknown>> {
  return rows.map((row) => {
    const next: Record<string, unknown> = { ...row };
    for (const column of columns) {
      if (column.currency) next[column.key] = hnlToUsd(Number(row[column.key]) || 0, rate);
    }
    return next;
  });
}

/**
 * Applies the currency mode to a sheet:
 * - hnl: untouched (L. values / format).
 * - usd: currency values converted, headers renamed (L.) → (USD), USD format.
 * - dual: every currency column is duplicated with its converted USD value.
 */
export function applyExportCurrencyMode(
  sheet: ReportExportSheet,
  mode: ExportCurrencyMode,
  rate: number = USD_TO_HNL_FALLBACK_RATE,
): ReportExportSheet {
  if (mode === 'hnl') return sheet;
  if (!hasCurrencyCells(sheet)) return sheet;

  if (mode === 'usd') {
    const columns = sheet.columns.map((column) =>
      column.currency
        ? {
            ...column,
            header: column.header.replace('(L.)', '(USD)'),
            currencyFormat: USD_FORMAT,
          }
        : column,
    );
    const rows = sheet.rows.map((row, rowIndex) => {
      const next: Record<string, unknown> = { ...row };
      const rowFormatMap = sheet.rowFormats?.[rowIndex];
      for (const column of sheet.columns) {
        const rowFormat = rowFormatMap?.[column.key];
        if (isCurrencyCell(column, rowFormat)) {
          const rawValue = row[column.key];
          if (!column.currency && (rawValue === null || rawValue === undefined || rawValue === '')) {
            continue;
          }
          next[column.key] = hnlToUsd(Number(rawValue) || 0, rate);
        }
      }
      return next;
    });
    const totals = sheet.totals
      ? {
          label: sheet.totals.label,
          values: convertCurrencyRows(
            [sheet.totals.values],
            sheet.columns.filter((column) => column.currency),
            rate,
          )[0],
        }
      : sheet.totals;
    return {
      ...sheet,
      columns,
      rows,
      totals,
      rowFormats: rowFormatUsd(sheet.rowFormats),
    };
  }

  // dual
  const rowCurrencyKeys = new Set<string>();
  for (const rowFormat of sheet.rowFormats ?? []) {
    if (!rowFormat) continue;
    for (const [key, format] of Object.entries(rowFormat)) {
      if (format === 'currency') rowCurrencyKeys.add(key);
    }
  }

  const columns: ReportExportColumn[] = [];
  for (const column of sheet.columns) {
    columns.push(column);
    if (column.currency) {
      columns.push({
        ...column,
        header: column.header.replace('(L.)', '(USD)'),
        key: `${column.key}__usd`,
        currencyFormat: USD_FORMAT,
      });
    } else if (rowCurrencyKeys.has(column.key)) {
      columns.push({
        ...column,
        header: column.header.includes('(L.)')
          ? column.header.replace('(L.)', '(USD)')
          : `${column.header} (USD)`,
        key: `${column.key}__usd`,
        currency: true,
        currencyFormat: USD_FORMAT,
      });
    }
  }
  const rows = sheet.rows.map((row, rowIndex) => {
    const next: Record<string, unknown> = { ...row };
    const rowFormatMap = sheet.rowFormats?.[rowIndex];
    for (const column of sheet.columns) {
      const rowFormat = rowFormatMap?.[column.key];
      if (column.currency) {
        next[`${column.key}__usd`] = hnlToUsd(Number(row[column.key]) || 0, rate);
      } else if (rowFormat === 'currency') {
        const rawValue = row[column.key];
        if (rawValue !== null && rawValue !== undefined && rawValue !== '') {
          next[`${column.key}__usd`] = hnlToUsd(Number(rawValue) || 0, rate);
        }
      }
    }
    return next;
  });
  const totals = sheet.totals
    ? (() => {
        const values: Record<string, unknown> = { ...sheet.totals!.values };
        for (const column of sheet.columns) {
          if (column.currency) {
            values[`${column.key}__usd`] = hnlToUsd(Number(sheet.totals!.values[column.key]) || 0, rate);
          }
        }
        return { label: sheet.totals!.label, values };
      })()
    : sheet.totals;
  return { ...sheet, columns, rows, totals };
}

/** Attaches a TOTAL row over every column flagged `sum` (skips explicit totals). */
export function withSheetTotals(sheet: ReportExportSheet): ReportExportSheet {
  if (sheet.totals) return sheet;
  const sumColumns = sheet.columns.filter((column) => column.sum);
  if (sumColumns.length === 0 || sheet.rows.length === 0) return sheet;
  const values: Record<string, unknown> = {};
  for (const column of sumColumns) {
    values[column.key] = sheet.rows.reduce((sum, row) => sum + (Number(row[column.key]) || 0), 0);
  }
  return { ...sheet, totals: { label: TOTALS_ROW_LABEL, values } };
}

function uniqueSheetName(name: string, usedNames: Set<string>): string {
  let candidate = name.slice(0, 31);
  let suffix = 2;
  while (usedNames.has(candidate)) {
    const tail = ` (${suffix++})`;
    candidate = `${name.slice(0, 31 - tail.length)}${tail}`;
  }
  usedNames.add(candidate);
  return candidate;
}

function transformSheet(
  sheet: ReportExportSheet,
  options: StudioExportOptions,
  rate: number,
  mode: ExportCurrencyMode,
): ReportExportSheet {
  let next = applyExportPrivacy(sheet, options);
  next = applyExportCurrencyMode(next, mode, rate);
  next = withSheetTotals(next);
  return next;
}

export interface StudioSectionSheets {
  section: ExportSectionId;
  label: string;
  sheets: ReportExportSheet[];
}

/**
 * Builds the transformed sheets for every selected section, grouped by
 * section (preview + print render grouped; the flat workbook order follows).
 * Sheet names are deduped because Excel worksheet names must be unique.
 */
export function buildStudioSheetsBySection(
  sections: readonly ExportSectionId[],
  ctx: ReportExportContext,
  options: StudioExportOptions = {},
): StudioSectionSheets[] {
  const rate =
    options.usdToHnlRate && options.usdToHnlRate > 0
      ? options.usdToHnlRate
      : USD_TO_HNL_FALLBACK_RATE;
  const mode = options.currencyMode || 'hnl';
  const usedNames = new Set<string>();
  const grouped: StudioSectionSheets[] = [];

  for (const section of sections) {
    const built = buildReportExport(section, ctx);
    if (!built) continue;
    grouped.push({
      section,
      label: EXPORT_SECTIONS.find((def) => def.id === section)?.label || section,
      sheets: built.sheets.map((sheet) => {
        const transformed = transformSheet(sheet, options, rate, mode);
        return { ...transformed, name: uniqueSheetName(transformed.name, usedNames) };
      }),
    });
  }
  return grouped;
}

/** Flat sheet list for the XLSX workbook / CSV bundle (one entry per sheet). */
export function buildStudioSheets(
  sections: readonly ExportSectionId[],
  ctx: ReportExportContext,
  options: StudioExportOptions = {},
): ReportExportSheet[] {
  return buildStudioSheetsBySection(sections, ctx, options).flatMap((group) => group.sheets);
}

export function countStudioRows(sheets: readonly ReportExportSheet[]): number {
  return sheets.reduce((sum, sheet) => sum + sheet.rows.length, 0);
}

// ---------------------------------------------------------------------------
// File name
// ---------------------------------------------------------------------------

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

export function buildStudioFileName(
  sections: readonly ExportSectionId[],
  dateRange: { startDate?: string | null; endDate?: string | null } | undefined,
  format: ExportFormat,
): string {
  const labels = sections.map((id) => FILE_LABELS[id]).filter(Boolean);
  const sectionPart = labels.length > 0 ? labels.join('+') : 'REPORTE';
  const fallback = new Date().toISOString().slice(0, 10);
  const start = DATE_KEY_RE.test(String(dateRange?.startDate || '')) ? String(dateRange!.startDate).slice(0, 10) : fallback;
  const end = DATE_KEY_RE.test(String(dateRange?.endDate || '')) ? String(dateRange!.endDate).slice(0, 10) : fallback;
  return `Reporte_${sectionPart}_${start}_${end}.${FORMAT_EXTENSIONS[format]}`;
}

// ---------------------------------------------------------------------------
// CSV (UTF-8 with BOM so Excel renders accents / Ñ)
// ---------------------------------------------------------------------------

function csvEscape(value: unknown): string {
  if (value === null || value === undefined) return '';
  const text = String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function sheetsToCsvString(sheets: readonly ReportExportSheet[]): string {
  const blocks: string[] = [];
  for (const sheet of sheets) {
    const lines: string[] = [`# ${sheet.name}`];
    lines.push(sheet.columns.map((column) => csvEscape(column.header)).join(','));
    for (const row of sheet.rows) {
      lines.push(sheet.columns.map((column) => csvEscape(row[column.key])).join(','));
    }
    if (sheet.totals) {
      lines.push(
        sheet.columns
          .map((column, index) =>
            csvEscape(index === 0 ? sheet.totals!.label : sheet.totals!.values[column.key] ?? ''),
          )
          .join(','),
      );
    }
    blocks.push(lines.join('\n'));
  }
  return blocks.join('\n\n');
}

// ---------------------------------------------------------------------------
// Formatting helpers (preview, print and share summary)
// ---------------------------------------------------------------------------

export function formatStudioHnl(value: number): string {
  return `L ${new Intl.NumberFormat('es-HN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(value) || 0)}`;
}

/** Formats an amount that is already denominated in USD (no conversion). */
function formatUsdRaw(value: number): string {
  return `$ ${new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(value) || 0)}`;
}

/** Converts an HNL amount to USD and formats it. */
export function formatStudioUsd(value: number, rate: number = USD_TO_HNL_FALLBACK_RATE): string {
  return formatUsdRaw(hnlToUsd(Number(value) || 0, rate));
}

function isUsdColumn(column: ReportExportColumn): boolean {
  return column.currencyFormat === USD_FORMAT || column.header.includes('(USD)');
}

export function formatStudioInteger(value: number): string {
  return new Intl.NumberFormat('es-HN', { maximumFractionDigits: 0 }).format(Number(value) || 0);
}

/** Renders one cell for preview/print tables (row override, currency, percent, integer or raw). */
export function formatSheetCellText(
  column: ReportExportColumn,
  value: unknown,
  rowFormat?: ReportExportCellFormat,
): string {
  if (value === null || value === undefined || value === '') return '';
  const format = rowFormat ?? (column.currency ? 'currency' : column.percent ? 'percent' : undefined);
  if (format === 'currency') {
    const num = Number(value) || 0;
    // USD columns already hold converted values (see applyExportCurrencyMode).
    return isUsdColumn(column) ? formatUsdRaw(num) : formatStudioHnl(num);
  }
  if (format === 'usd') return formatUsdRaw(Number(value) || 0);
  if (format === 'percent') {
    const num = Math.round((Number(value) || 0) * 10) / 10;
    return `${num}%`;
  }
  if (format === 'integer') return formatStudioInteger(Number(value) || 0);
  return String(value);
}

export function formatDateKeyDdMmYyyy(key: string): string {
  return DATE_KEY_RE.test(key) ? `${key.slice(8, 10)}/${key.slice(5, 7)}/${key.slice(0, 4)}` : key;
}

export function getClinicTimestamp(now: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat('es-HN', {
      dateStyle: 'short',
      timeStyle: 'short',
      timeZone: CLINIC_TIME_ZONE,
    }).format(now);
  } catch {
    return now.toISOString();
  }
}

// ---------------------------------------------------------------------------
// KPI strips per section
// ---------------------------------------------------------------------------

export interface StudioKpi {
  label: string;
  value: number | string;
  kind: 'currency' | 'number' | 'text';
}

export function getSectionKpis(section: ExportSectionId, ctx: ReportExportContext): StudioKpi[] {
  switch (section) {
    case 'overview': {
      const kpis = ctx.overviewSummary?.kpis;
      if (!kpis) return [];
      return [
        { label: 'Ingresos', value: kpis.ingresos?.value ?? 0, kind: 'currency' },
        { label: 'Pacientes', value: kpis.pacientes?.value ?? 0, kind: 'number' },
        { label: 'Tratamientos', value: kpis.tratamientos?.value ?? 0, kind: 'number' },
        { label: 'Cuentas por Cobrar', value: kpis.outstandingBalances?.totalOutstandingHNL ?? 0, kind: 'currency' },
      ];
    }
    case 'doctors': {
      const rows = (ctx.doctorPerformance || []) as readonly DoctorExportRow[];
      const sum = (pick: (doctor: DoctorExportRow) => number | null | undefined) =>
        rows.reduce((acc, doctor) => acc + (Number(pick(doctor)) || 0), 0);
      return [
        { label: 'Facturado', value: sum((d) => d.facturado), kind: 'currency' },
        { label: 'Cobrado', value: sum((d) => d.cobrado), kind: 'currency' },
        { label: 'Honorarios', value: sum((d) => d.honorariosTotalHnl), kind: 'currency' },
        { label: 'Retención Clínica', value: sum((d) => d.retencionClinicaHnl), kind: 'currency' },
      ];
    }
    case 'patients': {
      const rows = ctx.patientAnalytics || [];
      return [
        { label: 'Pacientes', value: rows.length, kind: 'number' },
        { label: 'Con Saldo', value: rows.filter((p) => p.status === 'Con Saldo').length, kind: 'number' },
        { label: 'Al Día', value: rows.filter((p) => p.status === 'Al Día').length, kind: 'number' },
        {
          label: 'Pendiente Total',
          value: rows.reduce((acc, p) => acc + (Number(p.outstandingBalance) || 0), 0),
          kind: 'currency',
        },
      ];
    }
    case 'treatments': {
      const series = ctx.reportData || [];
      const types = ctx.treatmentTypes || [];
      return [
        { label: 'Tratamientos', value: series.reduce((acc, row) => acc + (Number(row.treatments) || 0), 0), kind: 'number' },
        { label: 'Pacientes Atendidos', value: series.reduce((acc, row) => acc + (Number(row.patients) || 0), 0), kind: 'number' },
        { label: 'Ingresos', value: series.reduce((acc, row) => acc + (Number(row.revenue) || 0), 0), kind: 'currency' },
        { label: 'Tratamiento Top', value: types[0]?.name || '—', kind: 'text' },
      ];
    }
    case 'financial': {
      const cash = (ctx.financialTransactions || []).filter((t) => isCashFinancialTransaction(t));
      const gross = cash.reduce((acc, t) => acc + (Number(t.totalPagado) || 0), 0);
      const net = cash.reduce((acc, t) => acc + (Number(t.totalNeto) || 0), 0);
      return [
        { label: 'Ingresos', value: gross, kind: 'currency' },
        { label: 'Egresos / Comisiones', value: Math.max(0, gross - net), kind: 'currency' },
        { label: 'Ingresos Netos', value: net, kind: 'currency' },
        { label: 'Transacciones', value: cash.length, kind: 'number' },
      ];
    }
    case 'promotions':
      return [
        { label: 'Promociones', value: PROMOTION_ROWS.length, kind: 'number' },
        { label: 'Activas', value: PROMOTION_ROWS.filter((p) => p.estado === 'Activa').length, kind: 'number' },
        { label: 'Usos', value: PROMOTION_ROWS.reduce((acc, p) => acc + p.usos, 0), kind: 'number' },
        { label: 'Ahorro', value: PROMOTION_ROWS.reduce((acc, p) => acc + p.ahorro, 0), kind: 'currency' },
      ];
    default:
      return [];
  }
}

export function formatKpiValue(kpi: StudioKpi, mode: ExportCurrencyMode, rate: number = USD_TO_HNL_FALLBACK_RATE): string {
  if (kpi.kind === 'text') return String(kpi.value);
  if (kpi.kind === 'number') return new Intl.NumberFormat('es-HN').format(Number(kpi.value) || 0);
  const num = Number(kpi.value) || 0;
  if (mode === 'usd') return formatStudioUsd(num, rate);
  if (mode === 'dual') return `${formatStudioHnl(num)} · ${formatStudioUsd(num, rate)}`;
  return formatStudioHnl(num);
}

// ---------------------------------------------------------------------------
// Print / PDF document (hidden-iframe HTML — also powers "Imprimir")
// ---------------------------------------------------------------------------

export interface StudioPrintSection {
  section: ExportSectionId;
  label: string;
  kpis: StudioKpi[];
  sheets: ReportExportSheet[];
  charts?: readonly ReportExportChart[];
}

export interface StudioPrintParams {
  sections: readonly StudioPrintSection[];
  rangeLabel: string;
  generatedAt: string;
  auditLine: string;
  currencyMode?: ExportCurrencyMode;
  usdToHnlRate?: number;
  logoBase64?: string;
  location?: ClinicLocationDisplay | null;
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function printCellIsNumeric(
  column: ReportExportColumn,
  rowFormat?: ReportExportCellFormat,
): boolean {
  if (rowFormat) return rowFormat !== 'text';
  return Boolean(column.currency || column.percent);
}

function printSheetTable(sheet: ReportExportSheet): string {
  const head = sheet.columns.map((column) => `<th>${escapeHtml(column.header)}</th>`).join('');
  const bodyRows = sheet.rows
    .map((row, rowIndex) => {
      const rowFormatMap = sheet.rowFormats?.[rowIndex];
      return `<tr>${sheet.columns
        .map((column) => {
          const rowFormat = rowFormatMap?.[column.key];
          const numeric = printCellIsNumeric(column, rowFormat) ? ' class="num"' : '';
          return `<td${numeric}>${escapeHtml(formatSheetCellText(column, row[column.key], rowFormat))}</td>`;
        })
        .join('')}</tr>`;
    })
    .join('');
  const totalsRow = sheet.totals
    ? `<tr class="totals">${sheet.columns
        .map((column, index) => {
          const numeric = printCellIsNumeric(column) ? ' class="num"' : '';
          const text = index === 0 ? sheet.totals!.label : formatSheetCellText(column, sheet.totals!.values[column.key]);
          return `<td${numeric}>${escapeHtml(text)}</td>`;
        })
        .join('')}</tr>`
    : '';
  return `<table><thead><tr>${head}</tr></thead><tbody>${bodyRows}${totalsRow}</tbody></table>`;
}

/**
 * Full standalone HTML document for the print iframe: branded header, KPI
 * strips, navy-headed tables with repeating thead across pages, bold totals
 * rows and the audit footer. Self-contained CSS — the iframe is isolated
 * from the app stylesheet.
 */
export function buildPrintHtml(params: StudioPrintParams): string {
  const mode = params.currencyMode || 'hnl';
  const rate = params.usdToHnlRate && params.usdToHnlRate > 0 ? params.usdToHnlRate : USD_TO_HNL_FALLBACK_RATE;

  const sectionsHtml = params.sections
    .map((section) => {
      const kpisHtml =
        section.kpis.length > 0
          ? `<div class="kpis">${section.kpis
              .map(
                (kpi) =>
                  `<div class="kpi"><div class="label">${escapeHtml(kpi.label)}</div><div class="value">${escapeHtml(formatKpiValue(kpi, mode, rate))}</div></div>`,
              )
              .join('')}</div>`
          : '';
      const chartsHtml =
        section.charts && section.charts.length > 0
          ? `<div class="charts">${section.charts
              .map(
                (chart) =>
                  `<figure class="chart"><img src="${escapeHtml(chart.base64Png)}" alt="${escapeHtml(chart.title)}" /></figure>`,
              )
              .join('')}</div>`
          : '';
      const sheetsHtml = section.sheets
        .map((sheet) => `<div class="sheet-title">${escapeHtml(sheet.name)}</div>${printSheetTable(sheet)}`)
        .join('');
      return `<div class="section"><h2>${escapeHtml(section.label)}</h2>${kpisHtml}${chartsHtml}${sheetsHtml}</div>`;
    })
    .join('');

  const logoHtml = params.logoBase64
    ? `<img class="logo" src="${escapeHtml(params.logoBase64)}" alt="${escapeHtml(getClinicName(params.location))}" />`
    : '';

  const clinicName = getClinicName(params.location);
  const clinicAddress = getClinicAddress(params.location);
  const clinicPhone = formatClinicPhone(params.location);
  const clinicCity = clinicAddress.split(',')[0] || 'San Pedro Sula';

  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8" />
<title>Reporte — ${escapeHtml(clinicName)}</title>
<style>
  @page { size: letter; margin: 12mm; }
  * { box-sizing: border-box; }
  body { font-family: Calibri, 'Segoe UI', Arial, sans-serif; color: #0f172a; margin: 0; }
  .brand { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px solid #14b8a6; padding-bottom: 10px; margin-bottom: 12px; break-inside: avoid; }
  .brand h1 { font-size: 20px; margin: 0; }
  .brand .tagline { font-size: 10px; color: #475569; margin-top: 2px; }
  .brand .contact { font-size: 10px; color: #475569; text-align: right; }
  .brand .brand-right { display: flex; align-items: center; gap: 10px; }
  .brand .logo { width: 36px; height: 36px; object-fit: contain; }
  .doc-meta { font-size: 11px; color: #334155; margin-bottom: 12px; break-inside: avoid; }
  .section { margin-bottom: 16px; }
  .section > h2 { font-size: 14px; margin: 0 0 6px; color: #1e293b; break-after: avoid; }
  .kpis { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 8px; break-inside: avoid; }
  .kpi { border: 1px solid #e2e8f0; border-radius: 8px; padding: 6px 10px; min-width: 118px; }
  .kpi .label { font-size: 9px; text-transform: uppercase; letter-spacing: 0.04em; color: #64748b; }
  .kpi .value { font-size: 13px; font-weight: 700; font-variant-numeric: tabular-nums; }
  .charts { display: grid; grid-template-columns: 1fr; gap: 8px; margin-bottom: 8px; }
  .chart { margin: 0; border: 1px solid #e2e8f0; border-radius: 8px; padding: 6px; break-inside: avoid; }
  .chart img { display: block; width: 100%; height: auto; }
  .sheet-title { font-size: 11px; font-weight: 700; color: #334155; margin: 8px 0 4px; break-after: avoid; }
  table { width: 100%; border-collapse: collapse; font-size: 10px; }
  thead { display: table-header-group; }
  th { background: #1e293b; color: #ffffff; text-align: left; padding: 5px 6px; font-weight: 600; border: 1px solid #1e293b; }
  td { padding: 4px 6px; border: 1px solid #e2e8f0; }
  tbody tr:nth-child(even) { background: #f8fafc; }
  td.num { text-align: right; font-variant-numeric: tabular-nums; }
  tr.totals td { font-weight: 700; border-top: 2px solid #1e293b; background: #f1f5f9; }
  tr { break-inside: avoid; }
  .audit { margin-top: 14px; padding-top: 8px; border-top: 1px solid #cbd5e1; font-size: 9px; color: #64748b; break-inside: avoid; }
</style>
</head>
<body>
<div class="brand">
  <div>
    <h1>${escapeHtml(clinicName)}</h1>
    <div class="tagline">${escapeHtml(clinicCity)}, Honduras</div>
  </div>
  <div class="brand-right">
    ${logoHtml}
    <div class="contact">${escapeHtml(clinicPhone)}<br />Reporte del sistema de gestión clínica</div>
  </div>
</div>
<div class="doc-meta"><strong>${escapeHtml(params.sections.map((s) => s.label).join(' + ') || 'Reporte')}</strong> · Periodo: ${escapeHtml(params.rangeLabel)} · Generado: ${escapeHtml(params.generatedAt)}</div>
${sectionsHtml}
<div class="audit">${escapeHtml(params.auditLine)}</div>
</body>
</html>`;
}

// ---------------------------------------------------------------------------
// Share summary (WhatsApp / clipboard fallbacks)
// ---------------------------------------------------------------------------

export function buildStudioShareSummary(input: {
  rangeLabel: string;
  generatedAt: string;
  entries: ReadonlyArray<{ label: string; kpis: StudioKpi[] }>;
  currencyMode?: ExportCurrencyMode;
  usdToHnlRate?: number;
  location?: ClinicLocationDisplay | null;
}): string {
  const mode = input.currencyMode || 'hnl';
  const rate = input.usdToHnlRate && input.usdToHnlRate > 0 ? input.usdToHnlRate : USD_TO_HNL_FALLBACK_RATE;
  const clinicName = getClinicName(input.location);
  const lines: string[] = [
    `*${clinicName}* — Reporte`,
    `Periodo: ${input.rangeLabel}`,
  ];
  for (const entry of input.entries) {
    if (entry.kpis.length === 0) continue;
    lines.push(`*${entry.label}*`);
    for (const kpi of entry.kpis) {
      lines.push(`  ${kpi.label}: ${formatKpiValue(kpi, mode, rate)}`);
    }
  }
  lines.push(`Generado: ${input.generatedAt}`);
  return lines.join('\n');
}