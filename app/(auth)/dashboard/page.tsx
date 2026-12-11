// app/dashboard/page.tsx
'use client';

import { useUser } from '@clerk/nextjs';
import Link from 'next/link';
import { useState, useEffect, useCallback } from 'react';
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
  Bell,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { PatientService } from '../../../services/patientService';
import { CompletedTreatmentService } from '../../../services/completedTreatmentService';
import { UserAvatar } from '../../../components/ui/UserComponents';
import { useRoleBasedAccess } from '../../../hooks/useRoleBasedAccess';
import PatientsTableModal from '../../../components/PatientsTableModal';
import { formatClock12 } from '@/calendario/timezone';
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
  const timeSpan = `${formatClock12(event.start_time)} – ${formatClock12(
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
}

function StatTile({ icon, title, value, change, loading, onClick }: StatTileProps) {
  const Wrapper = onClick ? 'button' : 'div';
  return (
    <Wrapper
      onClick={onClick}
      className={cn(
        'group relative overflow-hidden rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-slate-900/50 backdrop-blur-sm p-4',
        onClick
          ? 'cursor-pointer text-left hover:border-teal-500/40 hover:bg-slate-100 dark:bg-slate-800/80 transition-[border,background] duration-150'
          : '',
      )}
    >
      <div className="relative flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="text-sm font-medium text-slate-600 dark:text-slate-300 line-clamp-2">{title}</div>
          <div className="mt-1 text-2xl font-medium text-slate-900 dark:text-slate-100 tabular-nums">
            {loading ? <span className="text-slate-600">...</span> : value}
          </div>
          {change && <div className="mt-0.5 text-xs text-slate-600 dark:text-slate-400 tabular-nums">{change}</div>}
        </div>
        <div className="flex items-start gap-1 mt-0.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-slate-200 dark:border-slate-200 dark:border-slate-700/60 bg-slate-100 dark:bg-slate-100 dark:bg-slate-800/50 text-slate-400">
            {icon}
          </div>
          {onClick && (
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-400 opacity-0 transition-opacity duration-150 group-hover:opacity-100">
              <ArrowUpRight size={14} />
            </span>
          )}
        </div>
      </div>
    </Wrapper>
  );
}

export default function DashboardPage() {
  const { user } = useUser();
  const { userRole } = useRoleBasedAccess();
  const router = useRouter();
  const [patientCount, setPatientCount] = useState<number>(0);
  const [treatmentCount, setTreatmentCount] = useState<number>(0);
  const [individualTreatmentCount, setIndividualTreatmentCount] = useState<number>(0);
  const [todayIncome, setTodayIncome] = useState<number>(0);
  const [averageRevenue, setAverageRevenue] = useState<number>(0);
  const [patientStats, setPatientStats] = useState<any>({ newPatients: 0, returningPatients: 0 });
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
      const evRes = await fetch('/api/events/upcoming', {
        headers: { 'x-user-id': user.id },
      });
      const userUpcomingEvents = evRes.ok ? await evRes.json() : [];
      setUpcomingEvents(userUpcomingEvents);

      const participantsData: Record<string, any[]> = {};
      for (const event of userUpcomingEvents) {
        if (event.id) {
          const res = await fetch(`/api/events/${event.id}/participants`, {
            headers: { 'x-user-id': event.user_id },
          });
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

  useEffect(() => {
    const fetchDashboardData = async () => {
      try {
        setLoading(true);
        const doctorName = user?.fullName || '';

        await refreshUpcomingEvents();

        if (userRole === 'doctor') {
          const doctorPatients = await PatientService.getPatientsByDoctor(doctorName);
          const doctorPatientStats = await PatientService.getDoctorPatientStats(doctorName);
          setPatientCount(doctorPatients.length);
          setPatientStats(doctorPatientStats);

          const { OdontogramPilotService } = await import('../../../services/odontogramPilotService');
          const prospectCount = await OdontogramPilotService.getProspectOrtoCount();
          setProspectOrtoCount(prospectCount);

          const completedCount = await CompletedTreatmentService.getCompletedTreatmentsCountByDoctor(doctorName);
          setTreatmentCount(completedCount);

          const individualCount = await CompletedTreatmentService.getIndividualTreatmentsCountByDoctor(doctorName);
          setIndividualTreatmentCount(individualCount);

          const avgRevenue = await CompletedTreatmentService.getDoctorAverageRevenue(doctorName);
          setAverageRevenue(avgRevenue);

          const followUpRes = await fetch('/api/patient-follow-up?type=all');
          const followUpJson = await followUpRes.json();
          setFollowUpCount(followUpJson.data?.length || 0);

        } else if (userRole === 'admin') {
          const allPatients = await PatientService.getPatients();
          setPatientCount(allPatients.length);

          const { OdontogramPilotService } = await import('../../../services/odontogramPilotService');
          const prospectCount = await OdontogramPilotService.getProspectOrtoCount();
          setProspectOrtoCount(prospectCount);

          const now = new Date();
          const firstOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
          const firstOfNextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);
          const { supabase } = await import('../../../lib/supabase');

          const { data: monthlyCompleted } = await supabase
            .from('tratamientos_completados')
            .select(`
              id,
              fecha_cita,
              vista_tratamientos_realizados_detalles!inner (
                doctor_name
              )
            `)
            .gte('fecha_cita', firstOfMonth.toISOString().split('T')[0])
            .lt('fecha_cita', firstOfNextMonth.toISOString().split('T')[0]);
          setTreatmentCount(monthlyCompleted?.length || 0);

          const { data: monthlyItems } = await supabase
            .from('vista_tratamientos_realizados_detalles')
            .select('id')
            .gte('creado_en', firstOfMonth.toISOString())
            .lt('creado_en', firstOfNextMonth.toISOString());
          setIndividualTreatmentCount(monthlyItems?.length || 0);

          const followUpRes = await fetch('/api/patient-follow-up?type=all');
          const followUpJson = await followUpRes.json();
          setFollowUpCount(followUpJson.data?.length || 0);

          const today = new Date();
          const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate());
          const tomorrowStart = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
          const { ReportsService } = await import('../../../services/reportsService');
          const receivedToday = await ReportsService.getCashReceivedInRange(
            todayStart.toISOString(),
            tomorrowStart.toISOString()
          );
          setTodayIncome(receivedToday);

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
        setAverageRevenue(0);
        setTodayIncome(0);
        setPatientStats({ newPatients: 0, returningPatients: 0 });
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

  const todayLabel = safeLocaleDate(new Date(), {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  return (
    <>
      <div className="py-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          {/* Welcome header */}
          <div className="flex items-center justify-between gap-4 sm:flex-row sm:items-center">
            <div className="flex flex-col gap-1">
              <p className="text-xs font-medium text-slate-600 dark:text-slate-400 uppercase tracking-tight">{todayLabel}</p>
              <p className="text-sm text-slate-400">Resumen de pacientes, tratamientos y citas de hoy.</p>
            </div>
            <div className="flex items-center gap-2 sm:flex-row sm:items-center">
              <Link
                href="/patient-form"
                className="inline-flex items-center gap-2 rounded-full border border-teal-500/40 bg-teal-500/10 px-3 py-1.5 text-xs font-medium text-teal-400 hover:bg-teal-500/20 transition-[background,border] duration-150"
              >
                Nuevo paciente
              </Link>
            </div>
          </div>

          {/* Statistics */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5 gap-3 mt-6 mb-8">
            {userRole === 'doctor' ? (
              <>
                <StatTile
                  icon={<Users size={20} />}
                  title="Mis pacientes"
                  value={patientCount}
                  change={`${patientStats.newPatients} nuevos · ${patientStats.returningPatients} recurrentes`}
                  loading={loading}
                  onClick={openPatientsModal}
                />
                <StatTile
                  icon={<Activity size={20} />}
                  title="Tratamientos completados"
                  value={treatmentCount}
                  change={averageRevenue > 0 ? `Promedio: ${formatHNL(averageRevenue)}` : 'Sin datos'}
                  loading={loading}
                />
                <StatTile
                  icon={<CalendarClock size={20} />}
                  title="Tratamientos individuales"
                  value={individualTreatmentCount}
                  change="Este mes"
                  loading={loading}
                />
                <StatTile
                  icon={<CalendarClock size={20} />}
                  title="Seguimiento pacientes"
                  value={followUpCount}
                  change="Más de 5 meses sin tratamiento"
                  loading={loading}
                  onClick={() => router.push('/patient-follow-up')}
                />
                <StatTile
                  icon={<Users size={20} />}
                  title="Prospectos ortodoncia"
                  value={prospectOrtoCount}
                  change="Marcados en odontograma"
                  loading={loading}
                  onClick={openProspectOrtoModal}
                />
              </>
            ) : userRole === 'admin' ? (
              <>
                <StatTile
                  icon={<Users size={20} />}
                  title="Total de pacientes"
                  value={patientCount}
                  change="Todos los roles"
                  loading={loading}
                />
                <StatTile
                  icon={<Activity size={20} />}
                  title="Tratamientos totales"
                  value={treatmentCount}
                  change="Todos los tratamientos"
                  loading={loading}
                />
                <StatTile
                  icon={<DollarSign size={20} />}
                  title="Ingresos hoy"
                  value={formatHNL(todayIncome)}
                  change="Efectivo recibido hoy"
                  loading={loading}
                />
                <StatTile
                  icon={<TrendingUp size={20} />}
                  title="Tasa de actividad"
                  value="87%"
                  change="vs mes pasado"
                  loading={loading}
                />
                <StatTile
                  icon={<CalendarClock size={20} />}
                  title="Tratamientos individuales"
                  value={individualTreatmentCount}
                  change="Este mes"
                  loading={loading}
                />
                <StatTile
                  icon={<CalendarClock size={20} />}
                  title="Seguimiento pacientes"
                  value={followUpCount}
                  change="Más de 5 meses sin tratamiento"
                  loading={loading}
                  onClick={() => router.push('/patient-follow-up')}
                />
                <StatTile
                  icon={<Users size={20} />}
                  title="Prospectos ortodoncia"
                  value={prospectOrtoCount}
                  change="Marcados en odontograma"
                  loading={loading}
                  onClick={openProspectOrtoModal}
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
                />
                <StatTile
                  icon={<MessageSquare size={20} />}
                  title="Mensajes hoy"
                  value="3"
                  change="Sin responder"
                  loading={loading}
                />
                <StatTile
                  icon={<FileText size={20} />}
                  title="Documentos"
                  value="8"
                  change="Por procesar"
                  loading={loading}
                />
                <StatTile
                  icon={<Users size={20} />}
                  title="Prospectos ortodoncia"
                  value={prospectOrtoCount}
                  change="Marcados en odontograma"
                  loading={loading}
                  onClick={openProspectOrtoModal}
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
                  />
                </div>
                <StatTile
                  icon={<Users size={20} />}
                  title="Prospectos ortodoncia"
                  value={prospectOrtoCount}
                  change="Marcados en odontograma"
                  loading={loading}
                  onClick={openProspectOrtoModal}
                />
              </>
            )}
          </div>

          {/* Próximos Eventos */}
          <div className="overflow-hidden rounded-12 border border-slate-800/50 bg-white dark:bg-slate-900/60 shadow-sm">
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800/40 px-4 py-3 sm:px-6">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-100 dark:bg-slate-800/50 text-slate-400">
                  <CalendarDays size={16} />
                </div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-200">Próximos eventos</h3>
              </div>
              <Link
                href="/calendario"
                className="inline-flex items-center gap-1 text-xs font-medium text-teal-500 dark:text-teal-400 hover:text-teal-400"
              >
                Ver calendario
                <ArrowUpRight size={12} />
              </Link>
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
                  {upcomingEvents.map((event) => (
                    <div
                      key={event.id}
                      className="pt-4 pb-3"
                    >
                      <div className="flex items-start justify-between gap-4">
                        <div className="min-w-0 flex-1 flex flex-col gap-1.5">
                          <span className="inline-flex items-center gap-1.5 w-fit self-start px-2.5 py-0.5 rounded-full border border-teal-500/20 bg-teal-500/10 text-[10px] font-medium text-teal-400">
                            <span className="h-1.5 w-1.5 rounded-full bg-teal-400"></span>
                            {event.status === 'confirmed' ? 'Confirmada' :
                             event.status === 'pending' ? 'Pendiente' :
                             event.status}
                          </span>
                          <div className="font-medium text-slate-900 dark:text-slate-200 line-clamp-1">
                            {event.patient_name || event.patient?.nombre_completo || event.title}
                          </div>
                          <div className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                            <CalendarDays size={12} className="shrink-0" />
                            <span>{formatEventDateShort(event.date)}</span>
                            {event.start_time && <span className="text-slate-600">•</span>}
                            {event.start_time && <span>{formatClock12(event.start_time)}</span>}
                            {event.end_time && <span className="text-slate-600">–</span>}
                            {event.end_time && <span>{formatClock12(event.end_time)}</span>}
                          </div>
                          {event.location && (
                            <div className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400">
                              <MapPin size={12} className="shrink-0" />
                              <span>{event.location}</span>
                            </div>
                          )}
                          {event.description && (
                            <div className="text-sm text-slate-600 dark:text-slate-400 line-clamp-2">{event.description}</div>
                          )}
                        </div>

                        <div className="flex shrink-0 flex-col items-end justify-between gap-2">
                          {eventParticipants[event.id] && eventParticipants[event.id].length > 0 && (
                            <div className="flex items-center gap-1">
                              <span className="text-[10px] text-slate-600 dark:text-slate-400">Participantes:</span>
                              <div className="flex -space-x-1">
                                {eventParticipants[event.id].slice(0, 4).map((participant) => (
                                  <div key={participant.id} className="relative" title={`${participant.first_name} ${participant.last_name} (${participant.role === 'owner' ? 'Organizador' : participant.role === 'invitee_accepted' ? 'Invitado' : 'Pendiente'})`}>
                                    <div className="w-7 h-7 rounded-full overflow-hidden border border-white/10 bg-slate-700">
                                      {participant.profileImageUrl ? (
                                        <img
                                          src={participant.profileImageUrl}
                                          alt={`${participant.first_name} ${participant.last_name}`}
                                          className="w-full h-full object-cover"
                                          onError={(e) => {
                                            const names = `${participant.first_name} ${participant.last_name}`.replace(/\s+/g, '+');
                                            e.currentTarget.src = `https://ui-avatars.com/api/?name=${names}&background=random&size=32`;
                                          }}
                                        />
                                      ) : (
                                        <img
                                          src={`https://ui-avatars.com/api/?name=${participant.first_name}+${participant.last_name}&background=random&size=32`}
                                          alt={`${participant.first_name} ${participant.last_name}`}
                                          className="w-full h-full object-cover"
                                        />
                                      )}
                                    </div>
                                    {participant.role === 'owner' && (
                                      <div className="absolute -left-1 -top-1 w-3 h-3 rounded-full border border-slate-900 bg-teal-500 flex items-center justify-center">
                                        <i className="fas fa-crown text-white text-[10px]"></i>
                                      </div>
                                    )}
                                  </div>
                                ))}
                                {eventParticipants[event.id].length > 4 && (
                                  <div className="w-7 h-7 rounded-full border border-white/10 bg-slate-700 flex items-center justify-center text-[10px] font-medium text-slate-600 dark:text-slate-300">
                                    +{eventParticipants[event.id].length - 4}
                                  </div>
                                )}
                              </div>
                            </div>
                          )}
                          <div className="flex items-center gap-2.5 w-full">
                            {event.patient_id ? (
                              <Link
                                href={`/menu-navegacion?id=${encodeURIComponent(event.patient_id)}`}
                                className="inline-flex items-center gap-1.5 rounded-full border border-teal-500/40 bg-teal-500/10 px-3 py-1 text-xs font-medium text-teal-400 hover:bg-teal-500/20 transition-[background,border] duration-150"
                              >
                                <LayoutGrid size={12} />
                                Menú
                              </Link>
                            ) : (
                              <Link
                                href="/patient-form"
                                className="inline-flex items-center gap-1.5 rounded-full border border-teal-500/40 bg-teal-500/10 px-3 py-1 text-xs font-medium text-teal-400 hover:bg-teal-500/20 transition-[background,border] duration-150"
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
                                  className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-400 hover:bg-emerald-500/20 transition-[background] duration-150"
                                >
                                  <AnimatedWhatsApp size={14} className="shrink-0" />
                                  {formatPhoneDisplay(event.phone, event.phone_country || '504')}
                                </a>
                                <a
                                  href={buildReminderLink(event)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  title="Enviar recordatorio de cita por WhatsApp"
                                  className="inline-flex items-center gap-1.5 rounded-full border border-green-500/30 bg-green-500/10 px-2.5 py-1 text-xs font-medium text-green-700 hover:bg-green-500/20 transition-[background,border] duration-150"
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
                  ))}
                </div>
              )}
            </div>
          </div>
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
