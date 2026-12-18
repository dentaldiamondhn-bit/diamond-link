'use client';

import { AreaChart, BarChart3, LineChart } from 'lucide-react';
import type { ChartType } from '@/components/ui/CashFlowChart';

export type ExtendedChartType = ChartType | 'donut' | 'pie';

const CHART_TYPE_LABELS: Record<ExtendedChartType, string> = {
  area: 'Área',
  bar: 'Barras',
  stacked: 'Apiladas',
  line: 'Líneas',
  mixed: 'Mixto',
  donut: 'Dona',
  pie: 'Pastel',
};

const StackedIcon = () => (
  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" xmlns="http://www.w3.org/2000/svg">
    <rect x="2" y="6" width="2.5" height="6" rx="0.5" fill="currentColor" opacity="0.7" />
    <rect x="2" y="3" width="2.5" height="3" rx="0.5" fill="currentColor" />
    <rect x="6" y="5" width="2.5" height="7" rx="0.5" fill="currentColor" opacity="0.7" />
    <rect x="6" y="2" width="2.5" height="3" rx="0.5" fill="currentColor" />
    <rect x="10" y="7" width="2.5" height="5" rx="0.5" fill="currentColor" opacity="0.7" />
    <rect x="10" y="4" width="2.5" height="3" rx="0.5" fill="currentColor" />
  </svg>
);

const MixedIcon = () => (
  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" xmlns="http://www.w3.org/2000/svg">
    <rect x="2" y="7" width="2" height="5" rx="0.5" fill="currentColor" opacity="0.6" />
    <rect x="5" y="5" width="2" height="7" rx="0.5" fill="currentColor" opacity="0.6" />
    <rect x="8" y="6" width="2" height="6" rx="0.5" fill="currentColor" opacity="0.6" />
    <rect x="11" y="4" width="2" height="8" rx="0.5" fill="currentColor" opacity="0.6" />
    <path d="M1.5 9.5 L4.5 6.5 L7.5 7.5 L10.5 5.5 L13.5 3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const DonutIcon = () => (
  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" xmlns="http://www.w3.org/2000/svg">
    <circle cx="7" cy="7" r="5.5" stroke="currentColor" strokeWidth="2.5" fill="none" opacity="0.7" />
    <path d="M7 2.5 C7 2.5 7 1.5 7 1.5" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
  </svg>
);

const PieIcon = () => (
  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" xmlns="http://www.w3.org/2000/svg">
    <circle cx="7" cy="7" r="5.5" fill="currentColor" opacity="0.7" />
    <path d="M7 7 L7 1.5" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" />
    <path d="M7 7 L12.5 7" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" />
  </svg>
);

const ICONS: Record<ExtendedChartType, React.ReactNode> = {
  area: <AreaChart size={14} />,
  bar: <BarChart3 size={14} />,
  stacked: <StackedIcon />,
  line: <LineChart size={14} />,
  mixed: <MixedIcon />,
  donut: <DonutIcon />,
  pie: <PieIcon />,
};

const DEFAULT_MODES: ExtendedChartType[] = ['area', 'bar', 'stacked', 'line', 'mixed'];

interface ChartTypeToggleProps {
  value: ExtendedChartType;
  onChange: (type: ExtendedChartType) => void;
  className?: string;
  modes?: ExtendedChartType[];
}

export function ChartTypeToggle({ value, onChange, className = '', modes = DEFAULT_MODES }: ChartTypeToggleProps) {
  return (
    <div
      className={`inline-flex items-center gap-0.5 rounded-lg border border-slate-200/80 dark:border-white/10 bg-slate-100/70 dark:bg-white/[0.04] p-0.5 backdrop-blur-md ${className}`}
      role="group"
      aria-label="Tipo de gráfico"
    >
      {modes.map((type) => (
        <button
          key={type}
          type="button"
          onClick={() => onChange(type)}
          aria-pressed={value === type}
          aria-label={CHART_TYPE_LABELS[type]}
          title={CHART_TYPE_LABELS[type]}
          className={`h-7 w-7 flex items-center justify-center rounded-md transition-all duration-150 ${
            value === type
              ? 'bg-teal-500/15 text-teal-400 border border-teal-400/25 dark:bg-teal-500/20 dark:text-teal-300 dark:border-teal-400/30'
              : 'text-slate-400 hover:text-slate-200 dark:text-slate-500 dark:hover:text-slate-100 hover:bg-white/5 dark:hover:bg-white/[0.03]'
          }`}
        >
          {ICONS[type]}
        </button>
      ))}
    </div>
  );
}