'use client';

import { useCallback, useMemo, useState } from 'react';
import { useTheme } from '@/contexts/ThemeContext';
import { useGlobalPreferences } from '@/hooks/useUserPreferences';

interface AparienciaProps {
  user: any;
  showToast: (message: string, variant?: string) => void;
}

const THEME_OPTIONS: Array<{ value: 'dark' | 'light' | 'system'; label: string }> = [
  { value: 'dark', label: 'Oscuro' },
  { value: 'light', label: 'Claro' },
  { value: 'system', label: 'Sistema' },
];

const DENSITY_OPTIONS: Array<{ value: 'compact' | 'comfortable'; label: string }> = [
  { value: 'compact', label: 'Compacta' },
  { value: 'comfortable', label: 'Cómoda' },
];

const DEFAULT_ROUTE_OPTIONS: Array<{ value: string; label: string }> = [
  { value: '/agenda', label: 'Agenda' },
  { value: '/odontograma', label: 'Odontograma' },
  { value: '/dashboard', label: 'Panel' },
];

const TIME_FORMAT_OPTIONS: Array<{ value: '12h' | '24h'; label: string }> = [
  { value: '12h', label: '12 h (9:00 AM)' },
  { value: '24h', label: '24 h (09:00)' },
];

interface UiPrefs {
  theme: 'dark' | 'light' | 'system';
  table_density: 'compact' | 'comfortable';
  default_route: string;
  time_format: '12h' | '24h';
}

function baseUiPrefs(prefs: any): UiPrefs {
  return {
    theme: prefs?.theme ?? 'system',
    table_density: prefs?.table_density ?? 'comfortable',
    default_route: prefs?.default_route ?? '/dashboard',
    time_format: prefs?.time_format ?? '12h',
  };
}

export default function Apariencia({ showToast }: AparienciaProps) {
  const { setTheme } = useTheme();
  const { preferences: globalPrefs, updatePreferences: updateGlobalPrefs, loading } =
    useGlobalPreferences();

  const base = useMemo(() => baseUiPrefs(globalPrefs), [globalPrefs]);

  // Pending edits (event-driven, never written inside an effect).
  const [edits, setEdits] = useState<Partial<UiPrefs>>({});

  const ui = useMemo(
    () => ({ ...base, ...edits }),
    [base, edits]
  );

  const handleThemeChange = useCallback(
    (value: string) => {
      setTheme(value as 'dark' | 'light' | 'system');
      setEdits((prev) => ({ ...prev, theme: value as 'dark' | 'light' | 'system' }));
    },
    [setTheme]
  );

  const handleFieldChange = useCallback(
    (key: keyof UiPrefs, value: string) => {
      setEdits((prev) => ({ ...prev, [key]: value }));
    },
    []
  );

  const handleSave = useCallback(async () => {
    const payload: Record<string, unknown> = {};
    if (edits.theme !== undefined) payload.theme = ui.theme;
    if (edits.table_density !== undefined) payload.table_density = ui.table_density;
    if (edits.default_route !== undefined) payload.default_route = ui.default_route;
    if (edits.time_format !== undefined) payload.time_format = ui.time_format;
    try {
      await updateGlobalPrefs(payload);
      showToast('Apariencia guardada', 'success');
      setEdits({});
    } catch {
      showToast('No se pudo guardar la apariencia', 'error');
    }
  }, [edits, ui, updateGlobalPrefs, showToast]);

  if (loading) {
    return <p className="text-sm text-gray-500 dark:text-gray-400">Cargando preferencias…</p>;
  }

  return (
    <div className="flex flex-col gap-4">
      <section className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm dark:border-gray-700 dark:bg-gray-800">
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
          Apariencia e interfaz
        </h2>
        <p className="text-sm text-gray-500 dark:text-gray-400 mb-5">
          Tema, densidad de tabla, página de inicio y formato de hora.
        </p>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {field('Tema', (
            <select
              value={ui.theme}
              onChange={(e) => handleThemeChange(e.target.value)}
              className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-teal-500 focus:ring-1 focus:ring-teal-500 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100"
            >
              {THEME_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          ))}
          {field('Densidad de tabla', (
            <select
              value={ui.table_density}
              onChange={(e) => handleFieldChange('table_density', e.target.value)}
              className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-teal-500 focus:ring-1 focus:ring-teal-500 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100"
            >
              {DENSITY_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          ))}
          {field('Página de inicio', (
            <select
              value={ui.default_route}
              onChange={(e) => handleFieldChange('default_route', e.target.value)}
              className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-teal-500 focus:ring-1 focus:ring-teal-500 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100"
            >
              {DEFAULT_ROUTE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          ))}
          {field('Formato de hora', (
            <select
              value={ui.time_format}
              onChange={(e) => handleFieldChange('time_format', e.target.value)}
              className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-teal-500 focus:ring-1 focus:ring-teal-500 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100"
            >
              {TIME_FORMAT_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          ))}
        </div>

        <div className="mt-4 flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400">
          <span className="flex items-center gap-1">
            <span className="w-3 h-3 rounded-full bg-teal-500" /> Zona horaria:
          </span>
          America/Tegucigalpa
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

function field(label: string, control: JSX.Element) {
  return (
    <div className="flex flex-col gap-2">
      <label className="text-xs font-medium text-gray-600 dark:text-gray-300">{label}</label>
      {control}
    </div>
  );
}
