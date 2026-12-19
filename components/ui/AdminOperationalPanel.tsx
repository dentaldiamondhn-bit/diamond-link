'use client';

import { Users, AlertTriangle, CalendarClock, TrendingUp, Armchair, CheckCircle2, Clock, Package } from 'lucide-react';

const formatHNL = (amount: number) => {
  try {
    return `L ${amount.toLocaleString('es-HN', { minimumFractionDigits: 2 })}`;
  } catch {
    try {
      return `L ${amount.toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
    } catch {
      return `L ${amount.toFixed(2)}`;
    }
  }
};

interface DoctorProductivity {
  doctorName: string;
  specialty: string;
  appointmentsToday: number;
  monthlyRevenueHNL: number;
}

interface CubicleUtilization {
  cubiculo1: { occupiedMinutes: number; totalMinutes: number; percent: number };
  cubiculo2: { occupiedMinutes: number; totalMinutes: number; percent: number };
}

interface AdminOperationalPanelProps {
  cobrosPendientesHoy: { count: number; totalOutstandingHNL: number };
  citasSinConfirmarManana: { count: number };
  inventarioAlerts: { lowStockCount: number; outOfStockCount: number; items: any[] };
  doctorProductivity: DoctorProductivity[];
  cubicleUtilization: CubicleUtilization;
  loading?: boolean;
}

export function AdminOperationalPanel({
  cobrosPendientesHoy,
  citasSinConfirmarManana,
  inventarioAlerts,
  doctorProductivity,
  cubicleUtilization,
  loading = false,
}: AdminOperationalPanelProps) {
  const clinicAverageRevenue = doctorProductivity.length > 0
    ? doctorProductivity.reduce((sum, d) => sum + d.monthlyRevenueHNL, 0) / doctorProductivity.length
    : 0;

  // Top earners first: monthly revenue desc, then today's activity desc, then name.
  const sortedDoctors = [...doctorProductivity].sort((a, b) => {
    if (b.monthlyRevenueHNL !== a.monthlyRevenueHNL) return b.monthlyRevenueHNL - a.monthlyRevenueHNL;
    if (b.appointmentsToday !== a.appointmentsToday) return b.appointmentsToday - a.appointmentsToday;
    return a.doctorName.localeCompare(b.doctorName, 'es');
  });

  if (loading) {
    return (
      <div className="space-y-3 animate-pulse">
        {/* Tier 1: Alertas Operativas skeleton */}
        <div className="h-5 w-56 rounded bg-slate-100 dark:bg-slate-800" />
        <div className="space-y-1.5">{[1, 2, 3].map((i) => <div key={i} className="h-8 rounded-xl bg-slate-100 dark:bg-slate-800" />)}</div>
        {/* Tier 2: Rendimiento por Doctor skeleton */}
        <div className="h-5 w-60 rounded bg-slate-100 dark:bg-slate-800" />
        <div className="space-y-1.5">{[1, 2, 3].map((i) => <div key={i} className="h-[52px] rounded-xl bg-slate-100 dark:bg-slate-800" />)}</div>
        {/* Tier 3: Capacidad de Cubículos skeleton */}
        <div className="h-5 w-56 rounded bg-slate-100 dark:bg-slate-800" />
        <div className="grid grid-cols-2 gap-2.5">{[1, 2].map((i) => <div key={i} className="h-12 rounded-xl bg-slate-100 dark:bg-slate-800" />)}</div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Tier 1: Alertas Operativas */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-2">
            <AlertTriangle size={16} className="text-rose-400" />
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">Alertas Operativas</h3>
          </div>
        </div>
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-3 rounded-xl border border-rose-200/80 bg-rose-50/80 px-2.5 py-1.5 dark:border-rose-500/20 dark:bg-rose-500/10">
            <div className="flex items-center gap-2">
              <CalendarClock size={14} className="text-rose-500" />
              <p className="text-xs text-slate-700 dark:text-slate-200">
                Cobros pendientes hoy:
                <span className="ml-1 font-semibold text-rose-600 dark:text-rose-400">
                  {cobrosPendientesHoy.count} ({formatHNL(cobrosPendientesHoy.totalOutstandingHNL)})
                </span>
              </p>
            </div>
          </div>
          <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-200/80 bg-amber-50/80 px-2.5 py-1.5 dark:border-amber-500/20 dark:bg-amber-500/10">
            <div className="flex items-center gap-2">
              <CalendarClock size={14} className="text-amber-500" />
              <p className="text-xs text-slate-700 dark:text-slate-200">
                Citas sin confirmar mañana:
                <span className="ml-1 font-semibold text-amber-600 dark:text-amber-400">{citasSinConfirmarManana.count}</span>
              </p>
            </div>
          </div>
          <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200/80 bg-emerald-50/80 px-2.5 py-1.5 dark:border-emerald-500/20 dark:bg-emerald-500/10">
            <div className="flex items-center gap-2">
              <Package size={14} className="text-emerald-500" />
              <p className="text-xs text-slate-700 dark:text-slate-200">
                Insumos bajo stock mínimo:
                <span className="ml-1 font-semibold text-emerald-600 dark:text-emerald-400">
                  {inventarioAlerts.lowStockCount} ({inventarioAlerts.outOfStockCount} agotados)
                </span>
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Tier 2: Rendimiento por Doctor */}
      <div className="border-t border-slate-200/80 pt-2.5 mt-2.5 dark:border-white/[0.06]">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-2">
            <Users size={16} className="text-slate-400" />
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">Rendimiento por Doctor</h3>
          </div>
          <span className="text-[10px] text-slate-500 dark:text-slate-400">{doctorProductivity.length} activos</span>
        </div>
        <div
          className="custom-scrollbar max-h-[168px] space-y-1.5 overflow-y-auto pr-1"
          tabIndex={0}
          role="region"
          aria-label="Rendimiento por doctor"
        >
          {sortedDoctors.length === 0 ? (
            <div className="text-center py-3 text-slate-500 dark:text-slate-400 text-xs">
              No hay doctores activos registrados
            </div>
          ) : (
            sortedDoctors.map((doctor, index) => {
              const progressPercent = clinicAverageRevenue > 0
                ? Math.min(100, Math.round((doctor.monthlyRevenueHNL / clinicAverageRevenue) * 100))
                : 0;
              return (
                <div key={index} className="rounded-xl border border-slate-200/80 bg-slate-50/80 px-2.5 py-2 dark:border-white/[0.07] dark:bg-white/[0.03]">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-teal-200/80 bg-teal-50/80 text-teal-600 dark:border-teal-500/30 dark:bg-teal-500/10">
                        <Users size={11} />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium leading-tight text-slate-900 dark:text-slate-100">{doctor.doctorName}</p>
                        <p className="truncate text-[10px] leading-tight text-slate-500 dark:text-slate-400">{doctor.specialty}</p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2.5 text-[10px]">
                      <span className="text-slate-500 dark:text-slate-400">
                        <CalendarClock size={10} className="inline" /> {doctor.appointmentsToday} hoy
                      </span>
                      <span className="text-slate-500 dark:text-slate-400">
                        {formatHNL(doctor.monthlyRevenueHNL)}/mes
                      </span>
                    </div>
                  </div>
                  <div className="h-1 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-teal-500 rounded-full transition-all duration-300"
                      style={{ width: `${progressPercent}%` }}
                    />
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Tier 3: Capacidad de Cubículos */}
      <div className="border-t border-slate-200/80 pt-2.5 mt-2.5 dark:border-white/[0.06]">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-2">
            <Armchair size={16} className="text-slate-400" />
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">Capacidad de Cubículos</h3>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          {[
            { id: 1, name: 'Cubículo 1', data: cubicleUtilization.cubiculo1 },
            { id: 2, name: 'Cubículo 2', data: cubicleUtilization.cubiculo2 },
          ].map((cubiculo) => {
            const occupied = cubiculo.data.occupiedMinutes > 0;
            const percent = cubiculo.data.percent;
            return (
              <div
                key={cubiculo.id}
                className="rounded-xl border border-slate-200/80 bg-slate-50/80 px-2.5 py-1.5 dark:border-white/[0.07] dark:bg-white/[0.03]"
              >
                <div className="flex items-center justify-between gap-1.5">
                  <p className="whitespace-nowrap text-xs font-medium text-slate-800 dark:text-slate-100">{cubiculo.name}</p>
                  <span className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                    occupied
                      ? 'border-teal-500/20 bg-teal-500/10 text-teal-600 dark:text-teal-400'
                      : 'border-slate-200 bg-white/70 text-slate-500 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-400'
                  }`}>
                    <span className={`h-1.5 w-1.5 rounded-full ${occupied ? 'bg-teal-400 animate-pulse' : 'bg-slate-400'}`} />
                    {occupied ? 'En consulta' : 'Disponible'}
                  </span>
                </div>
                <div className="mt-1 flex items-center justify-between">
                  <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                    {cubiculo.data.occupiedMinutes} min / {cubiculo.data.totalMinutes} min
                  </p>
                  <span className="text-xs font-semibold text-teal-600 dark:text-teal-400 bg-teal-50 dark:bg-teal-500/10 px-1.5 py-0.5 rounded">
                    {percent}%
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}