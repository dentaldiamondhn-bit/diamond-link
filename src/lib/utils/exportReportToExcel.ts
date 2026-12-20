import { Workbook, type Row, type Worksheet } from 'exceljs';
import { saveAs } from 'file-saver';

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

export interface ReportExportSheet {
  name: string;
  columns: ReportExportColumn[];
  rows: Array<Record<string, unknown>>;
  totals?: ReportExportSheetTotals | null;
}

export const CURRENCY_FORMAT = '"L." #,##0.00';
export const USD_CURRENCY_FORMAT = '"$"#,##0.00';
const PERCENT_FORMAT = '0.0"%"';

/**
 * Generic multi-sheet Excel report writer. Mirrors the styling of
 * exportFinancialsToExcel (navy header row, auto-fitted columns, L. currency
 * format) so every /reports tab export looks like the Financiero one.
 */
export async function exportReportToExcel(fileName: string, sheets: ReportExportSheet[]): Promise<void> {
  const blob = await buildReportExcelBlob(sheets);
  saveAs(blob, fileName);
}

/** Builds the workbook Blob without triggering a download (used by Web Share). */
export async function buildReportExcelBlob(sheets: ReportExportSheet[]): Promise<Blob> {
  const workbook = new Workbook();
  workbook.creator = 'Dental Clinic Management System';
  workbook.created = new Date();

  const applyHeaderStyles = (row: Row) => {
    row.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFF' } };
    row.alignment = { vertical: 'middle', horizontal: 'center' };
    row.eachCell((cell) => {
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: '1E3A8A' },
      };
      cell.border = {
        top: { style: 'thin' },
        left: { style: 'thin' },
        bottom: { style: 'medium' },
        right: { style: 'thin' },
      };
    });
    row.height = 24;
  };

  const autoFitColumns = (worksheet: Worksheet) => {
    worksheet.columns.forEach((column) => {
      let maxLen = 12;
      column.eachCell?.({ includeEmpty: true }, (cell) => {
        const value = cell.value ? cell.value.toString() : '';
        if (value.length > maxLen) {
          maxLen = value.length;
        }
      });
      column.width = Math.min(maxLen + 4, 35);
    });
  };

  for (const sheet of sheets) {
    const worksheet = workbook.addWorksheet(sheet.name);
    worksheet.columns = sheet.columns.map((column) => ({
      header: column.header,
      key: column.key,
    }));
    applyHeaderStyles(worksheet.getRow(1));

    const styleDataRow = (added: Row) => {
      for (const column of sheet.columns) {
        const cell = added.getCell(column.key);
        if (column.currency) {
          cell.numFmt = column.currencyFormat ?? CURRENCY_FORMAT;
          cell.alignment = { horizontal: 'right' };
        } else if (column.percent) {
          cell.numFmt = PERCENT_FORMAT;
          cell.alignment = { horizontal: 'right' };
        }
      }
    };

    for (const row of sheet.rows) {
      styleDataRow(worksheet.addRow(row));
    }

    if (sheet.totals) {
      const totalsRow = worksheet.addRow({
        [sheet.columns[0]?.key ?? 'A']: sheet.totals.label,
        ...sheet.totals.values,
      });
      totalsRow.font = { name: 'Calibri', size: 11, bold: true };
      totalsRow.eachCell((cell) => {
        cell.border = {
          top: { style: 'medium' },
          left: { style: 'thin' },
          bottom: { style: 'thin' },
          right: { style: 'thin' },
        };
      });
      styleDataRow(totalsRow);
    }

    autoFitColumns(worksheet);
  }

  const buffer = await workbook.xlsx.writeBuffer();
  return new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}