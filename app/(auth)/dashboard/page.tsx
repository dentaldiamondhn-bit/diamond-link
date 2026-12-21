// app/dashboard/page.tsx
'use client';

import { useUser } from '@clerk/nextjs';
import Link from 'next/link';
import { useState, useEffect, useCallback, useRef, type KeyboardEvent } from 'react';
import { useRouter } from 'next/navigation';
import {
  Users,
  Activity,
  CalendarClock,
  DollarSign,
  TrendingUp,
  ListChecks,
  MessageSquare,
  FileText,
  CalendarDays,
  Clock,
  MapPin,
  ArrowUpRight,
  User,
  LayoutGrid,
  FilePlus2,
  Plus,
  Bell,
  AlertTriangle,
} from 'lucide-react';
import { MicroSparkline } from '@/components/ui/MicroSparkline';
import { CashFlowChart, type DashboardChartPoint, type AdminProductionChartPoint } from '@/components/ui/CashFlowChart';
import { ChairOccupancyAlerts } from '@/components/ui/ChairOccupancyAlerts';
import { AdminOperationalPanel } from '@/components/ui/AdminOperationalPanel';
import { GiftCertificatesPanel } from '@/components/gift-certificates/GiftCertificatesPanel';
import { cn } from '@/lib/utils';
import { PatientService } from '../../../services/patientService';
import { CompletedTreatmentService } from '../../../services/completedTreatmentService';
import { UserAvatar } from '../../../components/ui/UserComponents';
import { useRoleBasedAccess } from '../../../hooks/useRoleBasedAccess';
import PatientsTableModal from '../../../components/PatientsTableModal';
import { formatClock12, formatClock12Compact } from '@/calendario/timezone';
import { formatPhoneDisplay, createWhatsAppUrl } from '@/utils/phoneUtils';
import AnimatedWhatsApp from '@/components/AnimatedWhatsApp';

const safeLocaleDate = (date: Date, options?: Intl.DateTimeFormatOptions) => {
  try {
    return date.toLocaleDateString('es-HN', options);
  } catch {
    try {
      return date.toLocaleDateString('en-US', options);
    } catch {
      return date.toLocaleDateString();
    }
  }
};

const safeLocaleNumber = (amount: number) => {
  try {
    return amount.toLocaleString('es-HN', { minimumFractionDigits: 2 });
  } catch {
    try {
      return amount.toLocaleString('en-US', { minimumFractionDigits: 2 });
    } catch {
      return amount.toFixed(2);
    }
  }
};

const formatHNL = (amount: number) => {
  return `L ${safeLocaleNumber(amount)}`;
};

const formatEventDateShort = (dateStr?: string | null): string => {
  if (!dateStr) return '';
  const parts = dateStr.split('-');
  if (parts.length === 3) {
    const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    try {
      return d.toLocaleDateString('es-HN', { weekday: 'short', day: 'numeric', month: 'short' });
    } catch {
      return d.toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', month: 'short' });
    }
  }
  return dateStr;
};

const getEventPatientName = (event: any): string =>
  event?.patient_name || event?.patient?.nombre_completo || event?.title || 'Paciente sin nombre';

const timeToMinutes = (time?: string | null): number => {
  if (!time) return -1;
  const [h, m] = time.split(':').map((n: string) => Number(n));
  if (!Number.isFinite(h) || !Number.isFinite(m)) return -1;
  return h * 60 + m;
};

const formatClockHm = (minutes: number): string => {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return formatClock12(`${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`);
};

// Long es-HN date strings for the WhatsApp reminder, mirroring EventDetailDrawer
// so the reminder text is deterministic on every ICU (C24).
const WEEKDAYS_LONG = [
  'domingo',
  'lunes',
  'martes',
  'miércoles',
  'jueves',
  'viernes',
  'sábado',
];
const MONTHS_LONG = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

/** `2026-10-20` → `martes, 20 de octubre de 2026` (falls back to the raw key). */
const longDateEsHN = (dateKey: string): string => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((dateKey || '').trim());
  if (!m) return dateKey || '';
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  const d = Number(m[3]);
  const weekday = new Date(Date.UTC(y, mo, d)).getUTCDay();
  return `${WEEKDAYS_LONG[weekday]}, ${d} de ${MONTHS_LONG[mo]} de ${y}`;
};

/** Builds the WhatsApp reminder deep link reused from the calendar event preview. */
const buildReminderLink = (event: {
  phone?: string | null;
  phone_country?: string | null;
  date?: string | null;
  start_time?: string | null;
  end_time?: string | null;
}): string => {
  const digits = (event.phone || '').replace(/\D/g, '');
  if (!digits) return '#';
  const country = event.phone_country || '504';
  const waNumber = digits.startsWith(country) ? digits : `${country}${digits}`;
  const longDate = longDateEsHN(event.date || '');
  const timeSpan = `${formatClock12Compact(event.start_time)} a ${formatClock12Compact(
    event.end_time || event.start_time
  )}`;
  const message = `Buen dia se le recuerda su cita:\nDia: ${longDate}\nHora: ${timeSpan}\nAgradecemos su puntualidad.\nFavor confirmar su asistencia y de no poder asistir a su cita programada favor informar lo antes posible para poder reprogramar.\n*En caso de no confirmar asistencia se reasignara su cupo a otro paciente.*`;
  return createWhatsAppUrl(waNumber, message);
};

const whatsAppLink = (phone?: string, country?: string): string => {
  const digits = (phone || '').replace(/\D/g, '');
  if (!digits) return '#';
  const code = country || '504';
  return createWhatsAppUrl(digits.startsWith(code) ? digits : `${code}${digits}`);
};

interface UpcomingEvent {
  id: string | number;
  date: string;
  start_time?: string | null;
  end_time?: string | null;
  status?: string;
  dentist?: string;
  cubiculo?: number;
  patient_name?: string;
  patient?: { nombre_completo?: string } | null;
}

interface UpcomingEventPreview {
  id: string;
  patientName: string;
  timeRange: string;
  doctor?: string;
  cubiculo?: number;
  isConcurrent: boolean;
}

/** Compute upcoming event previews for the "Próximas citas" section.
 *  Returns max 2 events: current/active + next upcoming.
 *  Concurrent Multi-Cubicle Rule: 2+ events at same time -> both with cubicle badges.
 *  Single Event Rule: no cubicle badge.
 */
function computeUpcomingEventPreviews(
  upcomingEvents: UpcomingEvent[],
  todayKey: string,
  now: Date | null,
  formatClock12: (time: string) => string,
  timeToMinutes: (time?: string | null) => number,
  getEventPatientName: (event: UpcomingEvent) => string
): UpcomingEventPreview[] {
  const futureEvents = upcomingEvents
    .filter((event) => event?.date === todayKey && event?.status !== 'cancelled')
    .slice()
    .sort((a, b) => (a.start_time || '').localeCompare(b.start_time || ''));

  if (futureEvents.length === 0) return [];

  const nowMinutes = now ? now.getHours() * 60 + now.getMinutes() : -1;

  const getTimeRange = (event: UpcomingEvent) => {
    const start = event.start_time || '';
    const end = event.end_time || start;
    return `${formatClock12(start)} - ${formatClock12(end)}`;
  };

  // Find current/active event (now >= start && now < end)
  let currentEvent = futureEvents.find((event) => {
    const start = timeToMinutes(event.start_time);
    const end = timeToMinutes(event.end_time) > start ? timeToMinutes(event.end_time) : start + 30;
    return start >= 0 && nowMinutes >= start && nowMinutes < end;
  });

  // Find next upcoming event (start > now, or if current exists, start > current.start)
  let nextEvent = futureEvents.find((event) => {
    const start = timeToMinutes(event.start_time);
    if (currentEvent) {
      const currentStart = timeToMinutes(currentEvent.start_time);
      return start > currentStart;
    }
    return start > nowMinutes;
  });

  // If no current event, nextEvent becomes the first upcoming
  if (!currentEvent) {
    currentEvent = nextEvent;
    nextEvent = futureEvents.find((event) => {
      const start = timeToMinutes(event.start_time);
      if (currentEvent) {
        const currentStart = timeToMinutes(currentEvent.start_time);
        return start > currentStart;
      }
      return start > nowMinutes;
    });
  }

  // Build previews array (max 2: current + next)
  const previews: UpcomingEventPreview[] = [];

  // Check for concurrent events at the same time as currentEvent
  const currentTimeKey = currentEvent?.start_time || '';
  const concurrentAtCurrentTime = currentTimeKey
    ? futureEvents.filter((e) => e.start_time === currentTimeKey)
    : [];

  if (concurrentAtCurrentTime.length >= 2) {
    // Concurrent Multi-Cubicle Rule: show both with cubicle badges
    for (const event of concurrentAtCurrentTime.slice(0, 2)) {
      previews.push({
        id: String(event.id),
        patientName: getEventPatientName(event),
        timeRange: `${formatClock12(event.start_time || '')} - ${formatClock12(event.end_time || event.start_time || '')}`,
        doctor: event.dentist || undefined,
        cubiculo: event.cubiculo === 1 || event.cubiculo === 2 ? event.cubiculo : undefined,
        isConcurrent: true,
      });
    }
  } else if (currentEvent) {
    // Single Event Rule for current: show 1 preview without cubicle badge
    previews.push({
      id: String(currentEvent.id),
      patientName: getEventPatientName(currentEvent),
      timeRange: getTimeRange(currentEvent),
      doctor: currentEvent.dentist || undefined,
      cubiculo: undefined,
      isConcurrent: false,
    });
  }

  // Check for concurrent events at the same time as nextEvent
  if (nextEvent) {
    const nextTimeKey = nextEvent.start_time || '';
    const concurrentAtNextTime = nextTimeKey
      ? futureEvents.filter((e) => e.start_time === nextTimeKey && e.id !== currentEvent?.id)
      : [];

    if (concurrentAtNextTime.length >= 2) {
      // Concurrent Multi-Cubicle Rule at next time slot: show both with badges
      for (const event of concurrentAtNextTime.slice(0, 2)) {
        if (previews.length < 2) {
          previews.push({
            id: String(event.id),
            patientName: getEventPatientName(event),
            timeRange: `${formatClock12(event.start_time || '')} - ${formatClock12(event.end_time || event.start_time || '')}`,
            doctor: event.dentist || undefined,
            cubiculo: event.cubiculo === 1 || event.cubiculo === 2 ? event.cubiculo : undefined,
            isConcurrent: true,
          });
        }
      }
    } else if (previews.length < 2) {
        // Single Event Rule for next: show 1 preview without cubicle badge
        previews.push({
          id: String(nextEvent.id),
          patientName: getEventPatientName(nextEvent),
          timeRange: getTimeRange(nextEvent),
          doctor: nextEvent.dentist || undefined,
          cubiculo: undefined,
          isConcurrent: false,
        });
      }
    }

  return previews.slice(0, 2);
}

type AccentKey = 'teal' | 'slate';

const ACCENTS: Record<AccentKey, { icon: string }> = {
  teal: { icon: 'text-teal-600 dark:text-teal-400' },
  slate: { icon: 'text-slate-600 dark:text-slate-400' },
};

interface StatTileProps {
  icon: React.ReactNode;
  title: string;
  value: React.ReactNode;
  change?: React.ReactNode;
  loading?: boolean;
  onClick?: () => void;
  sparklineData?: number[];
  sparklineColor?: string;
}

function StatTile({ icon, title, value, change, loading, onClick, sparklineData, sparklineColor = '#14b8a6' }: StatTileProps) {
  const Wrapper = onClick ? 'button' : 'div';

  return (
    <Wrapper
      onClick={onClick}
      className={cn(
        'group relative overflow-hidden rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-slate-900/50 backdrop-blur-sm p-4',
        onClick
          ? 'cursor-pointer text-left hover:border-teal-500/40 hover:bg-slate-100 dark:hover:bg-slate-800/80 transition-[border,background] duration-150'
          : '',
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1 text-sm font-medium leading-snug text-slate-600 dark:text-slate-300">{title}</div>
        <div className="flex shrink-0 items-center gap-1.5 text-slate-400">
          <span className="[&_svg]:h-4 [&_svg]:w-4">{icon}</span>
          {onClick && (
            <span className="flex h-6 w-6 items-center justify-center rounded-full border border-slate-200 bg-slate-100 text-slate-400 opacity-0 transition-opacity duration-150 group-hover:opacity-100 dark:border-slate-700 dark:bg-slate-800">
              <ArrowUpRight size={12} />
            </span>
          )}
        </div>
      </div>

      <div className="mt-2 flex items-end justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="whitespace-nowrap text-xl xl:text-2xl font-medium leading-tight text-slate-900 dark:text-slate-100 tabular-nums">
            {loading ? <span className="text-slate-500">...</span> : value}
          </div>
          {change && <div className="mt-1 text-xs leading-snug text-slate-500 dark:text-slate-400 tabular-nums">{change}</div>}
        </div>
        <div className="shrink-0 pb-0.5">
          {sparklineData && sparklineData.length > 1 ? (
            <MicroSparkline data={sparklineData} color={sparklineColor} width={56} height={22} />
          ) : null}
        </div>
      </div>
    </Wrapper>
  );
}

export default function DashboardPage() {
  const { user } = useUser();
  const { userRole } = useRoleBasedAccess();
  const router = useRouter();

  const [dashboardTab, setDashboardTab] = useState<'overview' | 'gift-certificates'>('overview');
  const overviewTabRef = useRef<HTMLButtonElement | null>(null);
  const giftCertificatesTabRef = useRef<HTMLButtonElement | null>(null);
  const giftPanelOpenIssueRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (userRole !== 'admin' && dashboardTab !== 'overview') {
      setDashboardTab('overview');
    }
  }, [userRole, dashboardTab]);

  const handleDashboardTabKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const nextTab = dashboardTab === 'overview' ? 'gift-certificates' : 'overview';
    setDashboardTab(nextTab);
    requestAnimationFrame(() => {
      (nextTab === 'overview' ? overviewTabRef : giftCertificatesTabRef).current?.focus();
    });
  };

  const [patientCount, setPatientCount] = useState<number>(0);
  const [treatmentCount, setTreatmentCount] = useState<number>(0);
  const [individualTreatmentCount, setIndividualTreatmentCount] = useState<number>(0);
  const [todayIncome, setTodayIncome] = useState<number>(0);
  const [monthIncome, setMonthIncome] = useState<number>(0);
  const [monthIncomeLoading, setMonthIncomeLoading] = useState<boolean>(true);
  const [todayIndividualTreatments, setTodayIndividualTreatments] = useState<number>(0);
  const [monthlyNewPatients, setMonthlyNewPatients] = useState<number>(0);
  const [monthlyReturningPatients, setMonthlyReturningPatients] = useState<number>(0);
  const [upcomingEvents, setUpcomingEvents] = useState<any[]>([]);
  const [followUpCount, setFollowUpCount] = useState<number>(0);
  const [prospectOrtoCount, setProspectOrtoCount] = useState<number>(0);
  const [eventParticipants, setEventParticipants] = useState<Record<string, any[]>>({});
  const [loading, setLoading] = useState<boolean>(true);

  const [showPatientsModal, setShowPatientsModal] = useState<boolean>(false);
  const [doctorPatients, setDoctorPatients] = useState<any[]>([]);
  const [patientsModalLoading, setPatientsModalLoading] = useState<boolean>(false);

  const [showProspectModal, setShowProspectModal] = useState<boolean>(false);
  const [prospectPatients, setProspectPatients] = useState<any[]>([]);
  const [prospectModalLoading, setProspectModalLoading] = useState<boolean>(false);

  const [cashFlowRange, setCashFlowRange] = useState<'current_month' | '30d' | '6m' | '1y'>('current_month');
  const [cashFlowChartType, setCashFlowChartType] = useState<'area' | 'bar' | 'stacked' | 'line' | 'mixed'>('area');
  const [cashFlowPoints, setCashFlowPoints] = useState<DashboardChartPoint[]>([]);
  const [cashFlowLoading, setCashFlowLoading] = useState<boolean>(true);

  // Admin-only metrics state
  const [outstandingBalances, setOutstandingBalances] = useState<{ totalOutstandingHNL: number; patientsWithBalance: number }>({ totalOutstandingHNL: 0, patientsWithBalance: 0 });
  const [inventarioAlerts, setInventarioAlerts] = useState<{ lowStockCount: number; outOfStockCount: number; items: any[] }>({ lowStockCount: 0, outOfStockCount: 0, items: [] });
  const [cobradoVsFacturadoPoints, setCobradoVsFacturadoPoints] = useState<Array<{ date: string; cobrado: number; facturado: number }>>([]);
  const [doctorProductivity, setDoctorProductivity] = useState<Array<{ doctorName: string; specialty: string; appointmentsToday: number; monthlyRevenueHNL: number }>>([]);
  const [cubicleUtilization, setCubicleUtilization] = useState<{ cubiculo1: { occupiedMinutes: number; totalMinutes: number; percent: number }; cubiculo2: { occupiedMinutes: number; totalMinutes: number; percent: number } }>({ cubiculo1: { occupiedMinutes: 0, totalMinutes: 600, percent: 0 }, cubiculo2: { occupiedMinutes: 0, totalMinutes: 600, percent: 0 } });
  const [cobrosPendientesHoy, setCobrosPendientesHoy] = useState<{ count: number; totalOutstandingHNL: number }>({ count: 0, totalOutstandingHNL: 0 });
  const [citasSinConfirmarManana, setCitasSinConfirmarManana] = useState<{ count: number }>({ count: 0 });
  const [adminMetricsLoading, setAdminMetricsLoading] = useState<boolean>(true);

  const openPatientsModal = async () => {
    try {
      const doctorName = user?.fullName || '';
      if (userRole !== 'doctor') {
        console.warn('❌ Patients modal only available for doctors');
        return;
      }

      const patients = await PatientService.getPatientsByDoctor(doctorName);

      if (!patients || patients.length === 0) {
        console.warn('❌ No patients found for doctor');
        return;
      }

      setShowPatientsModal(true);
      setPatientsModalLoading(true);

      const { supabase } = await import('@/lib/supabase');
      const patientIds = patients.map((p: any) => p.paciente_id || p.id).filter(Boolean);

      const { data: allTreatments } = await supabase
        .from('tratamientos_completados')
        .select('paciente_id')
        .in('paciente_id', patientIds);

      const perPatient: Record<string, { count: number }> = {};
      if (allTreatments) {
        for (const t of allTreatments) {
          if (!perPatient[t.paciente_id]) perPatient[t.paciente_id] = { count: 0 };
          perPatient[t.paciente_id].count++;
        }
      }

      const { ReportsService } = await import('../../../services/reportsService');
      const cashByPatient = await ReportsService.getCashPaidByPatient(patientIds);

      const patientsWithDetails = patients.map((patient: any) => {
        const pid = patient.paciente_id || patient.id;
        const agg = perPatient[pid] || { count: 0 };
        return { ...patient, completedTreatmentsCount: agg.count, totalPaid: cashByPatient[pid] || 0 };
      });

      setDoctorPatients(patientsWithDetails);
    } catch (error) {
      console.error('❌ Error opening patients modal:', error);
    } finally {
      setPatientsModalLoading(false);
    }
  };

  const closePatientsModal = () => {
    setShowPatientsModal(false);
    setDoctorPatients([]);
  };

  const openProspectOrtoModal = async () => {
    try {
      setShowProspectModal(true);
      setProspectModalLoading(true);

      const { OdontogramPilotService } = await import('../../../services/odontogramPilotService');
      const patients = await OdontogramPilotService.getProspectOrtoPatients();
      setProspectPatients(patients || []);
    } catch (error) {
      console.error('❌ Error opening prospect orto modal:', error);
      setProspectPatients([]);
    } finally {
      setProspectModalLoading(false);
    }
  };

  const closeProspectOrtoModal = () => {
    setShowProspectModal(false);
    setProspectPatients([]);
  };

  const refreshUpcomingEvents = useCallback(async () => {
    if (!user?.id) return;
    try {
      const evRes = await fetch('/api/events/upcoming');
      const userUpcomingEvents = evRes.ok ? await evRes.json() : [];
      setUpcomingEvents(userUpcomingEvents);

      const participantsData: Record<string, any[]> = {};
      for (const event of userUpcomingEvents) {
        if (event.id) {
          const res = await fetch(`/api/events/${event.id}/participants`);
          if (res.ok) {
            participantsData[event.id] = await res.json();
          } else {
            participantsData[event.id] = [];
          }
        }
      }
      setEventParticipants(participantsData);
    } catch (error) {
      console.error('Error refreshing upcoming events:', error);
    }
  }, [user?.id]);

  const loadCashFlowMetrics = useCallback(async (range: 'current_month' | '30d' | '6m' | '1y') => {
    try {
      setCashFlowLoading(true);
      const res = await fetch(`/api/dashboard/metrics?range=${range}`, { cache: 'no-store' });
      if (!res.ok) throw new Error('Failed to load dashboard metrics');
      const json = await res.json();
      setCashFlowPoints(Array.isArray(json.points) ? json.points : []);
      setTodayIncome(Number(json.todayIngresos ?? 0));
      setMonthIncome(Number(json.monthIngresos ?? 0));
      setTodayIndividualTreatments(Number(json.todayIndividualTreatments ?? 0));
      if (userRole === 'admin') {
        setMonthlyNewPatients(Number(json.monthNewPatients ?? 0));
        setMonthlyReturningPatients(Number(json.monthReturningPatients ?? 0));
        setTreatmentCount(Number(json.monthCompletedTreatments ?? 0));
        setIndividualTreatmentCount(Number(json.monthIndividualTreatments ?? 0));
      }
    } catch (error) {
      console.error('Error loading dashboard metrics:', error);
      setCashFlowPoints([]);
    } finally {
      setCashFlowLoading(false);
      setMonthIncomeLoading(false);
    }
  }, [userRole]);

  useEffect(() => {
    loadCashFlowMetrics(cashFlowRange);
  }, [cashFlowRange, loadCashFlowMetrics]);

  const loadAdminMetrics = useCallback(async (range: 'current_month' | '30d' | '6m' | '1y') => {
    try {
      setAdminMetricsLoading(true);
      const res = await fetch(`/api/dashboard/admin-metrics?range=${range}`, { cache: 'no-store' });
      if (!res.ok) throw new Error('Failed to load admin metrics');
      const json = await res.json();
      setOutstandingBalances(json.outstandingBalances || { totalOutstandingHNL: 0, patientsWithBalance: 0 });
      setInventarioAlerts(json.inventarioAlerts || { lowStockCount: 0, outOfStockCount: 0, items: [] });
      setCobradoVsFacturadoPoints(Array.isArray(json.cobradoVsFacturadoSeries) ? json.cobradoVsFacturadoSeries : []);
      setDoctorProductivity(Array.isArray(json.doctorProductivity) ? json.doctorProductivity : []);
      setCubicleUtilization(json.cubicleUtilization || { cubiculo1: { occupiedMinutes: 0, totalMinutes: 600, percent: 0 }, cubiculo2: { occupiedMinutes: 0, totalMinutes: 600, percent: 0 } });
      setCobrosPendientesHoy(json.cobrosPendientesHoy || { count: 0, totalOutstandingHNL: 0 });
      setCitasSinConfirmarManana(json.citasSinConfirmarManana || { count: 0 });
    } catch (error) {
      console.error('Error loading admin metrics:', error);
    } finally {
      setAdminMetricsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (userRole === 'admin') {
      loadAdminMetrics(cashFlowRange);
    }
  }, [cashFlowRange, loadAdminMetrics, userRole]);

  useEffect(() => {
    const fetchDashboardData = async () => {
      try {
        setLoading(true);
        const doctorName = user?.fullName || '';

        await refreshUpcomingEvents();

        if (userRole === 'doctor') {
          const doctorPatients = await PatientService.getPatientsByDoctor(doctorName);
          setPatientCount(doctorPatients.length);

          // Fetch monthly cohort metrics for "Mis pacientes" KPI
          const { ReportsService } = await import('../../../services/reportsService');
          const clinicTodayKey = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Tegucigalpa' });
          const [newPatients, returningPatients] = await Promise.all([
            ReportsService.getMonthlyNewPatients(clinicTodayKey, doctorName),
            ReportsService.getMonthlyReturningPatients(clinicTodayKey, doctorName),
          ]);
          setMonthlyNewPatients(newPatients);
          setMonthlyReturningPatients(returningPatients);

          const { OdontogramPilotService } = await import('../../../services/odontogramPilotService');
          const prospectCount = await OdontogramPilotService.getProspectOrtoCount();
          setProspectOrtoCount(prospectCount);

          const completedCount = await CompletedTreatmentService.getCompletedTreatmentsCountByDoctor(doctorName);
          setTreatmentCount(completedCount);

          const individualCount = await CompletedTreatmentService.getIndividualTreatmentsCountByDoctor(doctorName);
          setIndividualTreatmentCount(individualCount);

          const followUpRes = await fetch('/api/patient-follow-up?type=all');
          const followUpJson = await followUpRes.json();
          setFollowUpCount(followUpJson.data?.length || 0);

        } else if (userRole === 'admin') {
          const allPatients = await PatientService.getPatients();
          setPatientCount(allPatients.length);

          const { OdontogramPilotService } = await import('../../../services/odontogramPilotService');
          const prospectCount = await OdontogramPilotService.getProspectOrtoCount();
          setProspectOrtoCount(prospectCount);

          const followUpRes = await fetch('/api/patient-follow-up?type=all');
          const followUpJson = await followUpRes.json();
          setFollowUpCount(followUpJson.data?.length || 0);

        } else {
          const patients = await PatientService.getPatients();
          setPatientCount(patients.length);

          const { OdontogramPilotService } = await import('../../../services/odontogramPilotService');
          const prospectCount = await OdontogramPilotService.getProspectOrtoCount();
          setProspectOrtoCount(prospectCount);
        }
      } catch (error) {
        console.error('Error fetching dashboard data:', error);
        setPatientCount(0);
        setTreatmentCount(0);
        setUpcomingEvents([]);
      } finally {
        setLoading(false);
      }
    };

    fetchDashboardData();
  }, [user?.fullName, userRole, user?.id, refreshUpcomingEvents]);

  useEffect(() => {
    if (!user?.id) return;

    let es: EventSource | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let retry: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;
    let disposed = false;

    const scheduleRefresh = () => {
      if (timer) return;
      timer = setTimeout(() => {
        timer = null;
        void refreshUpcomingEvents();
      }, 1_500);
    };

    const connect = () => {
      es = new EventSource('/api/events/realtime');
      es.onopen = () => {
        attempt = 0;
      };
      es.onmessage = (ev) => {
        if (!ev.data) return;
        try {
          const payload = JSON.parse(ev.data);
          if (payload?.connected) return;
          scheduleRefresh();
        } catch {
          // malformed frame — ignore
        }
      };
      es.onerror = () => {
        es?.close();
        const delay = Math.min(1000 * 2 ** attempt, 30_000);
        attempt += 1;
        if (!disposed) retry = setTimeout(connect, delay);
      };
    };

    connect();
    return () => {
      disposed = true;
      if (timer) clearTimeout(timer);
      if (retry) clearTimeout(retry);
      es?.close();
    };
  }, [user?.id, refreshUpcomingEvents]);

  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    setNow(new Date());
  }, []);

  const todayLabel = now
    ? safeLocaleDate(now, {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      })
    : '';

  const todayKey = now
    ? `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
    : '';

  const nowMinutes = now ? now.getHours() * 60 + now.getMinutes() : -1;

  const todayEvents = upcomingEvents.filter((event) => event?.date === todayKey && event?.status !== 'cancelled');
  const chairs = [1, 2].map((cubiculo) => {
    const assigned = todayEvents
      .filter((event) => Number(event?.cubiculo) === cubiculo)
      .slice()
      .sort((a, b) => (a.start_time || '').localeCompare(b.start_time || ''));
    const current = assigned.find((event) => {
      const start = timeToMinutes(event.start_time);
      const end = timeToMinutes(event.end_time) > start ? timeToMinutes(event.end_time) : start + 30;
      return start >= 0 && nowMinutes >= start && nowMinutes < end;
    });
    const next = assigned.find((event) => timeToMinutes(event.start_time) > nowMinutes);
    const source = current || next;
    const endMinutes = source ? (timeToMinutes(source.end_time) > timeToMinutes(source.start_time) ? timeToMinutes(source.end_time) : timeToMinutes(source.start_time) + 30) : -1;
    return {
      id: cubiculo,
      name: `Cubículo ${cubiculo}`,
      status: current ? ('occupied' as const) : ('available' as const),
      patientName: source ? getEventPatientName(source) : undefined,
      until: current && endMinutes >= 0 ? formatClockHm(endMinutes) : undefined,
      nextTime: !current && source?.start_time ? formatClock12(source.start_time) : undefined,
    };
  });

  // Compute upcoming event previews for Alertas Financieras (Próximas citas)
  // Limit to max 2 events: Slot 1 (current/active) + Slot 2 (next)
  // Single Event Rule: no cubicle badge
  // Concurrent Multi-Cubicle Rule: 2 overlapping events at same time -> both with cubicle badges
  const upcomingEventPreviews = computeUpcomingEventPreviews(
    upcomingEvents,
    todayKey,
    now,
    formatClock12,
    timeToMinutes,
    getEventPatientName
  );

  const financialAlerts = [
    {
      id: 'today-agenda',
      type: 'confirmation' as const,
      message: `${todayEvents.length} cita${todayEvents.length === 1 ? '' : 's'} programada${todayEvents.length === 1 ? '' : 's'} hoy`,
      href: '/calendario',
      action: 'Ver calendario',
    },
    {
      id: 'individual-treatments-today',
      type: 'confirmation' as const,
      message: 'Tratamientos individuales hoy:',
      amount: String(todayIndividualTreatments),
      href: '/tratamientos',
      action: 'Ver tratamientos',
    },
    {
      id: 'income-today',
      type: 'confirmation' as const,
      message: 'Ingresos cobrados hoy:',
      amount: formatHNL(todayIncome),
      href: '/reports',
      action: 'Ver reportes',
    },
  ];


  return (
    <>
      <div className="pt-4 pb-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          {/* Welcome header - compact, with the admin tab switcher far right */}
          <div className="flex flex-wrap items-center justify-between gap-4 sm:flex-row sm:items-center mb-4">
            {dashboardTab !== 'gift-certificates' && (
              <div className="flex flex-col gap-1">
                <p className="text-xs font-medium text-slate-600 dark:text-slate-400 uppercase tracking-tight">{todayLabel}</p>
              </div>
            )}
            {userRole === 'admin' && (
              <div className="ml-auto flex flex-wrap items-center gap-3">
                {dashboardTab === 'gift-certificates' && (
                  <button
                    type="button"
                    onClick={() => giftPanelOpenIssueRef.current?.()}
                    className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-teal-600 px-3.5 text-sm font-medium text-white transition-colors hover:bg-teal-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-500"
                  >
                    <Plus size={15} aria-hidden />
                    Emitir tarjeta
                  </button>
                )}
                <div
                  role="tablist"
                  aria-label="Secciones del panel"
                  className="inline-flex items-center gap-0.5 rounded-full border border-slate-200/80 bg-white/70 p-1 shadow-sm backdrop-blur-md dark:border-white/[0.1] dark:bg-slate-900/60"
                  onKeyDown={handleDashboardTabKeyDown}
                >
                <button
                  type="button"
                  role="tab"
                  id="dashboard-tab-overview"
                  aria-selected={dashboardTab === 'overview'}
                  aria-controls="dashboard-panel-overview"
                  tabIndex={dashboardTab === 'overview' ? 0 : -1}
                  ref={overviewTabRef}
                  onClick={() => setDashboardTab('overview')}
                  className={cn(
                    'h-9 rounded-full px-4 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-500',
                    dashboardTab === 'overview'
                      ? 'bg-teal-600 text-white shadow-sm'
                      : 'text-slate-600 hover:bg-slate-100/80 dark:text-slate-300 dark:hover:bg-slate-800/70',
                  )}
                >
                  Resumen
                </button>
                <button
                  type="button"
                  role="tab"
                  id="dashboard-tab-gift-certificates"
                  aria-selected={dashboardTab === 'gift-certificates'}
                  aria-controls="dashboard-panel-gift-certificates"
                  tabIndex={dashboardTab === 'gift-certificates' ? 0 : -1}
                  ref={giftCertificatesTabRef}
                  onClick={() => setDashboardTab('gift-certificates')}
                  className={cn(
                    'h-9 rounded-full px-4 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-500',
                    dashboardTab === 'gift-certificates'
                      ? 'bg-teal-600 text-white shadow-sm'
                      : 'text-slate-600 hover:bg-slate-100/80 dark:text-slate-300 dark:hover:bg-slate-800/70',
                  )}
                >
                  Tarjetas de Regalo
                </button>
                </div>
              </div>
            )}
          </div>

          {(userRole !== 'admin' || dashboardTab === 'overview') && (
            <div
              id={userRole === 'admin' ? 'dashboard-panel-overview' : undefined}
              role={userRole === 'admin' ? 'tabpanel' : undefined}
              aria-labelledby={userRole === 'admin' ? 'dashboard-tab-overview' : undefined}
            >
          {/* Statistics */}
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-5 mt-6 mb-8">
            {userRole === 'doctor' ? (
              <>
                <StatTile
                  icon={<Users size={20} />}
                  title="Mis pacientes"
                  value={patientCount}
                  change={`${monthlyNewPatients} nuevos · ${monthlyReturningPatients} recurrentes (este mes)`}
                  loading={loading}
                  onClick={openPatientsModal}
                  sparklineData={cashFlowPoints.map((p) => p.citasProgramadas)}
                  sparklineColor="#2dd4bf"
                />
                <StatTile
                  icon={<DollarSign size={20} />}
                  title="Ingresos del mes"
                  value={formatHNL(monthIncome)}
                  change="Del 1° al 1° del próx. mes"
                  loading={loading || monthIncomeLoading}
                  sparklineData={cashFlowPoints.map((p) => p.ingresos)}
                  sparklineColor="#14b8a6"
                />
                <StatTile
                  icon={<Activity size={20} />}
                  title="Tratamientos completados"
                  value={treatmentCount}
                  change={`${individualTreatmentCount} ${individualTreatmentCount === 1 ? 'tratamiento individual' : 'tratamientos individuales'} este mes`}
                  loading={loading}
                  sparklineData={cashFlowPoints.map((p) => p.tratamientosCompletados)}
                  sparklineColor="#f59e0b"
                />
                <StatTile
                  icon={<CalendarClock size={20} />}
                  title="Seguimiento pacientes"
                  value={followUpCount}
                  change="Más de 5 meses sin tratamiento"
                  loading={loading}
                  onClick={() => router.push('/patient-follow-up')}
                  sparklineData={cashFlowPoints.map((p) => p.citasProgramadas)}
                  sparklineColor="#f59e0b"
                />
                <StatTile
                  icon={<Users size={20} />}
                  title="Prospectos ortodoncia"
                  value={prospectOrtoCount}
                  change="Marcados en odontograma"
                  loading={loading}
                  onClick={openProspectOrtoModal}
                  sparklineData={cashFlowPoints.map((p) => p.citasProgramadas)}
                  sparklineColor="#a78bfa"
                />
              </>
            ) : userRole === 'admin' ? (
              <>
                <StatTile
                  icon={<Users size={20} />}
                  title="Total de pacientes"
                  value={patientCount}
                  change={`${monthlyNewPatients} nuevos · ${monthlyReturningPatients} recurrentes (este mes)`}
                  loading={loading}
                  onClick={() => router.push('/pacientes')}
                  sparklineData={cashFlowPoints.map((p) => p.citasProgramadas)}
                  sparklineColor="#2dd4bf"
                />
                <StatTile
                  icon={<DollarSign size={20} />}
                  title="Ingresos del mes"
                  value={formatHNL(monthIncome)}
                  change="Del 1° al 1° del próx. mes (todos los doctores)"
                  loading={loading || monthIncomeLoading}
                  sparklineData={cashFlowPoints.map((p) => p.ingresos)}
                  sparklineColor="#14b8a6"
                />
                <StatTile
                  icon={<Activity size={20} />}
                  title="Tratamientos completados"
                  value={treatmentCount}
                  change={`${individualTreatmentCount} ${individualTreatmentCount === 1 ? 'tratamiento' : 'tratamientos'} individuales este mes (todos)`}
                  loading={loading}
                  sparklineData={cashFlowPoints.map((p) => p.tratamientosCompletados)}
                  sparklineColor="#f59e0b"
                />
                <StatTile
                  icon={<DollarSign size={20} />}
                  title="Cuentas por cobrar"
                  value={formatHNL(outstandingBalances.totalOutstandingHNL)}
                  change={`${outstandingBalances.patientsWithBalance} pacientes con saldo pendiente`}
                  loading={loading || adminMetricsLoading}
                  onClick={() => router.push('/reports')}
                  sparklineData={cobradoVsFacturadoPoints.map((p) => Math.max(0, p.facturado - p.cobrado))}
                  sparklineColor="#f59e0b"
                />
                <StatTile
                  icon={<AlertTriangle size={20} />}
                  title="Alertas de inventario"
                  value={inventarioAlerts.lowStockCount + inventarioAlerts.outOfStockCount}
                  change={`${inventarioAlerts.lowStockCount} bajo mínimo · ${inventarioAlerts.outOfStockCount} agotados`}
                  loading={loading || adminMetricsLoading}
                  onClick={() => router.push('/inventario')}
                  sparklineData={cashFlowPoints.map((p) => p.citasProgramadas)}
                  sparklineColor="#ef4444"
                />
              </>
            ) : userRole === 'staff' ? (
              <>
                <StatTile
                  icon={<ListChecks size={20} />}
                  title="Tareas pendientes"
                  value="5"
                  change="Por completar"
                  loading={loading}
                  sparklineData={cashFlowPoints.map((p) => p.citasProgramadas)}
                  sparklineColor="#f59e0b"
                />
                <StatTile
                  icon={<MessageSquare size={20} />}
                  title="Mensajes hoy"
                  value="3"
                  change="Sin responder"
                  loading={loading}
                  sparklineData={cashFlowPoints.map((p) => p.citasProgramadas)}
                  sparklineColor="#38bdf8"
                />
                <StatTile
                  icon={<FileText size={20} />}
                  title="Documentos"
                  value="8"
                  change="Por procesar"
                  loading={loading}
                  sparklineData={cashFlowPoints.map((p) => p.citasProgramadas)}
                  sparklineColor="#14b8a6"
                />
                <StatTile
                  icon={<Users size={20} />}
                  title="Prospectos ortodoncia"
                  value={prospectOrtoCount}
                  change="Marcados en odontograma"
                  loading={loading}
                  onClick={openProspectOrtoModal}
                  sparklineData={cashFlowPoints.map((p) => p.citasProgramadas)}
                  sparklineColor="#a78bfa"
                />
              </>
            ) : (
              <>
                <div className="sm:col-span-2 lg:col-span-3 xl:col-span-4">
                  <StatTile
                    icon={<Users size={20} />}
                    title="Total de pacientes"
                    value={patientCount}
                    change="En el sistema"
                    loading={loading}
                    sparklineData={cashFlowPoints.map((p) => p.citasProgramadas)}
                    sparklineColor="#2dd4bf"
                  />
                </div>
                <StatTile
                  icon={<Users size={20} />}
                  title="Prospectos ortodoncia"
                  value={prospectOrtoCount}
                  change="Marcados en odontograma"
                  loading={loading}
                  onClick={openProspectOrtoModal}
                  sparklineData={cashFlowPoints.map((p) => p.citasProgramadas)}
                  sparklineColor="#a78bfa"
                />
              </>
            )}
          </div>

        {/* Main content: chart + right panel */}
        {userRole === 'admin' ? (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 mb-8">
            <div className="xl:col-span-8 rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-slate-900/50 backdrop-blur-sm overflow-hidden p-4 sm:p-5 min-h-[420px]">
              <CashFlowChart
                data={cashFlowPoints}
                adminData={cobradoVsFacturadoPoints.map(p => ({ ...p, label: p.date.slice(8, 10) + '/' + p.date.slice(5, 7), citasProgramadas: cashFlowPoints.find(c => c.date === p.date)?.citasProgramadas || 0 }))}
                loading={cashFlowLoading}
                chartType={cashFlowChartType}
                onChartTypeChange={setCashFlowChartType}
                selectedTimeframe={cashFlowRange}
                onTimeframeChange={(range) => setCashFlowRange(range as 'current_month' | '30d' | '6m' | '1y')}
                mode="admin-production"
                onDoctorBreakdownToggle={() => {}}
              />
            </div>
            <div className="xl:col-span-4 rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-slate-900/50 backdrop-blur-sm overflow-hidden p-4 sm:p-5 min-h-[420px]">
              <AdminOperationalPanel
                cobrosPendientesHoy={cobrosPendientesHoy}
                citasSinConfirmarManana={citasSinConfirmarManana}
                inventarioAlerts={inventarioAlerts}
                doctorProductivity={doctorProductivity}
                cubicleUtilization={cubicleUtilization}
                loading={adminMetricsLoading}
              />
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 mb-8">
            <div className="xl:col-span-2 rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-slate-900/50 backdrop-blur-sm overflow-hidden p-4 sm:p-5 min-h-[420px]">
              <CashFlowChart
                data={cashFlowPoints}
                loading={cashFlowLoading}
                chartType={cashFlowChartType}
                onChartTypeChange={setCashFlowChartType}
                selectedTimeframe={cashFlowRange}
                onTimeframeChange={(range) => setCashFlowRange(range as 'current_month' | '30d' | '6m' | '1y')}
              />
            </div>
            <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-slate-900/50 backdrop-blur-sm overflow-hidden p-4 sm:p-5">
              <ChairOccupancyAlerts chairs={chairs} financialAlerts={financialAlerts} upcomingEventPreviews={upcomingEventPreviews} loading={loading} />
            </div>
          </div>
        )}

        {/* Próximos eventos */}
        <div className="grid grid-cols-1 gap-6 mb-8">
          <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-slate-900/50 backdrop-blur-sm overflow-hidden">
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800/40 px-4 py-3 sm:px-6">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-100 dark:bg-slate-800/50 text-slate-400">
                  <CalendarDays size={16} />
                </div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-200">Próximos eventos</h3>
              </div>
              <div className="flex items-center gap-2">
                <Link
                  href="/calendario"
                  className="inline-flex items-center gap-1 text-xs font-medium text-teal-500 dark:text-teal-400 hover:text-teal-400"
                >
                  Ver calendario
                  <ArrowUpRight size={12} />
                </Link>
              </div>
            </div>

            <div className="p-4 sm:p-6">
              {loading ? (
                <div className="flex items-center justify-center py-8">
                  <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-teal-500"></div>
                  <span className="ml-2 text-sm text-slate-600 dark:text-slate-400">Cargando eventos...</span>
                </div>
              ) : upcomingEvents.length === 0 ? (
                <div className="text-center py-8">
                  <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400">
                    <CalendarDays size={20} />
                  </div>
                  <h4 className="text-lg font-medium text-slate-900 dark:text-slate-200 mb-2">No hay eventos próximos</h4>
                  <p className="text-sm text-slate-600 dark:text-slate-400 mb-4">No tienes citas programadas para hoy o mañana.</p>
                  <Link
                    href="/calendario"
                    className="inline-flex items-center gap-2 px-3 py-1.5 rounded-6 border border-teal-500/40 bg-teal-500/10 text-teal-400 text-sm font-medium hover:bg-teal-500/20 transition-[background,border] duration-150"
                  >
                    <CalendarDays size={14} />
                    Crear evento
                  </Link>
                </div>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800/40">
                  {upcomingEvents.map((event) => {
                    const statusLabel =
                      event.status === 'confirmed'
                        ? 'Confirmada'
                        : event.status === 'pending'
                          ? 'Pendiente'
                          : event.status === 'cancelled'
                            ? 'Cancelada'
                            : 'Programada';
                    const statusTone =
                      event.status === 'confirmed'
                        ? 'border-teal-500/20 bg-teal-500/10 text-teal-500 dark:text-teal-400'
                        : event.status === 'pending'
                          ? 'border-amber-500/20 bg-amber-500/10 text-amber-600 dark:text-amber-400'
                          : event.status === 'cancelled'
                            ? 'border-rose-500/20 bg-rose-500/10 text-rose-600 dark:text-rose-400'
                            : 'border-slate-300/60 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300';
                    const dotTone =
                      event.status === 'confirmed'
                        ? 'bg-teal-400'
                        : event.status === 'pending'
                          ? 'bg-amber-400'
                          : event.status === 'cancelled'
                            ? 'bg-rose-400'
                            : 'bg-slate-400';
                    const patientName =
                      event.patient_name || event.patient?.nombre_completo || event.title || 'Paciente sin nombre';

                    return (
                      <div key={event.id} className="px-1 py-4 sm:px-2">
                        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                          <div className="min-w-0 flex-1 space-y-1.5">
                            <span className={cn('inline-flex w-fit items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-medium', statusTone)}>
                              <span className={cn('h-1.5 w-1.5 rounded-full', dotTone)} />
                              {statusLabel}
                            </span>
                            <div className="truncate text-base font-medium text-slate-900 dark:text-slate-100">
                              {patientName}
                            </div>
                            <div className="flex items-center gap-1.5 whitespace-nowrap text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                              <CalendarDays size={12} className="shrink-0 text-slate-400" />
                              <span>{formatEventDateShort(event.date)}</span>
                              {event.start_time && <span className="text-slate-400">•</span>}
                              {event.start_time && <span>{formatClock12(event.start_time)}</span>}
                              {(event.end_time || event.start_time) && <span className="text-slate-400">–</span>}
                              {(event.end_time || event.start_time) && <span>{formatClock12(event.end_time || event.start_time)}</span>}
                            </div>
                            {(event.location || event.cubiculo) && (
                              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                                {event.location && (
                                  <span className="inline-flex items-center gap-1.5 min-w-0">
                                    <MapPin size={12} className="shrink-0 text-slate-400" />
                                    <span className="truncate">{event.location}</span>
                                  </span>
                                )}
                                {event.cubiculo ? (
                                  <span className="inline-flex items-center rounded-full border border-cyan-200/80 bg-cyan-50/80 px-2 py-0.5 text-[10px] font-semibold text-cyan-700 dark:border-cyan-500/30 dark:bg-cyan-500/10 dark:text-cyan-200">
                                    Cubículo {event.cubiculo}
                                  </span>
                                ) : null}
                              </div>
                            )}
                          </div>

                          <div className="flex shrink-0 flex-col items-start gap-2 md:items-end">
                            {eventParticipants[event.id] && eventParticipants[event.id].length > 0 && (
                              <div className="flex items-center gap-2">
                                <span className="text-[10px] text-slate-500 dark:text-slate-400">Participantes:</span>
                                <div className="flex -space-x-1">
                                  {eventParticipants[event.id].slice(0, 4).map((participant: any) => (
                                    <div
                                      key={participant.id}
                                      className="relative"
                                      title={`${participant.first_name} ${participant.last_name} (${participant.role === 'owner' ? 'Organizador' : participant.role === 'invitee_accepted' ? 'Invitado' : 'Pendiente'})`}
                                    >
                                      <div className="h-7 w-7 overflow-hidden rounded-full border border-white/10 bg-slate-700">
                                        <img
                                          src={
                                            participant.profileImageUrl ||
                                            `https://ui-avatars.com/api/?name=${encodeURIComponent(
                                              `${participant.first_name} ${participant.last_name}`.trim() || 'U',
                                            )}&background=random&size=32`
                                          }
                                          alt={`${participant.first_name} ${participant.last_name}`}
                                          className="h-full w-full object-cover"
                                          onError={(e) => {
                                            const names = encodeURIComponent(`${participant.first_name} ${participant.last_name}`.trim() || 'U');
                                            e.currentTarget.src = `https://ui-avatars.com/api/?name=${names}&background=random&size=32`;
                                          }}
                                        />
                                      </div>
                                      {participant.role === 'owner' && (
                                        <div className="absolute -left-1 -top-1 flex h-3 w-3 items-center justify-center rounded-full border border-slate-900 bg-teal-500">
                                          <i className="fas fa-crown text-[7px] text-white"></i>
                                        </div>
                                      )}
                                    </div>
                                  ))}
                                  {eventParticipants[event.id].length > 4 && (
                                    <div className="flex h-7 w-7 items-center justify-center rounded-full border border-white/10 bg-slate-700 text-[10px] font-medium text-slate-300">
                                      +{eventParticipants[event.id].length - 4}
                                    </div>
                                  )}
                                </div>
                              </div>
                            )}

                            <div className="flex flex-wrap items-center gap-2 justify-start md:justify-end">
                              {event.patient_id ? (
                                <Link
                                  href={`/menu-navegacion?id=${encodeURIComponent(event.patient_id)}`}
                                  className="inline-flex items-center gap-1.5 rounded-full border border-teal-500/40 bg-teal-500/10 px-3 py-1 text-xs font-medium text-teal-500 dark:text-teal-400 hover:bg-teal-500/20 transition-[background,border] duration-150"
                                >
                                  <LayoutGrid size={12} />
                                  Menú
                                </Link>
                              ) : (
                                <Link
                                  href="/patient-form"
                                  className="inline-flex items-center gap-1.5 rounded-full border border-teal-500/40 bg-teal-500/10 px-3 py-1 text-xs font-medium text-teal-500 dark:text-teal-400 hover:bg-teal-500/20 transition-[background,border] duration-150"
                                >
                                  <FilePlus2 size={12} />
                                  Nueva historia clínica
                                </Link>
                              )}
                              {event.phone && (
                                <>
                                  <a
                                    href={whatsAppLink(event.phone, event.phone_country)}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    title="Abrir chat de WhatsApp"
                                    className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20 transition-[background] duration-150"
                                  >
                                    <AnimatedWhatsApp size={14} className="shrink-0" />
                                    {formatPhoneDisplay(event.phone, event.phone_country || '504')}
                                  </a>
                                  <a
                                    href={buildReminderLink(event)}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    title="Enviar recordatorio de cita por WhatsApp"
                                    className="inline-flex items-center gap-1.5 rounded-full border border-green-500/30 bg-green-500/10 px-2.5 py-1 text-xs font-medium text-green-700 dark:text-green-400 hover:bg-green-500/20 transition-[background,border] duration-150"
                                  >
                                    <Bell size={14} className="shrink-0" />
                                    Recordatorio
                                  </a>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
            </div>
          )}

          {userRole === 'admin' && dashboardTab === 'gift-certificates' && (
            <div
              role="tabpanel"
              id="dashboard-panel-gift-certificates"
              aria-labelledby="dashboard-tab-gift-certificates"
            >
              <GiftCertificatesPanel openIssueRef={giftPanelOpenIssueRef} />
            </div>
          )}
      </div>
    </div>
    {showPatientsModal && (
      <PatientsTableModal
        title="Mis pacientes - Detalles completos"
        loading={patientsModalLoading}
        patients={doctorPatients}
        onClose={closePatientsModal}
        emptyTitle="No tienes pacientes asignados"
        emptyDescription="No se encontraron pacientes para tu cuenta."
      />
    )}

    {showProspectModal && (
      <PatientsTableModal
        title="Prospecto para ortodoncia - Pacientes"
        loading={prospectModalLoading}
        patients={prospectPatients}
        onClose={closeProspectOrtoModal}
        emptyTitle="No hay pacientes marcados"
        emptyDescription="No hay pacientes marcados como prospecto para ortodoncia en el odontograma."
      />
    )}
  </>
  );
}
