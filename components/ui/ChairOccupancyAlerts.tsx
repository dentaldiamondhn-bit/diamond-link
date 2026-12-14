'use client';

import Link from 'next/link';
import { AlertTriangle, Armchair, CalendarClock, CheckCircle2, ChevronRight, Clock, UserRound } from 'lucide-react';

interface Chair {
  id: number;
  name: string;
  status: 'occupied' | 'available';
  patientName?: string;
  until?: string;
  nextTime?: string;
}

interface Alert {
  id: string;
  type: 'overdue' | 'pending' | 'confirmation';
  message: string;
  amount?: string;
  action: string;
  href?: string;
}

interface UpcomingEventPreview {
  id: string;
  patientName: string;
  timeRange: string;
  doctor?: string;
  cubiculo?: number;
  isConcurrent: boolean;
}

interface ChairOccupancyAlertsProps {
  chairs: Chair[];
  financialAlerts: Alert[];
  upcomingEventPreviews?: UpcomingEventPreview[];
  loading?: boolean;
}

const getAlertIcon = (type: Alert['type']) => {
  switch (type) {
    case 'overdue': return AlertTriangle;
    case 'pending': return Clock;
    case 'confirmation': return CheckCircle2;
  }
};

const getAlertIconClass = (type: Alert['type']) => {
  switch (type) {
    case 'overdue': return 'text-rose-400';
    case 'pending': return 'text-amber-400';
    case 'confirmation': return 'text-teal-400';
  }
};

export function ChairOccupancyAlerts({ chairs, financialAlerts, upcomingEventPreviews = [], loading = false }: ChairOccupancyAlertsProps) {
  if (loading) {
    return (
      <div className="space-y-5 animate-pulse">
        {/* Alertas Financieras skeleton */}
        <div className="h-5 w-40 rounded bg-slate-100 dark:bg-slate-800" />
        <div className="space-y-2.5">{[1, 2, 3].map((i) => <div key={i} className="h-11 rounded-xl bg-slate-100 dark:bg-slate-800" />)}</div>
        {/* Próximas citas skeleton */}
        <div className="h-5 w-44 rounded bg-slate-100 dark:bg-slate-800" />
        <div className="space-y-2">{[1, 2].map((i) => <div key={i} className="h-14 rounded-xl bg-slate-100 dark:bg-slate-800" />)}</div>
        {/* Ocupación de Cubículos skeleton */}
        <div className="h-5 w-48 rounded bg-slate-100 dark:bg-slate-800" />
        <div className="grid grid-cols-2 gap-2.5">{[1, 2].map((i) => <div key={i} className="h-16 rounded-xl bg-slate-100 dark:bg-slate-800" />)}</div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* 1. Alertas Financieras (top) */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <CalendarClock size={16} className="text-slate-400" />
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">Alertas Financieras</h3>
          </div>
          <span className="text-[10px] text-slate-500 dark:text-slate-400">{financialAlerts.length} alertas</span>
        </div>

        <div className="space-y-2.5">
          {financialAlerts.map((alert) => {
            const Icon = getAlertIcon(alert.type);
            const iconClass = getAlertIconClass(alert.type);
            const href = alert.href || (alert.action === 'Ver reportes' ? '/reports' : '/calendario');
            return (
              <Link
                key={alert.id}
                href={href}
                className="flex items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/80 px-3.5 py-2.5 transition-[background,border] duration-150 hover:bg-slate-100/80 dark:border-white/[0.07] dark:bg-white/[0.03] dark:hover:bg-white/[0.06]"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <Icon size={15} className={`shrink-0 ${iconClass}`} />
                  <p className="truncate text-sm text-slate-700 dark:text-slate-200">
                    <span>{alert.message}</span>
                    {alert.amount ? <span className="ml-1 font-semibold text-slate-900 dark:text-slate-100">{alert.amount}</span> : null}
                  </p>
                </div>
                <ChevronRight size={16} className="shrink-0 text-slate-400" />
              </Link>
            );
          })}
        </div>
      </div>

      {/* 2. Próximas citas (middle) - separated by hairline */}
      {upcomingEventPreviews.length > 0 && (
        <div className="border-t border-slate-200/80 pt-3.5 mt-3.5 dark:border-white/[0.06]">
          <div className="flex items-center gap-2 mb-3">
            <CalendarClock size={16} className="text-slate-400" />
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">Próximas citas</h3>
          </div>
          <div className="space-y-2">
            {upcomingEventPreviews.map((event) => (
              <div
                key={event.id}
                className="rounded-xl border border-slate-200/80 bg-slate-50/80 px-3 py-2.5 dark:border-white/[0.07] dark:bg-white/[0.03]"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-teal-200/80 bg-teal-50/80 text-teal-600 dark:border-teal-500/30 dark:bg-teal-500/10">
                      <UserRound size={14} />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">{event.patientName}</p>
                      <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">{event.timeRange}{event.doctor ? ` · ${event.doctor}` : ''}</p>
                    </div>
                  </div>
                  {event.isConcurrent && event.cubiculo && (
                    <span className="shrink-0 inline-flex items-center gap-1 rounded-full border border-cyan-200/80 bg-cyan-50/80 px-2 py-0.5 text-[10px] font-semibold text-cyan-700 dark:border-cyan-500/30 dark:bg-cyan-500/10 dark:text-cyan-200">
                      Cubículo {event.cubiculo}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 3. Ocupación de Cubículos (bottom) - compact 2-column mini-grid */}
      <div className="border-t border-slate-200/80 pt-3.5 mt-3.5 dark:border-white/[0.06]">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <Armchair size={16} className="text-slate-400" />
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">Ocupación de Cubículos</h3>
          </div>
          <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2.5 py-1">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
            <span className="text-[10px] font-medium text-emerald-500 dark:text-emerald-400">En vivo</span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          {chairs.map((chair) => {
            const occupied = chair.status === 'occupied';
            const context = occupied
              ? `${chair.patientName || 'Paciente sin nombre'}${chair.until ? ` · hasta ${chair.until}` : ''}`
              : chair.nextTime
                ? `Próxima: ${chair.nextTime}`
                : 'Sin citas asignadas';
            return (
              <div
                key={chair.id}
                className="rounded-xl border border-slate-200/80 bg-slate-50/80 px-3 py-2 dark:border-white/[0.07] dark:bg-white/[0.03]"
              >
                <div className="flex items-center justify-between gap-1.5">
                  <p className="whitespace-nowrap text-xs font-medium text-slate-800 dark:text-slate-100">{chair.name}</p>
                  <span className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                    occupied
                      ? 'border-teal-500/20 bg-teal-500/10 text-teal-600 dark:text-teal-400'
                      : 'border-slate-200 bg-white/70 text-slate-500 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-400'
                  }`}>
                    <span className={`h-1.5 w-1.5 rounded-full ${occupied ? 'bg-teal-400 animate-pulse' : 'bg-slate-400'}`} />
                    {occupied ? 'En consulta' : 'Disponible'}
                  </span>
                </div>
                <p className="mt-1 truncate text-[11px] text-slate-500 dark:text-slate-400">{context}</p>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
