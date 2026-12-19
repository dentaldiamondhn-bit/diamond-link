import { NextRequest, NextResponse } from 'next/server';
import { auth, clerkClient } from '@clerk/nextjs/server';
import { ReportsService } from '@/services/reportsService';
import { InventarioService } from '@/services/inventarioService';

export const runtime = 'nodejs';

type RangeKey = 'current_month' | '30d' | '6m' | '1y';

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

function getRangeWindow(range: RangeKey, clinicTodayKey: string): { startDate: string; endDate: string } {
  const today = new Date(`${clinicTodayKey}T00:00:00.000Z`);
  switch (range) {
    case '30d':
      return { startDate: toDateKey(addDays(today, -29)), endDate: toDateKey(today) };
    case '6m':
      return { startDate: toDateKey(startOfMonth(addMonths(today, -5))), endDate: toDateKey(endOfMonth(today)) };
    case '1y':
      return { startDate: toDateKey(startOfMonth(addMonths(today, -11))), endDate: toDateKey(endOfMonth(today)) };
    case 'current_month':
    default:
      return { startDate: toDateKey(startOfMonth(today)), endDate: toDateKey(endOfMonth(today)) };
  }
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

    if (!isAdmin) {
      return NextResponse.json({ error: 'Acceso denegado: solo administradores' }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const rangeParam = searchParams.get('range');
    const range: RangeKey = isRangeKey(rangeParam) ? rangeParam : 'current_month';
    const clinicTodayKey = getClinicTodayKey();
    const { startDate, endDate } = getRangeWindow(range, clinicTodayKey);

    const [
      outstandingBalances,
      inventarioAlerts,
      cobradoVsFacturadoSeries,
      doctorProductivity,
      cubicleUtilization,
      cobrosPendientesHoy,
      citasSinConfirmarManana,
    ] = await Promise.all([
      ReportsService.getOutstandingBalancesSummary(),
      InventarioService.getInventarioAlertsSummary(),
      ReportsService.getCobradoVsFacturadoSeries(startDate, endDate),
      ReportsService.getDoctorProductivityTodayAndMonthly(clinicTodayKey),
      ReportsService.getCubicleUtilizationToday(),
      ReportsService.getCobrosPendientesHoy(),
      ReportsService.getCitasSinConfirmarManana(),
    ]);

    return NextResponse.json({
      range,
      startDate,
      endDate,
      today: clinicTodayKey,
      outstandingBalances,
      inventarioAlerts,
      cobradoVsFacturadoSeries,
      doctorProductivity,
      cubicleUtilization,
      cobrosPendientesHoy,
      citasSinConfirmarManana,
      currency: 'HNL',
    });
  } catch (error: any) {
    console.error('[dashboard/admin-metrics] GET error:', error);
    return NextResponse.json({ error: error?.message || 'Error interno' }, { status: 500 });
  }
}