'use client';

import { useCallback, useEffect, useState } from 'react';
import { FiMessageCircle, FiClock, FiCalendar } from 'react-icons/fi';
import { useRoleBasedAccess } from '@/hooks/useRoleBasedAccess';
import { usePagePreferences } from '@/hooks/useUserPreferences';

interface PreferenciasClinicasProps {
  user: any;
  showToast: (message: string, variant?: string) => void;
}

const WHATSAPP_VARIABLES = [
  '{paciente}',
  '{fecha}',
  '{hora}',
  '{clinica}',
  '{direccion}',
];

const APPOINTMENT_MINUTES_OPTIONS: Array<{ value: number; label: string }> = [
  { value: 30, label: '30 minutos' },
  { value: 45, label: '45 minutos' },
  { value: 60, label: '60 minutos' },
];

const CALENDAR_VIEW_OPTIONS: Array<{ value: 'day' | 'week' | 'month'; label: string }> = [
  { value: 'day', label: 'Día' },
  { value: 'week', label: 'Semana' },
  { value: 'month', label: 'Mes' },
];

const DEFAULT_WHATSAPP_TEMPLATE = `Hola {paciente}, te recordamos tu cita en {clinica} el {fecha} a las {hora}. Dirección: {direccion}. Respondé este mensaje para confirmar.`;

export default function PreferenciasClinicas({ showToast }: PreferenciasClinicasProps) {
  const { userRole } = useRoleBasedAccess();
  const {
    preferences: prefs,
    updatePreferences: updatePrefs,
    loading,
  } = usePagePreferences('clinicas');
  const [whatsappTemplate, setWhatsappTemplate] = useState<string>('');
  const [defaultMinutes, setDefaultMinutes] = useState<number>(30);
  const [defaultView, setDefaultView] = useState<'day' | 'week' | 'month'>('week');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!prefs) return;
    const clinical = prefs.clinical_preferences ?? {};
    setWhatsappTemplate(
      clinical.whatsapp_templates?.default ?? DEFAULT_WHATSAPP_TEMPLATE
    );
    setDefaultMinutes(
      typeof clinical.default_appointment_minutes === 'number'
        ? clinical.default_appointment_minutes
        : 30
    );
    setDefaultView(
      ['day', 'week', 'month'].includes(clinical.default_calendar_view ?? '')
        ? (clinical.default_calendar_view as 'day' | 'week' | 'month')
        : 'week'
    );
  }, [prefs]);

  const handleSave = useCallback(async () => {
    setSaving(true);
    try {
      await updatePrefs({
        clinical_preferences: {
          whatsapp_templates: { default: whatsappTemplate },
          default_appointment_minutes: defaultMinutes,
          default_calendar_view: defaultView,
        },
      });
      showToast('Preferencias clínicas guardadas', 'success');
    } catch {
      showToast('No se pudieron guardar las preferencias clínicas', 'error');
    } finally {
      setSaving(false);
    }
  }, [whatsappTemplate, defaultMinutes, defaultView, updatePrefs, showToast]);

  // Role gate (after all hooks): only Doctor/Admin can manage clinical preferences.
  if (userRole !== 'admin' && userRole !== 'doctor') {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <FiMessageCircle className="mx-auto h-12 w-12 text-gray-400 dark:text-gray-600 mb-3" />
        <h2 className="text-base font-semibold text-gray-900 dark:text-gray-100">
          Acceso restringido
        </h2>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          Las preferencias clínicas están disponibles para Doctores y
          Administradores.
        </p>
      </div>
    );
  }

  if (loading) {
    return <p className="text-sm text-gray-500 dark:text-gray-400">Cargando preferencias…</p>;
  }

  return (
    <div className="flex flex-col gap-4">
      <section className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm dark:border-gray-700 dark:bg-gray-800">
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
          Preferencias clínicas
        </h2>
        <p className="text-sm text-gray-500 dark:text-gray-400 mb-5">
          Plantillas de WhatsApp, duración de cita por defecto y vista de calendario.
        </p>

        <div className="space-y-5">
          <div>
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <FiMessageCircle className="h-4 w-4 text-gray-400" />
                <label className="text-sm font-medium text-gray-900 dark:text-gray-100">
                  Plantilla de WhatsApp por defecto
                </label>
              </div>
              <button
                type="button"
                onClick={() => setWhatsappTemplate(DEFAULT_WHATSAPP_TEMPLATE)}
                className="text-xs text-teal-600 dark:text-teal-400 hover:underline"
              >
                Restablecer por defecto
              </button>
            </div>
            <textarea
              value={whatsappTemplate}
              onChange={(e) => setWhatsappTemplate(e.target.value)}
              className="w-full min-h-[120px] rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-teal-500 focus:ring-1 focus:ring-teal-500 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100 font-mono resize-y"
              placeholder={DEFAULT_WHATSAPP_TEMPLATE}
            />
            <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
              Variables disponibles: {WHATSAPP_VARIABLES.join(', ')}.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-2">
              <label className="text-xs font-medium text-gray-600 dark:text-gray-300">
                Duración de cita por defecto
              </label>
              <select
                value={String(defaultMinutes)}
                onChange={(e) => setDefaultMinutes(Number(e.target.value))}
                className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-teal-500 focus:ring-1 focus:ring-teal-500 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100"
              >
                {APPOINTMENT_MINUTES_OPTIONS.map((o) => (
                  <option key={o.value} value={String(o.value)}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-2">
              <label className="text-xs font-medium text-gray-600 dark:text-gray-300">
                Vista de calendario inicial
              </label>
              <select
                value={defaultView}
                onChange={(e) => setDefaultView(e.target.value as any)}
                className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-teal-500 focus:ring-1 focus:ring-teal-500 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100"
              >
              {CALENDAR_VIEW_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
              </select>
            </div>
          </div>
        </div>
      </section>

      <div className="mt-4 flex justify-end">
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-md border border-teal-200 bg-teal-50 px-4 py-2 text-sm font-medium text-teal-700 dark:border-teal-900/30 dark:bg-teal-900/20 dark:text-teal-300 hover:bg-teal-100 dark:hover:bg-teal-800/30 disabled:opacity-60"
        >
          {saving ? 'Guardando…' : 'Guardar cambios'}
        </button>
      </div>
    </div>
  );
}
