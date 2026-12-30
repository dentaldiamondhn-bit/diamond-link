'use client';

import { useCallback, useMemo, useState } from 'react';
import { usePagePreferences } from '@/hooks/useUserPreferences';

interface NotificacionesProps {
  user: any;
  showToast: (message: string, variant?: string) => void;
}

const NOTIFICATION_TYPES: Array<{
  key: string;
  label: string;
  description: string;
}> = [
  {
    key: 'appointments',
    label: 'Nueva cita agendada',
    description: 'Recibe alerta cuando se agenda una cita.',
  },
  {
    key: 'cancellations',
    label: 'Cita cancelada / reagendada',
    description: 'Recibe alerta cuando una cita cambia de estado.',
  },
  {
    key: 'birthdays',
    label: 'Cumpleaños de pacientes',
    description: 'Sincroniza con la automatización de cumpleaños.',
  },
  {
    key: 'lab_orders',
    label: 'Órdenes de laboratorio',
    description: 'Alerta cuando un caso de laboratorio vence o cambia.',
  },
  {
    key: 'gift_certificates',
    label: 'Certificados de regalo',
    description: 'Alerta cuando se emite o canjea un gift card.',
  },
  {
    key: 'daily_summary',
    label: 'Resumen diario (Admin)',
    description: 'Digest al cierre de caja y producción del día.',
  },
];

interface Channels {
  inApp: boolean;
  email: boolean;
  whatsapp: boolean;
}

interface QuietHours {
  enabled: boolean;
  start: string;
  end: string;
}

interface NotificationsPrefs {
  channels: Channels;
  types: Record<string, boolean>;
  quiet: QuietHours;
}

function basePrefs(prefs: any): NotificationsPrefs {
  return {
    channels: {
      inApp: prefs?.in_app_channels ?? true,
      email: prefs?.email_channels ?? false,
      whatsapp: prefs?.whatsapp_channels ?? false,
    },
    types: Object.fromEntries(
      NOTIFICATION_TYPES.map((n) => [n.key, prefs?.types?.[n.key] ?? true])
    ),
    quiet: {
      enabled: prefs?.quiet_hours?.enabled ?? false,
      start: prefs?.quiet_hours?.start ?? '19:00',
      end: prefs?.quiet_hours?.end ?? '07:00',
    },
  };
}

export default function Notificaciones({ showToast }: NotificacionesProps) {
  const {
    preferences: prefs,
    updatePreferences: updatePrefs,
    loading,
  } = usePagePreferences('notificaciones');

  const base = useMemo(() => basePrefs(prefs), [prefs]);

  // Pending edits (event-driven, never written inside an effect).
  const [edits, setEdits] = useState<Partial<NotificationsPrefs>>({});

  const channels = useMemo(
    () => ({ ...base.channels, ...edits.channels }),
    [base.channels, edits.channels]
  );
  const types = useMemo(() => ({ ...base.types, ...edits.types }), [
    base.types,
    edits.types,
  ]);
  const quiet = useMemo(() => ({ ...base.quiet, ...edits.quiet }), [
    base.quiet,
    edits.quiet,
  ]);

  const handleSave = useCallback(async () => {
    const payload: Record<string, unknown> = {
      in_app_channels: channels.inApp,
      email_channels: channels.email,
      whatsapp_channels: channels.whatsapp,
      types,
      quiet_hours: quiet,
    };
    try {
      await updatePrefs(payload);
      showToast('Notificaciones guardadas', 'success');
      setEdits({});
    } catch {
      showToast('No se pudieron guardar las notificaciones', 'error');
    }
  }, [channels, types, quiet, updatePrefs, showToast]);

  const toggleType = useCallback((key: string) => {
    setEdits((prev) => ({
      ...prev,
      types: { ...(prev.types ?? {}), [key]: !(prev.types ?? {})[key] },
    }));
  }, []);

  if (loading) {
    return <p className="text-sm text-gray-500 dark:text-gray-400">Cargando preferencias…</p>;
  }

  return (
    <div className="flex flex-col gap-4">
      <section className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm dark:border-gray-700 dark:bg-gray-800">
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
          Notificaciones
        </h2>
        <p className="text-sm text-gray-500 dark:text-gray-400 mb-5">
          Canales y tipos de alerta. Los cambios se aplican al guardar.
        </p>

        <div className="grid gap-4 sm:grid-cols-3">
          {['inApp', 'email', 'whatsapp'].map((ch) => (
            <ToggleCard
              key={ch}
              label={ch === 'inApp' ? 'En la app' : ch === 'email' ? 'Correo' : 'WhatsApp'}
              checked={channels[ch as keyof Channels]}
              onChange={(checked) =>
                setEdits((prev) => ({
                  ...prev,
                  channels: { ...prev.channels, [ch]: checked },
                }))
              }
            />
          ))}
        </div>

        <div className="mt-6">
          <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
            Tipos de alerta
          </h3>
          <div className="space-y-2">
            {NOTIFICATION_TYPES.map((n) => (
              <label key={n.key} className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800">
                <div>
                  <div className="text-sm font-medium text-gray-900 dark:text-gray-100">
                    {n.label}
                  </div>
                  <div className="text-xs text-gray-500 dark:text-gray-400">{n.description}</div>
                </div>
                <input
                  type="checkbox"
                  checked={types[n.key] ?? true}
                  onChange={() => toggleType(n.key)}
                  className="rounded border-gray-300 text-teal-600 focus:ring-teal-500 dark:border-gray-600 dark:ring-teal-500"
                />
              </label>
            ))}
          </div>
        </div>

        <div className="mt-6">
          <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
            Horario de no molestar
          </h3>
          <div className="flex items-center gap-3 px-3 py-2 rounded-lg border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800">
            <input
              type="checkbox"
              checked={quiet.enabled}
              onChange={(e) =>
                setEdits((prev) => ({
                  ...prev,
                  quiet: { ...prev.quiet, enabled: e.target.checked },
                }))
              }
              className="rounded border-gray-300 text-teal-600 focus:ring-teal-500 dark:border-gray-600 dark:ring-teal-500"
            />
            <div className="text-sm text-gray-700 dark:text-gray-200">
              Silenciar notificaciones no urgentes fuera del horario de la clínica
            </div>
          </div>
          {quiet.enabled && (
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <QuietInput
                label="Desde"
                value={quiet.start}
                onChange={(v) =>
                  setEdits((prev) => ({
                    ...prev,
                    quiet: { ...prev.quiet, start: v },
                  }))
                }
              />
              <QuietInput
                label="Hasta"
                value={quiet.end}
                onChange={(v) =>
                  setEdits((prev) => ({
                    ...prev,
                    quiet: { ...prev.quiet, end: v },
                  }))
                }
              />
            </div>
          )}
        </div>
      </section>

      <div className="mt-4 flex justify-end">
        <button
          type="button"
          onClick={handleSave}
          className="inline-flex items-center gap-2 rounded-md border border-teal-200 bg-teal-50 px-4 py-2 text-sm font-medium text-teal-700 dark:border-teal-900/30 dark:bg-teal-900/20 dark:text-teal-300 hover:bg-teal-100 dark:hover:bg-teal-800/30"
        >
          Guardar cambios
        </button>
      </div>
    </div>
  );
}

function ToggleCard({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex flex-col items-center gap-2 py-4 rounded-xl border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="rounded border-gray-300 text-teal-600 focus:ring-teal-500 dark:border-gray-600 dark:ring-teal-500"
      />
      <span className="text-xs font-medium text-gray-700 dark:text-gray-200">{label}</span>
    </div>
  );
}

function QuietInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label className="text-xs font-medium text-gray-600 dark:text-gray-300">{label}</label>
      <input
        type="time"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="rounded-md border border-gray-300 bg-white px-2 py-1.5 text-sm text-gray-900 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100"
      />
    </div>
  );
}
