'use client';

import { useMemo, useState } from 'react';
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
  egresos: number | null;
  flujoNeto: number;
  citasProgramadas: number;
};

type ChartType = 'area' | 'bar' | 'line';
type RangeKey = 'current_month' | '30d' | '6m' | '1y';

interface CashFlowChartProps {
  data: DashboardChartPoint[];
  loading?: boolean;
  chartType?: ChartType;
  onChartTypeChange?: (type: ChartType) => void;
  selectedTimeframe?: RangeKey;
  onTimeframeChange?: (timeframe: RangeKey) => void;
}

const COLORS = {
  ingresos: '#14b8a6',
  egresos: '#f43f5e',
  flujoNeto: '#38bdf8',
  citas: '#a78bfa',
};

const RANGE_LABELS: Record<RangeKey, string> = {
  current_month: 'Mes actual',
  '30d': '30D',
  '6m': '6M',
  '1y': '1A',
};

const formatHnl = (value: number) =>
  new Intl.NumberFormat('es-HN', { style: 'currency', currency: 'HNL', maximumFractionDigits: 0 }).format(value || 0);

export function CashFlowChart({
  data,
  loading = false,
  chartType = 'area',
  onChartTypeChange,
  selectedTimeframe = 'current_month',
  onTimeframeChange,
}: CashFlowChartProps) {
  const [activeSeries, setActiveSeries] = useState({
    ingresos: true,
    egresos: false,
    flujoNeto: true,
    citasProgramadas: true,
  });

  const hasEgresos = useMemo(() => data.some((d) => typeof d.egresos === 'number'), [data]);

  const toggleSeries = (key: keyof typeof activeSeries) => {
    if (key === 'egresos' && !hasEgresos) return;
    setActiveSeries((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const chartData = data.map((d) => ({ ...d, egresosValue: d.egresos ?? 0 }));
  const moneyMax = Math.max(1, ...chartData.map((d) => Math.max(d.ingresos || 0, d.egresosValue || 0, Math.abs(d.flujoNeto || 0))));
  const citasMax = Math.max(1, ...chartData.map((d) => d.citasProgramadas || 0));
  const xTickInterval = selectedTimeframe === 'current_month' ? 2 : selectedTimeframe === '30d' ? 2 : selectedTimeframe === '6m' ? 6 : 14;

  return (
    <div className="w-full h-full">
      <div className="flex flex-col gap-3 mb-4 p-4 bg-slate-50 dark:bg-slate-900/30 rounded-xl border border-slate-200 dark:border-white/10">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">Flujo de Caja y Citas</h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Ingresos en HNL desde pagos reales. {hasEgresos ? 'Egresos conectados.' : 'Egresos (Sin fuente configurada).'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-full border border-slate-200/80 bg-white/70 p-0.5 backdrop-blur-md dark:border-white/10 dark:bg-white/[0.04]">
              {(['area', 'bar', 'line'] as ChartType[]).map((type) => (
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
                  {type === 'area' ? 'Área' : type === 'bar' ? 'Barras' : 'Líneas'}
                </button>
              ))}
            </div>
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
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Series del gráfico">
          {([
            ['ingresos', 'Ingresos', 'bg-teal-400'],
            ['egresos', 'Egresos (Sin fuente configurada)', 'bg-rose-400'],
            ['flujoNeto', 'Flujo Neto', 'bg-sky-400'],
            ['citasProgramadas', 'Citas programadas', 'bg-violet-400'],
          ] as const).map(([key, label, dot]) => {
            const active = activeSeries[key];
            const disabled = key === 'egresos' && !hasEgresos;
            return (
              <button
                key={key}
                type="button"
                onClick={() => toggleSeries(key)}
                aria-pressed={active}
                disabled={disabled}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium backdrop-blur-md transition-[background,border,opacity] duration-150 ${
                  disabled
                    ? 'border-slate-200/70 bg-slate-100/50 text-slate-400 opacity-60 cursor-not-allowed dark:border-white/[0.06] dark:bg-white/[0.02] dark:text-slate-500'
                    : active
                      ? 'border-slate-300/70 bg-white/80 text-slate-700 dark:border-white/10 dark:bg-white/[0.06] dark:text-slate-200'
                      : 'border-slate-200 bg-slate-100/60 text-slate-400 opacity-60 dark:border-white/[0.06] dark:bg-white/[0.03] dark:text-slate-500'
                }`}
                title={disabled ? 'Sin fuente de egresos configurada' : undefined}
              >
                <span className={`h-2 w-2 rounded-full ${active && !disabled ? dot : 'bg-slate-300 dark:bg-slate-600'}`} />
                {label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="h-[calc(100%-132px)] min-h-[260px]">
        {loading ? (
          <div className="h-full w-full animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800/40" />
        ) : chartData.length === 0 ? (
          <div className="flex items-center justify-center h-full text-slate-500 dark:text-slate-400">
            <p className="text-sm">No hay datos disponibles para el período seleccionado</p>
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={chartData} margin={{ top: 8, right: 12, left: 8, bottom: 0 }} barGap={4} barCategoryGap="18%">
              <defs>
                <linearGradient id="gradient-ingresos" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={COLORS.ingresos} stopOpacity={0.28} />
                  <stop offset="100%" stopColor={COLORS.ingresos} stopOpacity={0} />
                </linearGradient>
                <linearGradient id="gradient-flujo" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={COLORS.flujoNeto} stopOpacity={0.2} />
                  <stop offset="100%" stopColor={COLORS.flujoNeto} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="4 4" stroke="currentColor" strokeOpacity={0.04} vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'currentColor', opacity: 0.6 }} axisLine={false} tickLine={false} dy={8} interval={xTickInterval} minTickGap={18} />
              <YAxis yAxisId="money" orientation="left" tick={{ fontSize: 11, fill: 'currentColor', opacity: 0.6 }} axisLine={false} tickLine={false} tickFormatter={(v) => (v >= 1000 ? `${(v / 1000).toFixed(0)}k` : `${v}`)} domain={[0, moneyMax * 1.15]} />
              <YAxis yAxisId="count" orientation="right" tick={{ fontSize: 11, fill: 'currentColor', opacity: 0.6 }} axisLine={false} tickLine={false} allowDecimals={false} domain={[0, Math.max(4, citasMax + 1)]} />
              <Tooltip
                contentStyle={{ backgroundColor: 'rgba(15, 23, 42, 0.95)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '12px', boxShadow: '0 8px 32px rgba(0,0,0,0.3)', backdropFilter: 'blur(8px)' }}
                labelStyle={{ color: '#f8fafc', fontSize: 12, fontWeight: 600 }}
                itemStyle={{ fontSize: 11 }}
                formatter={(value: number, name: string) => {
                  // `name` is each series' actual `name` prop (set below), not the dataKey.
                  if (name === 'Citas programadas') return [`${value} citas`, name];
                  if (name === 'Ingresos') return [formatHnl(value), name];
                  if (name === 'Egresos') return [hasEgresos ? formatHnl(value) : 'Sin fuente configurada', name];
                  if (name === 'Flujo Neto') return [formatHnl(value), name];
                  return [String(value), name];
                }}
              />

              {activeSeries.ingresos && chartType === 'bar' && <Bar yAxisId="money" dataKey="ingresos" name="Ingresos" fill={COLORS.ingresos} radius={[4, 4, 0, 0]} maxBarSize={18} />}
              {activeSeries.ingresos && chartType === 'area' && (
                <Area yAxisId="money" type="monotone" dataKey="ingresos" name="Ingresos" stroke={COLORS.ingresos} strokeWidth={2} fill="url(#gradient-ingresos)" dot={false} activeDot={{ r: 4 }} />
              )}
              {activeSeries.ingresos && chartType === 'line' && (
                <Line yAxisId="money" type="monotone" dataKey="ingresos" name="Ingresos" stroke={COLORS.ingresos} strokeWidth={2.25} dot={false} activeDot={{ r: 4 }} />
              )}

              {activeSeries.egresos && hasEgresos && chartType === 'bar' && <Bar yAxisId="money" dataKey="egresosValue" name="Egresos" fill={COLORS.egresos} radius={[4, 4, 0, 0]} maxBarSize={18} />}
              {activeSeries.egresos && hasEgresos && chartType === 'area' && (
                <Area yAxisId="money" type="monotone" dataKey="egresosValue" name="Egresos" stroke={COLORS.egresos} strokeWidth={1.75} fill="rgba(244,63,94,0.08)" dot={false} activeDot={{ r: 3 }} />
              )}
              {activeSeries.egresos && hasEgresos && chartType === 'line' && (
                <Line yAxisId="money" type="monotone" dataKey="egresosValue" name="Egresos" stroke={COLORS.egresos} strokeWidth={2} strokeDasharray="5 4" dot={false} />
              )}

              {activeSeries.flujoNeto && chartType === 'bar' && <Bar yAxisId="money" dataKey="flujoNeto" name="Flujo Neto" fill={COLORS.flujoNeto} radius={[4, 4, 0, 0]} maxBarSize={18} />}
              {activeSeries.flujoNeto && chartType === 'area' && (
                <Area yAxisId="money" type="monotone" dataKey="flujoNeto" name="Flujo Neto" stroke={COLORS.flujoNeto} strokeWidth={2} fill="url(#gradient-flujo)" dot={false} activeDot={{ r: 4 }} />
              )}
              {activeSeries.flujoNeto && chartType === 'line' && (
                <Line yAxisId="money" type="monotone" dataKey="flujoNeto" name="Flujo Neto" stroke={COLORS.flujoNeto} strokeWidth={2} dot={false} activeDot={{ r: 4 }} />
              )}

              {activeSeries.citasProgramadas && (
                <Line yAxisId="count" type="monotone" dataKey="citasProgramadas" name="Citas programadas" stroke={COLORS.citas} strokeWidth={2} strokeDasharray="4 3" dot={false} activeDot={{ r: 4 }} />
              )}
            </ComposedChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}
