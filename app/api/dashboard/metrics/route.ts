import { NextRequest, NextResponse } from 'next/server';
import { auth, clerkClient } from '@clerk/nextjs/server';
import { createServerServiceClient } from '@/lib/supabase/server';
import { calendarAliasIdsAsync } from '@/lib/calendarDevBridge';
import { ReportsService } from '@/services/reportsService';

export const runtime = 'nodejs';

type RangeKey = 'current_month' | '30d' | '6m' | '1y';

// Clinic-local calendar (payments are filtered/grouped by fecha_pago local dates,
// matching how /reportes and the payments ledger store dates).
const CLINIC_TIME_ZONE = 'America/Tegucigalpa';

function getClinicTodayKey(now: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: CLINIC_TIME_ZONE }).format(now);
  } catch {
    return now.toISOString().split('T')[0];
  }
}

function isRangeKey(value: string | null): value is RangeKey {
  return value === 'current_month' || value === '30d' || value === '6m' || value === '1y';
}

function toDateKey(date: Date): string {
  return date.toISOString().split('T')[0];
}

function startOfMonth(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
}

function endOfMonth(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0));
}

function addDays(date: Date, days: number): Date {
  const d = new Date(date);
  d.setUTCDate(d.getUTCDate() + days);
  return d;
}

function addMonths(date: Date, months: number): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1));
}

function monthKey(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

function monthLabel(date: Date): string {
  const labels = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  return `${labels[date.getUTCMonth()]} ${String(date.getUTCFullYear()).slice(-2)}`;
}

function getRangeWindow(range: RangeKey, clinicTodayKey: string): { startDate: string; endDate: string; granularity: 'day' | 'month' } {
  // Anchor "today" at UTC midnight of the clinic-local date so every derived
  // key (addDays/months, startOfMonth…) stays on the intended local dates.
  const today = new Date(`${clinicTodayKey}T00:00:00.000Z`);
  switch (range) {
    case '30d':
      return { startDate: toDateKey(addDays(today, -29)), endDate: toDateKey(today), granularity: 'day' };
    case '6m':
      return { startDate: toDateKey(startOfMonth(addMonths(today, -5))), endDate: toDateKey(endOfMonth(today)), granularity: 'month' };
    case '1y':
      return { startDate: toDateKey(startOfMonth(addMonths(today, -11))), endDate: toDateKey(endOfMonth(today)), granularity: 'month' };
    case 'current_month':
    default:
      return { startDate: toDateKey(startOfMonth(today)), endDate: toDateKey(endOfMonth(today)), granularity: 'day' };
  }
}

async function getScheduledAppointmentsSeries(startDate: string, endDate: string, userId: string): Promise<Array<{ date: string; citasProgramadas: number }>> {
  const supabase = createServerServiceClient();
  const aliasIds = await calendarAliasIdsAsync(userId);

  const { data: inviteeRows } = await supabase
    .from('event_invitees')
    .select('event_id')
    .in('user_id', aliasIds);

  const inviteeEventIds = (inviteeRows ?? [])
    .map((r) => Number(r.event_id))
    .filter((n) => Number.isFinite(n));

  const orParts = [`user_id.in.(${aliasIds.join(',')})`];
  if (inviteeEventIds.length > 0) {
    orParts.push(`id.in.(${inviteeEventIds.join(',')})`);
  }

  const { data, error } = await supabase
    .from('events')
    .select('date,status')
    .or(orParts.join(','))
    .gte('date', startDate)
    .lte('date', endDate)
    .neq('status', 'cancelled');

  if (error) throw error;

  const counts = new Map<string, number>();
  for (const row of data || []) {
    const key = String(row.date || '').slice(0, 10);
    if (!key) continue;
    counts.set(key, (counts.get(key) || 0) + 1);
  }

  const series: Array<{ date: string; citasProgramadas: number }> = [];
  const cursor = new Date(`${startDate}T00:00:00.000Z`);
  const end = new Date(`${endDate}T00:00:00.000Z`);
  for (let d = new Date(cursor); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
    const key = toDateKey(d);
    series.push({ date: key, citasProgramadas: counts.get(key) || 0 });
  }
  return series;
}

function aggregateSeries(
  cashSeries: Array<{ date: string; ingresos: number }>,
  appointmentSeries: Array<{ date: string; citasProgramadas: number }>,
  granularity: 'day' | 'month'
) {
  if (granularity === 'day') {
    const apptByDate = new Map(appointmentSeries.map((p) => [p.date, p.citasProgramadas]));
    return cashSeries.map((p) => {
      const ingresos = Number(p.ingresos || 0);
      return {
        date: p.date,
        label: p.date.slice(8, 10) + '/' + p.date.slice(5, 7),
        ingresos,
        egresos: null as number | null,
        flujoNeto: ingresos,
        citasProgramadas: apptByDate.get(p.date) || 0,
      };
    });
  }

  const buckets = new Map<string, { date: string; label: string; ingresos: number; citasProgramadas: number }>();
  for (const p of cashSeries) {
    const d = new Date(`${p.date}T00:00:00.000Z`);
    const key = monthKey(d);
    const bucket = buckets.get(key) || { date: `${key}-01`, label: monthLabel(d), ingresos: 0, citasProgramadas: 0 };
    bucket.ingresos += Number(p.ingresos || 0);
    buckets.set(key, bucket);
  }
  for (const p of appointmentSeries) {
    const d = new Date(`${p.date}T00:00:00.000Z`);
    const key = monthKey(d);
    const bucket = buckets.get(key) || { date: `${key}-01`, label: monthLabel(d), ingresos: 0, citasProgramadas: 0 };
    bucket.citasProgramadas += Number(p.citasProgramadas || 0);
    buckets.set(key, bucket);
  }

  return Array.from(buckets.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, b]) => ({
      date: b.date,
      label: b.label,
      ingresos: Number(b.ingresos.toFixed(2)),
      egresos: null as number | null,
      flujoNeto: Number(b.ingresos.toFixed(2)),
      citasProgramadas: b.citasProgramadas,
    }));
}

export async function GET(req: NextRequest) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    }

    const client = await clerkClient();
    const user = await client.users.getUser(userId);
    const role = (user.publicMetadata?.role as string) || 'staff';
    const isAdmin = role === 'admin' || role === 'master_admin';
    const isDoctor = role === 'doctor';
    const doctorEmail = isDoctor && !isAdmin ? user.emailAddresses?.[0]?.emailAddress : undefined;
    const doctorUserId = isDoctor && !isAdmin ? userId : undefined;

    const { searchParams } = new URL(req.url);
    const rangeParam = searchParams.get('range');
    const range: RangeKey = isRangeKey(rangeParam) ? rangeParam : 'current_month';
    const clinicTodayKey = getClinicTodayKey();
    const { startDate, endDate, granularity } = getRangeWindow(range, clinicTodayKey);

    const [cashSeries, appointmentSeries] = await Promise.all([
      ReportsService.getDailyCashFlowSeries(startDate, endDate, doctorEmail, doctorUserId),
      getScheduledAppointmentsSeries(startDate, endDate, userId),
    ]);
    // Single-source: today's ingresos come from the same daily series that feeds
    // the chart, so the alert always equals the matching day point. cashSeries is
    // day-granularity even when points are month-bucketed (6M/1Y ranges).
    const todayIngresos = Number((cashSeries.find((point) => point.date === clinicTodayKey)?.ingresos ?? 0).toFixed(2));

    const points = aggregateSeries(cashSeries, appointmentSeries, granularity);
    const totals = points.reduce(
      (acc, p) => {
        acc.ingresos += Number(p.ingresos || 0);
        acc.citasProgramadas += Number(p.citasProgramadas || 0);
        return acc;
      },
      { ingresos: 0, citasProgramadas: 0 }
    );

    return NextResponse.json({
      range,
      granularity,
      startDate,
      endDate,
      today: clinicTodayKey,
      todayIngresos,
      currency: 'HNL',
      egresosSource: 'unconfigured',
      points,
      totals: {
        ingresos: Number(totals.ingresos.toFixed(2)),
        egresos: null,
        flujoNeto: Number(totals.ingresos.toFixed(2)),
        citasProgramadas: totals.citasProgramadas,
      },
    });
  } catch (error: any) {
    console.error('[dashboard/metrics] GET error:', error);
    return NextResponse.json({ error: error?.message || 'Error interno' }, { status: 500 });
  }
}
