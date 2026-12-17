'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useUser, UserButton } from '@clerk/nextjs';
import { useUserRole } from '@/hooks/useUserRole';
import { usePagePreferences } from '@/hooks/useUserPreferences';
import { formatCurrency, formatNumber } from '@/utils/currencyUtils';
import {
  detectReportPreset,
  getClinicTodayKey,
  getPresetDateRange,
  isValidSavedReportRange,
  type ReportPreset,
} from '@/lib/reports/dateRange';
import { cn } from '@/lib/utils';
import { ReportsService, type OverviewSummary, type OverviewSummaryInsight, type DoctorPerformance } from '@/services/reportsService';
import { PaymentService } from '@/services/paymentService';
import { realtimeSupabase } from '@/lib/supabase';
import { FinancialExportButton } from '@/components/FinancialExportButton';
import { CashFlowChart } from '@/components/ui/CashFlowChart';
import { ChartTypeToggle } from '@/components/ui/ChartTypeToggle';
import { MicroSparkline } from '@/components/ui/MicroSparkline';
import type {
  DailyFinancialData,
  MonthlyFinancialData,
  YearlyFinancialData,
  FinancialExportPayload,
} from '@/types/financial';
import { useTheme } from '@/contexts/ThemeContext';
import {
  LineChart, 
  Line, 
  AreaChart, 
  Area, 
  BarChart, 
  Bar, 
  PieChart, 
  Pie, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  Legend, 
  ResponsiveContainer,
  Cell,
  ComposedChart
} from 'recharts';
import AccessDenied from '@/components/AccessDenied';
import { 
  FiDollarSign, 
  FiUsers, 
  FiActivity, 
  FiTrendingUp, 
  FiCalendar,
  FiArrowUp,
  FiArrowDown,
  FiRefreshCw,
  FiDownload,
  FiPieChart,
  FiBarChart2,
  FiUserCheck,
  FiGift,
  FiShield,
  FiTarget,
  FiClock,
  FiCheckCircle,
  FiAlertCircle,
  FiInfo,
  FiX
} from 'react-icons/fi';

const COLORS = {
  teal: '#14b8a6',
  blue: '#3b82f6',
  purple: '#8b5cf6',
  cyan: '#06b6d4',
  green: '#10b981',
  amber: '#f59e0b',
  red: '#ef4444',
  pink: '#ec4899',
  rose: '#f43f5e',
  orange: '#f97316',
  indigo: '#6366f1'
};

type ReportChartType = 'area' | 'bar' | 'stacked' | 'line' | 'mixed';

function formatEsHnNumber(value: unknown): string {
  const numeric = Number(value) || 0;
  return new Intl.NumberFormat('es-HN', { maximumFractionDigits: 2 }).format(numeric);
}

function getDoctorShortName(name?: string): string {
  const full = String(name || '').trim();
  if (!full || full === 'Sin Doctor Asignado') return 'Sin Asignar';
  const match = full.match(/^(Dra?\.|Dr\.)\s+(.+)$/i);
  if (!match) {
    const words = full.split(/\s+/).filter(Boolean);
    if (words.length <= 1) return full;
    return `${words[0]} ${words[words.length - 1].charAt(0).toUpperCase()}.`;
  }
  const title = match[1];
  const words = match[2].trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return title;
  if (words.length === 1) return `${title} ${words[0]}`;
  const firstInitial = words[0].charAt(0).toUpperCase();
  const last = words[words.length - 1];
  return `${title} ${firstInitial}. ${last}`;
}

function getDoctorInitials(name?: string): string {
  const full = String(name || '').trim();
  if (!full) return 'D';
  if (full === 'Sin Doctor Asignado') return 'SA';
  const withoutTitle = full.replace(/^(Dra?\.|Dr\.)\s+/i, '').trim();
  const parts = withoutTitle.split(/\s+/).filter(Boolean);
  if (!parts.length) return full.charAt(0).toUpperCase();
  return parts.slice(0, 2).map((p) => p.charAt(0).toUpperCase()).join('');
}

function getUniqueDoctorShortNames(doctors: DoctorPerformance[]): string[] {
  const counts = new Map<string, number>();
  return doctors.map((doctor) => {
    const base = getDoctorShortName(doctor.name);
    const occurrence = (counts.get(base) || 0) + 1;
    counts.set(base, occurrence);
    return occurrence > 1 ? `${base} ${occurrence}` : base;
  });
}

function formatCompactHnl(value: unknown): string {
  const num = Number(value) || 0;
  if (Math.abs(num) >= 1_000_000) return `L. ${(num / 1_000_000).toFixed(1)}M`;
  if (Math.abs(num) >= 1_000) return `L. ${Math.round(num / 1_000)}k`;
  return `L. ${Math.round(num)}`;
}

const REPORT_CARD = 'rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white/80 dark:bg-slate-900/50 backdrop-blur-sm';

const INSIGHT_STYLES: Record<OverviewSummaryInsight['type'], {
  label: string;
  Icon: React.ElementType;
  accent: string;
  iconColor: string;
  labelColor: string;
}> = {
  opportunity: {
    label: 'Oportunidad',
    Icon: FiTarget,
    accent: 'border-l-teal-400',
    iconColor: 'text-teal-600 dark:text-teal-300',
    labelColor: 'text-teal-600 dark:text-teal-300',
  },
  optimization: {
    label: 'Optimización',
    Icon: FiClock,
    accent: 'border-l-amber-400',
    iconColor: 'text-amber-600 dark:text-amber-300',
    labelColor: 'text-amber-600 dark:text-amber-300',
  },
  info: {
    label: 'Información',
    Icon: FiInfo,
    accent: 'border-l-sky-400',
    iconColor: 'text-sky-600 dark:text-sky-300',
    labelColor: 'text-sky-600 dark:text-sky-300',
  },
};

function MetricCard({
  title,
  value,
  subtitle,
  icon: Icon,
  trend,
  sparklineData,
  sparklineColor = '#14b8a6',
}: {
  title: string;
  value: string;
  subtitle?: string;
  icon: React.ElementType;
  trend?: { value: number; positive: boolean };
  sparklineData?: number[];
  sparklineColor?: string;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-slate-900/50 backdrop-blur-sm p-4">
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-medium leading-snug text-slate-600 dark:text-slate-300">{title}</p>
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50 text-slate-500 dark:bg-white/[0.04] dark:text-slate-400">
          <Icon className="h-4 w-4" />
        </span>
      </div>
      <div className="mt-2 flex items-end justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="whitespace-nowrap text-2xl font-medium leading-tight text-slate-900 dark:text-slate-100 tabular-nums">
            {value}
          </p>
          {subtitle && (
            <p className="mt-1 text-xs leading-snug text-slate-500 dark:text-slate-400 tabular-nums">
              {subtitle}
            </p>
          )}
        </div>
        {sparklineData && sparklineData.length > 1 ? (
          <div className="shrink-0 pb-0.5">
            <MicroSparkline data={sparklineData} color={sparklineColor} width={56} height={22} />
          </div>
        ) : null}
      </div>
      {trend && (
        <div
          className={cn(
            'mt-3 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium tabular-nums',
            trend.positive
              ? 'border-teal-500/20 bg-teal-500/10 text-teal-700 dark:text-teal-300'
              : 'border-rose-500/20 bg-rose-500/10 text-rose-600 dark:text-rose-300'
          )}
        >
          {trend.positive ? <FiArrowUp className="h-3 w-3" /> : <FiArrowDown className="h-3 w-3" />}
          <span>{trend.value}%</span>
          <span className="font-normal text-slate-500 dark:text-slate-400">vs período anterior</span>
        </div>
      )}
    </div>
  );
}

// Exact clone of the dashboard StatTile (app/(auth)/dashboard/page.tsx): plain
// icon (no badge), text-xl/xl:text-2xl value, change text, and right-aligned
// sparkline. Used for the top KPI row so /reports matches /dashboard.
function StatTile({
  icon,
  title,
  value,
  change,
  sparklineData,
  sparklineColor = '#14b8a6',
}: {
  icon: React.ReactNode;
  title: string;
  value: React.ReactNode;
  change?: React.ReactNode;
  sparklineData?: number[];
  sparklineColor?: string;
}) {
  return (
    <div className="group relative overflow-hidden rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-slate-900/50 backdrop-blur-sm p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1 text-sm font-medium leading-snug text-slate-600 dark:text-slate-300">{title}</div>
        <div className="flex shrink-0 items-center gap-1.5 text-slate-400">
          <span className="[&_svg]:h-4 [&_svg]:w-4">{icon}</span>
        </div>
      </div>

      <div className="mt-2 flex items-end justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="whitespace-nowrap text-xl xl:text-2xl font-medium leading-tight text-slate-900 dark:text-slate-100 tabular-nums">
            {value}
          </div>
          {change && <div className="mt-1 text-xs leading-snug text-slate-500 dark:text-slate-400 tabular-nums">{change}</div>}
        </div>
        <div className="shrink-0 pb-0.5">
          {sparklineData && sparklineData.length > 1 ? (
            <MicroSparkline data={sparklineData} color={sparklineColor} width={56} height={22} />
          ) : null}
        </div>
      </div>
    </div>
  );
}

function AnimatedChart({ children }: { children: React.ReactNode }) {
  return <div>{children}</div>;
}

function SkeletonCard() {
  return (
    <div className="animate-pulse rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/[0.08] dark:bg-slate-900/50">
      <div className="h-4 w-1/3 rounded bg-slate-200 dark:bg-white/[0.08]" />
      <div className="mt-4 h-7 w-1/2 rounded bg-slate-200 dark:bg-white/[0.08]" />
      <div className="mt-3 h-3 w-2/3 rounded bg-slate-100 dark:bg-white/[0.05]" />
    </div>
  );
}

function CustomTooltip({ active, payload, label, formatter }: any) {
  if (active && payload && payload.length) {
    const tooltipTitle = payload[0]?.payload?.fullName ?? label;
    return (
      <div className="rounded-xl border border-slate-200 bg-white/95 p-3 shadow-sm backdrop-blur-sm dark:border-white/[0.08] dark:bg-slate-900/95">
        <p className="mb-2 text-xs font-medium text-slate-500 dark:text-slate-400">{tooltipTitle}</p>
        {payload.map((entry: any, index: number) => (
          <div key={index} className="flex items-center gap-2">
            <div 
              className="w-3 h-3 rounded-full" 
              style={{ backgroundColor: entry.color }}
            />
            <span className="text-sm font-medium text-slate-600 dark:text-slate-300">
              {entry.name}:
            </span>
            <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {formatter ? formatter(entry.value) : formatEsHnNumber(entry.value)}
            </span>
          </div>
        ))}
      </div>
    );
  }
  return null;
}

function mapPaymentMethod(method?: string): DailyFinancialData['paymentMethod'] {
  const normalized = (method || '').toLowerCase();
  if (normalized.includes('tarjeta')) return 'Tarjeta';
  if (normalized.includes('transferencia')) return 'Transferencia';
  if (normalized.includes('extra') || normalized.includes('deposito') || normalized.includes('depósito')) return 'Seguro';
  if (normalized.includes('efectivo') || normalized.includes('cash')) return 'Efectivo';
  return 'Efectivo';
}

export default function ReportsPage() {
  const { resolvedTheme } = useTheme();
  const router = useRouter();
  const { user } = useUser();
  const { userRole, isLoaded } = useUserRole();
  const isAdminRole = userRole === 'admin' || (userRole as string) === 'master_admin';
  const [activeTab, setActiveTab] = useState('overview');
  const [initialRange] = useState(() => getPresetDateRange('monthly'));
  const [timeRange, setTimeRange] = useState<'daily' | 'weekly' | 'monthly' | 'yearly'>('monthly');
  const [activePreset, setActivePreset] = useState<ReportPreset>('monthly');
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());
  const [isRefreshing, setIsRefreshing] = useState(false);
  const { preferences: pagePrefs, loading: prefsLoading, updatePreferences: updatePagePrefs } = usePagePreferences('reports');
  const [appliedStartDate, setAppliedStartDate] = useState(initialRange.startDate);
  const [appliedEndDate, setAppliedEndDate] = useState(initialRange.endDate);
  const [reloadTrigger, setReloadTrigger] = useState(0);
  const [cashFlowChartType, setCashFlowChartType] = useState<ReportChartType>('area');
  const [patientChartType, setPatientChartType] = useState<ReportChartType>('area');
  const [treatmentChartType, setTreatmentChartType] = useState<ReportChartType>('bar');
  const [doctorVolumeChartType, setDoctorVolumeChartType] = useState<ReportChartType>('bar');
  const [doctorFinanceChartType, setDoctorFinanceChartType] = useState<ReportChartType>('bar');
  const currentDatesRef = useRef<{ start: string; end: string }>({
    start: initialRange.startDate,
    end: initialRange.endDate,
  });

  const [reportData, setReportData] = useState<any[]>([]);
  const [overviewSummary, setOverviewSummary] = useState<OverviewSummary | null>(null);
  const [doctorPerformance, setDoctorPerformance] = useState<DoctorPerformance[]>([]);
  const [treatmentTypes, setTreatmentTypes] = useState<any[]>([]);
  const [patientStats, setPatientStats] = useState<any>({});
  const [patientDemographics, setPatientDemographics] = useState<any>({});
  const [patientAnalytics, setPatientAnalytics] = useState<any[]>([]);
  const [financialTransactions, setFinancialTransactions] = useState<any[]>([]);
  const [monthlyIncome, setMonthlyIncome] = useState<any[]>([]);
  const [sortBy, setSortBy] = useState<'totalSpent' | 'outstandingBalance' | 'lastVisit' | 'treatments'>('totalSpent');
  const [filterStatus, setFilterStatus] = useState<'all' | 'Con Saldo' | 'Al Día' | 'Sin Tratamientos'>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sectionErrors, setSectionErrors] = useState<Record<string, string> | null>(null);
  const [errorsDismissed, setErrorsDismissed] = useState(false);

  // Money actually received (excludes saldo_positivo credit-usage rows). Those
  // rows are kept in `financialTransactions` to render as grayed references but
  // are never added into any income/expense total.
  const cashFinancialTransactions = (financialTransactions || []).filter((t: any) => !t.esSaldoPositivo);

  const [currentStartDate, setCurrentStartDate] = useState(initialRange.startDate);
  const [currentEndDate, setCurrentEndDate] = useState(initialRange.endDate);

  const handlePresetClick = async (preset: Exclude<ReportPreset, 'custom'>) => {
    const { startDate, endDate } = getPresetDateRange(preset);
    currentDatesRef.current = { start: startDate, end: endDate };
    setActivePreset(preset);
    setTimeRange(preset);
    setCurrentStartDate(startDate);
    setCurrentEndDate(endDate);
    setAppliedStartDate(startDate);
    setAppliedEndDate(endDate);
    if (user?.id) {
      const ranges = pagePrefs?.tabDateRanges || {};
      const updated = {
        ...ranges,
        [activeTab]: { startDate, endDate }
      };
      await updatePagePrefs({ timeRange: preset, tabDateRanges: updated });
    }
  };

  const commitCustomRange = async () => {
    const start = currentDatesRef.current.start;
    const end = currentDatesRef.current.end;
    if (!isValidSavedReportRange(start, end)) return;
    setAppliedStartDate(start);
    setAppliedEndDate(end);
    if (user?.id) {
      const ranges = pagePrefs?.tabDateRanges || {};
      const updated = {
        ...ranges,
        [activeTab]: { startDate: start, endDate: end }
      };
      await updatePagePrefs({ timeRange, tabDateRanges: updated });
    }
  };

  const aggregateMonthlyIncome = (transactions: any[]) => {
    const monthlyData: Record<string, {
      month: string;
      totalPagado: number;
      totalNeto: number;
      comision: number;
      pacientes: Set<string>;
      paymentMethods: Record<string, { total: number; neto: number; comision: number }>;
    }> = {};

    const spanishMonths = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

    transactions.forEach((t: any) => {
      if (t.esSaldoPositivo) return;

      const transactionDate = new Date(t.fecha);
      
      const month = transactionDate.toISOString().slice(0, 7);
      const amount = typeof t.totalPagado === 'number' ? t.totalPagado : Number(t.totalPagado) || 0;
      const neto = t.totalNeto || 0;
      const comision = amount - neto;
      const metodoPagoRaw = t.metodoPago || 'Otros';
      const metodoPago = typeof metodoPagoRaw === 'string' ? metodoPagoRaw : 'Otros';
      const paciente = t.paciente || '';

      if (!monthlyData[month]) {
        const monthNum = transactionDate.getMonth();
        monthlyData[month] = {
          month: `${spanishMonths[monthNum]} ${transactionDate.getFullYear()}`,
          totalPagado: 0,
          totalNeto: 0,
          comision: 0,
          pacientes: new Set<string>(),
          paymentMethods: {}
        };
      }

      monthlyData[month].totalPagado += amount;
      monthlyData[month].totalNeto += neto;
      monthlyData[month].comision += comision;
      if (paciente) {
        monthlyData[month].pacientes.add(paciente);
      }

      if (!monthlyData[month].paymentMethods[metodoPago]) {
        monthlyData[month].paymentMethods[metodoPago] = { total: 0, neto: 0, comision: 0 };
      }
      monthlyData[month].paymentMethods[metodoPago].total += amount;
      monthlyData[month].paymentMethods[metodoPago].neto += neto;
      monthlyData[month].paymentMethods[metodoPago].comision += comision;
    });

    return Object.values(monthlyData);
  };

  const hydratedTabRef = useRef<string | null>(null);
  const prevDatesKeyRef = useRef('');

  useEffect(() => {
    if (prefsLoading || !pagePrefs) return;
    if (hydratedTabRef.current === activeTab) return;
    hydratedTabRef.current = activeTab;

    const todayKey = getClinicTodayKey();
    const ranges = pagePrefs?.tabDateRanges || {};
    const savedRange = ranges[activeTab];
    const savedStart = savedRange?.startDate;
    const savedEnd = savedRange?.endDate;
    const hasSavedRange = isValidSavedReportRange(savedStart, savedEnd);
    const nextRange = hasSavedRange
      ? { startDate: savedStart as string, endDate: savedEnd as string }
      : getPresetDateRange('monthly', todayKey);

    const detectedPreset = detectReportPreset(nextRange.startDate, nextRange.endDate, todayKey);
    const savedTimeRange = pagePrefs?.timeRange;
    const hasValidSavedTimeRange = ['daily', 'weekly', 'monthly', 'yearly'].includes(savedTimeRange);
    const nextTimeRange = detectedPreset !== 'custom'
      ? detectedPreset
      : hasValidSavedTimeRange
        ? savedTimeRange
        : 'monthly';

    currentDatesRef.current = { start: nextRange.startDate, end: nextRange.endDate };
    setActivePreset(detectedPreset);
    setTimeRange(nextTimeRange);
    setCurrentStartDate(nextRange.startDate);
    setCurrentEndDate(nextRange.endDate);
    setAppliedStartDate(nextRange.startDate);
    setAppliedEndDate(nextRange.endDate);

    if (!hasSavedRange && user?.id) {
      void updatePagePrefs({
        timeRange: 'monthly',
        tabDateRanges: { ...ranges, [activeTab]: nextRange },
      });
    }

    const datesKey = `${nextRange.startDate}_${nextRange.endDate}`;
    if (datesKey !== prevDatesKeyRef.current) {
      if (prevDatesKeyRef.current) {
        setReloadTrigger((value) => value + 1);
      }
      prevDatesKeyRef.current = datesKey;
    }
  }, [activeTab, pagePrefs, prefsLoading, user?.id, updatePagePrefs]);

  // In-memory cache keyed by `${timeRange}_${appliedStartDate}_${appliedEndDate}`
  const dataCache = useRef<Record<string, any>>({});

  useEffect(() => {
    if (user && (userRole === 'admin' || (userRole as string) === 'master_admin' || userRole === 'doctor' || userRole === 'tech_support')) {
      const fallbackRange = getPresetDateRange('monthly');
      const start = appliedStartDate || currentStartDate || fallbackRange.startDate;
      const end = appliedEndDate || currentEndDate || fallbackRange.endDate;
      
      const cacheKey = `${timeRange}_${start}_${end}`;
      if (dataCache.current[cacheKey]) {
        const cached = dataCache.current[cacheKey];
        setSectionErrors(null);
        setErrorsDismissed(false);
        setOverviewSummary(cached.overviewSummary || null);
        setReportData(cached.reportData);
        setDoctorPerformance(cached.doctorPerformance);
        setTreatmentTypes(cached.treatmentTypes);
        setPatientStats(cached.patientStats);
        setPatientDemographics(cached.patientDemographics);
        setPatientAnalytics(cached.patientAnalytics);
        setFinancialTransactions(cached.financialTransactions);
        setMonthlyIncome(cached.monthlyIncome);
        if (cached.allFinancialTransactions) {
          const filtered = cached.allFinancialTransactions.filter((t: any) => {
            const tDate = new Date(t.fecha);
            return tDate.getFullYear() === selectedYear;
          });
          setMonthlyIncome(aggregateMonthlyIncome(filtered));
        }
        setLoading(false);
        setIsRefreshing(false);
        return;
      }

      const loadWithDates = async () => {
        setLoading(true);
        setError(null);
        setErrorsDismissed(false);
        setIsRefreshing(true);
        
        try {
          const startDate = start;
          const endDate = end;
          const sections = [
            'overviewSummary',
            'reportData',
            ...(isAdminRole ? ['doctorPerformance'] : []),
            'treatmentTypes',
            'patientStats',
            'patientDemographics',
            'detailedPatientAnalytics',
            'financialTransactions',
            'allFinancialTransactions',
          ];

          const res = await fetch('/api/reports/data', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              timeRange,
              startDate,
              endDate,
              sections,
            }),
          });
          const payload = await res.json().catch(() => null);
          if (!res.ok || payload?.success === false) {
            throw new Error(payload?.error || `Reports API returned ${res.status}`);
          }
          if (!payload?.data || typeof payload.data !== 'object') {
            throw new Error('Respuesta inválida del servidor de reportes');
          }
          const apiData = payload.data;
          const apiErrors = payload?.errors && typeof payload.errors === 'object'
            ? payload.errors as Record<string, string>
            : null;
          const hasSectionErrors = Boolean(apiErrors && Object.keys(apiErrors).length > 0);
          setSectionErrors(hasSectionErrors ? apiErrors : null);

          if (apiData.overviewSummary !== undefined) {
            setOverviewSummary(apiData.overviewSummary || null);
          }
          setReportData(apiData.reportData || []);
          setDoctorPerformance(apiData.doctorPerformance || []);
          setTreatmentTypes(apiData.treatmentTypes || []);
          setPatientStats(apiData.patientStats || {});
          setPatientDemographics(apiData.patientDemographics || {});
          setPatientAnalytics(apiData.detailedPatientAnalytics || []);
          setFinancialTransactions(apiData.financialTransactions || []);

          const allTransactions = apiData.allFinancialTransactions || [];
          const filteredTransactions = allTransactions.filter((t: any) => {
            const tDate = new Date(t.fecha);
            const year = tDate.getFullYear();
            return year === selectedYear && !t.esSaldoPositivo;
          });
          const monthlyData = aggregateMonthlyIncome(filteredTransactions);
          setMonthlyIncome(monthlyData);

          if (!hasSectionErrors) {
            dataCache.current[cacheKey] = {
              overviewSummary: apiData.overviewSummary || null,
              reportData: apiData.reportData || [],
              doctorPerformance: apiData.doctorPerformance || [],
              treatmentTypes: apiData.treatmentTypes || [],
              patientStats: apiData.patientStats || {},
              patientDemographics: apiData.patientDemographics || {},
              patientAnalytics: apiData.detailedPatientAnalytics || [],
              financialTransactions: apiData.financialTransactions || [],
              monthlyIncome: monthlyData,
              allFinancialTransactions: apiData.allFinancialTransactions || [],
            };
          }
          
        } catch (err) {
          console.error('Error loading report data:', err);
          setSectionErrors(null);
          setError(err instanceof Error ? err.message : 'Failed to load report data');
        } finally {
          setLoading(false);
          setIsRefreshing(false);
        }
      };
      
      loadWithDates();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, userRole, timeRange, reloadTrigger, appliedStartDate, appliedEndDate, selectedYear]);

  // Realtime subscription to invalidate cache when doctor_fee_splits changes
  useEffect(() => {
    if (!user || !(userRole === 'admin' || (userRole as string) === 'master_admin' || userRole === 'doctor' || userRole === 'tech_support')) {
      return;
    }

    const channel = realtimeSupabase
      .channel('reports:doctor_fee_splits_changes')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'doctor_fee_splits' },
        () => {
          // Invalidate cache for current date range when fee splits change
          const fallbackRange = getPresetDateRange('monthly');
          const start = appliedStartDate || currentStartDate || fallbackRange.startDate;
          const end = appliedEndDate || currentEndDate || fallbackRange.endDate;
          const cacheKey = `${timeRange}_${start}_${end}`;
          if (dataCache.current[cacheKey]) {
            delete dataCache.current[cacheKey];
          }
          // Trigger reload to fetch fresh data
          setReloadTrigger((t) => t + 1);
        }
      )
      .subscribe();

    return () => {
      realtimeSupabase.removeChannel(channel);
    };
  }, [user, userRole, timeRange, appliedStartDate, appliedEndDate, currentStartDate, currentEndDate]);

  const handleRefresh = () => {
    const fallbackRange = getPresetDateRange('monthly');
    const start = appliedStartDate || currentStartDate || fallbackRange.startDate;
    const end = appliedEndDate || currentEndDate || fallbackRange.endDate;
    const cacheKey = `${timeRange}_${start}_${end}`;
    delete dataCache.current[cacheKey];
    setReloadTrigger(t => t + 1);
  };

  const getExportData = (): FinancialExportPayload => {
    const daily: DailyFinancialData[] = cashFinancialTransactions.map((t: any) => ({
      date: t.fecha ? new Date(t.fecha).toISOString().slice(0, 10) : '',
      patientName: t.paciente || 'N/A',
      procedure: t.tratamiento || 'General',
      paymentMethod: mapPaymentMethod(t.metodoPago),
      amount: typeof t.totalPagado === 'number' ? t.totalPagado : Number(t.totalPagado) || 0,
    }));

    const monthly: MonthlyFinancialData[] = monthlyIncome.map((m: any) => ({
      month: m.month || '',
      totalPatients: m.pacientes ? m.pacientes.size : 0,
      grossRevenue: m.totalPagado || 0,
      expenses: m.comision || 0,
      netIncome: m.totalNeto || 0,
    }));

    const yearly: YearlyFinancialData[] = [
      {
        year: selectedYear,
        totalRevenue: monthlyIncome.reduce((sum: number, m: any) => sum + (m.totalPagado || 0), 0),
        totalExpenses: monthlyIncome.reduce((sum: number, m: any) => sum + (m.comision || 0), 0),
        netProfit: monthlyIncome.reduce((sum: number, m: any) => sum + (m.totalNeto || 0), 0),
        taxDeductions: 0,
      },
    ];

    return {
      daily,
      monthly,
      yearly,
      clinicName: 'Dental Clinic Management System',
      dateRange: { startDate: appliedStartDate, endDate: appliedEndDate },
    };
  };

  const overviewSeries = overviewSummary?.series || [];
  const clinicalCashFlowData = overviewSeries.map((point) => ({
    date: point.date,
    label: point.label,
    ingresos: point.ingresos,
    citasProgramadas: 0,
    tratamientosCompletados: point.tratamientosCompletados,
    pacientesAtendidos: point.pacientesAtendidos,
  }));
  const adminCashFlowData = overviewSeries.map((point) => ({
    date: point.date,
    label: point.label,
    cobrado: point.ingresos,
    facturado: point.facturado,
    citasProgramadas: point.tratamientosCompletados,
  }));

  const doctorShortNames = getUniqueDoctorShortNames(doctorPerformance);
  const doctorChartData = doctorPerformance.map((doctor, index) => ({
    fullName: doctor.name || 'Sin Doctor Asignado',
    shortName: doctorShortNames[index],
    tratamientos: Number(doctor.tratamientos) || 0,
    pacientes: Number(doctor.pacientes) || 0,
    citasCompletadas: Number(doctor.citasCompletadas) || 0,
    facturado: Number(doctor.facturado) || 0,
    cobrado: Number(doctor.cobrado) || 0,
    honorarios: Number(doctor.honorariosTotalHnl) || 0,
  }));

  const chartGridStroke = resolvedTheme === 'dark' ? 'rgba(148,163,184,0.16)' : '#e2e8f0';
  const chartAxisStroke = resolvedTheme === 'dark' ? '#64748b' : '#94a3b8';

  const tabs = [
    { id: 'overview', label: 'Resumen', icon: FiPieChart },
    ...(isAdminRole ? [{ id: 'doctors', label: 'Doctores', icon: FiUserCheck }] : []),
    { id: 'patients', label: 'Pacientes', icon: FiUsers },
    { id: 'patient-data', label: 'Datos Pacientes', icon: FiBarChart2 },
    { id: 'treatments', label: 'Tratamientos', icon: FiActivity },
    { id: 'financial', label: 'Financiero', icon: FiDollarSign },
    { id: 'promotions', label: 'Promociones', icon: FiGift }
  ];

  if (!isLoaded) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-slate-200 border-t-teal-500 dark:border-white/10 dark:border-t-teal-400" />
      </div>
    );
  }

  if (userRole !== 'admin' && (userRole as string) !== 'master_admin' && userRole !== 'doctor' && userRole !== 'tech_support') {
    return (
      <AccessDenied
        title="Acceso Denegado"
        message="No tienes permisos para acceder a esta página."
        explanation="Esta área es exclusiva para administradores, doctores y personal de soporte técnico."
        contactInfo="Si necesitas acceso, contacta a un administrador del sistema."
        onGoBack={() => window.history.back()}
      />
    );
  }

  if (loading) {
    return (
      <div className="min-h-screen">
        <div className="mx-auto max-w-7xl px-4 pb-8 pt-4 sm:px-6 lg:px-8">
          <div className="animate-pulse space-y-6">
            <div className="h-7 w-48 rounded bg-slate-200 dark:bg-white/[0.08]" />
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
              {[...Array(4)].map((_, i) => <SkeletonCard key={i} />)}
            </div>
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {[...Array(2)].map((_, i) => <SkeletonCard key={i} />)}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center px-4">
        <div className={cn(REPORT_CARD, 'max-w-md p-8 text-center')}>
          <FiAlertCircle className="mx-auto mb-4 h-8 w-8 text-rose-500" />
          <h1 className="text-xl font-medium text-slate-900 dark:text-slate-100">Error al cargar reportes</h1>
          <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">{error}</p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={handleRefresh}
              className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-700 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200"
            >
              <FiRefreshCw className={`h-4 w-4 ${isRefreshing ? 'animate-spin' : ''}`} />
              Reintentar
            </button>
            <button
              type="button"
              onClick={() => router.push('/dashboard')}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-50 dark:border-white/[0.08] dark:text-slate-300 dark:hover:bg-white/[0.04]"
            >
              Volver al dashboard
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 pb-8 pt-4 sm:px-6 lg:px-8">
      <div className="space-y-6">
        {sectionErrors && !errorsDismissed && (
          <div
            role="alert"
            className="flex items-start gap-3 rounded-2xl border border-amber-300/70 bg-amber-50/80 px-4 py-3 text-amber-900 backdrop-blur-sm dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100"
          >
            <FiAlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-300" />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium">Algunas secciones no se pudieron cargar</p>
              <ul className="mt-1 space-y-1 text-xs">
                {Object.entries(sectionErrors).map(([section, message]) => (
                  <li key={section} className="break-words">
                    <span className="font-medium">{section}:</span> {message}
                  </li>
                ))}
              </ul>
            </div>
            <button
              type="button"
              onClick={() => setErrorsDismissed(true)}
              aria-label="Cerrar aviso de errores"
              className="rounded-lg p-1 text-amber-700 transition-colors hover:bg-amber-100 dark:text-amber-200 dark:hover:bg-white/10"
            >
              <FiX className="h-4 w-4" />
            </button>
          </div>
        )}

          <div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              <StatTile
                icon={<FiDollarSign />}
                title="Ingresos Totales"
                value={formatCurrency(overviewSummary?.kpis.ingresos.value ?? 0)}
                change="Basado en datos reales"
                sparklineData={overviewSeries.map((point) => point.ingresos)}
                sparklineColor="#14b8a6"
              />
              <StatTile
                icon={<FiUsers />}
                title="Pacientes Totales"
                value={formatNumber(Math.floor(overviewSummary?.kpis.pacientes.value ?? 0), 0)}
                change="Con transacciones en el período"
                sparklineData={overviewSeries.map((point) => point.pacientesAtendidos)}
                sparklineColor="#38bdf8"
              />
              <StatTile
                icon={<FiActivity />}
                title="Tratamientos"
                value={formatNumber(Math.floor(overviewSummary?.kpis.tratamientos.value ?? 0), 0)}
                change={`Promedio: ${formatCurrency(overviewSummary?.kpis.tratamientos.promedio ?? 0)}`}
                sparklineData={overviewSeries.map((point) => point.tratamientosCompletados)}
                sparklineColor="#f59e0b"
              />
              {isAdminRole ? (
                <StatTile
                  icon={<FiDollarSign />}
                  title="Cuentas por Cobrar"
                  value={formatCurrency(overviewSummary?.kpis.outstandingBalances?.value ?? 0)}
                  change={
                    overviewSummary?.kpis.outstandingBalances
                      ? `${overviewSummary.kpis.outstandingBalances.patientsWithBalance} pacientes con saldo pendiente`
                      : 'Sin datos'
                  }
                  sparklineData={overviewSeries.map((point) => Math.max(0, point.facturado - point.ingresos))}
                  sparklineColor="#f59e0b"
                />
              ) : (
                <StatTile
                  icon={<FiDollarSign />}
                  title="Flujo Neto"
                  value={formatCurrency(overviewSummary?.kpis.ingresos.value ?? 0)}
                  change="Sin fuente de egresos configurada"
                />
              )}
            </div>
          </div>

          <div>
            <div className="rounded-2xl border border-slate-200 bg-white/80 dark:border-white/10 dark:bg-slate-900/50 backdrop-blur-sm p-4">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                    <FiCalendar className="h-4 w-4" />
                    <span>Periodo</span>
                  </div>
                  <div className="inline-flex rounded-full border border-slate-200/80 bg-white/70 p-0.5 dark:border-white/10 dark:bg-white/[0.04]">
                    {(['daily', 'weekly', 'monthly', 'yearly'] as const).map((range) => (
                      <button
                        key={range}
                        type="button"
                        onClick={() => handlePresetClick(range)}
                        aria-pressed={activePreset === range}
                        className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                          activePreset === range
                            ? 'bg-teal-500/15 text-teal-700 dark:text-teal-300'
                            : 'text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200'
                        }`}
                      >
                        {range === 'daily' ? 'Hoy' : range === 'weekly' ? 'Semana' : range === 'monthly' ? 'Mes' : 'Año'}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <label className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                    <span>Desde</span>
                    <input
                      type="date"
                      value={currentStartDate}
                      onChange={(e) => {
                        const newStart = e.target.value;
                        if (!newStart) return;
                        currentDatesRef.current.start = newStart;
                        setActivePreset('custom');
                        setCurrentStartDate(newStart);
                      }}
                      onBlur={() => {
                        void commitCustomRange();
                      }}
                      className="h-9 w-[136px] rounded-xl border border-slate-200 bg-white/80 px-2.5 text-xs text-slate-900 backdrop-blur-sm dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-100 tabular-nums focus:outline-none focus:ring-1 focus:ring-teal-500/40"
                      style={{ colorScheme: resolvedTheme }}
                    />
                  </label>
                  <label className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                    <span>Hasta</span>
                    <input
                      type="date"
                      value={currentEndDate}
                      onChange={(e) => {
                        const newEnd = e.target.value;
                        if (!newEnd) return;
                        currentDatesRef.current.end = newEnd;
                        setActivePreset('custom');
                        setCurrentEndDate(newEnd);
                      }}
                      onBlur={() => {
                        void commitCustomRange();
                      }}
                      className="h-9 w-[136px] rounded-xl border border-slate-200 bg-white/80 px-2.5 text-xs text-slate-900 backdrop-blur-sm dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-100 tabular-nums focus:outline-none focus:ring-1 focus:ring-teal-500/40"
                      style={{ colorScheme: resolvedTheme }}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={handleRefresh}
                    disabled={isRefreshing}
                    aria-label="Actualizar reportes"
                    title="Actualizar reportes"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white/80 text-slate-600 backdrop-blur-sm transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-white/10 dark:bg-slate-900/50 dark:text-slate-300 dark:hover:bg-white/[0.04]"
                  >
                    <FiRefreshCw className={`h-4 w-4 ${isRefreshing ? 'animate-spin' : ''}`} />
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div>
            <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-slate-900/50 backdrop-blur-sm overflow-hidden">
              <div className="border-b border-slate-200 dark:border-white/[0.08]">
                <nav className="flex overflow-x-auto px-2" aria-label="Secciones de reportes">
                  {tabs.map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`flex items-center gap-2 px-3 py-3.5 border-b-2 font-medium text-sm whitespace-nowrap transition-colors ${
                        activeTab === tab.id
                          ? 'border-teal-500 text-teal-600 dark:text-teal-400'
                          : 'border-transparent text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-300'
                      }`}
                    >
                      <tab.icon className="h-4 w-4" />
                      {tab.label}
                    </button>
                  ))}
                </nav>
              </div>

              <div className="p-4 sm:p-5">
                <div key={activeTab}>
                    {activeTab === 'overview' && (
                      <div className="space-y-5">
                        {isAdminRole ? (
                          <CashFlowChart
                            standalone
                            mode="admin-production"
                            data={clinicalCashFlowData}
                            adminData={adminCashFlowData}
                            chartType={cashFlowChartType}
                            onChartTypeChange={setCashFlowChartType}
                            hideTimeframeSelect
                          />
                        ) : (
                          <CashFlowChart
                            standalone
                            mode="clinical"
                            data={clinicalCashFlowData}
                            chartType={cashFlowChartType}
                            onChartTypeChange={setCashFlowChartType}
                            hideTimeframeSelect
                          />
                        )}

                        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                          <AnimatedChart>
                            <div className={cn(REPORT_CARD, 'p-5')}>
                              <div className="mb-4 flex items-center justify-between gap-3">
                                <h3 className="text-sm font-medium text-slate-900 dark:text-slate-100">
                                  Tendencia de Pacientes
                                </h3>
                                <ChartTypeToggle
                                  value={patientChartType}
                                  onChange={setPatientChartType}
                                />
                              </div>
                              <ResponsiveContainer width="100%" height={280}>
                                {patientChartType === 'bar' ? (
                                  <BarChart data={overviewSeries}>
                                    <CartesianGrid strokeDasharray="3 3" stroke={chartGridStroke} />
                                    <XAxis dataKey="label" stroke={chartAxisStroke} fontSize={12} />
                                    <YAxis stroke={chartAxisStroke} fontSize={12} allowDecimals={false} />
                                    <Tooltip content={<CustomTooltip />} />
                                    <Bar
                                      name="Pacientes atendidos"
                                      dataKey="pacientesAtendidos"
                                      fill={COLORS.blue}
                                      radius={[6, 6, 0, 0]}
                                      maxBarSize={28}
                                    />
                                  </BarChart>
                                ) : patientChartType === 'line' ? (
                                  <LineChart data={overviewSeries}>
                                    <CartesianGrid strokeDasharray="3 3" stroke={chartGridStroke} />
                                    <XAxis dataKey="label" stroke={chartAxisStroke} fontSize={12} />
                                    <YAxis stroke={chartAxisStroke} fontSize={12} allowDecimals={false} />
                                    <Tooltip content={<CustomTooltip />} />
                                    <Line
                                      type="monotone"
                                      name="Pacientes atendidos"
                                      dataKey="pacientesAtendidos"
                                      stroke={COLORS.blue}
                                      strokeWidth={2}
                                      dot={false}
                                      activeDot={{ r: 4, strokeWidth: 0 }}
                                    />
                                  </LineChart>
                                ) : patientChartType === 'stacked' ? (
                                  <BarChart data={overviewSeries}>
                                    <CartesianGrid strokeDasharray="3 3" stroke={chartGridStroke} />
                                    <XAxis dataKey="label" stroke={chartAxisStroke} fontSize={12} />
                                    <YAxis stroke={chartAxisStroke} fontSize={12} allowDecimals={false} />
                                    <Tooltip content={<CustomTooltip />} />
                                    <Bar
                                      name="Pacientes atendidos"
                                      dataKey="pacientesAtendidos"
                                      fill={COLORS.blue}
                                      radius={[6, 6, 0, 0]}
                                      maxBarSize={28}
                                      stackId="patients"
                                    />
                                  </BarChart>
                                ) : patientChartType === 'mixed' ? (
                                  <ComposedChart data={overviewSeries}>
                                    <CartesianGrid strokeDasharray="3 3" stroke={chartGridStroke} />
                                    <XAxis dataKey="label" stroke={chartAxisStroke} fontSize={12} />
                                    <YAxis stroke={chartAxisStroke} fontSize={12} allowDecimals={false} />
                                    <Tooltip content={<CustomTooltip />} />
                                    <Bar
                                      name="Pacientes atendidos"
                                      dataKey="pacientesAtendidos"
                                      fill={COLORS.blue}
                                      radius={[6, 6, 0, 0]}
                                      maxBarSize={28}
                                      fillOpacity={0.6}
                                    />
                                    <Line
                                      type="monotone"
                                      name="Tendencia"
                                      dataKey="pacientesAtendidos"
                                      stroke={COLORS.blue}
                                      strokeWidth={2}
                                      dot={{ r: 3, strokeWidth: 2 }}
                                      activeDot={{ r: 5, strokeWidth: 2 }}
                                    />
                                  </ComposedChart>
                                ) : (
                                  <AreaChart data={overviewSeries}>
                                    <defs>
                                      <linearGradient id="patientsAreaGradient" x1="0" y1="0" x2="0" y2="1">
                                        <stop offset="5%" stopColor={COLORS.blue} stopOpacity={0.4} />
                                        <stop offset="95%" stopColor={COLORS.blue} stopOpacity={0} />
                                      </linearGradient>
                                    </defs>
                                    <CartesianGrid strokeDasharray="3 3" stroke={chartGridStroke} />
                                    <XAxis dataKey="label" stroke={chartAxisStroke} fontSize={12} />
                                    <YAxis stroke={chartAxisStroke} fontSize={12} allowDecimals={false} />
                                    <Tooltip content={<CustomTooltip />} />
                                    <Area
                                      type="monotone"
                                      name="Pacientes atendidos"
                                      dataKey="pacientesAtendidos"
                                      stroke={COLORS.blue}
                                      strokeWidth={2}
                                      fill="url(#patientsAreaGradient)"
                                    />
                                  </AreaChart>
                                )}
                              </ResponsiveContainer>
                            </div>
                          </AnimatedChart>

                            <AnimatedChart>
                              <div className={cn(REPORT_CARD, 'p-5')}>
                                <div className="mb-4 flex items-center justify-between gap-3">
                                  <h3 className="text-sm font-medium text-slate-900 dark:text-slate-100">
                                    Tratamientos Realizados
                                  </h3>
                                  <ChartTypeToggle
                                    value={treatmentChartType}
                                    onChange={setTreatmentChartType}
                                  />
                                </div>
                                <ResponsiveContainer width="100%" height={280}>
                                  {treatmentChartType === 'bar' ? (
                                    <BarChart data={overviewSeries}>
                                      <CartesianGrid strokeDasharray="3 3" stroke={chartGridStroke} />
                                      <XAxis dataKey="label" stroke={chartAxisStroke} fontSize={12} />
                                      <YAxis stroke={chartAxisStroke} fontSize={12} allowDecimals={false} />
                                      <Tooltip content={<CustomTooltip />} />
                                      <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} iconType="circle" iconSize={8} />
                                      <Bar
                                        name="Completados"
                                        dataKey="tratamientosCompletados"
                                        fill={COLORS.teal}
                                        radius={[6, 6, 0, 0]}
                                        maxBarSize={28}
                                      />
                                      <Bar
                                        name="Individuales"
                                        dataKey="tratamientosIndividuales"
                                        fill={COLORS.purple}
                                        radius={[6, 6, 0, 0]}
                                        maxBarSize={28}
                                      />
                                    </BarChart>
                                  ) : treatmentChartType === 'line' ? (
                                    <LineChart data={overviewSeries}>
                                      <CartesianGrid strokeDasharray="3 3" stroke={chartGridStroke} />
                                      <XAxis dataKey="label" stroke={chartAxisStroke} fontSize={12} />
                                      <YAxis stroke={chartAxisStroke} fontSize={12} allowDecimals={false} />
                                      <Tooltip content={<CustomTooltip />} />
                                      <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} iconType="circle" iconSize={8} />
                                      <Line
                                        type="monotone"
                                        name="Completados"
                                        dataKey="tratamientosCompletados"
                                        stroke={COLORS.teal}
                                        strokeWidth={2}
                                        dot={false}
                                        activeDot={{ r: 4, strokeWidth: 0 }}
                                      />
                                      <Line
                                        type="monotone"
                                        name="Individuales"
                                        dataKey="tratamientosIndividuales"
                                        stroke={COLORS.purple}
                                        strokeWidth={2}
                                        dot={false}
                                        activeDot={{ r: 4, strokeWidth: 0 }}
                                      />
                                    </LineChart>
                                  ) : treatmentChartType === 'stacked' ? (
                                    <BarChart data={overviewSeries}>
                                      <CartesianGrid strokeDasharray="3 3" stroke={chartGridStroke} />
                                      <XAxis dataKey="label" stroke={chartAxisStroke} fontSize={12} />
                                      <YAxis stroke={chartAxisStroke} fontSize={12} allowDecimals={false} />
                                      <Tooltip content={<CustomTooltip />} />
                                      <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} iconType="circle" iconSize={8} />
                                      <Bar
                                        name="Completados"
                                        dataKey="tratamientosCompletados"
                                        fill={COLORS.teal}
                                        radius={[6, 6, 0, 0]}
                                        maxBarSize={28}
                                        stackId="treatments"
                                      />
                                      <Bar
                                        name="Individuales"
                                        dataKey="tratamientosIndividuales"
                                        fill={COLORS.purple}
                                        radius={[6, 6, 0, 0]}
                                        maxBarSize={28}
                                        stackId="treatments"
                                      />
                                    </BarChart>
                                  ) : treatmentChartType === 'mixed' ? (
                                    <ComposedChart data={overviewSeries}>
                                      <CartesianGrid strokeDasharray="3 3" stroke={chartGridStroke} />
                                      <XAxis dataKey="label" stroke={chartAxisStroke} fontSize={12} />
                                      <YAxis stroke={chartAxisStroke} fontSize={12} allowDecimals={false} />
                                      <Tooltip content={<CustomTooltip />} />
                                      <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} iconType="circle" iconSize={8} />
                                      <Bar
                                        name="Completados"
                                        dataKey="tratamientosCompletados"
                                        fill={COLORS.teal}
                                        radius={[6, 6, 0, 0]}
                                        maxBarSize={28}
                                        fillOpacity={0.6}
                                      />
                                      <Bar
                                        name="Individuales"
                                        dataKey="tratamientosIndividuales"
                                        fill={COLORS.purple}
                                        radius={[6, 6, 0, 0]}
                                        maxBarSize={28}
                                        fillOpacity={0.6}
                                      />
                                      <Line
                                        type="monotone"
                                        name="Completados (tendencia)"
                                        dataKey="tratamientosCompletados"
                                        stroke={COLORS.teal}
                                        strokeWidth={2}
                                        dot={{ r: 3, strokeWidth: 2 }}
                                        activeDot={{ r: 5, strokeWidth: 2 }}
                                      />
                                      <Line
                                        type="monotone"
                                        name="Individuales (tendencia)"
                                        dataKey="tratamientosIndividuales"
                                        stroke={COLORS.purple}
                                        strokeWidth={2}
                                        dot={{ r: 3, strokeWidth: 2 }}
                                        activeDot={{ r: 5, strokeWidth: 2 }}
                                      />
                                    </ComposedChart>
                                  ) : (
                                    <AreaChart data={overviewSeries}>
                                      <defs>
                                        <linearGradient id="treatmentsCompletedGradient" x1="0" y1="0" x2="0" y2="1">
                                          <stop offset="5%" stopColor={COLORS.teal} stopOpacity={0.4} />
                                          <stop offset="95%" stopColor={COLORS.teal} stopOpacity={0} />
                                        </linearGradient>
                                        <linearGradient id="treatmentsIndividualGradient" x1="0" y1="0" x2="0" y2="1">
                                          <stop offset="5%" stopColor={COLORS.purple} stopOpacity={0.4} />
                                          <stop offset="95%" stopColor={COLORS.purple} stopOpacity={0} />
                                        </linearGradient>
                                      </defs>
                                      <CartesianGrid strokeDasharray="3 3" stroke={chartGridStroke} />
                                      <XAxis dataKey="label" stroke={chartAxisStroke} fontSize={12} />
                                      <YAxis stroke={chartAxisStroke} fontSize={12} allowDecimals={false} />
                                      <Tooltip content={<CustomTooltip />} />
                                      <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} iconType="circle" iconSize={8} />
                                      <Area
                                        type="monotone"
                                        name="Completados"
                                        dataKey="tratamientosCompletados"
                                        stroke={COLORS.teal}
                                        strokeWidth={2}
                                        fill="url(#treatmentsCompletedGradient)"
                                      />
                                      <Area
                                        type="monotone"
                                        name="Individuales"
                                        dataKey="tratamientosIndividuales"
                                        stroke={COLORS.purple}
                                        strokeWidth={2}
                                        fill="url(#treatmentsIndividualGradient)"
                                      />
                                    </AreaChart>
                                  )}
                                </ResponsiveContainer>
                              </div>
                            </AnimatedChart>
                        </div>

                        <AnimatedChart>
                          <div>
                            <h3 className="mb-4 text-sm font-medium text-slate-900 dark:text-slate-100">Insights del período</h3>
                            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                              {(overviewSummary?.insights || []).map((insight, index) => {
                                const style = INSIGHT_STYLES[insight.type];
                                const InsightIcon = style.Icon;
                                return (
                                  <div
                                    key={`${insight.type}-${index}`}
                                    className={cn(REPORT_CARD, 'border-l-2 p-4', style.accent)}
                                  >
                                    <div className="flex items-center gap-2">
                                      <InsightIcon className={`h-4 w-4 ${style.iconColor}`} />
                                      <span className={`text-xs font-medium ${style.labelColor}`}>
                                        {style.label}
                                      </span>
                                    </div>
                                    <h4 className="mt-2 text-sm font-medium text-slate-900 dark:text-slate-100">{insight.title}</h4>
                                    <p className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-400">{insight.description}</p>
                                  </div>
                                );
                              })}
                              {(!overviewSummary?.insights || overviewSummary.insights.length === 0) && (
                                <div className={cn(REPORT_CARD, 'p-5 lg:col-span-3')}>
                                  <p className="text-sm text-slate-500 dark:text-slate-400">
                                    Sin datos suficientes para generar insights en este período.
                                  </p>
                                </div>
                              )}
                            </div>
                          </div>
                        </AnimatedChart>
                      </div>
                    )}

                    {activeTab === 'doctors' && isAdminRole && (
                      <div className="space-y-5">
                        {doctorPerformance.length === 0 ? (
                          <div role="status" className={cn(REPORT_CARD, 'px-5 py-12 text-center')}>
                            <FiUserCheck className="mx-auto h-9 w-9 text-slate-300 dark:text-slate-600" />
                            <h3 className="mt-3 text-sm font-medium text-slate-900 dark:text-slate-100">Sin actividad de doctores</h3>
                            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">No hay actividad registrada por doctores en este período</p>
                          </div>
                        ) : (
                          <>
                              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                              <div className={cn(REPORT_CARD, 'p-5')}>
                                <div className="mb-4 flex items-center justify-between gap-3">
                                  <h3 className="text-sm font-medium text-slate-900 dark:text-slate-100">Actividad Clínica por Doctor</h3>
                                  <ChartTypeToggle
                                    value={doctorVolumeChartType}
                                    onChange={setDoctorVolumeChartType}
                                  />
                                </div>
                                <ResponsiveContainer width="100%" height={300}>
                                  {doctorVolumeChartType === 'line' ? (
                                    <LineChart data={doctorChartData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                                      <CartesianGrid strokeDasharray="3 3" stroke={chartGridStroke} vertical={false} />
                                      <XAxis dataKey="shortName" interval={0} stroke={chartAxisStroke} fontSize={11} tickMargin={8} />
                                      <YAxis stroke={chartAxisStroke} fontSize={12} allowDecimals={false} width={36} />
                                      <Tooltip content={<CustomTooltip />} />
                                      <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} iconType="circle" iconSize={8} />
                                      <Line type="monotone" dataKey="tratamientos" name="Tratamientos" stroke={COLORS.blue} strokeWidth={2} dot={{ r: 3, strokeWidth: 2 }} activeDot={{ r: 5, strokeWidth: 2 }} />
                                      <Line type="monotone" dataKey="pacientes" name="Pacientes" stroke={COLORS.green} strokeWidth={2} dot={{ r: 3, strokeWidth: 2 }} activeDot={{ r: 5, strokeWidth: 2 }} />
                                      <Line type="monotone" dataKey="citasCompletadas" name="Citas Completadas" stroke={COLORS.cyan} strokeWidth={2} dot={{ r: 3, strokeWidth: 2 }} activeDot={{ r: 5, strokeWidth: 2 }} />
                                    </LineChart>
                                  ) : doctorVolumeChartType === 'stacked' ? (
                                    <BarChart data={doctorChartData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }} barGap={4} barCategoryGap="10%" maxBarSize={32}>
                                      <CartesianGrid strokeDasharray="3 3" stroke={chartGridStroke} vertical={false} />
                                      <XAxis dataKey="shortName" interval={0} stroke={chartAxisStroke} fontSize={11} tickMargin={8} />
                                      <YAxis stroke={chartAxisStroke} fontSize={12} allowDecimals={false} width={36} />
                                      <Tooltip content={<CustomTooltip />} cursor={{ fill: resolvedTheme === 'dark' ? 'rgba(148,163,184,0.08)' : 'rgba(148,163,184,0.12)' }} />
                                      <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} iconType="circle" iconSize={8} />
                                      <Bar dataKey="tratamientos" name="Tratamientos" fill={COLORS.blue} radius={[6, 6, 0, 0]} stackId="volumen" />
                                      <Bar dataKey="pacientes" name="Pacientes" fill={COLORS.green} radius={[6, 6, 0, 0]} stackId="volumen" />
                                      <Bar dataKey="citasCompletadas" name="Citas Completadas" fill={COLORS.cyan} radius={[6, 6, 0, 0]} stackId="volumen" />
                                    </BarChart>
                                  ) : doctorVolumeChartType === 'mixed' ? (
                                    <ComposedChart data={doctorChartData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                                      <CartesianGrid strokeDasharray="3 3" stroke={chartGridStroke} vertical={false} />
                                      <XAxis dataKey="shortName" interval={0} stroke={chartAxisStroke} fontSize={11} tickMargin={8} />
                                      <YAxis stroke={chartAxisStroke} fontSize={12} allowDecimals={false} width={36} />
                                      <Tooltip content={<CustomTooltip />} cursor={{ fill: resolvedTheme === 'dark' ? 'rgba(148,163,184,0.08)' : 'rgba(148,163,184,0.12)' }} />
                                      <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} iconType="circle" iconSize={8} />
                                      <Bar dataKey="tratamientos" name="Tratamientos" fill={COLORS.blue} radius={[6, 6, 0, 0]} maxBarSize={32} fillOpacity={0.6} />
                                      <Bar dataKey="pacientes" name="Pacientes" fill={COLORS.green} radius={[6, 6, 0, 0]} maxBarSize={32} fillOpacity={0.6} />
                                      <Bar dataKey="citasCompletadas" name="Citas Completadas" fill={COLORS.cyan} radius={[6, 6, 0, 0]} maxBarSize={32} fillOpacity={0.6} />
                                      <Line type="monotone" dataKey="tratamientos" name="Tratamientos (tendencia)" stroke={COLORS.blue} strokeWidth={2} dot={{ r: 3, strokeWidth: 2 }} activeDot={{ r: 5, strokeWidth: 2 }} />
                                      <Line type="monotone" dataKey="pacientes" name="Pacientes (tendencia)" stroke={COLORS.green} strokeWidth={2} dot={{ r: 3, strokeWidth: 2 }} activeDot={{ r: 5, strokeWidth: 2 }} />
                                      <Line type="monotone" dataKey="citasCompletadas" name="Citas Completadas (tendencia)" stroke={COLORS.cyan} strokeWidth={2} dot={{ r: 3, strokeWidth: 2 }} activeDot={{ r: 5, strokeWidth: 2 }} />
                                    </ComposedChart>
                                  ) : doctorVolumeChartType === 'area' ? (
                                    <AreaChart data={doctorChartData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                                      <CartesianGrid strokeDasharray="3 3" stroke={chartGridStroke} vertical={false} />
                                      <XAxis dataKey="shortName" interval={0} stroke={chartAxisStroke} fontSize={11} tickMargin={8} />
                                      <YAxis stroke={chartAxisStroke} fontSize={12} allowDecimals={false} width={36} />
                                      <Tooltip content={<CustomTooltip />} />
                                      <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} iconType="circle" iconSize={8} />
                                      <Area type="monotone" dataKey="tratamientos" name="Tratamientos" stroke={COLORS.blue} strokeWidth={2} fill={COLORS.blue} fillOpacity={0.2} />
                                      <Area type="monotone" dataKey="pacientes" name="Pacientes" stroke={COLORS.green} strokeWidth={2} fill={COLORS.green} fillOpacity={0.2} />
                                      <Area type="monotone" dataKey="citasCompletadas" name="Citas Completadas" stroke={COLORS.cyan} strokeWidth={2} fill={COLORS.cyan} fillOpacity={0.2} />
                                    </AreaChart>
                                  ) : (
                                    <BarChart data={doctorChartData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }} barGap={4} barCategoryGap="10%" maxBarSize={32}>
                                      <CartesianGrid strokeDasharray="3 3" stroke={chartGridStroke} vertical={false} />
                                      <XAxis dataKey="shortName" interval={0} stroke={chartAxisStroke} fontSize={11} tickMargin={8} />
                                      <YAxis stroke={chartAxisStroke} fontSize={12} allowDecimals={false} width={36} />
                                      <Tooltip content={<CustomTooltip />} cursor={{ fill: resolvedTheme === 'dark' ? 'rgba(148,163,184,0.08)' : 'rgba(148,163,184,0.12)' }} />
                                      <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} iconType="circle" iconSize={8} />
                                      <Bar dataKey="tratamientos" name="Tratamientos" fill={COLORS.blue} radius={[6, 6, 0, 0]} />
                                      <Bar dataKey="pacientes" name="Pacientes" fill={COLORS.green} radius={[6, 6, 0, 0]} />
                                      <Bar dataKey="citasCompletadas" name="Citas Completadas" fill={COLORS.cyan} radius={[6, 6, 0, 0]} />
                                    </BarChart>
                                  )}
                                </ResponsiveContainer>
                              </div>

                              <div className={cn(REPORT_CARD, 'p-5')}>
                                <div className="mb-4 flex items-center justify-between gap-3">
                                  <h3 className="text-sm font-medium text-slate-900 dark:text-slate-100">Finanzas y Honorarios por Doctor</h3>
                                  <ChartTypeToggle
                                    value={doctorFinanceChartType}
                                    onChange={setDoctorFinanceChartType}
                                  />
                                </div>
                                <ResponsiveContainer width="100%" height={300}>
                                  {doctorFinanceChartType === 'line' ? (
                                    <LineChart data={doctorChartData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                                      <CartesianGrid strokeDasharray="3 3" stroke={chartGridStroke} vertical={false} />
                                      <XAxis dataKey="shortName" interval={0} stroke={chartAxisStroke} fontSize={11} tickMargin={8} />
                                      <YAxis stroke={chartAxisStroke} fontSize={12} tickFormatter={formatCompactHnl} />
                                      <Tooltip content={<CustomTooltip />} formatter={(value) => formatCurrency(Number(value))} />
                                      <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} iconType="circle" iconSize={8} />
                                      <Line type="monotone" dataKey="facturado" name="Facturado (HNL)" stroke={COLORS.amber} strokeWidth={2} dot={{ r: 3, strokeWidth: 2 }} activeDot={{ r: 5, strokeWidth: 2 }} />
                                      <Line type="monotone" dataKey="cobrado" name="Cobrado (HNL)" stroke={COLORS.teal} strokeWidth={2} dot={{ r: 3, strokeWidth: 2 }} activeDot={{ r: 5, strokeWidth: 2 }} />
                                      <Line type="monotone" dataKey="honorarios" name="Honorarios (HNL)" stroke={COLORS.rose} strokeWidth={2} dot={{ r: 3, strokeWidth: 2 }} activeDot={{ r: 5, strokeWidth: 2 }} />
                                    </LineChart>
                                  ) : doctorFinanceChartType === 'area' ? (
                                    <AreaChart data={doctorChartData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                                      <defs>
                                        <linearGradient id="doctorFacturadoGradient" x1="0" y1="0" x2="0" y2="1">
                                          <stop offset="5%" stopColor={COLORS.amber} stopOpacity={0.35} />
                                          <stop offset="95%" stopColor={COLORS.amber} stopOpacity={0} />
                                        </linearGradient>
                                        <linearGradient id="doctorCobradoGradient" x1="0" y1="0" x2="0" y2="1">
                                          <stop offset="5%" stopColor={COLORS.teal} stopOpacity={0.35} />
                                          <stop offset="95%" stopColor={COLORS.teal} stopOpacity={0} />
                                        </linearGradient>
                                        <linearGradient id="doctorHonorariosGradient" x1="0" y1="0" x2="0" y2="1">
                                          <stop offset="5%" stopColor={COLORS.rose} stopOpacity={0.35} />
                                          <stop offset="95%" stopColor={COLORS.rose} stopOpacity={0} />
                                        </linearGradient>
                                      </defs>
                                      <CartesianGrid strokeDasharray="3 3" stroke={chartGridStroke} vertical={false} />
                                      <XAxis dataKey="shortName" interval={0} stroke={chartAxisStroke} fontSize={11} tickMargin={8} />
                                      <YAxis stroke={chartAxisStroke} fontSize={12} tickFormatter={formatCompactHnl} />
                                      <Tooltip content={<CustomTooltip />} formatter={(value) => formatCurrency(Number(value))} />
                                      <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} iconType="circle" iconSize={8} />
                                      <Area type="monotone" dataKey="facturado" name="Facturado (HNL)" stroke={COLORS.amber} strokeWidth={2} fill="url(#doctorFacturadoGradient)" />
                                      <Area type="monotone" dataKey="cobrado" name="Cobrado (HNL)" stroke={COLORS.teal} strokeWidth={2} fill="url(#doctorCobradoGradient)" />
                                      <Area type="monotone" dataKey="honorarios" name="Honorarios (HNL)" stroke={COLORS.rose} strokeWidth={2} fill="url(#doctorHonorariosGradient)" />
                                    </AreaChart>
                                  ) : doctorFinanceChartType === 'stacked' ? (
                                    <BarChart data={doctorChartData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }} barGap={4} barCategoryGap="10%" maxBarSize={32}>
                                      <CartesianGrid strokeDasharray="3 3" stroke={chartGridStroke} vertical={false} />
                                      <XAxis dataKey="shortName" interval={0} stroke={chartAxisStroke} fontSize={11} tickMargin={8} />
                                      <YAxis stroke={chartAxisStroke} fontSize={12} tickFormatter={formatCompactHnl} />
                                      <Tooltip content={<CustomTooltip />} formatter={(value) => formatCurrency(Number(value))} cursor={{ fill: resolvedTheme === 'dark' ? 'rgba(148,163,184,0.08)' : 'rgba(148,163,184,0.12)' }} />
                                      <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} iconType="circle" iconSize={8} />
                                      <Bar dataKey="facturado" name="Facturado (HNL)" fill={COLORS.amber} radius={[6, 6, 0, 0]} maxBarSize={32} stackId="finance" />
                                      <Bar dataKey="cobrado" name="Cobrado (HNL)" fill={COLORS.teal} radius={[6, 6, 0, 0]} maxBarSize={32} stackId="finance" />
                                      <Bar dataKey="honorarios" name="Honorarios (HNL)" fill={COLORS.rose} radius={[6, 6, 0, 0]} maxBarSize={32} stackId="finance" />
                                    </BarChart>
                                  ) : doctorFinanceChartType === 'mixed' ? (
                                    <ComposedChart data={doctorChartData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                                      <CartesianGrid strokeDasharray="3 3" stroke={chartGridStroke} vertical={false} />
                                      <XAxis dataKey="shortName" interval={0} stroke={chartAxisStroke} fontSize={11} tickMargin={8} />
                                      <YAxis stroke={chartAxisStroke} fontSize={12} tickFormatter={formatCompactHnl} />
                                      <Tooltip content={<CustomTooltip />} formatter={(value) => formatCurrency(Number(value))} cursor={{ fill: resolvedTheme === 'dark' ? 'rgba(148,163,184,0.08)' : 'rgba(148,163,184,0.12)' }} />
                                      <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} iconType="circle" iconSize={8} />
                                      <Bar dataKey="facturado" name="Facturado (HNL)" fill={COLORS.amber} radius={[6, 6, 0, 0]} maxBarSize={32} fillOpacity={0.6} />
                                      <Bar dataKey="cobrado" name="Cobrado (HNL)" fill={COLORS.teal} radius={[6, 6, 0, 0]} maxBarSize={32} fillOpacity={0.6} />
                                      <Bar dataKey="honorarios" name="Honorarios (HNL)" fill={COLORS.rose} radius={[6, 6, 0, 0]} maxBarSize={32} fillOpacity={0.6} />
                                      <Line type="monotone" dataKey="facturado" name="Facturado (tendencia)" stroke={COLORS.amber} strokeWidth={2} dot={{ r: 3, strokeWidth: 2 }} activeDot={{ r: 5, strokeWidth: 2 }} />
                                      <Line type="monotone" dataKey="cobrado" name="Cobrado (tendencia)" stroke={COLORS.teal} strokeWidth={2} dot={{ r: 3, strokeWidth: 2 }} activeDot={{ r: 5, strokeWidth: 2 }} />
                                      <Line type="monotone" dataKey="honorarios" name="Honorarios (tendencia)" stroke={COLORS.rose} strokeWidth={2} dot={{ r: 3, strokeWidth: 2 }} activeDot={{ r: 5, strokeWidth: 2 }} />
                                    </ComposedChart>
                                  ) : (
                                    <BarChart data={doctorChartData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }} barGap={4} barCategoryGap="10%" maxBarSize={32}>
                                      <CartesianGrid strokeDasharray="3 3" stroke={chartGridStroke} vertical={false} />
                                      <XAxis dataKey="shortName" interval={0} stroke={chartAxisStroke} fontSize={11} tickMargin={8} />
                                      <YAxis stroke={chartAxisStroke} fontSize={12} tickFormatter={formatCompactHnl} />
                                      <Tooltip content={<CustomTooltip />} formatter={(value) => formatCurrency(Number(value))} cursor={{ fill: resolvedTheme === 'dark' ? 'rgba(148,163,184,0.08)' : 'rgba(148,163,184,0.12)' }} />
                                      <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} iconType="circle" iconSize={8} />
                                      <Bar dataKey="facturado" name="Facturado (HNL)" fill={COLORS.amber} radius={[6, 6, 0, 0]} maxBarSize={32} />
                                      <Bar dataKey="cobrado" name="Cobrado (HNL)" fill={COLORS.teal} radius={[6, 6, 0, 0]} maxBarSize={32} />
                                      <Bar dataKey="honorarios" name="Honorarios (HNL)" fill={COLORS.rose} radius={[6, 6, 0, 0]} maxBarSize={32} />
                                    </BarChart>
                                  )}
                                </ResponsiveContainer>
                              </div>
                            </div>

                            <div className={cn(REPORT_CARD, 'overflow-hidden')}>
                              <div className="overflow-x-auto">
                                <table className="min-w-full" aria-label="Desempeño por doctor">
                                  <thead className="bg-slate-50 dark:bg-white/[0.03]">
                                    <tr>
                                      {['Doctor', 'Citas (Comp./Asig.)', 'Pacientes', 'Tratamientos', 'Facturado', 'Cobrado', 'Honorarios', 'Clínica', 'Pendiente', 'Participación'].map((header) => (
                                        <th key={header} className="px-4 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400">
                                          {header}
                                        </th>
                                      ))}
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                                    {doctorPerformance.map((doctor, index) => (
                                      <tr key={index} className="hover:bg-slate-50 dark:hover:bg-white/[0.03] transition-colors">
                                        <td className="px-4 py-3 whitespace-nowrap">
                                          <div className="flex items-center gap-3">
                                            <div className="flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-slate-100 text-xs font-medium text-slate-600 dark:border-white/[0.08] dark:bg-white/[0.06] dark:text-slate-300">
                                              {getDoctorInitials(doctor.name)}
                                            </div>
                                            <div>
                                              <span className="font-medium text-slate-900 dark:text-slate-100">{doctor.name}</span>
                                              <br />
                                              <span className="text-xs text-slate-500 dark:text-slate-400">{doctor.specialty || 'General'}</span>
                                            </div>
                                          </div>
                                        </td>
                                        <td className="px-4 py-3 whitespace-nowrap text-sm text-slate-900 dark:text-slate-100">
                                          <div className="flex items-center gap-2">
                                            <span className="font-medium tabular-nums">{doctor.citasCompletadas} / {doctor.citasAsignadas}</span>
                                            {doctor.tasaCumplimiento !== null ? (
                                              <span className="inline-flex items-center rounded-full border border-teal-500/20 bg-teal-500/10 px-1.5 py-0.5 text-[11px] font-medium text-teal-700 dark:text-teal-300">
                                                {doctor.tasaCumplimiento}%
                                              </span>
                                            ) : (
                                              <span className="text-xs text-slate-400">—</span>
                                            )}
                                          </div>
                                        </td>
                                        <td className="px-4 py-3 whitespace-nowrap text-sm font-medium text-slate-900 dark:text-slate-100 tabular-nums">{doctor.pacientes}</td>
                                        <td className="px-4 py-3 whitespace-nowrap text-sm font-medium text-slate-900 dark:text-slate-100 tabular-nums">{doctor.tratamientos}</td>
                                        <td className="px-4 py-3 whitespace-nowrap text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums">{formatCurrency(doctor.facturado)}</td>
                                        <td className="px-4 py-3 whitespace-nowrap text-sm font-semibold text-teal-600 dark:text-teal-400 tabular-nums">{formatCurrency(doctor.cobrado)}</td>
                                        <td className="px-4 py-3 whitespace-nowrap text-sm tabular-nums">
                                          {(Number(doctor.honorariosTotalHnl) || 0) > 0 ? (
                                            <div>
                                              <span className="font-semibold text-rose-600 dark:text-rose-400">{formatCurrency(doctor.honorariosTotalHnl ?? 0)}</span>
                                              <div className="mt-0.5 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                                                Pagado {formatCurrency(doctor.honorariosPagadoHnl ?? 0)} · Pendiente {formatCurrency(doctor.honorariosPendienteHnl ?? 0)}
                                              </div>
                                            </div>
                                          ) : (
                                            <span className="text-xs text-slate-400">—</span>
                                          )}
                                        </td>
                                        <td className="px-4 py-3 whitespace-nowrap text-sm font-medium text-slate-900 dark:text-slate-100 tabular-nums">{formatNumber(doctor.retencionClinicaHnl ?? 0)}</td>
                                        <td className="px-4 py-3 whitespace-nowrap text-sm font-semibold text-amber-600 dark:text-amber-400 tabular-nums">{formatCurrency(doctor.pendiente)}</td>
                                        <td className="px-4 py-3 whitespace-nowrap text-sm text-slate-600 dark:text-slate-400">
                                          <div className="flex items-center gap-2">
                                            <div className="flex-1 h-1.5 rounded-full bg-slate-100 dark:bg-white/[0.08]" aria-hidden="true">
                                              <div className="h-full rounded-full bg-teal-500" style={{ width: `${Math.min(100, Math.max(0, Number(doctor.participacionPct ?? 0)))}%` }} />
                                            </div>
                                            <span className="w-10 text-right font-medium tabular-nums">{Number(doctor.participacionPct ?? 0).toFixed(1)}%</span>
                                          </div>
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            </div>
                          </>
                        )}
                      </div>
                    )}

                    {activeTab === 'patients' && (
                      <div className="space-y-5">
                        <h2 className="text-base font-medium text-slate-900 dark:text-slate-100">Análisis de Pacientes</h2>

                        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                          <AnimatedChart>
                            <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white/80 dark:bg-slate-900/50 backdrop-blur-sm p-5">
                              <h3 className="mb-4 text-sm font-medium text-slate-900 dark:text-slate-100">Distribución de Pacientes</h3>
                              <ResponsiveContainer width="100%" height={280}>
                                <PieChart>
                                  <Pie
                                    data={[
                                      { name: 'Nuevos', value: patientStats.newPatients || 0, fill: COLORS.blue },
                                      { name: 'Recurrentes', value: patientStats.returningPatients || 0, fill: COLORS.green }
                                    ]}
                                    cx="50%"
                                    cy="50%"
                                    innerRadius={60}
                                    outerRadius={100}
                                    paddingAngle={5}
                                    dataKey="value"
                                  >
                                    {[COLORS.blue, COLORS.green].map((color, index) => (
                                      <Cell key={`cell-${index}`} fill={color} />
                                    ))}
                                  </Pie>
                                  <Tooltip content={<CustomTooltip />} />
                                  <Legend 
                                    verticalAlign="bottom" 
                                    height={36}
                                    formatter={(value) => <span className="text-slate-600 dark:text-slate-400">{value}</span>}
                                  />
                                </PieChart>
                              </ResponsiveContainer>
                            </div>
                          </AnimatedChart>
                          
                          <AnimatedChart>
                            <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white/80 dark:bg-slate-900/50 backdrop-blur-sm p-5">
                              <h3 className="mb-4 text-sm font-medium text-slate-900 dark:text-slate-100">Demografía</h3>
                              <div className="space-y-5">
                                <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 dark:border-white/[0.06] dark:bg-white/[0.03]">
                                  <span className="text-sm text-slate-500 dark:text-slate-400">Edad Promedio</span>
                                  <span className="text-lg font-medium text-slate-900 dark:text-slate-100 tabular-nums">{patientDemographics.averageAge || 0} años</span>
                                </div>

                                <div>
                                  <span className="mb-3 block text-xs font-medium text-slate-500 dark:text-slate-400">Distribución de Género</span>
                                  <div className="space-y-2">
                                    <div className="flex items-center gap-3">
                                      <div className="h-2 w-2 rounded-full bg-blue-400" />
                                      <span className="text-sm text-slate-600 dark:text-slate-400">Masculino</span>
                                      <span className="ml-auto text-sm font-medium text-slate-900 dark:text-slate-100 tabular-nums">
                                        {patientDemographics.genderDistribution?.masculino || 0}
                                      </span>
                                    </div>
                                    <div className="flex items-center gap-3">
                                      <div className="h-2 w-2 rounded-full bg-pink-400" />
                                      <span className="text-sm text-slate-600 dark:text-slate-400">Femenino</span>
                                      <span className="ml-auto text-sm font-medium text-slate-900 dark:text-slate-100 tabular-nums">
                                        {patientDemographics.genderDistribution?.femenino || 0}
                                      </span>
                                    </div>
                                  </div>
                                </div>

                                <div>
                                  <span className="mb-3 block text-xs font-medium text-slate-500 dark:text-slate-400">Categorías de Edad</span>
                                  <div className="grid grid-cols-2 gap-2">
                                    {Object.entries(patientDemographics.ageCategories || {}).map(([range, count]: [string, any]) => (
                                      <div key={range} className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-white/[0.06] dark:bg-white/[0.03]">
                                        <span className="text-xs text-slate-600 dark:text-slate-400">{range}</span>
                                        <span className="text-xs font-medium text-slate-900 dark:text-slate-100 tabular-nums">{count}</span>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              </div>
                            </div>
                          </AnimatedChart>
                        </div>
                      </div>
                    )}

                    {activeTab === 'treatments' && (
                      <div className="space-y-5">
                        <h2 className="text-base font-medium text-slate-900 dark:text-slate-100">Análisis de Tratamientos</h2>

                        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                          <AnimatedChart>
                            <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white/80 dark:bg-slate-900/50 backdrop-blur-sm p-5">
                              <h3 className="mb-4 text-sm font-medium text-slate-900 dark:text-slate-100">Volumen de Tratamientos</h3>
                              <ResponsiveContainer width="100%" height={280}>
                                <AreaChart data={reportData}>
                                  <defs>
                                    <linearGradient id="treatmentGradient" x1="0" y1="0" x2="0" y2="1">
                                      <stop offset="5%" stopColor={COLORS.purple} stopOpacity={0.4}/>
                                      <stop offset="95%" stopColor={COLORS.purple} stopOpacity={0}/>
                                    </linearGradient>
                                  </defs>
                                  <CartesianGrid strokeDasharray="3 3" stroke={chartGridStroke} />
                                  <XAxis dataKey="date" stroke={chartAxisStroke} fontSize={12} />
                                  <YAxis stroke={chartAxisStroke} fontSize={12} />
                                  <Tooltip content={<CustomTooltip />} />
                                  <Area 
                                    type="monotone" 
                                    dataKey="treatments" 
                                    stroke={COLORS.purple}
                                    strokeWidth={2}
                                    fill="url(#treatmentGradient)"
                                  />
                                </AreaChart>
                              </ResponsiveContainer>
                            </div>
                          </AnimatedChart>

                          <AnimatedChart>
                            <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white/80 dark:bg-slate-900/50 backdrop-blur-sm p-5">
                              <h3 className="mb-4 text-sm font-medium text-slate-900 dark:text-slate-100">Tratamientos Populares</h3>
                              <ResponsiveContainer width="100%" height={280}>
                                <PieChart>
                                  <Pie
                                    data={treatmentTypes.slice(0, 5).map((t, i) => ({
                                      name: t.name,
                                      value: t.count,
                                      fill: Object.values(COLORS)[i % Object.values(COLORS).length]
                                    }))}
                                    cx="50%"
                                    cy="50%"
                                    outerRadius={90}
                                    dataKey="value"
                                    label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                                    labelLine={true}
                                  >
                                    {treatmentTypes.slice(0, 5).map((_, index) => (
                                      <Cell key={`cell-${index}`} fill={Object.values(COLORS)[index % Object.values(COLORS).length]} />
                                    ))}
                                  </Pie>
                                  <Tooltip content={<CustomTooltip />} />
                                </PieChart>
                              </ResponsiveContainer>
                            </div>
                          </AnimatedChart>
                        </div>

                        <AnimatedChart>
                          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                            <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white/80 dark:bg-slate-900/50 backdrop-blur-sm p-5">
                              <h3 className="mb-3 text-sm font-medium text-slate-900 dark:text-slate-100">Top 5 Tratamientos</h3>
                              <div className="space-y-1">
                                {treatmentTypes.slice(0, 5).map((treatment, index) => (
                                  <div
                                    key={index}
                                    className="flex items-center justify-between rounded-lg px-2 py-2"
                                  >
                                    <div className="flex items-center gap-3">
                                      <div className="flex h-6 w-6 items-center justify-center rounded-md border border-slate-200 bg-slate-50 text-xs font-medium text-slate-500 dark:border-white/[0.06] dark:bg-white/[0.03] dark:text-slate-400">
                                        {index + 1}
                                      </div>
                                      <span className="text-sm font-medium text-slate-900 dark:text-slate-100">{treatment.name}</span>
                                    </div>
                                    <div className="text-right tabular-nums">
                                      <span className="text-sm font-medium text-slate-900 dark:text-slate-100">{treatment.count}</span>
                                      <span className="ml-1 text-xs text-slate-500 dark:text-slate-400">({treatment.percentage}%)</span>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>

                            <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white/80 dark:bg-slate-900/50 backdrop-blur-sm p-5">
                              <h3 className="mb-3 text-sm font-medium text-slate-900 dark:text-slate-100">Ingresos por Tratamiento</h3>
                              <div className="space-y-3">
                                {treatmentTypes.slice(0, 5).map((treatment, index) => (
                                  <div key={index} className="py-1">
                                    <div className="mb-2 flex items-center justify-between gap-3">
                                      <span className="text-sm font-medium text-slate-900 dark:text-slate-100">{treatment.name}</span>
                                      <span className="text-sm font-medium text-teal-600 dark:text-teal-400 tabular-nums">{formatCurrency(treatment.revenue)}</span>
                                    </div>
                                    <div className="h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-white/[0.06]">
                                      <div
                                        className="h-full rounded-full bg-teal-500"
                                        style={{ width: `${treatment.percentage}%` }}
                                      />
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          </div>
                        </AnimatedChart>
                      </div>
                    )}

                    {activeTab === 'patient-data' && (
                      <div className="space-y-5">
                        <h2 className="text-base font-medium text-slate-900 dark:text-slate-100">Análisis de Pacientes</h2>

                        <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white/80 dark:bg-slate-900/50 backdrop-blur-sm p-4">
                          <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
                            <div className="flex flex-wrap gap-3">
                              <label className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                                <span>Ordenar por</span>
                                <select
                                  value={sortBy}
                                  onChange={(e) => setSortBy(e.target.value as any)}
                                  className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-900 focus:outline-none focus:ring-1 focus:ring-teal-500/40 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-slate-100"
                                >
                                  <option value="totalSpent">Gasto Total</option>
                                  <option value="outstandingBalance">Saldo Pendiente</option>
                                  <option value="lastVisit">Última Visita</option>
                                  <option value="treatments"># Tratamientos</option>
                                </select>
                              </label>
                              <label className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                                <span>Filtrar</span>
                                <select
                                  value={filterStatus}
                                  onChange={(e) => setFilterStatus(e.target.value as any)}
                                  className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-900 focus:outline-none focus:ring-1 focus:ring-teal-500/40 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-slate-100"
                                >
                                  <option value="all">Todos</option>
                                  <option value="Con Saldo">Con Saldo</option>
                                  <option value="Al Día">Al Día</option>
                                  <option value="Sin Tratamientos">Sin Tratamientos</option>
                                </select>
                              </label>
                            </div>
                            <button
                              type="button"
                              onClick={async () => {
                                const csv = await ReportsService.exportPatientAnalyticsToCSV(patientAnalytics);
                                const blob = new Blob([csv], { type: 'text/csv' });
                                const url = window.URL.createObjectURL(blob);
                                const a = document.createElement('a');
                                a.href = url;
                                a.download = `patient-analytics-${new Date().toISOString().split('T')[0]}.csv`;
                                a.click();
                              }}
                              className="inline-flex h-8 items-center justify-center gap-2 rounded-lg bg-slate-900 px-3 text-xs font-medium text-white transition-colors hover:bg-slate-700 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200"
                            >
                              <FiDownload className="h-4 w-4" />
                              Exportar CSV
                            </button>
                          </div>
                        </div>

                        {/* Patient Data Table */}
                        <AnimatedChart>
                          <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white/80 dark:bg-slate-900/50 backdrop-blur-sm overflow-hidden">
                            <div className="overflow-x-auto">
                              <table className="min-w-full">
                                <thead className="bg-slate-50 dark:bg-white/[0.03] sticky top-0">
                                  <tr>
                                    {['Paciente', 'Identidad', 'Teléfono', 'Tratamientos', 'Gasto Total', 'Pagado', 'Pendiente', '% Pago', 'Última Visita', 'Estado'].map((header) => (
                                      <th key={header} className="px-4 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
                                        {header}
                                      </th>
                                    ))}
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                                  {patientAnalytics
                                    .filter(p => filterStatus === 'all' || p.status === filterStatus)
                                    .sort((a: any, b: any) => {
                                      switch (sortBy) {
                                        case 'totalSpent':
                                          return b.totalSpent - a.totalSpent;
                                        case 'outstandingBalance':
                                          return b.outstandingBalance - a.outstandingBalance;
                                        case 'treatments':
                                          return b.totalTreatments - a.totalTreatments;
                                        case 'lastVisit':
                                          return new Date(b.lastVisit).getTime() - new Date(a.lastVisit).getTime();
                                        default:
                                          return 0;
                                      }
                                    })
                                    .map((patient: any, index: number) => (
                                      <tr
                                        key={index}
                                        className="hover:bg-slate-50 dark:hover:bg-white/[0.03] transition-colors"
                                      >
                                        <td className="px-4 py-3 whitespace-nowrap">
                                          <div className="flex items-center gap-2">
                                            <div className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-slate-100 text-xs font-medium text-slate-600 dark:border-white/[0.08] dark:bg-white/[0.06] dark:text-slate-300">
                                              {patient.nombre?.charAt(0) || 'P'}
                                            </div>
                                            <span className="font-medium text-slate-900 dark:text-slate-100 text-sm">{patient.nombre}</span>
                                          </div>
                                        </td>
                                        <td className="px-4 py-3 whitespace-nowrap text-sm text-slate-600 dark:text-slate-400">{patient.identidad}</td>
                                        <td className="px-4 py-3 whitespace-nowrap text-sm text-slate-600 dark:text-slate-400">{patient.telefono || 'N/A'}</td>
                                        <td className="px-4 py-3 whitespace-nowrap text-sm font-medium text-slate-900 dark:text-slate-100">{patient.totalTreatments}</td>
                                        <td className="px-4 py-3 whitespace-nowrap text-sm font-semibold text-teal-600 dark:text-teal-400">{formatCurrency(patient.totalSpent)}</td>
                                        <td className="px-4 py-3 whitespace-nowrap text-sm text-green-600 dark:text-green-400">{formatCurrency(patient.totalPaid)}</td>
                                        <td className="px-4 py-3 whitespace-nowrap text-sm text-orange-600 dark:text-orange-400">{formatCurrency(patient.outstandingBalance)}</td>
                                        <td className="px-4 py-3 whitespace-nowrap text-sm font-medium text-slate-900 dark:text-slate-100">{patient.paymentPercentage.toFixed(1)}%</td>
                                        <td className="px-4 py-3 whitespace-nowrap text-sm text-slate-600 dark:text-slate-400">{patient.lastVisit}</td>
                                        <td className="px-4 py-3 whitespace-nowrap">
                                          <span className={`px-3 py-1 rounded-full text-xs font-medium whitespace-nowrap ${
                                            patient.status === 'Al Día' 
                                              ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400' 
                                              : patient.status === 'Con Saldo'
                                              ? 'bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400'
                                              : 'bg-slate-100 text-slate-600 dark:bg-white/[0.06] dark:text-slate-300'
                                          }`}>
                                            {patient.status}
                                          </span>
                                        </td>
                                      </tr>
                                    ))}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        </AnimatedChart>

                        {/* Summary Metrics */}
                        <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
                          <MetricCard
                            title="Ingresos Totales de Pacientes"
                            value={formatCurrency(patientAnalytics.reduce((sum: number, p: any) => sum + p.totalSpent, 0))}
                            subtitle={`${patientAnalytics.length} pacientes`}
                            icon={FiDollarSign}
                          />
                          <MetricCard
                            title="Saldo Pendiente"
                            value={formatCurrency(patientAnalytics.reduce((sum: number, p: any) => sum + p.outstandingBalance, 0))}
                            subtitle={`${patientAnalytics.filter((p: any) => p.outstandingBalance > 0).length} con deuda`}
                            icon={FiAlertCircle}
                          />
                          <MetricCard
                            title="Cobrado"
                            value={formatCurrency(patientAnalytics.reduce((sum: number, p: any) => sum + p.totalPaid, 0))}
                            subtitle={`${((patientAnalytics.reduce((sum: number, p: any) => sum + p.totalPaid, 0) / (patientAnalytics.reduce((sum: number, p: any) => sum + p.totalSpent, 0) || 1)) * 100).toFixed(1)}% de ingresos`}
                            icon={FiCheckCircle}
                          />
                          <MetricCard
                            title="Gasto Promedio"
                            value={formatCurrency(patientAnalytics.length > 0 ? patientAnalytics.reduce((sum: number, p: any) => sum + p.totalSpent, 0) / patientAnalytics.length : 0)}
                            subtitle="Por paciente"
                            icon={FiUsers}
                          />
                        </div>
                      </div>
                    )}

                    {activeTab === 'financial' && (
                      <div className="space-y-5">
                        <div className="flex items-center justify-between gap-3">
                          <h2 className="text-base font-medium text-slate-900 dark:text-slate-100">Transacciones Financieras</h2>
                          <FinancialExportButton getExportData={getExportData} />
                        </div>

                        <AnimatedChart>
                          <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white/80 dark:bg-slate-900/50 backdrop-blur-sm overflow-hidden">
                            <div className="overflow-x-auto">
                              <table className="min-w-full">
                                <thead className="bg-slate-50 dark:bg-white/[0.03] sticky top-0">
                                  <tr>
                                    {['Fecha', 'Paciente', 'Total Pagado', 'Método de Pago', 'Total Neto', 'Tratamiento'].map((header) => (
                                      <th key={header} className="px-4 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
                                        {header}
                                      </th>
                                    ))}
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                                  {financialTransactions.length > 0 ? (
                                    financialTransactions.map((transaction: any, index: number) => (
                                      <tr
                                        key={index}
                                        className={`transition-colors ${transaction.esSaldoPositivo ? 'opacity-50 bg-slate-50 dark:bg-white/[0.03]' : 'hover:bg-slate-50 dark:hover:bg-white/[0.03]'}`}
                                      >
                                        <td className="px-4 py-3 whitespace-nowrap text-sm text-slate-600 dark:text-slate-400">
                                          {transaction.esSaldoPositivo && (
                                            <span className="mr-2 px-2 py-0.5 rounded-full text-xs bg-slate-100 text-slate-600 dark:bg-white/[0.06] dark:text-slate-300">
                                              Saldo Positivo aplicado
                                            </span>
                                          )}
                                          {transaction.esPagoAdelantado && (
                                            <span className="mr-2 px-2 py-0.5 rounded-full text-xs bg-teal-100 dark:bg-teal-900/40 text-teal-700 dark:text-teal-300">
                                              Pago Adelantado
                                            </span>
                                          )}
                                          {transaction.fecha ? new Date(transaction.fecha).toLocaleDateString('es-HN') : 'N/A'}
                                        </td>
                                        <td className="px-4 py-3 whitespace-nowrap">
                                          <div className="flex items-center gap-2">
                                            <div className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-slate-100 text-xs font-medium text-slate-600 dark:border-white/[0.08] dark:bg-white/[0.06] dark:text-slate-300">
                                              {transaction.paciente?.charAt(0) || 'P'}
                                            </div>
                                            <span className="font-medium text-slate-900 dark:text-slate-100 text-sm">{transaction.paciente}</span>
                                          </div>
                                        </td>
                                        <td className="px-4 py-3 whitespace-nowrap text-sm font-semibold text-teal-600 dark:text-teal-400">
                                          {formatCurrency(typeof transaction.totalPagado === 'number' ? transaction.totalPagado : Number(transaction.totalPagado) || 0)}
                                          {transaction.esSaldoPositivo && <span className="ml-1 text-xs text-slate-400 dark:text-slate-500">(referencia)</span>}
                                        </td>
                                        <td className="px-4 py-3 whitespace-nowrap">
                                          <span className={`px-3 py-1 rounded-full text-xs font-medium whitespace-nowrap ${
                                            transaction.metodoPago === 'Efectivo' || transaction.metodoPago === 'efectivo'
                                              ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400' 
                                              : transaction.metodoPago === 'Tarjeta' || transaction.metodoPago === 'tarjeta_credito' || transaction.metodoPago === 'tarjeta_debito'
                                              ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400'
                                              : transaction.metodoPago === 'Transferencia' || transaction.metodoPago === 'transferencia'
                                              ? 'bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400'
                                              : transaction.metodoPago === 'Depósito Bancario' || transaction.metodoPago === 'deposito_bancario' || transaction.metodoPago === 'Extra BAC 6meses' || transaction.metodoPago === 'extra_bac_6meses' || transaction.metodoPago === 'Extra BAC 3meses' || transaction.metodoPago === 'extra_bac_3meses' || transaction.metodoPago === 'Extra BAC 9meses' || transaction.metodoPago === 'extra_bac_9meses'
                                              ? 'bg-pink-100 text-pink-700 dark:bg-pink-900/30 dark:text-pink-400'
                                              : 'bg-slate-100 text-slate-600 dark:bg-white/[0.06] dark:text-slate-300'
                                          }`}>
                                            {PaymentService.formatPaymentMethod(transaction.metodoPago)}
                                          </span>
                                        </td>
                                        <td className="px-4 py-3 whitespace-nowrap text-sm font-semibold text-indigo-600 dark:text-indigo-400">
                                          {formatCurrency(transaction.totalNeto)}
                                          {transaction.monedaOriginal && transaction.monedaOriginal !== transaction.moneda && (
                                            <span className="text-xs text-slate-500 dark:text-slate-400 ml-1">({transaction.monedaOriginal})</span>
                                          )}
                                        </td>
                                        <td className="px-4 py-3 whitespace-nowrap text-sm text-slate-600 dark:text-slate-400">
                                          {transaction.tratamiento}
                                        </td>
                                      </tr>
                                    ))
                                  ) : (
                                    <tr>
                                      <td colSpan={6} className="px-4 py-12 text-center text-slate-500 dark:text-slate-400">
                                        No hay transacciones en este período
                                      </td>
                                    </tr>
                                  )}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        </AnimatedChart>

                        <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
                          <MetricCard
                            title="Ingresos Totales"
                            value={formatCurrency(cashFinancialTransactions.reduce((sum: number, t: any) => sum + t.totalPagado, 0))}
                            subtitle="Este período (efectivo recibido)"
                            icon={FiDollarSign}
                          />
                          <MetricCard
                            title="Transacciones"
                            value={String(cashFinancialTransactions.length)}
                            subtitle="Total de pagos"
                            icon={FiCheckCircle}
                          />
                          <MetricCard
                            title="Promedio por Pago"
                            value={formatCurrency(cashFinancialTransactions.length > 0 ? cashFinancialTransactions.reduce((sum: number, t: any) => sum + t.totalPagado, 0) / cashFinancialTransactions.length : 0)}
                            subtitle="Por transacción"
                            icon={FiTrendingUp}
                          />
                          <MetricCard
                            title="Pacientes Únicos"
                            value={String(new Set(cashFinancialTransactions.map((t: any) => t.paciente)).size)}
                            subtitle="Con pagos en período"
                            icon={FiUsers}
                          />
                        </div>

                        <AnimatedChart>
                          <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white/80 dark:bg-slate-900/50 backdrop-blur-sm overflow-hidden">
                            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-white/[0.08]">
                              <h3 className="text-sm font-medium text-slate-900 dark:text-slate-100">Ingresos Mensuales</h3>
                              <label className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                                <span>Año</span>
                                <select
                                  value={selectedYear}
                                  onChange={(e) => setSelectedYear(Number(e.target.value))}
                                  className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-900 focus:outline-none focus:ring-1 focus:ring-teal-500/40 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-slate-100"
                                >
                                  {[...Array(11)].map((_, i) => {
                                    const year = new Date().getFullYear() - i;
                                    return <option key={year} value={year}>{year}</option>;
                                  })}
                                </select>
                              </label>
                            </div>
                            <div className="overflow-x-auto">
                              <table className="min-w-full">
                                <thead className="bg-slate-50 dark:bg-white/[0.03]">
                                  <tr>
                                    {['Mes', 'Total Pagado', 'Método de Pago', 'Total Neto', 'Comision'].map((header) => (
                                      <th key={header} className="px-4 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
                                        {header}
                                      </th>
                                    ))}
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                                  {monthlyIncome.length > 0 ? (
                                    monthlyIncome.map((month: any, index: number) => {
                                      const primaryMethod = Object.entries(month.paymentMethods)[0];
                                      return (
                                        <tr
                                          key={index}
                                          className="hover:bg-slate-50 dark:hover:bg-white/[0.03] transition-colors"
                                        >
                                          <td className="px-4 py-3 whitespace-nowrap text-sm font-medium text-slate-900 dark:text-slate-100">
                                            {month.month}
                                          </td>
                                          <td className="px-4 py-3 whitespace-nowrap text-sm font-semibold text-teal-600 dark:text-teal-400">
                                            {formatCurrency(month.totalPagado)}
                                          </td>
                                          <td className="px-4 py-3 whitespace-nowrap">
                                            <span className={`px-3 py-1 rounded-full text-xs font-medium whitespace-nowrap ${
                                              (primaryMethod?.[1] as any)?.total > 0
                                                ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400'
                                                : 'bg-slate-100 text-slate-600 dark:bg-white/[0.06] dark:text-slate-300'
                                            }`}>
                                              {primaryMethod?.[0] || 'N/A'}
                                            </span>
                                          </td>
                                          <td className="px-4 py-3 whitespace-nowrap text-sm font-semibold text-indigo-600 dark:text-indigo-400">
                                            {formatCurrency(month.totalNeto)}
                                          </td>
                                          <td className="px-4 py-3 whitespace-nowrap text-sm text-red-600 dark:text-red-400">
                                            {formatCurrency(month.comision)}
                                          </td>
                                        </tr>
                                      );
                                    })
                                  ) : (
                                    <tr>
                                      <td colSpan={5} className="px-4 py-12 text-center text-slate-500 dark:text-slate-400">
                                        No hay datos mensuales en este período
                                      </td>
                                    </tr>
                                  )}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        </AnimatedChart>
                      </div>
                    )}

                    {activeTab === 'promotions' && (
                      <div className="space-y-5">
                        <h2 className="text-base font-medium text-slate-900 dark:text-slate-100">Descuentos y Promociones</h2>

                        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
                          <MetricCard
                            title="Promociones Activas"
                            value="5"
                            subtitle="Actualmente vigentes"
                            icon={FiCheckCircle}
                          />
                          <MetricCard
                            title="Descuentos Aplicados"
                            value={formatCurrency(8450)}
                            subtitle="Este período"
                            icon={FiShield}
                          />
                          <MetricCard
                            title="Pacientes Beneficiados"
                            value="127"
                            subtitle="Únicos pacientes"
                            icon={FiUsers}
                          />
                          <MetricCard
                            title="Ahorro Promedio"
                            value={formatCurrency(66.50)}
                            subtitle="Por paciente"
                            icon={FiTrendingUp}
                          />
                        </div>

                        <AnimatedChart>
                          <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white/80 dark:bg-slate-900/50 backdrop-blur-sm p-5">
                            <h3 className="mb-4 text-sm font-medium text-slate-900 dark:text-slate-100">Rendimiento de Promociones</h3>
                            <ResponsiveContainer width="100%" height={320}>
                              <BarChart data={[
                                { promotion: 'Limpieza 20%', usos: 45, descuento: 2250, ingresos: 9000 },
                                { promotion: 'Estudiante 15%', usos: 32, descuento: 1800, ingresos: 10200 },
                                { promotion: 'Familiar 10%', usos: 28, descuento: 1400, ingresos: 12600 },
                                { promotion: 'Primer Paciente 25%', usos: 22, descuento: 2750, ingresos: 8250 }
                              ]}>
                                <CartesianGrid strokeDasharray="3 3" stroke={chartGridStroke} />
                                <XAxis dataKey="promotion" stroke={chartAxisStroke} fontSize={11} angle={-15} textAnchor="end" />
                                <YAxis stroke={chartAxisStroke} fontSize={12} />
                                <Tooltip content={<CustomTooltip formatter={(v: number) => typeof v === 'number' && v > 100 ? formatCurrency(v) : v} />} />
                                <Bar dataKey="descuento" fill={COLORS.red} name="Descuento" radius={[4, 4, 0, 0]} />
                                <Bar dataKey="ingresos" fill={COLORS.green} name="Ingresos" radius={[4, 4, 0, 0]} />
                              </BarChart>
                            </ResponsiveContainer>
                          </div>
                        </AnimatedChart>

                        <AnimatedChart>
                          <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white/80 dark:bg-slate-900/50 backdrop-blur-sm overflow-hidden">
                            <div className="overflow-x-auto">
                              <table className="min-w-full">
                                <thead className="bg-slate-50 dark:bg-white/[0.03]">
                                  <tr>
                                    {['Promoción', 'Tipo', 'Descuento', 'Usos', 'Ahorro', 'Estado'].map((header) => (
                                      <th key={header} className="px-4 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400">
                                        {header}
                                      </th>
                                    ))}
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                                  {[
                                    { promocion: 'Limpieza Dental', tipo: 'Porcentaje', descuento: '20%', usos: 45, ahorro: 2250, estado: 'Activa' },
                                    { promocion: 'Descuento Estudiante', tipo: 'Porcentaje', descuento: '15%', usos: 32, ahorro: 1800, estado: 'Activa' },
                                    { promocion: 'Paquete Familiar', tipo: 'Porcentaje', descuento: '10%', usos: 28, ahorro: 1400, estado: 'Activa' },
                                    { promocion: 'Primer Paciente', tipo: 'Porcentaje', descuento: '25%', usos: 22, ahorro: 2750, estado: 'Activa' },
                                    { promocion: 'Blanqueamiento', tipo: 'Fijo', descuento: 'L. 500', usos: 15, ahorro: 7500, estado: 'Pausada' }
                                  ].map((item, index) => (
                                    <tr
                                      key={index}
                                      className="hover:bg-slate-50 dark:hover:bg-white/[0.03] transition-colors"
                                    >
                                      <td className="px-4 py-3 whitespace-nowrap">
                                        <div className="flex items-center gap-2">
                                          <FiGift className="h-4 w-4 text-slate-400" />
                                          <span className="font-medium text-slate-900 dark:text-slate-100">{item.promocion}</span>
                                        </div>
                                      </td>
                                      <td className="px-4 py-3 whitespace-nowrap text-sm text-slate-600 dark:text-slate-400">{item.tipo}</td>
                                      <td className="px-4 py-3 whitespace-nowrap text-sm font-semibold text-teal-600 dark:text-teal-400">{item.descuento}</td>
                                      <td className="px-4 py-3 whitespace-nowrap text-sm font-medium text-slate-900 dark:text-slate-100">{item.usos}</td>
                                      <td className="px-4 py-3 whitespace-nowrap text-sm text-slate-600 dark:text-slate-400">{formatCurrency(item.ahorro)}</td>
                                      <td className="px-4 py-3 whitespace-nowrap">
                                        <span className={`px-3 py-1 rounded-full text-xs font-medium ${
                                          item.estado === 'Activa' 
                                            ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400' 
                                            : 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400'
                                        }`}>
                                          {item.estado}
                                        </span>
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        </AnimatedChart>
                      </div>
                    )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
  );
}
