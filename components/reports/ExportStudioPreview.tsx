'use client';

import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  formatKpiValue,
  formatSheetCellText,
  type ExportCurrencyMode,
  type StudioKpi,
} from '@/lib/reports/exportStudio';
import type {
  ReportExportCellFormat,
  ReportExportChart,
  ReportExportColumn,
  ReportExportSheet,
} from '@/lib/utils/exportReportToExcel';
import { getClinicName, getClinicAddress, getClinicLogo, formatClinicPhone, type ClinicLocationDisplay } from '@/lib/clinicDisplay';

export interface ExportStudioPreviewSection {
  label: string;
  kpis: StudioKpi[];
  sheets: ReportExportSheet[];
  charts?: readonly ReportExportChart[];
}

interface ExportStudioPreviewProps {
  sections: readonly ExportStudioPreviewSection[];
  rangeLabel: string;
  generatedAt: string;
  userName: string;
  userEmail: string;
  currencyMode: ExportCurrencyMode;
  zoom: number;
  loading?: boolean;
  logoBase64?: string;
  location?: ClinicLocationDisplay | null;
}

function isPreviewCellNumeric(
  column: ReportExportColumn,
  rowFormat?: ReportExportCellFormat,
): boolean {
  if (rowFormat) return rowFormat !== 'text';
  return Boolean(column.currency || column.percent);
}

function PreviewTable({ sheet }: { sheet: ReportExportSheet }) {
  return (
    <div className="mb-4">
      <p className="mb-1 text-[10px] font-bold text-slate-600">{sheet.name}</p>
      <div className="overflow-x-auto rounded-md border border-slate-200">
        <table className="w-full border-collapse text-[10px]">
          <thead>
            <tr>
              {sheet.columns.map((column) => (
                <th
                  key={column.key}
                  className="whitespace-nowrap border border-[#1e293b] bg-[#1e293b] px-1.5 py-1 text-left font-semibold text-white"
                >
                  {column.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sheet.rows.length === 0 && (
              <tr>
                <td colSpan={sheet.columns.length} className="px-2 py-3 text-center text-slate-400">
                  Sin filas para el rango seleccionado
                </td>
              </tr>
            )}
            {sheet.rows.map((row, rowIndex) => {
              const rowFormatMap = sheet.rowFormats?.[rowIndex];
              return (
                <tr key={rowIndex} className={rowIndex % 2 === 1 ? 'bg-slate-50' : 'bg-white'}>
                  {sheet.columns.map((column) => {
                    const rowFormat = rowFormatMap?.[column.key];
                    return (
                      <td
                        key={column.key}
                        className={cn(
                          'border border-slate-200 px-1.5 py-1 text-slate-700',
                          isPreviewCellNumeric(column, rowFormat) && 'text-right tabular-nums',
                        )}
                      >
                        {formatSheetCellText(column, row[column.key], rowFormat)}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
            {sheet.totals && (
              <tr className="bg-slate-100">
                {sheet.columns.map((column, columnIndex) => (
                  <td
                    key={column.key}
                    className={cn(
                      'border border-slate-200 border-t-2 border-t-slate-700 px-1.5 py-1 font-bold text-slate-900',
                      (column.currency || column.percent) && 'text-right tabular-nums',
                    )}
                  >
                    {columnIndex === 0
                      ? sheet.totals.label
                      : formatSheetCellText(column, sheet.totals.values[column.key])}
                  </td>
                ))}
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/**
 * The white paper sheet rendered inside the export studio preview viewport.
 * Mirrors the print/PDF document: branded header, per-section KPI strips,
 * navy-headed tables with bold totals rows and the audit footer.
 */
export function ExportStudioPreview({
  sections,
  rangeLabel,
  generatedAt,
  userName,
  userEmail,
  currencyMode,
  zoom,
  loading = false,
  logoBase64,
  location,
}: ExportStudioPreviewProps) {
  const clinicName = getClinicName(location);
  const clinicAddress = getClinicAddress(location);
  const lightLogo = getClinicLogo(location, 'light');
  const darkLogo = getClinicLogo(location, 'dark');
  const phoneDisplay = formatClinicPhone(location);
  const city = clinicAddress.split(',')[0] || 'San Pedro Sula';

  return (
    <div
      className="relative mx-auto w-full max-w-[820px] overflow-x-auto rounded-lg bg-white p-6 text-slate-900 shadow-lg"
      style={{ zoom }}
    >
      {loading && (
        <div className="absolute inset-0 z-10 flex items-center justify-center rounded-lg bg-white/60">
          <span className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-[11px] text-slate-600 shadow-sm">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Actualizando vista previa...
          </span>
        </div>
      )}

      <div className="mb-2 flex items-start justify-between gap-4 border-b-[3px] border-teal-500 pb-3">
        <div className="min-w-0">
          <p className="text-lg font-bold leading-tight text-slate-900">{clinicName}</p>
          <p className="mt-0.5 text-[10px] text-slate-500">{city}, Honduras</p>
        </div>
        <div className="flex min-w-0 items-center justify-end gap-3 text-right text-[10px] leading-relaxed text-slate-500">
          {logoBase64 && (
            <img
              src={logoBase64}
              alt={clinicName}
              className="h-9 w-9 shrink-0 object-contain"
            />
          )}
          <div className="min-w-0 break-words">
            <p className="font-semibold text-slate-700">{phoneDisplay}</p>
            <p>Reporte del sistema de gestión clínica</p>
          </div>
        </div>
      </div>
      <div className="mb-4 text-[11px] text-slate-600">
        <span className="font-semibold text-slate-800">
          {sections.map((section) => section.label).join(' + ') || 'Reporte'}
        </span>
        {' · '}Periodo: {rangeLabel}
        {' · '}Generado: {generatedAt}
      </div>

      {sections.length === 0 ? (
        <div className="py-16 text-center text-xs text-slate-400">
          Selecciona al menos una sección para previsualizar el reporte.
        </div>
      ) : (
        sections.map((section) => (
          <div key={section.label} className="mb-6">
            <h3 className="mb-2 text-sm font-bold text-slate-900">{section.label}</h3>
            {section.kpis.length > 0 && (
              <div className="mb-3 flex flex-wrap gap-2">
                {section.kpis.map((kpi) => (
                  <div
                    key={kpi.label}
                    className="min-w-[110px] rounded-lg border border-slate-200 bg-slate-50/60 px-2.5 py-1.5"
                  >
                    <p className="text-[9px] font-semibold uppercase tracking-wide text-slate-400">{kpi.label}</p>
                    <p className="text-xs font-bold tabular-nums text-slate-900">
                      {formatKpiValue(kpi, currencyMode)}
                    </p>
                  </div>
                ))}
              </div>
            )}
            {section.charts && section.charts.length > 0 && (
              <div className="mb-3 grid grid-cols-1 gap-2">
                {section.charts.map((chart) => (
                  <figure
                    key={chart.title}
                    className="m-0 rounded-md border border-slate-200 bg-white p-1.5"
                  >
                    <img src={chart.base64Png} alt={chart.title} className="block w-full" />
                  </figure>
                ))}
              </div>
            )}
            {section.sheets.map((sheet) => (
              <PreviewTable key={sheet.name} sheet={sheet} />
            ))}
          </div>
        ))
      )}

      <div className="mt-2 border-t border-slate-200 pt-2 text-[9px] text-slate-400">
        Generado por {userName} ({userEmail}) · {clinicName} · {generatedAt}
      </div>
    </div>
  );
}