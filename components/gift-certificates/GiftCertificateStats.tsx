'use client';

import { AlarmClock, CheckCircle2, Gift, Ticket, XCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatGiftAmount } from '@/lib/giftCertificates/domain';
import type { GiftCertificateSummary } from '@/lib/giftCertificates/dashboard';

interface GiftCertificateStatsProps {
  summary: GiftCertificateSummary;
  loading: boolean;
  className?: string;
}

interface StatCardProps {
  label: string;
  value: string;
  hint?: string;
  icon: React.ReactNode;
  iconClassName: string;
  loading: boolean;
}

function StatCard({ label, value, hint, icon, iconClassName, loading }: StatCardProps) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/[0.08] dark:bg-slate-900/50">
      <div className="flex items-center gap-2">
        <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-xl', iconClassName)}>
          {icon}
        </span>
        <span className="whitespace-nowrap text-xs font-medium uppercase tracking-tight text-slate-500 dark:text-slate-400">
          {label}
        </span>
      </div>
      {loading ? (
        <div className="mt-3 h-7 w-20 animate-pulse rounded bg-slate-200 dark:bg-slate-700" aria-hidden />
      ) : (
        <p className="mt-2 text-xl font-semibold text-slate-900 dark:text-slate-100">{value}</p>
      )}
      {hint && !loading && (
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{hint}</p>
      )}
    </div>
  );
}

export function GiftCertificateStats({ summary, loading, className }: GiftCertificateStatsProps) {
  return (
    <div className={cn('grid grid-cols-2 gap-3 lg:grid-cols-6', className)}>
      <StatCard
        label="Totales"
        value={String(summary.totalCount)}
        icon={<Ticket size={16} />}
        iconClassName="bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
        loading={loading}
      />
      <StatCard
        label="Activas"
        value={String(summary.activeCount)}
        hint={loading ? undefined : formatGiftAmount(summary.activeAmountHnl)}
        icon={<CheckCircle2 size={16} />}
        iconClassName="bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300"
        loading={loading}
      />
      <StatCard
        label="Redimidas"
        value={String(summary.redeemedCount)}
        hint={loading ? undefined : formatGiftAmount(summary.redeemedAmountHnl)}
        icon={<Gift size={16} />}
        iconClassName="bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300"
        loading={loading}
      />
      <StatCard
        label="Vencidas"
        value={String(summary.expiredCount)}
        icon={<AlarmClock size={16} />}
        iconClassName="bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300"
        loading={loading}
      />
      <StatCard
        label="Canceladas"
        value={String(summary.cancelledCount)}
        icon={<XCircle size={16} />}
        iconClassName="bg-slate-200 text-slate-600 dark:bg-slate-700/60 dark:text-slate-300"
        loading={loading}
      />
      <StatCard
        label="Por vencer"
        hint={loading ? undefined : 'Próx. 7 días'}
        value={String(summary.expiringSoonCount)}
        icon={<AlarmClock size={16} />}
        iconClassName="bg-teal-100 text-teal-700 dark:bg-teal-900/40 dark:text-teal-300"
        loading={loading}
      />
    </div>
  );
}
