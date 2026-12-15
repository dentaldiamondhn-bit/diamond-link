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

/** Check if a date key (YYYY-MM-DD) is strictly after clinicTodayKey. */
function isFutureDate(dateKey: string, clinicTodayKey: string): boolean {
  return dateKey > clinicTodayKey;
}

async function getScheduledAppointmentsSeries(
  startDate: string,
  endDate: string,
  userId: string
): Promise<{ counts: Array<{ date: string; citasProgramadas: number }>; patientIdsByDate: Map<string, Set<string>> }> {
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
    .select('date,status,patient_id')
    .or(orParts.join(','))
    .gte('date', startDate)
    .lte('date', endDate)
    .neq('status', 'cancelled');

  if (error) throw error;

  const eventCounts = new Map<string, number>();
  // Only count patients from COMPLETED/ATTENDED appointments for "pacientes atendidos"
  // Future 'scheduled'/'pending' appointments should NOT count as attended.
  const ATTENDED_STATUSES = new Set(['completed', 'attended']);
  const patientIdsByDate = new Map<string, Set<string>>();
  for (const row of data || []) {
    const key = String(row.date || '').slice(0, 10);
    if (!key) continue;
    eventCounts.set(key, (eventCounts.get(key) || 0) + 1);
    if (row.patient_id && ATTENDED_STATUSES.has(row.status)) {
      const patients = patientIdsByDate.get(key) || new Set<string>();
      patients.add(String(row.patient_id));
      patientIdsByDate.set(key, patients);
    }
  }

  const counts: Array<{ date: string; citasProgramadas: number }> = [];
  const cursor = new Date(`${startDate}T00:00:00.000Z`);
  const end = new Date(`${endDate}T00:00:00.000Z`);
  for (let d = new Date(cursor); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
    const key = toDateKey(d);
    counts.push({ date: key, citasProgramadas: eventCounts.get(key) || 0 });
  }
  return { counts, patientIdsByDate };
}

// Daily completed treatments (`tratamientos_completados` grouped by fecha_cita)
// plus the patients they belong to, so "Pacientes atendidos" can union them
// with the day's attended appointments.
async function getCompletedTreatmentsSeries(
  startDate: string,
  endDate: string
): Promise<{ counts: Array<{ date: string; tratamientosCompletados: number }>; patientIdsByDate: Map<string, Set<string>> }> {
  const supabase = createServerServiceClient();
  const { data, error } = await supabase
    .from('tratamientos_completados')
    .select('fecha_cita, paciente_id')
    .gte('fecha_cita', startDate)
    .lte('fecha_cita', endDate);
  if (error) throw error;

  const treatmentCounts = new Map<string, number>();
  const patientIdsByDate = new Map<string, Set<string>>();
  for (const row of data || []) {
    const key = String(row.fecha_cita || '').slice(0, 10);
    if (!key) continue;
    treatmentCounts.set(key, (treatmentCounts.get(key) || 0) + 1);
    if (row.paciente_id) {
      const patients = patientIdsByDate.get(key) || new Set<string>();
      patients.add(String(row.paciente_id));
      patientIdsByDate.set(key, patients);
    }
  }

  const counts: Array<{ date: string; tratamientosCompletados: number }> = [];
  const cursor = new Date(`${startDate}T00:00:00.000Z`);
  const end = new Date(`${endDate}T00:00:00.000Z`);
  for (let d = new Date(cursor); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
    const key = toDateKey(d);
    counts.push({ date: key, tratamientosCompletados: treatmentCounts.get(key) || 0 });
  }
  return { counts, patientIdsByDate };
}

function aggregateSeries(
  cashSeries: Array<{ date: string; ingresos: number }>,
  appointmentSeries: Array<{ date: string; citasProgramadas: number }>,
  treatmentSeries: Array<{ date: string; tratamientosCompletados: number }>,
  patientsByDate: Map<string, Set<string>>,
  granularity: 'day' | 'month',
  clinicTodayKey: string
) {
  if (granularity === 'day') {
    const citasByDate = new Map(appointmentSeries.map((p) => [p.date, p.citasProgramadas]));
    const tratamientosByDate = new Map(treatmentSeries.map((p) => [p.date, p.tratamientosCompletados]));
    return cashSeries.map((p) => {
      const isFuture = isFutureDate(p.date, clinicTodayKey);
      return {
        date: p.date,
        label: p.date.slice(8, 10) + '/' + p.date.slice(5, 7),
        ingresos: Number(p.ingresos || 0),
        citasProgramadas: citasByDate.get(p.date) || 0,
        tratamientosCompletados: isFuture ? 0 : (tratamientosByDate.get(p.date) || 0),
        pacientesAtendidos: isFuture ? 0 : (patientsByDate.get(p.date)?.size || 0),
      };
    });
  }

  const buckets = new Map<string, {
    date: string;
    label: string;
    ingresos: number;
    citasProgramadas: number;
    tratamientosCompletados: number;
    patientIds: Set<string>;
  }>();
  const getBucket = (date: string) => {
    const d = new Date(`${date}T00:00:00.000Z`);
    const key = monthKey(d);
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { date: `${key}-01`, label: monthLabel(d), ingresos: 0, citasProgramadas: 0, tratamientosCompletados: 0, patientIds: new Set<string>() };
      buckets.set(key, bucket);
    }
    return bucket;
  };

  for (const p of cashSeries) {
    getBucket(p.date).ingresos += Number(p.ingresos || 0);
  }
  for (const p of appointmentSeries) {
    getBucket(p.date).citasProgramadas += Number(p.citasProgramadas || 0);
  }
  for (const p of treatmentSeries) {
    getBucket(p.date).tratamientosCompletados += Number(p.tratamientosCompletados || 0);
  }
  for (const [date, ids] of patientsByDate) {
    const bucket = getBucket(date);
    for (const id of ids) bucket.patientIds.add(id);
  }

  return Array.from(buckets.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, b]) => {
      const isFuture = isFutureDate(b.date, clinicTodayKey);
      return {
        date: b.date,
        label: b.label,
        ingresos: Number(b.ingresos.toFixed(2)),
        citasProgramadas: b.citasProgramadas,
        tratamientosCompletados: isFuture ? 0 : b.tratamientosCompletados,
        pacientesAtendidos: isFuture ? 0 : b.patientIds.size,
      };
    });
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

    // Resolve doctor name for methods that accept doctorName string (getMonthlyNewPatients, getMonthlyReturningPatients)
    let doctorName: string | undefined;
    if (isDoctor && !isAdmin && (doctorEmail || doctorUserId)) {
      const supabase = createServerServiceClient();
      if (doctorEmail) {
        const { data } = await supabase.from('doctors').select('name').eq('user_email', doctorEmail).single();
        if (data) doctorName = data.name;
      }
      if (!doctorName && doctorUserId) {
        const { data } = await supabase.from('doctors').select('name').eq('user_id', doctorUserId).single();
        if (data) doctorName = data.name;
      }
    }

    const { searchParams } = new URL(req.url);
    const rangeParam = searchParams.get('range');
    const range: RangeKey = isRangeKey(rangeParam) ? rangeParam : 'current_month';
    const clinicTodayKey = getClinicTodayKey();
    const { startDate, endDate, granularity } = getRangeWindow(range, clinicTodayKey);

    const [cashSeries, appointments, treatments, monthIngresos, todayIndividualTreatments, monthNewPatients, monthReturningPatients, monthCompletedTreatments, monthIndividualTreatments] = await Promise.all([
      ReportsService.getDailyCashFlowSeries(startDate, endDate, doctorEmail, doctorUserId),
      getScheduledAppointmentsSeries(startDate, endDate, userId),
      getCompletedTreatmentsSeries(startDate, endDate),
      ReportsService.getMonthlyCashIncome(clinicTodayKey, doctorEmail, doctorUserId),
      ReportsService.getIndividualTreatmentsCountOnDate(clinicTodayKey, doctorEmail, doctorUserId),
      ReportsService.getMonthlyNewPatients(clinicTodayKey, isAdmin ? undefined : doctorName),
      ReportsService.getMonthlyReturningPatients(clinicTodayKey, isAdmin ? undefined : doctorName),
      ReportsService.getMonthlyCompletedTreatmentsCount(clinicTodayKey, doctorEmail, doctorUserId),
      ReportsService.getMonthlyIndividualTreatmentsCount(clinicTodayKey, doctorEmail, doctorUserId),
    ]);

    // Patients attended per day = union of patients with completed treatments
    // and patients with attended (non-cancelled) appointments that day.
    const patientsByDate = new Map<string, Set<string>>();
    for (const source of [appointments.patientIdsByDate, treatments.patientIdsByDate]) {
      for (const [date, ids] of source) {
        const merged = patientsByDate.get(date) || new Set<string>();
        for (const id of ids) merged.add(id);
        patientsByDate.set(date, merged);
      }
    }

    // Single-source: today's ingresos come from the same daily series that feeds
    // the chart, so the alert always equals the matching day point. cashSeries is
    // day-granularity even when points are month-bucketed (6M/1Y ranges).
    const todayIngresos = Number((cashSeries.find((point) => point.date === clinicTodayKey)?.ingresos ?? 0).toFixed(2));

    const points = aggregateSeries(cashSeries, appointments.counts, treatments.counts, patientsByDate, granularity, clinicTodayKey);
    const totals = points.reduce(
      (acc, p) => {
        acc.ingresos += Number(p.ingresos || 0);
        acc.citasProgramadas += Number(p.citasProgramadas || 0);
        acc.tratamientosCompletados += Number(p.tratamientosCompletados || 0);
        acc.pacientesAtendidos += Number(p.pacientesAtendidos || 0);
        return acc;
      },
      { ingresos: 0, citasProgramadas: 0, tratamientosCompletados: 0, pacientesAtendidos: 0 }
    );

    return NextResponse.json({
      range,
      granularity,
      startDate,
      endDate,
      today: clinicTodayKey,
      todayIngresos,
      monthIngresos: Number(monthIngresos.toFixed(2)),
      todayIndividualTreatments,
      monthNewPatients: Number(monthNewPatients),
      monthReturningPatients: Number(monthReturningPatients),
      monthCompletedTreatments: Number(monthCompletedTreatments),
      monthIndividualTreatments: Number(monthIndividualTreatments),
      currency: 'HNL',
      points,
      totals: {
        ingresos: Number(totals.ingresos.toFixed(2)),
        citasProgramadas: totals.citasProgramadas,
        tratamientosCompletados: totals.tratamientosCompletados,
        pacientesAtendidos: totals.pacientesAtendidos,
      },
    });
  } catch (error: any) {
    console.error('[dashboard/metrics] GET error:', error);
    return NextResponse.json({ error: error?.message || 'Error interno' }, { status: 500 });
  }
}
