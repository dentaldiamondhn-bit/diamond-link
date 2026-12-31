import ExcelJS from 'exceljs';
import type { Cell, CellValue, Fill, PaperSize, Workbook as ExcelWorkbook, Worksheet } from 'exceljs';
import saveAs from 'file-saver';

const { Workbook } = ExcelJS;

export type ReportExportCellFormat = 'currency' | 'usd' | 'integer' | 'percent' | 'text';

export interface ReportExportChart {
  title: string;
  base64Png: string;
  width: number;
  height: number;
}

export interface ReportExportColumn {
  header: string;
  key: string;
  currency?: boolean;
  percent?: boolean;
  /** PII column (Identidad / Teléfono) — omitted when hidePii is enabled. */
  pii?: boolean;
  /** Clinical margin column (Honorarios / Retención Clínica) — omitted when hideMargins is enabled. */
  margin?: boolean;
  /** Numeric column included in the sheet totals row. */
  sum?: boolean;
  /** Overrides the numeric format for currency columns (e.g. USD exports). */
  currencyFormat?: string;
}

export interface ReportExportSheetTotals {
  label: string;
  values: Record<string, unknown>;
}

export interface ReportExportKpi {
  label: string;
  value: string | number;
}

export interface ReportExportMetadata {
  sectionTitle?: string;
  sheetTitle?: string;
  rangeLabel?: string;
  startDate?: string;
  endDate?: string;
  generatedAt?: string;
  userName?: string;
  userEmail?: string;
  auditLine?: string;
  clinicName?: string;
  clinicLocation?: string;
  kpis?: readonly ReportExportKpi[];
  charts?: readonly ReportExportChart[];
}

export interface ReportExcelExportOptions extends ReportExportMetadata {
  /** Per-worksheet metadata keyed by worksheet name (overrides top-level options). */
  sheetMetadata?: Record<string, Partial<ReportExportMetadata>>;
  /** Optional PNG data URL for the clinic mark. */
  logoBase64?: string;
}

export interface ReportExportSheet {
  name: string;
  columns: ReportExportColumn[];
  rows: Array<Record<string, unknown>>;
  totals?: ReportExportSheetTotals | null;
  sectionTitle?: string;
  kpis?: readonly ReportExportKpi[];
  /** Optional per-row cell format overrides (e.g. mixed currency/count tables). */
  rowFormats?: Array<Partial<Record<string, ReportExportCellFormat>> | undefined>;
  /** Optional high-DPI chart PNGs embedded above the data table. */
  charts?: readonly ReportExportChart[];
}

export const CURRENCY_FORMAT = '"L "#,##0.00';
export const USD_CURRENCY_FORMAT = '"$"#,##0.00';
const PERCENT_FORMAT = '0.0"%"';
const INTEGER_FORMAT = '#,##0';

const COLORS = {
  ink: '0F172A',
  navy: '1E293B',
  teal: '0D9488',
  slate: '475569',
  muted: '64748B',
  white: 'FFFFFF',
  zebra: 'F8FAFC',
  border: 'E2E8F0',
  totalsFill: 'F1F5F9',
  totalsBorder: 'CBD5E1',
} as const;

function solidFill(argb: string): Fill {
  return { type: 'pattern', pattern: 'solid', fgColor: { argb } };
}

function allThinBorders(argb: string) {
  const side = { style: 'thin' as const, color: { argb } };
  return { top: side, left: side, bottom: side, right: side };
}

function resolveSheetMetadata(
  sheet: ReportExportSheet,
  options: ReportExcelExportOptions,
  fallbackGeneratedAt: string,
) {
  const sheetMeta = options.sheetMetadata?.[sheet.name] ?? {};
  const generatedAt = sheetMeta.generatedAt ?? options.generatedAt ?? fallbackGeneratedAt;
  const startDate = sheetMeta.startDate ?? options.startDate;
  const endDate = sheetMeta.endDate ?? options.endDate;
  const rangeLabel =
    sheetMeta.rangeLabel ??
    options.rangeLabel ??
    (startDate || endDate ? `${startDate ?? ''} – ${endDate ?? ''}` : '—');
  const sectionTitle = sheetMeta.sectionTitle ?? sheet.sectionTitle ?? options.sectionTitle ?? sheet.name;
  const sheetTitle = sheetMeta.sheetTitle ?? options.sheetTitle ?? sheet.name;
  const userName = sheetMeta.userName ?? options.userName ?? 'Usuario';
  const userEmail = sheetMeta.userEmail ?? options.userEmail ?? 'sin correo';
  const clinicName = sheetMeta.clinicName ?? options.clinicName ?? '';
  const clinicLocation = sheetMeta.clinicLocation ?? options.clinicLocation ?? '';
  const auditParts = [`Generado por ${userName} (${userEmail})`];
  if (clinicName) auditParts.push(clinicName);
  auditParts.push(generatedAt);
  const auditLine = sheetMeta.auditLine ?? options.auditLine ?? auditParts.join(' · ');
  const kpis = sheetMeta.kpis ?? sheet.kpis ?? options.kpis ?? [];
  const charts = sheet.charts ?? sheetMeta.charts ?? options.charts ?? [];

  return {
    sectionTitle,
    sheetTitle,
    rangeLabel,
    generatedAt,
    auditLine,
    clinicName,
    clinicLocation,
    kpis,
    charts,
  };
}

function effectiveTotals(sheet: ReportExportSheet): ReportExportSheetTotals | null {
  if (sheet.totals) return sheet.totals;
  const sumColumns = sheet.columns.filter((column) => column.sum);
  if (sumColumns.length === 0 || sheet.rows.length === 0) return null;
  const values: Record<string, unknown> = {};
  for (const column of sumColumns) {
    values[column.key] = sheet.rows.reduce((sum, row) => sum + (Number(row[column.key]) || 0), 0);
  }
  return { label: 'TOTAL', values };
}

function estimatedTextLength(
  column: ReportExportColumn,
  value: unknown,
  format?: ReportExportCellFormat,
): number {
  if (value === null || value === undefined) return 0;
  if (format === 'currency' || format === 'usd') return String(value).length + 6;
  if (format === 'percent') return String(value).length + 2;
  if (column.currency && typeof value === 'number') return String(value).length + 6;
  if (column.percent && typeof value === 'number') return String(value).length + 2;
  return String(value).length;
}

function currencyFormatFor(column: ReportExportColumn): string {
  if (column.currencyFormat) return column.currencyFormat;
  return column.header.includes('(USD)') ? USD_CURRENCY_FORMAT : CURRENCY_FORMAT;
}

function renderWorksheet(
  workbook: ExcelWorkbook,
  worksheet: Worksheet,
  sheet: ReportExportSheet,
  options: ReportExcelExportOptions,
  fallbackGeneratedAt: string,
): void {
  const meta = resolveSheetMetadata(sheet, options, fallbackGeneratedAt);
  const columns = sheet.columns;
  const kpis = meta.kpis;
  const lastCol = Math.max(columns.length, kpis.length, 2);

  // Rows 1–2: branded banner.
  const titleCell = worksheet.getCell(1, 1);
  titleCell.value = meta.clinicName;
  titleCell.font = { name: 'Calibri', size: 15, bold: true, color: { argb: COLORS.ink } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left' };
  titleCell.border = { bottom: { style: 'medium', color: { argb: COLORS.teal } } };
  if (lastCol > 1) worksheet.mergeCells(1, 1, 1, lastCol);
  worksheet.getRow(1).height = 24;

  if (lastCol > 1) {
    let splitCol = Math.max(1, Math.floor(lastCol / 2));
    if (splitCol >= lastCol) splitCol = lastCol - 1;

    const leftCell = worksheet.getCell(2, 1);
    leftCell.value = meta.clinicLocation;
    leftCell.font = { name: 'Calibri', size: 9, color: { argb: COLORS.muted } };
    leftCell.alignment = { vertical: 'middle', horizontal: 'left' };
    if (splitCol > 1) worksheet.mergeCells(2, 1, 2, splitCol);

    const rightCell = worksheet.getCell(2, splitCol + 1);
    rightCell.value = `Reporte del sistema · ${meta.sheetTitle}`;
    rightCell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: COLORS.slate } };
    rightCell.alignment = { vertical: 'middle', horizontal: 'right' };
    if (lastCol > splitCol + 1) worksheet.mergeCells(2, splitCol + 1, 2, lastCol);
  } else {
    const subtitleCell = worksheet.getCell(2, 1);
    subtitleCell.value = `${meta.clinicLocation ? `${meta.clinicLocation} · ` : ''}Reporte del sistema · ${meta.sheetTitle}`;
    subtitleCell.font = { name: 'Calibri', size: 9, color: { argb: COLORS.muted } };
    subtitleCell.alignment = { vertical: 'middle', horizontal: 'left' };
  }
  worksheet.getRow(2).height = 16;

  // Row 3: report metadata bar.
  const metadataCell = worksheet.getCell(3, 1);
  metadataCell.value = `${meta.sectionTitle} · Período: ${meta.rangeLabel} · Generado: ${meta.generatedAt}`;
  metadataCell.font = { name: 'Calibri', size: 9, color: { argb: COLORS.slate } };
  metadataCell.alignment = { vertical: 'middle', horizontal: 'left' };
  if (lastCol > 1) worksheet.mergeCells(3, 1, 3, lastCol);
  worksheet.getRow(3).height = 16;

  // Row 4: blank spacer.
  worksheet.getRow(4).height = 6;

  // Optional clinic mark anchored in the top-right of the banner.
  if (options.logoBase64) {
    try {
      const logoId = workbook.addImage({ base64: options.logoBase64, extension: 'png' });
      worksheet.addImage(logoId, {
        tl: { col: Math.max(0, lastCol - 1), row: 0 },
        ext: { width: 28, height: 28 },
      });
      worksheet.getRow(1).height = Math.max(Number(worksheet.getRow(1).height) || 24, 30);
    } catch {
      // Invalid logo data should not prevent the workbook from exporting.
    }
  }

  let nextRow = 5;

  // Optional 2-row KPI strip.
  if (kpis.length > 0) {
    worksheet.getRow(5).height = 15;
    worksheet.getRow(6).height = 21;
    for (let index = 0; index < kpis.length; index++) {
      const kpi = kpis[index];
      const startCol = Math.floor((index * lastCol) / kpis.length) + 1;
      const endCol = Math.max(startCol, Math.floor(((index + 1) * lastCol) / kpis.length));

      const labelCell = worksheet.getCell(5, startCol);
      labelCell.value = String(kpi.label).toUpperCase();
      labelCell.font = { name: 'Calibri', size: 8, bold: true, color: { argb: COLORS.muted } };
      labelCell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
      labelCell.fill = solidFill(COLORS.zebra);
      labelCell.border = allThinBorders(COLORS.border);
      if (endCol > startCol) worksheet.mergeCells(5, startCol, 5, endCol);

      const valueCell = worksheet.getCell(6, startCol);
      valueCell.value = String(kpi.value);
      valueCell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: COLORS.ink } };
      valueCell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
      valueCell.fill = solidFill(COLORS.zebra);
      valueCell.border = allThinBorders(COLORS.border);
      if (endCol > startCol) worksheet.mergeCells(6, startCol, 6, endCol);
    }
    worksheet.getRow(7).height = 6;
    nextRow = 8;
  }

  // Optional high-DPI chart PNGs embedded above the data table.
  for (const chart of meta.charts) {
    if (!chart.base64Png) continue;
    try {
      const imageId = workbook.addImage({ base64: chart.base64Png, extension: 'png' });
      const width = Number(chart.width) || 720;
      const height = Number(chart.height) || 260;
      worksheet.addImage(imageId, {
        tl: { col: 0, row: nextRow - 1 },
        ext: { width, height },
      });
      nextRow += Math.ceil(height / 20) + 1;
    } catch {
      // A malformed chart image should not prevent the table from rendering.
    }
  }

  // Data table header row (printed on every page via printTitlesRow).
  const tableHeaderRow = nextRow;
  const headerRow = worksheet.getRow(tableHeaderRow);
  headerRow.height = 24;
  for (let index = 0; index < columns.length; index++) {
    const cell = headerRow.getCell(index + 1);
    cell.value = columns[index].header;
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: COLORS.white } };
    cell.fill = solidFill(COLORS.navy);
    cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
    cell.border = { bottom: { style: 'thin', color: { argb: COLORS.border } } };
  }
  nextRow++;

  const numericColumns = new Set<string>();
  const totals = effectiveTotals(sheet);
  for (const column of columns) {
    if (column.currency || column.percent) continue;
    const hasNumber =
      sheet.rows.some((row) => typeof row[column.key] === 'number') ||
      typeof totals?.values[column.key] === 'number';
    if (hasNumber) numericColumns.add(column.key);
  }

  const formatForCell = (
    column: ReportExportColumn,
    rowFormat?: ReportExportCellFormat,
  ): ReportExportCellFormat | undefined => {
    if (rowFormat) return rowFormat;
    if (column.currency) return 'currency';
    if (column.percent) return 'percent';
    if (numericColumns.has(column.key)) return 'integer';
    return undefined;
  };

  const applyNumericFormat = (
    cell: Cell,
    column: ReportExportColumn,
    rowFormat?: ReportExportCellFormat,
  ) => {
    const format = formatForCell(column, rowFormat);
    if (format === 'currency') {
      cell.numFmt = column.currency ? currencyFormatFor(column) : CURRENCY_FORMAT;
    } else if (format === 'usd') {
      cell.numFmt = column.currencyFormat ?? USD_CURRENCY_FORMAT;
    } else if (format === 'percent') {
      cell.numFmt = PERCENT_FORMAT;
    } else if (format === 'integer') {
      cell.numFmt = INTEGER_FORMAT;
    }
  };

  // Data rows with zebra fill and thin horizontal separators.
  for (let rowIndex = 0; rowIndex < sheet.rows.length; rowIndex++) {
    const sourceRow = sheet.rows[rowIndex];
    const rowFormatMap = sheet.rowFormats?.[rowIndex];
    const row = worksheet.getRow(nextRow);
    row.height = 18;
    const rowFill = rowIndex % 2 === 1 ? COLORS.zebra : COLORS.white;
    for (let colIndex = 0; colIndex < columns.length; colIndex++) {
      const column = columns[colIndex];
      const cell = row.getCell(colIndex + 1);
      const rawValue = sourceRow[column.key];
      const rowFormat = rowFormatMap?.[column.key];
      cell.value = (rawValue ?? null) as CellValue;
      cell.font = { name: 'Calibri', size: 10, color: { argb: COLORS.ink } };
      const numeric = Boolean(formatForCell(column, rowFormat));
      cell.alignment = { vertical: 'middle', horizontal: numeric ? 'right' : 'left' };
      cell.fill = solidFill(rowFill);
      cell.border = { bottom: { style: 'thin', color: { argb: COLORS.border } } };
      applyNumericFormat(cell, column, rowFormat);
    }
    nextRow++;
  }

  // Bold totals row.
  if (totals) {
    const row = worksheet.getRow(nextRow);
    row.height = 21;
    for (let colIndex = 0; colIndex < columns.length; colIndex++) {
      const column = columns[colIndex];
      const cell = row.getCell(colIndex + 1);
      if (colIndex === 0) {
        cell.value = totals.label;
      } else {
        const rawValue = totals.values[column.key];
        cell.value = (rawValue ?? null) as CellValue;
      }
      cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: COLORS.ink } };
      cell.fill = solidFill(COLORS.totalsFill);
      cell.border = {
        top: { style: 'medium', color: { argb: COLORS.totalsBorder } },
        bottom: { style: 'thin', color: { argb: COLORS.border } },
      };
      const numeric = colIndex > 0 && Boolean(formatForCell(column));
      cell.alignment = { vertical: 'middle', horizontal: numeric ? 'right' : 'left' };
      applyNumericFormat(cell, column);
    }
    nextRow++;
  }

  // Audit footer two rows below the table.
  const footerRowIndex = nextRow + 1;
  const footerCell = worksheet.getCell(footerRowIndex, 1);
  footerCell.value = meta.auditLine;
  footerCell.font = { name: 'Calibri', size: 8.5, color: { argb: COLORS.muted } };
  footerCell.alignment = { vertical: 'middle', horizontal: 'left' };
  footerCell.border = { top: { style: 'thin', color: { argb: COLORS.border } } };
  if (lastCol > 1) worksheet.mergeCells(footerRowIndex, 1, footerRowIndex, lastCol);
  worksheet.getRow(footerRowIndex).height = 18;

  // Column widths sized from the table only (not from merged title rows).
  for (let index = 0; index < lastCol; index++) {
    let maxLen = 12;
    const column = columns[index];
    if (column) {
      maxLen = Math.max(maxLen, column.header.length);
      for (let rowIndex = 0; rowIndex < sheet.rows.length; rowIndex++) {
        const rowFormat = sheet.rowFormats?.[rowIndex]?.[column.key];
        maxLen = Math.max(
          maxLen,
          estimatedTextLength(column, sheet.rows[rowIndex][column.key], rowFormat),
        );
      }
      if (totals) {
        maxLen = Math.max(maxLen, estimatedTextLength(column, totals.values[column.key]));
      }
    }
    worksheet.getColumn(index + 1).width = Math.min(maxLen + 4, 35);
  }

  // Print setup: landscape Letter, fit to one page wide, repeat navy headers.
  worksheet.pageSetup = {
    orientation: 'landscape',
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    paperSize: 1 as PaperSize,
    printTitlesRow: `${tableHeaderRow}:${tableHeaderRow}`,
  };
}

/**
 * Generic multi-sheet Excel report writer. Mirrors the branded Export Studio
 * document: executive banner, metadata bar, optional KPI strip, styled table
 * with totals and an audit footer on every worksheet.
 */
export async function exportReportToExcel(
  fileName: string,
  sheets: ReportExportSheet[],
  options: ReportExcelExportOptions = {},
): Promise<void> {
  const blob = await buildReportExcelBlob(sheets, options);
  saveAs(blob, fileName);
}

/** Builds the workbook Blob without triggering a download (used by Web Share). */
export async function buildReportExcelBlob(
  sheets: ReportExportSheet[],
  options: ReportExcelExportOptions = {},
): Promise<Blob> {
  const workbook = new Workbook();
  workbook.creator = options.clinicName || 'Diamond Link';
  workbook.created = new Date();
  const fallbackGeneratedAt = new Date().toLocaleString('es-HN');

  for (const sheet of sheets) {
    const worksheet = workbook.addWorksheet(sheet.name);
    renderWorksheet(workbook, worksheet, sheet, options, fallbackGeneratedAt);
  }

  const buffer = await workbook.xlsx.writeBuffer();
  return new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}
