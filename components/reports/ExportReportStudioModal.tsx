'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, Check, Copy, Download, FileDown, Loader2, MessageCircle, Printer, Share2, X } from 'lucide-react';
import { saveAs } from 'file-saver';
import { cn } from '@/lib/utils';
import { useTheme } from '@/contexts/ThemeContext';
import { useActiveClinicLocation } from '@/hooks/useActiveClinicLocation';
import { formatClinicPhone, getClinicAddress, getClinicName } from '@/lib/clinicDisplay';
import {
  detectReportPreset,
  getClinicTodayKey,
  getPresetDateRange,
  type ReportDatePreset,
  type ReportPreset,
} from '@/lib/reports/dateRange';
import { isCashFinancialTransaction } from '@/lib/reports/nonCash';
import {
  filterPatientAnalytics,
  type DoctorExportRow,
  type FinancialTransactionExportRow,
  type OverviewExportInput,
  type PatientAnalyticsRow,
  type PatientFilterOptions,
  type ReportDataExportRow,
  type ReportExportContext,
  type TreatmentTypeExportRow,
} from '@/lib/reports/reportExports';
import {
  buildPrintHtml,
  buildStudioFileName,
  buildStudioShareSummary,
  buildStudioSheetsBySection,
  countStudioRows,
  CSV_BOM,
  EXPORT_SECTIONS,
  FORMAT_EXTENSIONS,
  FORMAT_LABELS,
  formatKpiValue,
  getClinicTimestamp,
  formatDateKeyDdMmYyyy,
  getSectionKpis,
  sheetsToCsvString,
  type ExportCurrencyMode,
  type ExportFormat,
  type ExportSectionId,
  type StudioExportOptions,
  type StudioPrintParams,
} from '@/lib/reports/exportStudio';
import {
  buildReportExcelBlob,
  exportReportToExcel,
  type ReportExcelExportOptions,
  type ReportExportChart,
} from '@/lib/utils/exportReportToExcel';
import { loadClinicLogoPng, renderExportCharts } from '@/lib/reports/exportChartImages';
import { ExportStudioPreview } from './ExportStudioPreview';

export interface ExportStudioUser {
  name: string;
  email: string;
}

export interface ExportStudioDatasets {
  overviewSummary?: OverviewExportInput | null;
  doctorPerformance?: readonly DoctorExportRow[];
  patientAnalytics?: readonly PatientAnalyticsRow[];
  reportData?: readonly ReportDataExportRow[];
  treatmentTypes?: readonly TreatmentTypeExportRow[];
  financialTransactions?: readonly FinancialTransactionExportRow[];
}

interface ExportReportStudioModalProps {
  onClose: () => void;
  /** Active /reports tab id — pre-checked when the modal opens. */
  initialTab: string;
  initialRange: { startDate: string; endDate: string };
  datasets: ExportStudioDatasets;
  patientFilters: PatientFilterOptions;
  user: ExportStudioUser;
  isAdminRole: boolean;
}

const PRESET_PILLS: Array<{ id: Exclude<ReportPreset, 'custom'>; label: string }> = [
  { id: 'daily', label: 'Hoy' },
  { id: 'weekly', label: 'Semana' },
  { id: 'monthly', label: 'Mes' },
  { id: 'yearly', label: 'Año' },
];

const FORMATS: ExportFormat[] = ['xlsx', 'pdf', 'csv'];
const CURRENCY_MODES: Array<{ id: ExportCurrencyMode; label: string }> = [
  { id: 'hnl', label: 'HNL' },
  { id: 'usd', label: 'USD' },
  { id: 'dual', label: 'Dual' },
];

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
      {children}
    </p>
  );
}

function PillButton({
  active,
  onClick,
  children,
  ariaLabel,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
  ariaLabel?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      aria-label={ariaLabel}
      className={cn(
        'rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors',
        active
          ? 'border-teal-500/40 bg-teal-500/10 text-teal-600 dark:text-teal-300'
          : 'border-slate-200 bg-white/60 text-slate-500 hover:text-slate-700 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-400 dark:hover:text-slate-200',
      )}
    >
      {children}
    </button>
  );
}

function ToggleSwitch({
  checked,
  onChange,
  labelId,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  labelId: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={labelId}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors',
        checked
          ? 'border-teal-500/40 bg-teal-500/80'
          : 'border-slate-300 bg-slate-200 dark:border-white/10 dark:bg-white/10',
      )}
    >
      <span
        className={cn(
          'inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform',
          checked ? 'translate-x-[18px]' : 'translate-x-[3px]',
        )}
      />
    </button>
  );
}

function ToggleRow({
  id,
  label,
  checked,
  onChange,
}: {
  id: string;
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span id={id} className="text-xs text-slate-600 dark:text-slate-300">
        {label}
      </span>
      <ToggleSwitch checked={checked} onChange={onChange} labelId={id} />
    </div>
  );
}

/** Renders the report into an offscreen iframe and opens the browser print dialog (print-to-PDF). */
function openPrintIframe(html: string): void {
  if (typeof document === 'undefined') return;
  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.title = 'Vista de impresión del reporte';
  iframe.style.cssText = 'position:absolute;left:-10000px;top:0;width:850px;height:1100px;border:0;';
  document.body.appendChild(iframe);
  iframe.onload = () => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } catch {
      // Printing unavailable (e.g. sandboxed) — the document is still on screen for the user.
    }
    window.setTimeout(() => iframe.remove(), 1500);
  };
  iframe.srcdoc = html;
}

export function ExportReportStudioModal({
  onClose,
  initialTab,
  initialRange,
  datasets,
  patientFilters,
  user,
  isAdminRole,
}: ExportReportStudioModalProps) {
  const { resolvedTheme } = useTheme();
  const { location } = useActiveClinicLocation();

  const availableSections = useMemo(
    () => EXPORT_SECTIONS.filter((section) => section.id !== 'doctors' || isAdminRole),
    [isAdminRole],
  );
  const [sections, setSections] = useState<ExportSectionId[]>(() =>
    availableSections.some((section) => section.id === initialTab)
      ? [initialTab as ExportSectionId]
      : ['overview'],
  );

  const [activePreset, setActivePreset] = useState<ReportPreset>(() =>
    detectReportPreset(initialRange.startDate, initialRange.endDate, getClinicTodayKey()),
  );
  const [start, setStart] = useState(initialRange.startDate);
  const [end, setEnd] = useState(initialRange.endDate);

  const [format, setFormat] = useState<ExportFormat>('xlsx');
  const [useScreenFilters, setUseScreenFilters] = useState(true);
  const [hidePii, setHidePii] = useState(false);
  const [hideMargins, setHideMargins] = useState(false);
  const [currencyMode, setCurrencyMode] = useState<ExportCurrencyMode>('hnl');

  const [zoom, setZoom] = useState(1);
  const [generatedAt, setGeneratedAt] = useState(() => getClinicTimestamp());
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [logoBase64, setLogoBase64] = useState<string | null>(null);
  const [chartsBySection, setChartsBySection] = useState<
    Partial<Record<ExportSectionId, ReportExportChart[]>>
  >({});

  const [previewData, setPreviewData] = useState(() => ({
    overviewSummary: datasets.overviewSummary ?? null,
    doctorPerformance: datasets.doctorPerformance ?? [],
    patientAnalytics: datasets.patientAnalytics ?? [],
    reportData: datasets.reportData ?? [],
    treatmentTypes: datasets.treatmentTypes ?? [],
    financialTransactions: datasets.financialTransactions ?? [],
  }));

  const dialogRef = useRef<HTMLDivElement>(null);
  const fileNameTouchedRef = useRef(false);
  const initialRangeRef = useRef({ start: initialRange.startDate, end: initialRange.endDate });
  const fetchSeqRef = useRef(0);

  const defaultFileName = useMemo(
    () => buildStudioFileName(sections, { startDate: start, endDate: end }, format),
    [sections, start, end, format],
  );
  const [fileName, setFileName] = useState(defaultFileName);
  useEffect(() => {
    if (fileNameTouchedRef.current) {
      setFileName((previous) => `${previous.replace(/\.[^.]+$/, '')}.${FORMAT_EXTENSIONS[format]}`);
    } else {
      setFileName(defaultFileName);
    }
  }, [defaultFileName, format]);

  const rangeLabel = useMemo(
    () => `${formatDateKeyDdMmYyyy(start)} – ${formatDateKeyDdMmYyyy(end)}`,
    [start, end],
  );

  const { selectedLetter, searchQuery, filterStatus } = patientFilters;
  const filteredPatients = useMemo(
    () =>
      useScreenFilters
        ? filterPatientAnalytics(previewData.patientAnalytics, { selectedLetter, searchQuery, filterStatus })
        : previewData.patientAnalytics,
    [useScreenFilters, previewData.patientAnalytics, selectedLetter, searchQuery, filterStatus],
  );

  const exportCtx: ReportExportContext = useMemo(
    () => ({
      overviewSummary: previewData.overviewSummary,
      doctorPerformance: previewData.doctorPerformance,
      patientAnalytics: filteredPatients,
      reportData: previewData.reportData,
      treatmentTypes: previewData.treatmentTypes,
      financialTransactions: previewData.financialTransactions,
      dateRange: { startDate: start, endDate: end },
    }),
    [previewData, filteredPatients, start, end],
  );

  const studioOptions: StudioExportOptions = useMemo(
    () => ({ hidePii, hideMargins, currencyMode }),
    [hidePii, hideMargins, currencyMode],
  );

  useEffect(() => {
    let cancelled = false;
    setLogoBase64(null);
    loadClinicLogoPng(location).then((logo) => {
      if (!cancelled && logo) setLogoBase64(logo);
    });
    return () => {
      cancelled = true;
    };
  }, [location]);

  useEffect(() => {
    let cancelled = false;
    const next: Partial<Record<ExportSectionId, ReportExportChart[]>> = {};
    for (const section of sections) {
      next[section] = renderExportCharts(section, exportCtx, { currencyMode });
    }
    if (!cancelled) setChartsBySection(next);
    return () => {
      cancelled = true;
    };
  }, [sections, exportCtx, currencyMode]);

  const studioSections = useMemo(
    () =>
      buildStudioSheetsBySection(sections, exportCtx, studioOptions).map((group) => ({
        ...group,
        kpis: getSectionKpis(group.section, exportCtx),
        charts: chartsBySection[group.section] ?? [],
      })),
    [sections, exportCtx, studioOptions, chartsBySection],
  );
  const allSheets = useMemo(
    () =>
      studioSections.flatMap((group) =>
        group.sheets.map((sheet, index) =>
          index === 0 && group.charts.length > 0 ? { ...sheet, charts: group.charts } : sheet,
        ),
      ),
    [studioSections],
  );
  const totalRows = useMemo(() => countStudioRows(allSheets), [allSheets]);

  // Fetch preview data for the modal's own range without mutating the dashboard.
  const fetchSections = useMemo(() => {
    const keys = new Set<string>();
    for (const section of availableSections) {
      for (const apiSection of section.apiSections) keys.add(apiSection);
    }
    return [...keys];
  }, [availableSections]);

  useEffect(() => {
    if (start === initialRangeRef.current.start && end === initialRangeRef.current.end) return;
    const seq = ++fetchSeqRef.current;
    const handle = window.setTimeout(async () => {
      setPreviewLoading(true);
      setPreviewError(null);
      try {
        const res = await fetch('/api/reports/data', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            timeRange: activePreset === 'custom' ? 'monthly' : activePreset,
            startDate: start,
            endDate: end,
            sections: fetchSections,
          }),
        });
        const payload = await res.json().catch(() => null);
        if (!res.ok || payload?.success === false) {
          throw new Error(payload?.error || `Reports API returned ${res.status}`);
        }
        if (seq !== fetchSeqRef.current) return;
        const data = (payload?.data || {}) as Record<string, unknown>;
        setPreviewData({
          overviewSummary: (data.overviewSummary as OverviewExportInput | null) ?? null,
          doctorPerformance: (data.doctorPerformance as DoctorExportRow[]) ?? [],
          patientAnalytics: (data.detailedPatientAnalytics as PatientAnalyticsRow[]) ?? [],
          reportData: (data.reportData as ReportDataExportRow[]) ?? [],
          treatmentTypes: (data.treatmentTypes as TreatmentTypeExportRow[]) ?? [],
          // Security rule: non-cash references (saldo_positivo credit
          // applications and gift-certificate settlements) never count as cash
          // income.
          financialTransactions: ((data.financialTransactions as FinancialTransactionExportRow[]) ?? []).filter(
            (transaction) => isCashFinancialTransaction(transaction),
          ),
        });
        setGeneratedAt(getClinicTimestamp());
      } catch (err) {
        if (seq === fetchSeqRef.current) {
          setPreviewError(err instanceof Error ? err.message : 'No se pudo actualizar la vista previa');
        }
      } finally {
        if (seq === fetchSeqRef.current) setPreviewLoading(false);
      }
    }, 400);
    return () => window.clearTimeout(handle);
  }, [start, end, activePreset, fetchSections]);

  // Escape closes the share menu first, then the modal.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (shareOpen) {
        setShareOpen(false);
        return;
      }
      onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, shareOpen]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  useEffect(() => {
    dialogRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!shareOpen) return;
    const onMouseDown = (event: MouseEvent) => {
      if (!(event.target as Element | null)?.closest?.('[data-share-menu]')) setShareOpen(false);
    };
    document.addEventListener('mousedown', onMouseDown);
    return () => document.removeEventListener('mousedown', onMouseDown);
  }, [shareOpen]);

  const handlePreset = (preset: Exclude<ReportPreset, 'custom'>) => {
    const range = getPresetDateRange(preset, getClinicTodayKey());
    setActivePreset(preset);
    setStart(range.startDate);
    setEnd(range.endDate);
  };

  const handleDateChange = (which: 'start' | 'end', value: string) => {
    if (!value) return;
    setActivePreset('custom');
    if (which === 'start') setStart(value);
    else setEnd(value);
  };

  const toggleSection = (id: ExportSectionId) => {
    setSections((previous) =>
      previous.includes(id) ? previous.filter((section) => section !== id) : [...previous, id],
    );
  };

  const buildPrintParams = (stamp: string, loc?: typeof location | null): StudioPrintParams => ({
    sections: studioSections,
    rangeLabel,
    generatedAt: stamp,
    auditLine: `Generado por ${user.name || 'Usuario'} (${user.email || 'sin correo'}) · ${getClinicName(loc ?? location)} · ${stamp}`,
    currencyMode,
    logoBase64: logoBase64 ?? undefined,
    location: loc ?? undefined,
  });

  const buildExcelExportOptions = (stamp: string): ReportExcelExportOptions => {
    const sheetMetadata: NonNullable<ReportExcelExportOptions['sheetMetadata']> = {};
    for (const group of studioSections) {
      const kpis = group.kpis.map((kpi) => ({
        label: kpi.label,
        value: formatKpiValue(kpi, currencyMode),
      }));
      for (const sheet of group.sheets) {
        sheetMetadata[sheet.name] = { sectionTitle: group.label, kpis };
      }
    }
    return {
      rangeLabel,
      generatedAt: stamp,
      userName: user.name || 'Usuario',
      userEmail: user.email || 'sin correo',
      clinicName: getClinicName(location),
      clinicLocation: [getClinicAddress(location), formatClinicPhone(location)].filter(Boolean).join(' · '),
      logoBase64: logoBase64 ?? undefined,
      sheetMetadata,
    };
  };

  const buildShareSummary = (stamp: string) =>
    buildStudioShareSummary({
      rangeLabel,
      generatedAt: stamp,
      entries: studioSections.map((group) => ({ label: group.label, kpis: group.kpis })),
      currencyMode,
      location,
    });

  const handlePrint = () => {
    if (sections.length === 0) return;
    openPrintIframe(buildPrintHtml(buildPrintParams(getClinicTimestamp(), location)));
  };

  const handleDownload = async () => {
    if (sections.length === 0) return;
    setExporting(true);
    setExportError(null);
    try {
      if (format === 'xlsx') {
        await exportReportToExcel(fileName, allSheets, buildExcelExportOptions(getClinicTimestamp()));
      } else if (format === 'csv') {
        saveAs(
          new Blob([CSV_BOM + sheetsToCsvString(allSheets)], { type: 'text/csv;charset=utf-8' }),
          fileName,
        );
      } else {
        openPrintIframe(buildPrintHtml(buildPrintParams(getClinicTimestamp())));
      }
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'No se pudo generar el archivo');
    } finally {
      setExporting(false);
    }
  };

  const handleShare = async () => {
    if (sections.length === 0) return;
    const stamp = getClinicTimestamp();
    if (format !== 'pdf') {
      try {
        let file: File;
        if (format === 'xlsx') {
          const blob = await buildReportExcelBlob(allSheets, buildExcelExportOptions(stamp));
          file = new File([blob], fileName, { type: blob.type });
        } else {
          file = new File([CSV_BOM + sheetsToCsvString(allSheets)], fileName, {
            type: 'text/csv;charset=utf-8',
          });
        }
        if (navigator.canShare?.({ files: [file] })) {
          await navigator.share({
            files: [file],
            title: `Reporte — ${getClinicName(location)}`,
            text: buildShareSummary(stamp),
          });
          return;
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        // Fall through to the manual options menu.
      }
    }
    setShareOpen(true);
  };

  const handleWhatsApp = () => {
    const summary = buildShareSummary(getClinicTimestamp());
    window.open(`https://wa.me/?text=${encodeURIComponent(summary)}`, '_blank', 'noopener,noreferrer');
    setShareOpen(false);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(buildShareSummary(getClinicTimestamp()));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable — keep the menu open.
    }
  };

  if (typeof document === 'undefined') return null;

  const secondaryButtonClasses =
    'inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200/80 bg-white/80 px-3 text-xs font-medium text-slate-600 transition-colors hover:border-teal-400/30 hover:bg-teal-500/10 hover:text-teal-500 disabled:opacity-50 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-300';

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/70 p-4 backdrop-blur-md"
      role="presentation"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="export-studio-title"
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
        className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white/95 shadow-2xl dark:border-white/10 dark:bg-slate-900/95 focus:outline-none"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200/80 px-5 py-4 dark:border-white/10">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-teal-500/20 bg-teal-500/10 text-teal-500">
              <FileDown className="h-5 w-5" />
            </span>
            <div>
              <h2 id="export-studio-title" className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Exportar Reporte
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Estudio de Exportación y Reportes · {getClinicName(location)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar estudio de exportación"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-white/[0.06]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Two-column body */}
        <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[340px_1fr]">
          {/* Left control panel */}
          <div className="max-h-[42vh] space-y-4 overflow-y-auto border-b border-slate-200/80 p-4 custom-scrollbar lg:max-h-none lg:border-b-0 lg:border-r dark:border-white/10">
            <div>
              <SectionLabel>Secciones a incluir</SectionLabel>
              <div className="space-y-1.5">
                {availableSections.map((section) => (
                  <label
                    key={section.id}
                    className="flex cursor-pointer items-center gap-2 text-xs text-slate-700 dark:text-slate-300"
                  >
                    <input
                      type="checkbox"
                      checked={sections.includes(section.id)}
                      onChange={() => toggleSection(section.id)}
                      className="h-3.5 w-3.5 rounded border-slate-300 accent-teal-500"
                    />
                    {section.label}
                  </label>
                ))}
              </div>
            </div>

            <div>
              <SectionLabel>Rango de fechas</SectionLabel>
              <div className="mb-2 flex flex-wrap gap-1.5">
                {PRESET_PILLS.map((pill) => (
                  <PillButton key={pill.id} active={activePreset === pill.id} onClick={() => handlePreset(pill.id)}>
                    {pill.label}
                  </PillButton>
                ))}
                <PillButton active={activePreset === 'custom'} onClick={() => setActivePreset('custom')}>
                  Personalizado
                </PillButton>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="mb-1 block text-[10px] font-medium text-slate-500 dark:text-slate-400">Desde</span>
                  <input
                    type="date"
                    value={start}
                    onChange={(event) => handleDateChange('start', event.target.value)}
                    style={{ colorScheme: resolvedTheme }}
                    className="h-8 w-full rounded-lg border border-slate-200 bg-white/80 px-2 text-xs tabular-nums text-slate-900 focus:outline-none focus:ring-1 focus:ring-teal-500/40 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-100"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-medium text-slate-500 dark:text-slate-400">Hasta</span>
                  <input
                    type="date"
                    value={end}
                    onChange={(event) => handleDateChange('end', event.target.value)}
                    style={{ colorScheme: resolvedTheme }}
                    className="h-8 w-full rounded-lg border border-slate-200 bg-white/80 px-2 text-xs tabular-nums text-slate-900 focus:outline-none focus:ring-1 focus:ring-teal-500/40 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-100"
                  />
                </label>
              </div>
            </div>

            <div>
              <SectionLabel>Formato de salida</SectionLabel>
              <div className="flex flex-wrap gap-1.5">
                {FORMATS.map((item) => (
                  <PillButton key={item} active={format === item} onClick={() => setFormat(item)}>
                    {FORMAT_LABELS[item]}
                  </PillButton>
                ))}
              </div>
            </div>

            <div className="space-y-2.5">
              <SectionLabel>Privacidad y filtros</SectionLabel>
              <ToggleRow
                id="studio-toggle-screen-filters"
                label="Usar filtros actuales de pantalla"
                checked={useScreenFilters}
                onChange={setUseScreenFilters}
              />
              <ToggleRow
                id="studio-toggle-hide-pii"
                label="Ocultar PII (Identidad / Teléfono)"
                checked={hidePii}
                onChange={setHidePii}
              />
              <ToggleRow
                id="studio-toggle-hide-margins"
                label="Ocultar márgenes clínicos"
                checked={hideMargins}
                onChange={setHideMargins}
              />
            </div>

            <div>
              <SectionLabel>Moneda</SectionLabel>
              <div className="flex flex-wrap gap-1.5">
                {CURRENCY_MODES.map((mode) => (
                  <PillButton key={mode.id} active={currencyMode === mode.id} onClick={() => setCurrencyMode(mode.id)}>
                    {mode.label}
                  </PillButton>
                ))}
              </div>
            </div>

            <div>
              <SectionLabel>Nombre de archivo</SectionLabel>
              <input
                type="text"
                value={fileName}
                onChange={(event) => {
                  fileNameTouchedRef.current = true;
                  setFileName(event.target.value);
                }}
                aria-label="Nombre de archivo"
                className="h-8 w-full rounded-lg border border-slate-200 bg-white/80 px-2.5 text-xs text-slate-900 focus:outline-none focus:ring-1 focus:ring-teal-500/40 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-100"
              />
            </div>
          </div>

          {/* Right preview panel */}
          <div className="relative flex min-h-0 flex-1 flex-col bg-slate-100/70 p-4 dark:bg-slate-950/60">
            <div className="mb-3 flex items-center justify-between gap-3">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Vista Previa del Documento
              </span>
              <div className="flex items-center gap-2">
                <span className="text-[10px] tabular-nums text-slate-500 dark:text-slate-400">
                  Pág. 1 de {Math.max(1, allSheets.length)}
                </span>
                <div
                  className="flex overflow-hidden rounded-lg border border-slate-200 dark:border-white/10"
                  role="group"
                  aria-label="Zoom de vista previa"
                >
                  {([0.75, 1] as const).map((level) => (
                    <button
                      key={level}
                      type="button"
                      onClick={() => setZoom(level)}
                      aria-pressed={zoom === level}
                      className={cn(
                        'px-2 py-1 text-[10px] font-medium transition-colors',
                        zoom === level
                          ? 'bg-teal-500/10 text-teal-600 dark:text-teal-300'
                          : 'bg-white/60 text-slate-500 dark:bg-white/[0.03] dark:text-slate-400',
                      )}
                    >
                      {level === 1 ? '100%' : '75%'}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {previewError && (
              <div
                role="alert"
                className="mb-2 flex items-center gap-2 rounded-lg border border-rose-200/80 bg-rose-50/80 px-3 py-1.5 text-[11px] text-rose-600 dark:border-rose-500/20 dark:bg-rose-500/10 dark:text-rose-300"
              >
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                {previewError} — se muestra la última vista previa válida.
              </div>
            )}

            <div className="min-h-0 flex-1 overflow-y-auto rounded-xl custom-scrollbar">
              <ExportStudioPreview
                sections={studioSections}
                rangeLabel={rangeLabel}
                generatedAt={generatedAt}
                userName={user.name || 'Usuario'}
                userEmail={user.email || 'sin correo'}
                currencyMode={currencyMode}
                zoom={zoom}
                loading={previewLoading}
                logoBase64={logoBase64 ?? undefined}
                location={location}
              />
            </div>
          </div>
        </div>

        {/* Sticky footer */}
        <div className="flex items-center justify-between gap-3 border-t border-slate-200/80 px-5 py-3 dark:border-white/10">
          <div className="min-w-0">
            <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
              Se exportarán {sections.length} {sections.length === 1 ? 'sección' : 'secciones'} · ~{totalRows}{' '}
              {totalRows === 1 ? 'fila' : 'filas'} · Formato {FORMAT_LABELS[format]}
            </p>
            {exportError && (
              <p role="alert" className="mt-0.5 flex items-center gap-1 text-[11px] text-rose-500">
                <AlertCircle className="h-3 w-3 shrink-0" />
                {exportError}
              </p>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button type="button" onClick={handlePrint} disabled={sections.length === 0} className={secondaryButtonClasses}>
              <Printer className="h-3.5 w-3.5" />
              Imprimir
            </button>
            <div className="relative" data-share-menu>
              <button
                type="button"
                onClick={handleShare}
                disabled={sections.length === 0}
                aria-haspopup="menu"
                aria-expanded={shareOpen}
                className={secondaryButtonClasses}
              >
                <Share2 className="h-3.5 w-3.5" />
                Compartir
              </button>
              {shareOpen && (
                <div
                  role="menu"
                  aria-label="Opciones para compartir"
                  className="absolute bottom-full right-0 z-10 mb-2 w-60 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-white/10 dark:bg-slate-900"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleWhatsApp}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-slate-600 transition-colors hover:bg-teal-500/10 hover:text-teal-600 dark:text-slate-300"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    WhatsApp (resumen)
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleCopy}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-slate-600 transition-colors hover:bg-teal-500/10 hover:text-teal-600 dark:text-slate-300"
                  >
                    {copied ? (
                      <Check className="h-3.5 w-3.5 text-emerald-500" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    {copied ? 'Copiado' : 'Copiar resumen'}
                  </button>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={handleDownload}
              disabled={sections.length === 0 || exporting}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-teal-600 px-3.5 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-teal-500 disabled:opacity-50"
            >
              {exporting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              {exporting ? 'Exportando...' : `Descargar ${FORMAT_LABELS[format]}`}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}