import type { ReportExportChart } from '../utils/exportReportToExcel.ts';
import type { ReportExportContext } from './reportExports.ts';
import { USD_TO_HNL_FALLBACK_RATE } from './exportStudio.ts';
import type { ExportCurrencyMode, ExportSectionId } from './exportStudio.ts';
import { getClinicLogo, type ClinicLocationDisplay } from '@/lib/clinicDisplay';

// ---------------------------------------------------------------------------
// Client-side report charts. Spec builders are pure and unit-testable under
// `node --test`; the canvas renderer only runs in the browser and returns
// high-DPI PNG data URLs that are shared by preview, print and Excel.
// ---------------------------------------------------------------------------

export const CHART_WIDTH = 720;
export const CHART_HEIGHT = 260;
const HIGH_DPI_SCALE = 2;

export const CHART_COLORS = {
  teal: '#0d9488',
  blue: '#3b82f6',
  amber: '#f59e0b',
  rose: '#f43f5e',
  ink: '#1e293b',
  grid: '#e2e8f0',
  muted: '#64748b',
  white: '#ffffff',
} as const;

const DONUT_COLORS = [CHART_COLORS.teal, CHART_COLORS.blue, CHART_COLORS.amber, CHART_COLORS.rose];

export type ExportChartKind = 'line' | 'groupedBar' | 'horizontalBar' | 'donut';
export type ExportChartValueFormat = 'currency' | 'usd' | 'number';

export interface ExportChartSeries {
  label: string;
  color: string;
  values: number[];
}

export interface ExportChartSpec {
  id: string;
  title: string;
  kind: ExportChartKind;
  labels: string[];
  series: ExportChartSeries[];
  valueFormat: ExportChartValueFormat;
  width: number;
  height: number;
}

export interface ExportChartOptions {
  currencyMode?: ExportCurrencyMode;
  usdToHnlRate?: number;
}

function roundValue(value: number): number {
  return Math.round((Number(value) || 0) * 100) / 100;
}

function displayValue(value: number | null | undefined, mode: ExportCurrencyMode, rate: number): number {
  const amount = Number(value) || 0;
  return mode === 'usd' ? roundValue(amount / rate) : roundValue(amount);
}

function currencyUnit(mode: ExportCurrencyMode): string {
  return mode === 'usd' ? '(USD)' : '(L.)';
}

function chartValueFormat(mode: ExportCurrencyMode): ExportChartValueFormat {
  return mode === 'usd' ? 'usd' : 'currency';
}

function shortDateLabel(value?: string | null): string {
  const raw = String(value || '').slice(0, 10);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  return match ? `${match[3]}/${match[2]}` : raw;
}

function monthKey(value?: string | null): string {
  const raw = String(value || '').trim();
  if (!raw) return '';
  const iso = /^(\d{4})-(\d{2})/.exec(raw);
  if (iso) return `${iso[1]}-${iso[2]}`;
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toISOString().slice(0, 7);
}

function monthLabel(key: string): string {
  const [year, month] = key.split('-');
  return month && year ? `${month}/${year}` : key;
}

function buildOverviewCharts(
  ctx: ReportExportContext,
  mode: ExportCurrencyMode,
  rate: number,
): ExportChartSpec[] {
  const points = ctx.overviewSummary?.series || [];
  if (points.length === 0) return [];
  const unit = currencyUnit(mode);
  return [
    {
      id: 'overview-serie-diaria',
      title: 'Serie Diaria',
      kind: 'line',
      labels: points.map((point) => shortDateLabel(point.date)),
      series: [
        {
          label: `Ingresos ${unit}`,
          color: CHART_COLORS.teal,
          values: points.map((point) => displayValue(point.ingresos, mode, rate)),
        },
        {
          label: `Facturado ${unit}`,
          color: CHART_COLORS.blue,
          values: points.map((point) => displayValue(point.facturado, mode, rate)),
        },
      ],
      valueFormat: chartValueFormat(mode),
      width: CHART_WIDTH,
      height: CHART_HEIGHT,
    },
  ];
}

function buildDoctorCharts(
  ctx: ReportExportContext,
  mode: ExportCurrencyMode,
  rate: number,
): ExportChartSpec[] {
  const doctors = (ctx.doctorPerformance || []).slice(0, 8);
  if (doctors.length === 0) return [];
  return [
    {
      id: 'doctors-honorarios',
      title: 'Doctores / Honorarios',
      kind: 'groupedBar',
      labels: doctors.map((doctor) => doctor.name || 'Sin Doctor Asignado'),
      series: [
        {
          label: 'Facturado',
          color: CHART_COLORS.teal,
          values: doctors.map((doctor) => displayValue(doctor.facturado, mode, rate)),
        },
        {
          label: 'Cobrado',
          color: CHART_COLORS.blue,
          values: doctors.map((doctor) => displayValue(doctor.cobrado, mode, rate)),
        },
        {
          label: 'Honorarios',
          color: CHART_COLORS.amber,
          values: doctors.map((doctor) => displayValue(doctor.honorariosTotalHnl, mode, rate)),
        },
      ],
      valueFormat: chartValueFormat(mode),
      width: CHART_WIDTH,
      height: CHART_HEIGHT,
    },
  ];
}

function buildPatientCharts(ctx: ReportExportContext): ExportChartSpec[] {
  const rows = ctx.patientAnalytics || [];
  if (rows.length === 0) return [];
  const charts: ExportChartSpec[] = [];

  const newCount = rows.filter((patient) => patient.totalTreatments === 1).length;
  const recurrentCount = rows.filter((patient) => (patient.totalTreatments ?? 0) > 1).length;
  if (newCount + recurrentCount > 0) {
    charts.push({
      id: 'patients-nuevos-recurrentes',
      title: 'Pacientes Nuevos vs Recurrentes',
      kind: 'donut',
      labels: ['Nuevos', 'Recurrentes'],
      series: [
        {
          label: 'Pacientes',
          color: CHART_COLORS.teal,
          values: [newCount, recurrentCount],
        },
      ],
      valueFormat: 'number',
      width: CHART_WIDTH,
      height: CHART_HEIGHT,
    });
  }

  const genderCounts: Array<{ label: string; value: number }> = [
    { label: 'Femenino', value: 0 },
    { label: 'Masculino', value: 0 },
    { label: 'Otro', value: 0 },
    { label: 'No especificado', value: 0 },
  ];
  for (const patient of rows) {
    const sex = String(patient.sexo || '').toLowerCase();
    if (sex.includes('fem')) genderCounts[0].value++;
    else if (sex.includes('masc')) genderCounts[1].value++;
    else if (sex.includes('otro')) genderCounts[2].value++;
    else genderCounts[3].value++;
  }
  const activeGenders = genderCounts.filter((entry) => entry.value > 0);
  if (activeGenders.length > 0) {
    charts.push({
      id: 'patients-genero',
      title: 'Pacientes por Género',
      kind: 'donut',
      labels: activeGenders.map((entry) => entry.label),
      series: [
        {
          label: 'Pacientes',
          color: CHART_COLORS.teal,
          values: activeGenders.map((entry) => entry.value),
        },
      ],
      valueFormat: 'number',
      width: CHART_WIDTH,
      height: CHART_HEIGHT,
    });
  }

  const ageBuckets = [
    { label: '<18', test: (age: number) => age < 18 },
    { label: '18-29', test: (age: number) => age >= 18 && age <= 29 },
    { label: '30-44', test: (age: number) => age >= 30 && age <= 44 },
    { label: '45-59', test: (age: number) => age >= 45 && age <= 59 },
    { label: '60+', test: (age: number) => age >= 60 },
  ];
  const ageValues = ageBuckets.map(() => 0);
  let unknownAge = 0;
  for (const patient of rows) {
    const rawAge = patient.edad;
    const age = rawAge === null || rawAge === undefined ? NaN : Number(rawAge);
    if (!Number.isFinite(age) || age < 0) {
      unknownAge++;
      continue;
    }
    const bucket = ageBuckets.findIndex((entry) => entry.test(age));
    if (bucket >= 0) ageValues[bucket]++;
    else unknownAge++;
  }
  const ageLabels = ageBuckets.map((entry) => entry.label);
  if (unknownAge > 0) {
    ageLabels.push('N/D');
    ageValues.push(unknownAge);
  }
  if (ageValues.some((value) => value > 0)) {
    charts.push({
      id: 'patients-edad',
      title: 'Pacientes por Categoría de Edad',
      kind: 'groupedBar',
      labels: ageLabels,
      series: [
        {
          label: 'Pacientes',
          color: CHART_COLORS.amber,
          values: ageValues,
        },
      ],
      valueFormat: 'number',
      width: CHART_WIDTH,
      height: CHART_HEIGHT,
    });
  }

  return charts;
}

function buildTreatmentCharts(
  ctx: ReportExportContext,
  mode: ExportCurrencyMode,
  rate: number,
): ExportChartSpec[] {
  const types = ctx.treatmentTypes || [];
  if (types.length === 0) return [];
  const byRevenue = [...types]
    .sort((a, b) => (Number(b.revenue) || 0) - (Number(a.revenue) || 0))
    .slice(0, 6);
  const byCount = [...types]
    .sort((a, b) => (Number(b.count) || 0) - (Number(a.count) || 0))
    .slice(0, 6);
  const unit = currencyUnit(mode);
  return [
    {
      id: 'treatments-revenue',
      title: `Top Tratamientos por Ingresos ${unit}`,
      kind: 'horizontalBar',
      labels: byRevenue.map((type) => type.name || 'Sin nombre'),
      series: [
        {
          label: `Ingresos ${unit}`,
          color: CHART_COLORS.teal,
          values: byRevenue.map((type) => displayValue(type.revenue, mode, rate)),
        },
      ],
      valueFormat: chartValueFormat(mode),
      width: CHART_WIDTH,
      height: CHART_HEIGHT,
    },
    {
      id: 'treatments-count',
      title: 'Top Tratamientos por Cantidad',
      kind: 'horizontalBar',
      labels: byCount.map((type) => type.name || 'Sin nombre'),
      series: [
        {
          label: 'Cantidad',
          color: CHART_COLORS.blue,
          values: byCount.map((type) => Number(type.count) || 0),
        },
      ],
      valueFormat: 'number',
      width: CHART_WIDTH,
      height: CHART_HEIGHT,
    },
  ];
}

function buildFinancialCharts(
  ctx: ReportExportContext,
  mode: ExportCurrencyMode,
  rate: number,
): ExportChartSpec[] {
  const cash = (ctx.financialTransactions || []).filter((transaction) => !transaction.esSaldoPositivo);
  if (cash.length === 0) return [];
  const buckets = new Map<string, number>();
  for (const transaction of cash) {
    const key = monthKey(transaction.fecha);
    if (!key) continue;
    buckets.set(key, (buckets.get(key) || 0) + (Number(transaction.totalPagado) || 0));
  }
  const periods = [...buckets.entries()].sort(([a], [b]) => a.localeCompare(b)).slice(-12);
  if (periods.length === 0) return [];
  const unit = currencyUnit(mode);
  return [
    {
      id: 'financial-periodos',
      title: 'Ingresos en Efectivo por Período',
      kind: 'groupedBar',
      labels: periods.map(([key]) => monthLabel(key)),
      series: [
        {
          label: `Ingresos ${unit}`,
          color: CHART_COLORS.teal,
          values: periods.map(([, value]) => displayValue(value, mode, rate)),
        },
      ],
      valueFormat: chartValueFormat(mode),
      width: CHART_WIDTH,
      height: CHART_HEIGHT,
    },
  ];
}

export function buildExportChartSpecs(
  section: ExportSectionId,
  ctx: ReportExportContext,
  options: ExportChartOptions = {},
): ExportChartSpec[] {
  const context = ctx || {};
  const mode = options.currencyMode || 'hnl';
  const rate =
    options.usdToHnlRate && options.usdToHnlRate > 0
      ? options.usdToHnlRate
      : USD_TO_HNL_FALLBACK_RATE;

  switch (section) {
    case 'overview':
      return buildOverviewCharts(context, mode, rate);
    case 'doctors':
      return buildDoctorCharts(context, mode, rate);
    case 'patients':
      return buildPatientCharts(context);
    case 'treatments':
      return buildTreatmentCharts(context, mode, rate);
    case 'financial':
      return buildFinancialCharts(context, mode, rate);
    default:
      return [];
  }
}

// ---------------------------------------------------------------------------
// Canvas renderer
// ---------------------------------------------------------------------------

interface PlotRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

function formatChartValue(
  value: number,
  format: ExportChartValueFormat,
  compact = false,
): string {
  const amount = Number(value) || 0;
  if (compact) {
    const abs = Math.abs(amount);
    let text: string;
    if (abs >= 1_000_000) text = `${(amount / 1_000_000).toFixed(1)}M`;
    else if (abs >= 1_000) text = `${(amount / 1_000).toFixed(1)}k`;
    else text = new Intl.NumberFormat('es-HN', { maximumFractionDigits: 1 }).format(amount);
    if (format === 'currency') return `L ${text}`;
    if (format === 'usd') return `$ ${text}`;
    return text;
  }
  if (format === 'currency') {
    return `L ${new Intl.NumberFormat('es-HN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount)}`;
  }
  if (format === 'usd') {
    return `$ ${new Intl.NumberFormat('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount)}`;
  }
  return new Intl.NumberFormat('es-HN', { maximumFractionDigits: 0 }).format(amount);
}

function niceMax(value: number): number {
  const max = Math.max(0, Number(value) || 0);
  if (max <= 0) return 1;
  const exponent = Math.floor(Math.log10(max));
  const magnitude = Math.pow(10, exponent);
  const fraction = max / magnitude;
  const niceFraction = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10;
  return niceFraction * magnitude;
}

function maxSeriesValue(spec: ExportChartSpec): number {
  let max = 0;
  for (const series of spec.series) {
    for (const value of series.values) {
      const amount = Number(value) || 0;
      if (amount > max) max = amount;
    }
  }
  return max;
}

function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (maxWidth <= 0) return '';
  if (ctx.measureText(text).width <= maxWidth) return text;
  let result = text;
  while (result.length > 1 && ctx.measureText(`${result}…`).width > maxWidth) {
    result = result.slice(0, -1);
  }
  return `${result}…`;
}

function drawChartTitle(ctx: CanvasRenderingContext2D, spec: ExportChartSpec): void {
  ctx.fillStyle = CHART_COLORS.ink;
  ctx.font = '700 14px Calibri, "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(spec.title, 20, 22);
}

function drawLegend(ctx: CanvasRenderingContext2D, spec: ExportChartSpec): void {
  let x = 20;
  const y = 46;
  ctx.font = '11px Calibri, "Segoe UI", Arial, sans-serif';
  for (const series of spec.series) {
    const labelWidth = ctx.measureText(series.label).width;
    if (x + 14 + labelWidth > spec.width - 16) break;
    ctx.fillStyle = series.color;
    ctx.fillRect(x, y - 5, 10, 10);
    ctx.fillStyle = CHART_COLORS.muted;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(series.label, x + 15, y);
    x += 15 + labelWidth + 18;
  }
}

function drawGrid(
  ctx: CanvasRenderingContext2D,
  plot: PlotRect,
  max: number,
  format: ExportChartValueFormat,
): void {
  const ticks = 4;
  ctx.font = '10px Calibri, "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (let index = 0; index <= ticks; index++) {
    const value = (max * index) / ticks;
    const y = plot.y + plot.height - (plot.height * index) / ticks;
    ctx.strokeStyle = CHART_COLORS.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(plot.x, y);
    ctx.lineTo(plot.x + plot.width, y);
    ctx.stroke();
    ctx.fillStyle = CHART_COLORS.muted;
    ctx.fillText(formatChartValue(value, format, true), plot.x - 8, y);
  }
}

function drawLineChart(ctx: CanvasRenderingContext2D, spec: ExportChartSpec): void {
  if (spec.labels.length === 0) return;
  const plot: PlotRect = {
    x: 62,
    y: 66,
    width: spec.width - 62 - 18,
    height: spec.height - 66 - 34,
  };
  const max = niceMax(maxSeriesValue(spec));
  drawGrid(ctx, plot, max, spec.valueFormat);

  const count = spec.labels.length;
  for (const series of spec.series) {
    ctx.strokeStyle = series.color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let index = 0; index < count; index++) {
      const value = Math.max(0, Number(series.values[index]) || 0);
      const x = count === 1 ? plot.x + plot.width / 2 : plot.x + (index / (count - 1)) * plot.width;
      const y = plot.y + plot.height - (value / max) * plot.height;
      if (index === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    for (let index = 0; index < count; index++) {
      const value = Math.max(0, Number(series.values[index]) || 0);
      const x = count === 1 ? plot.x + plot.width / 2 : plot.x + (index / (count - 1)) * plot.width;
      const y = plot.y + plot.height - (value / max) * plot.height;
      ctx.beginPath();
      ctx.fillStyle = CHART_COLORS.white;
      ctx.strokeStyle = series.color;
      ctx.lineWidth = 1.5;
      ctx.arc(x, y, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  ctx.font = '10px Calibri, "Segoe UI", Arial, sans-serif';
  ctx.fillStyle = CHART_COLORS.muted;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  const step = Math.max(1, Math.ceil(count / Math.max(1, Math.floor(plot.width / 64))));
  for (let index = 0; index < count; index += step) {
    const x = count === 1 ? plot.x + plot.width / 2 : plot.x + (index / (count - 1)) * plot.width;
    ctx.fillText(fitText(ctx, spec.labels[index], 58), x, plot.y + plot.height + 8);
  }
}

function drawGroupedBarChart(ctx: CanvasRenderingContext2D, spec: ExportChartSpec): void {
  if (spec.labels.length === 0 || spec.series.length === 0) return;
  const plot: PlotRect = {
    x: 62,
    y: 68,
    width: spec.width - 62 - 18,
    height: spec.height - 68 - 38,
  };
  const max = niceMax(maxSeriesValue(spec));
  drawGrid(ctx, plot, max, spec.valueFormat);

  const count = spec.labels.length;
  const groupWidth = plot.width / count;
  const groupInner = groupWidth * 0.72;
  const singleSeries = spec.series.length === 1;
  const barWidth = Math.max(4, (singleSeries ? groupInner * 0.55 : groupInner) / spec.series.length);
  const offset = (groupWidth - (singleSeries ? groupInner * 0.55 : groupInner)) / 2;

  for (let index = 0; index < count; index++) {
    const centerX = plot.x + index * groupWidth + groupWidth / 2;
    ctx.font = '10px Calibri, "Segoe UI", Arial, sans-serif';
    ctx.fillStyle = CHART_COLORS.muted;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(fitText(ctx, spec.labels[index], Math.max(36, groupWidth - 6)), centerX, plot.y + plot.height + 8);

    for (let seriesIndex = 0; seriesIndex < spec.series.length; seriesIndex++) {
      const series = spec.series[seriesIndex];
      const value = Math.max(0, Number(series.values[index]) || 0);
      const height = (value / max) * plot.height;
      const x = plot.x + index * groupWidth + offset + seriesIndex * barWidth;
      const y = plot.y + plot.height - height;
      ctx.fillStyle = series.color;
      ctx.fillRect(x, y, Math.max(2, barWidth - 2), height);
      if (singleSeries && value > 0) {
        ctx.fillStyle = CHART_COLORS.muted;
        ctx.font = '9px Calibri, "Segoe UI", Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText(formatChartValue(value, spec.valueFormat, true), x + Math.max(2, barWidth - 2) / 2, y - 3);
      }
    }
  }
}

function drawHorizontalBarChart(ctx: CanvasRenderingContext2D, spec: ExportChartSpec): void {
  if (spec.labels.length === 0 || spec.series.length === 0) return;
  const plot: PlotRect = {
    x: 148,
    y: 68,
    width: spec.width - 148 - 64,
    height: spec.height - 68 - 28,
  };
  const series = spec.series[0];
  const values = series.values;
  const max = niceMax(Math.max(0, ...values.map((value) => Number(value) || 0)));
  const ticks = 4;

  ctx.font = '10px Calibri, "Segoe UI", Arial, sans-serif';
  for (let index = 0; index <= ticks; index++) {
    const x = plot.x + (plot.width * index) / ticks;
    ctx.strokeStyle = CHART_COLORS.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, plot.y);
    ctx.lineTo(x, plot.y + plot.height);
    ctx.stroke();
    ctx.fillStyle = CHART_COLORS.muted;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(formatChartValue((max * index) / ticks, spec.valueFormat, true), x, plot.y + plot.height + 8);
  }

  const rowHeight = plot.height / spec.labels.length;
  const barHeight = Math.min(22, Math.max(8, rowHeight * 0.58));
  for (let index = 0; index < spec.labels.length; index++) {
    const centerY = plot.y + index * rowHeight + rowHeight / 2;
    ctx.font = '11px Calibri, "Segoe UI", Arial, sans-serif';
    ctx.fillStyle = CHART_COLORS.ink;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(fitText(ctx, spec.labels[index], plot.x - 18), plot.x - 10, centerY);

    const value = Math.max(0, Number(values[index]) || 0);
    const width = (value / max) * plot.width;
    ctx.fillStyle = series.color;
    ctx.fillRect(plot.x, centerY - barHeight / 2, width, barHeight);
    ctx.font = '10px Calibri, "Segoe UI", Arial, sans-serif';
    ctx.fillStyle = CHART_COLORS.muted;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(formatChartValue(value, spec.valueFormat, true), plot.x + width + 6, centerY);
  }
}

function drawDonutChart(ctx: CanvasRenderingContext2D, spec: ExportChartSpec): void {
  const series = spec.series[0];
  const values = series?.values || [];
  const total = values.reduce((sum, value) => sum + Math.max(0, Number(value) || 0), 0);
  const centerX = spec.width * 0.27;
  const centerY = spec.height * 0.57;
  const radius = Math.min(spec.height * 0.28, spec.width * 0.16);
  const ringWidth = radius * 0.55;

  ctx.lineWidth = ringWidth;
  ctx.strokeStyle = CHART_COLORS.grid;
  ctx.beginPath();
  ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
  ctx.stroke();

  if (total > 0) {
    let startAngle = -Math.PI / 2;
    for (let index = 0; index < values.length; index++) {
      const value = Math.max(0, Number(values[index]) || 0);
      if (value <= 0) continue;
      const angle = (value / total) * Math.PI * 2;
      ctx.beginPath();
      ctx.strokeStyle = DONUT_COLORS[index % DONUT_COLORS.length];
      ctx.arc(centerX, centerY, radius, startAngle, startAngle + angle);
      ctx.stroke();
      startAngle += angle;
    }
  }

  ctx.fillStyle = CHART_COLORS.ink;
  ctx.font = '700 20px Calibri, "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(new Intl.NumberFormat('es-HN').format(total), centerX, centerY - 4);
  ctx.fillStyle = CHART_COLORS.muted;
  ctx.font = '10px Calibri, "Segoe UI", Arial, sans-serif';
  ctx.fillText('Total', centerX, centerY + 16);

  const legendX = spec.width * 0.52;
  let legendY = 76;
  ctx.font = '11px Calibri, "Segoe UI", Arial, sans-serif';
  for (let index = 0; index < spec.labels.length; index++) {
    const value = Math.max(0, Number(values[index]) || 0);
    const percentage = total > 0 ? Math.round((value / total) * 1000) / 10 : 0;
    ctx.fillStyle = DONUT_COLORS[index % DONUT_COLORS.length];
    ctx.fillRect(legendX, legendY - 5, 10, 10);
    ctx.fillStyle = CHART_COLORS.ink;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(fitText(ctx, spec.labels[index], spec.width - legendX - 130), legendX + 16, legendY);
    ctx.fillStyle = CHART_COLORS.muted;
    ctx.textAlign = 'right';
    ctx.fillText(`${formatChartValue(value, 'number')} (${percentage}%)`, spec.width - 20, legendY);
    legendY += 22;
    if (legendY > spec.height - 20) break;
  }
}

export function renderExportChartSpec(spec: ExportChartSpec): ReportExportChart | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = spec.width * HIGH_DPI_SCALE;
  canvas.height = spec.height * HIGH_DPI_SCALE;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.scale(HIGH_DPI_SCALE, HIGH_DPI_SCALE);
  ctx.fillStyle = CHART_COLORS.white;
  ctx.fillRect(0, 0, spec.width, spec.height);
  drawChartTitle(ctx, spec);
  if (spec.kind === 'donut') {
    drawDonutChart(ctx, spec);
  } else {
    drawLegend(ctx, spec);
    if (spec.kind === 'line') drawLineChart(ctx, spec);
    else if (spec.kind === 'horizontalBar') drawHorizontalBarChart(ctx, spec);
    else drawGroupedBarChart(ctx, spec);
  }
  return {
    title: spec.title,
    base64Png: canvas.toDataURL('image/png'),
    width: spec.width,
    height: spec.height,
  };
}

/** Renders every chart for a report section; returns [] outside the browser. */
export function renderExportCharts(
  section: ExportSectionId,
  ctx: ReportExportContext,
  options: ExportChartOptions = {},
): ReportExportChart[] {
  if (typeof document === 'undefined') return [];
  const charts: ReportExportChart[] = [];
  for (const spec of buildExportChartSpecs(section, ctx, options)) {
    try {
      const chart = renderExportChartSpec(spec);
      if (chart) charts.push(chart);
    } catch {
      // A chart should never block the rest of the report export.
    }
  }
  return charts;
}

// ---------------------------------------------------------------------------
// Clinic logo (SVG/PNG → PNG data URL, cached per URL)
// ---------------------------------------------------------------------------

const logoPngCache = new Map<string, Promise<string | null>>();

export function loadClinicLogoPng(location?: ClinicLocationDisplay | null): Promise<string | null> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return Promise.resolve(null);
  }
  const logoUrl = getClinicLogo(location, 'light');
  if (!logoUrl) return Promise.resolve(null);
  const existing = logoPngCache.get(logoUrl);
  if (existing) return existing;

  const promise = (async () => {
    try {
      const response = await fetch(logoUrl, { cache: 'no-store' });
      if (!response.ok) return null;
      const blob = await response.blob();
      const blobUrl = URL.createObjectURL(blob);
      try {
        const image = new Image();
        image.decoding = 'async';
        await new Promise<void>((resolve, reject) => {
          image.onload = () => resolve();
          image.onerror = () => reject(new Error('No se pudo cargar el logo'));
          image.src = blobUrl;
        });
        const size = 128;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return null;
        ctx.drawImage(image, 0, 0, size, size);
        return canvas.toDataURL('image/png');
      } finally {
        URL.revokeObjectURL(blobUrl);
      }
    } catch {
      return null;
    }
  })();
  logoPngCache.set(logoUrl, promise);
  return promise;
}
