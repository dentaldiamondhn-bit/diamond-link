'use client';

import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  formatKpiValue,
  formatSheetCellText,
  type ExportCurrencyMode,
  type StudioKpi,
} from '@/lib/reports/exportStudio';
import type { ReportExportSheet } from '@/lib/utils/exportReportToExcel';

export interface ExportStudioPreviewSection {
  label: string;
  kpis: StudioKpi[];
  sheets: ReportExportSheet[];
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
            {sheet.rows.map((row, rowIndex) => (
              <tr key={rowIndex} className={rowIndex % 2 === 1 ? 'bg-slate-50' : 'bg-white'}>
                {sheet.columns.map((column) => (
                  <td
                    key={column.key}
                    className={cn(
                      'border border-slate-200 px-1.5 py-1 text-slate-700',
                      (column.currency || column.percent) && 'text-right tabular-nums',
                    )}
                  >
                    {formatSheetCellText(column, row[column.key])}
                  </td>
                ))}
              </tr>
            ))}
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
}: ExportStudioPreviewProps) {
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
          <p className="text-lg font-bold leading-tight text-slate-900">Clínica Dental Diamond</p>
          <p className="mt-0.5 text-[10px] text-slate-500">San Pedro Sula, Honduras</p>
        </div>
        <div className="min-w-0 break-words text-right text-[10px] leading-relaxed text-slate-500">
          <p className="font-semibold text-slate-700">+504 9498-5346</p>
          <p>Reporte del sistema de gestión clínica</p>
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
            {section.sheets.map((sheet) => (
              <PreviewTable key={sheet.name} sheet={sheet} />
            ))}
          </div>
        ))
      )}

      <div className="mt-2 border-t border-slate-200 pt-2 text-[9px] text-slate-400">
        Generado por {userName} ({userEmail}) · Clínica Dental Diamond · {generatedAt}
      </div>
    </div>
  );
}