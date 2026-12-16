'use client';

import { useMemo, useState } from 'react';
import { Users } from 'lucide-react';
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

export type DashboardChartPoint = {
  date: string;
  label: string;
  ingresos: number;
  citasProgramadas: number;
  tratamientosCompletados: number;
  pacientesAtendidos: number;
};

export type AdminProductionChartPoint = {
  date: string;
  label: string;
  cobrado: number;
  facturado: number;
  citasProgramadas: number;
};

type ChartType = 'area' | 'bar' | 'stacked' | 'line' | 'mixed';
type RangeKey = 'current_month' | '30d' | '6m' | '1y';
type SeriesKey = 'ingresos' | 'citasProgramadas' | 'tratamientosCompletados' | 'pacientesAtendidos';
type AdminSeriesKey = 'cobrado' | 'facturado' | 'citasProgramadas';
type ChartMode = 'clinical' | 'admin-production';

interface CashFlowChartProps {
  data: DashboardChartPoint[];
  loading?: boolean;
  chartType?: ChartType;
  onChartTypeChange?: (type: ChartType) => void;
  selectedTimeframe?: RangeKey;
  onTimeframeChange?: (timeframe: RangeKey) => void;
  mode?: ChartMode;
  hideTimeframeSelect?: boolean;
  adminData?: AdminProductionChartPoint[];
  onDoctorBreakdownToggle?: (enabled: boolean) => void;
  showDoctorBreakdown?: boolean;
  doctorBreakdownData?: Record<string, AdminProductionChartPoint[]>;
}

const COLORS = {
  ingresos: '#14b8a6',
  citas: '#a855f7',
  tratamientos: '#f59e0b',
  pacientes: '#38bdf8',
  cobrado: '#14b8a6',
  facturado: '#f59e0b',
};

const ADMIN_COLORS = {
  cobrado: '#14b8a6',
  facturado: '#f59e0b',
  citas: '#a855f7',
};

// Clinical mode series (original)
const SERIES: Array<{
  key: SeriesKey;
  label: string;
  color: string;
  axis: 'money' | 'count';
  dotClass: string;
  gradientId: string;
}> = [
  { key: 'ingresos', label: 'Ingresos', color: COLORS.ingresos, axis: 'money', dotClass: 'bg-teal-500', gradientId: 'gradient-ingresos' },
  { key: 'citasProgramadas', label: 'Citas programadas', color: COLORS.citas, axis: 'count', dotClass: 'bg-purple-500', gradientId: 'gradient-citas' },
  { key: 'tratamientosCompletados', label: 'Tratamientos completados', color: COLORS.tratamientos, axis: 'count', dotClass: 'bg-amber-500', gradientId: 'gradient-tratamientos' },
  { key: 'pacientesAtendidos', label: 'Pacientes atendidos', color: COLORS.pacientes, axis: 'count', dotClass: 'bg-sky-400', gradientId: 'gradient-pacientes' },
];

// Admin production mode series
const ADMIN_SERIES: Array<{
  key: AdminSeriesKey;
  label: string;
  color: string;
  axis: 'money' | 'count';
  dotClass: string;
  gradientId: string;
}> = [
  { key: 'cobrado', label: 'Cobrado', color: ADMIN_COLORS.cobrado, axis: 'money', dotClass: 'bg-teal-500', gradientId: 'gradient-cobrado' },
  { key: 'facturado', label: 'Facturado', color: ADMIN_COLORS.facturado, axis: 'money', dotClass: 'bg-amber-500', gradientId: 'gradient-facturado' },
  { key: 'citasProgramadas', label: 'Citas programadas', color: ADMIN_COLORS.citas, axis: 'count', dotClass: 'bg-purple-500', gradientId: 'gradient-citas-admin' },
];

const RANGE_LABELS: Record<RangeKey, string> = {
  current_month: 'Mes actual',
  '30d': '30D',
  '6m': '6M',
  '1y': '1A',
};

const CHART_TYPE_LABELS: Record<ChartType, string> = {
  area: 'Área',
  bar: 'Barras',
  stacked: 'Apiladas',
  line: 'Líneas',
  mixed: 'Mixto',
};

const formatHnl = (value: number) =>
  new Intl.NumberFormat('es-HN', { style: 'currency', currency: 'HNL', maximumFractionDigits: 0 }).format(value || 0);

const formatCount = (value: number, unit: string) => `${Math.round(value || 0)} ${unit}`;

export function CashFlowChart({
  data,
  loading = false,
  chartType = 'area',
  onChartTypeChange,
  selectedTimeframe = 'current_month',
  onTimeframeChange,
  mode = 'clinical',
  hideTimeframeSelect = false,
  adminData = [],
  onDoctorBreakdownToggle,
  showDoctorBreakdown = false,
  doctorBreakdownData = {},
}: CashFlowChartProps) {
  const isAdminMode = mode === 'admin-production';
  const currentData = isAdminMode ? adminData : data;
  const currentSeries = isAdminMode ? ADMIN_SERIES : SERIES;
  
  const [activeSeries, setActiveSeries] = useState<Record<string, boolean>>(
    currentSeries.reduce((acc, s) => ({ ...acc, [s.key]: true }), {})
  );
  const [showDoctorBreakdownLocal, setShowDoctorBreakdownLocal] = useState(showDoctorBreakdown);

  const toggleSeries = (key: string) => {
    setActiveSeries((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleDoctorBreakdownToggle = (enabled: boolean) => {
    setShowDoctorBreakdownLocal(enabled);
    onDoctorBreakdownToggle?.(enabled);
  };

  const moneyMax = useMemo(() => {
    if (isAdminMode) {
      const maxCobrado = Math.max(1, ...currentData.map((d) => d.cobrado || 0));
      const maxFacturado = Math.max(1, ...currentData.map((d) => d.facturado || 0));
      return Math.max(maxCobrado, maxFacturado);
    }
    return Math.max(1, ...currentData.map((d) => d.ingresos || 0));
  }, [currentData, isAdminMode]);

  const countMax = useMemo(
    () =>
      Math.max(
        1,
        ...currentData.map((d) => {
          if (isAdminMode) return d.citasProgramadas || 0;
          return Math.max(d.citasProgramadas || 0, d.tratamientosCompletados || 0, d.pacientesAtendidos || 0);
        })
      ),
    [currentData, isAdminMode]
  );

  const xTickInterval = selectedTimeframe === 'current_month' ? 2 : selectedTimeframe === '30d' ? 2 : selectedTimeframe === '6m' ? 6 : 14;

  // Bar configuration for thicker, clearer bars
  const barProps = {
    minPointSize: 2,
    barSize: 4,
    barGap: 1,
    barCategoryGap: '18%',
    radius: [4, 4, 0, 0] as [number, number, number, number],
  };

  const title = isAdminMode ? 'Ingresos y Producción' : 'Flujo de Caja y Citas';
  const subtitle = isAdminMode
    ? 'Cobrado vs Facturado, citas programadas. Toggle "Por Doctor" para desglose.'
    : 'Ingresos, citas y actividad clínica diaria.';

  return (
    <div className="w-full h-full">
      <div className="flex flex-col gap-3 mb-4 p-4 bg-slate-50 dark:bg-slate-900/30 rounded-xl border border-slate-200 dark:border-white/10">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">{title}</h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-full border border-slate-200/80 bg-white/70 p-0.5 backdrop-blur-md dark:border-white/10 dark:bg-white/[0.04]">
              {(['area', 'bar', 'stacked', 'line', 'mixed'] as ChartType[]).map((type) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => onChartTypeChange?.(type)}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-full transition-colors ${
                    chartType === type
                      ? 'bg-teal-500/15 text-teal-700 dark:text-teal-300'
                      : 'text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  {CHART_TYPE_LABELS[type]}
                </button>
              ))}
            </div>
            {!hideTimeframeSelect && (
              <select
                value={selectedTimeframe}
                onChange={(e) => onTimeframeChange?.(e.target.value as RangeKey)}
                className="cursor-pointer rounded-full border border-slate-200 bg-white/70 px-3 py-1.5 text-xs font-medium text-slate-700 backdrop-blur-md focus:outline-none focus:ring-1 focus:ring-teal-500/40 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-300"
                aria-label="Filtrar por período"
              >
                {(Object.keys(RANGE_LABELS) as RangeKey[]).map((key) => (
                  <option key={key} value={key}>{RANGE_LABELS[key]}</option>
                ))}
              </select>
            )}
            {isAdminMode && (
              <button
                type="button"
                onClick={() => handleDoctorBreakdownToggle(!showDoctorBreakdownLocal)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium backdrop-blur-md transition-[background,border,opacity] duration-150 ${
                  showDoctorBreakdownLocal
                    ? 'border-teal-500/40 bg-teal-500/10 text-teal-700 dark:border-teal-500/30 dark:bg-teal-500/10 dark:text-teal-300'
                    : 'border-slate-200 bg-slate-100/60 text-slate-500 opacity-60 dark:border-white/[0.06] dark:bg-white/[0.03] dark:text-slate-400'
                }`}
                aria-pressed={showDoctorBreakdownLocal}
              >
                <Users size={12} />
                <span>Por Doctor</span>
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Series del gráfico">
          {currentSeries.map(({ key, label, dotClass }) => {
            const active = activeSeries[key];
            return (
              <button
                key={key}
                type="button"
                onClick={() => toggleSeries(key)}
                aria-pressed={active}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium backdrop-blur-md transition-[background,border,opacity] duration-150 ${
                  active
                    ? 'border-slate-300/70 bg-white/80 text-slate-700 dark:border-white/10 dark:bg-white/[0.06] dark:text-slate-200'
                    : 'border-slate-200 bg-slate-100/60 text-slate-400 opacity-60 dark:border-white/[0.06] dark:bg-white/[0.03] dark:text-slate-500'
                }`}
              >
                <span className={`h-2 w-2 rounded-full ${active ? dotClass : 'bg-slate-300 dark:bg-slate-600'}`} />
                {label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="h-[calc(100%-132px)] min-h-[260px]">
        {loading ? (
          <div className="h-full w-full animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800/40" />
        ) : currentData.length === 0 ? (
          <div className="flex items-center justify-center h-full text-slate-500 dark:text-slate-400">
            <p className="text-sm">No hay datos disponibles para el período seleccionado</p>
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              data={currentData as any}
              margin={{ top: 8, right: 12, left: 8, bottom: 0 }}
              barGap={barProps.barGap}
              barCategoryGap={barProps.barCategoryGap}
            >
              <defs>
                {currentSeries.map(({ color, gradientId }) => (
                  <linearGradient key={gradientId} id={gradientId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={color} stopOpacity={0.28} />
                    <stop offset="100%" stopColor={color} stopOpacity={0} />
                  </linearGradient>
                ))}
              </defs>
              <CartesianGrid
                vertical={true}
                horizontal={true}
                strokeDasharray="3 3"
                stroke="rgba(255,255,255,0.06)"
                strokeOpacity={1}
              />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'currentColor', opacity: 0.6 }} axisLine={false} tickLine={false} dy={8} interval={xTickInterval} minTickGap={18} />
              <YAxis yAxisId="money" orientation="left" tick={{ fontSize: 11, fill: 'currentColor', opacity: 0.6 }} axisLine={false} tickLine={false} tickFormatter={(v) => (v >= 1000 ? `${(v / 1000).toFixed(0)}k` : `${v}`)} domain={[0, moneyMax * 1.15]} />
              <YAxis yAxisId="count" orientation="right" tick={{ fontSize: 11, fill: 'currentColor', opacity: 0.6 }} axisLine={false} tickLine={false} allowDecimals={false} domain={[0, Math.max(4, countMax + 1)]} />
              <Tooltip
                contentStyle={{ backgroundColor: 'rgba(15, 23, 42, 0.95)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '12px', boxShadow: '0 8px 32px rgba(0,0,0,0.3)', backdropFilter: 'blur(8px)' }}
                labelStyle={{ color: '#f8fafc', fontSize: 12, fontWeight: 600 }}
                itemStyle={{ fontSize: 11 }}
                formatter={(value: number, name: string) => {
                  if (name === 'Cobrado' || name === 'Facturado' || name === 'Ingresos') return [formatHnl(value), name];
                  if (name === 'Citas programadas') return [formatCount(value, 'citas'), name];
                  if (name === 'Tratamientos completados') return [formatCount(value, 'tratamientos'), name];
                  if (name === 'Pacientes atendidos') return [formatCount(value, 'pacientes'), name];
                  return [String(value), name];
                }}
              />

              {showDoctorBreakdownLocal && isAdminMode && doctorBreakdownData
                ? renderDoctorBreakdownChart(currentData as AdminProductionChartPoint[], chartType, barProps, currentSeries as typeof ADMIN_SERIES, doctorBreakdownData)
                : renderStandardChart(currentData, chartType, barProps, currentSeries, activeSeries)
              }
            </ComposedChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}

function renderStandardChart(
  currentData: DashboardChartPoint[] | AdminProductionChartPoint[],
  chartType: ChartType,
  barProps: any,
  currentSeries: typeof SERIES | typeof ADMIN_SERIES,
  activeSeries: Record<string, boolean>
) {
  return (
    <>
      {currentSeries.map(({ key, label, color, axis, gradientId }) => {
        if (!activeSeries[key]) return null;

        if (chartType === 'mixed') {
          if (key === 'ingresos' || key === 'cobrado' || key === 'facturado') {
            return (
              <Bar
                key={key}
                yAxisId={axis}
                dataKey={key}
                name={label}
                fill={color}
                fillOpacity={0.6}
                {...barProps}
              />
            );
          }
          return (
            <Line
              key={key}
              yAxisId={axis}
              type="monotone"
              dataKey={key}
              name={label}
              stroke={color}
              strokeWidth={2.5}
              dot={{ r: 3, strokeWidth: 2 }}
              activeDot={{ r: 5, strokeWidth: 2 }}
            />
          );
        }

        if (chartType === 'stacked') {
          if (axis === 'count') {
            return (
              <Bar
                key={key}
                yAxisId={axis}
                dataKey={key}
                name={label}
                fill={color}
                fillOpacity={0.85}
                stackId="counts"
                {...barProps}
              />
            );
          }
          return (
            <Area
              key={key}
              yAxisId={axis}
              type="monotone"
              dataKey={key}
              name={label}
              stroke={color}
              strokeWidth={2}
              fill={`url(#${gradientId})`}
              fillOpacity={0.3}
              dot={false}
              activeDot={{ r: 4 }}
            />
          );
        }

        if (chartType === 'bar') {
          return <Bar key={key} yAxisId={axis} dataKey={key} name={label} fill={color} fillOpacity={0.9} {...barProps} />;
        }
        if (chartType === 'line') {
          return (
            <Line key={key} yAxisId={axis} type="monotone" dataKey={key} name={label} stroke={color} strokeWidth={2.5} dot={{ r: 3, strokeWidth: 2 }} activeDot={{ r: 5, strokeWidth: 2 }} />
          );
        }
        return (
          <Area key={key} yAxisId={axis} type="monotone" dataKey={key} name={label} stroke={color} strokeWidth={2} fill={`url(#${gradientId})`} fillOpacity={0.35} dot={false} activeDot={{ r: 4 }} />
        );
      })}
    </>
  );
}

function renderDoctorBreakdownChart(
  currentData: AdminProductionChartPoint[],
  chartType: ChartType,
  barProps: any,
  currentSeries: typeof ADMIN_SERIES,
  doctorBreakdownData: Record<string, AdminProductionChartPoint[]>
) {
  // Flatten doctor breakdown data for stacked/grouped chart
  const doctors = Object.keys(doctorBreakdownData);
  const maxDoctors = 5;
  const topDoctors = doctors.slice(0, maxDoctors);

  const doctorColors: Record<string, { cobrado: string; facturado: string }> = {};
  const colorPalette = [
    { cobrado: '#14b8a6', facturado: '#0d9488' },
    { cobrado: '#f59e0b', facturado: '#d97706' },
    { cobrado: '#3b82f6', facturado: '#2563eb' },
    { cobrado: '#ec4899', facturado: '#db2777' },
    { cobrado: '#8b5cf6', facturado: '#7c3aed' },
  ];
  topDoctors.forEach((doc, i) => {
    doctorColors[doc] = colorPalette[i % colorPalette.length];
  });

  return (
    <>
      {topDoctors.map((doctor, i) => {
        const colors = doctorColors[doctor];
        const cobradoKey = `cobrado_${doctor}`;
        const facturadoKey = `facturado_${doctor}`;
        
        return (
          <>
            <Bar
              key={cobradoKey}
              yAxisId="money"
              dataKey={cobradoKey}
              name={`${doctor} - Cobrado`}
              fill={colors.cobrado}
              fillOpacity={0.7}
              stackId={chartType === 'stacked' ? `doctor-${i}` : undefined}
              {...barProps}
            />
            <Bar
              key={facturadoKey}
              yAxisId="money"
              dataKey={facturadoKey}
              name={`${doctor} - Facturado`}
              fill={colors.facturado}
              fillOpacity={0.5}
              stackId={chartType === 'stacked' ? `doctor-${i}` : undefined}
              {...barProps}
            />
          </>
        );
      })}
      <Line
        key="citasProgramadas"
        yAxisId="count"
        type="monotone"
        dataKey="citasProgramadas"
        name="Citas programadas"
        stroke={ADMIN_COLORS.citas}
        strokeWidth={2.5}
        strokeDasharray="5 5"
        dot={{ r: 3, strokeWidth: 2 }}
        activeDot={{ r: 5, strokeWidth: 2 }}
      />
    </>
  );
}
