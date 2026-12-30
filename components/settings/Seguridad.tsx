'use client';

import { useCallback, useEffect, useState } from 'react';
import { useClerk, useUser, useSessionList } from '@clerk/nextjs';
import { FiShield, FiLock, FiMonitor, FiLogOut } from 'react-icons/fi';
import { useGlobalPreferences } from '@/hooks/useUserPreferences';

interface SeguridadProps {
  user: any;
  showToast: (message: string, variant?: string) => void;
}

const AUTO_LOCK_OPTIONS: Array<{ value: number; label: string }> = [
  { value: 15, label: '15 min' },
  { value: 30, label: '30 min' },
  { value: 60, label: '1 hora' },
];

export default function Seguridad({ showToast }: SeguridadProps) {
  const { user } = useUser();
  const { openUserProfile, signOut } = useClerk();
  const { sessions: sessionList } = useSessionList();
  const {
    preferences: globalPrefs,
    updatePreferences: updatePrefs,
    loading,
  } = useGlobalPreferences();

  const [autoLock, setAutoLock] = useState<number | null>(null);
  const [twoFactor, setTwoFactor] = useState<'active' | 'inactive' | 'unknown'>('unknown');
  const [sessionCount, setSessionCount] = useState(0);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setAutoLock((globalPrefs?.auto_lock_minutes as number | undefined) ?? null);
    setTwoFactor(user?.twoFactorEnabled ? 'active' : 'inactive');
    setSessionCount(Array.isArray(sessionList) ? sessionList.length : 0);
  }, [globalPrefs, user, sessionList]);

  const handleAutoLockChange = useCallback(
    async (value: string) => {
      const minutes = Number(value);
      setAutoLock(minutes);
      try {
        await updatePrefs({ auto_lock_minutes: minutes });
        showToast('Tiempo de inactividad actualizado', 'success');
      } catch {
        showToast('No se pudo actualizar el auto-bloqueo', 'error');
      }
    },
    [updatePrefs, showToast]
  );

  const handleEnable2FA = useCallback(() => {
    openUserProfile?.();
    showToast('Abre la configuración de seguridad de Clerk para activar 2FA', 'info');
  }, [openUserProfile, showToast]);

  const handleChangePassword = useCallback(() => {
    openUserProfile?.();
    showToast('Abre la configuración de seguridad de Clerk para cambiar la contraseña', 'info');
  }, [openUserProfile, showToast]);

  const handleCloseOtherSessions = useCallback(async () => {
    setSaving(true);
    try {
      await signOut?.({ redirectUrl: '/sign-in' });
    } catch {
      showToast('No se pudieron cerrar las sesiones', 'error');
    } finally {
      setSaving(false);
    }
  }, [signOut, showToast]);

  if (loading) {
    return <p className="text-sm text-gray-500 dark:text-gray-400">Cargando preferencias…</p>;
  }

  const twoFactorBadge = twoFactor === 'active' ? (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-100 text-teal-800 dark:bg-teal-900/20 dark:text-teal-300 px-2.5 py-0.5 text-xs font-medium">
      <FiShield className="h-3 w-3" /> Activo
    </span>
  ) : twoFactor === 'inactive' ? (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-900/20 dark:text-amber-300 px-2.5 py-0.5 text-xs font-medium">
      <FiLock className="h-3 w-3" /> Inactivo
    </span>
  ) : (
    <span className="text-xs text-gray-500 dark:text-gray-400">Desconocido</span>
  );

  return (
    <div className="flex flex-col gap-4">
      <section className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm dark:border-gray-700 dark:bg-gray-800">
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
          Seguridad y sesiones
        </h2>
        <p className="text-sm text-gray-500 dark:text-gray-400 mb-5">
          La contraseña, el 2FA y las sesiones se gestionan a través de Clerk.
        </p>

        <div className="space-y-3">
          <div className="flex items-center justify-between p-3 rounded-lg border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800">
            <div>
              <div className="text-sm font-medium text-gray-900 dark:text-gray-100">Contraseña</div>
              <div className="text-xs text-gray-500 dark:text-gray-400">Cambiar a través de tu cuenta Clerk</div>
            </div>
            <button
              type="button"
              onClick={handleChangePassword}
              className="text-sm text-teal-600 dark:text-teal-400 hover:underline"
            >
              Cambiar contraseña
            </button>
          </div>

          <div className="flex items-center justify-between p-3 rounded-lg border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800">
            <div>
              <div className="text-sm font-medium text-gray-900 dark:text-gray-100">Autenticación en dos pasos (2FA)</div>
              <div className="text-xs text-gray-500 dark:text-gray-400">Segundo factor para iniciar sesión</div>
            </div>
            <div className="flex items-center gap-2">
              {twoFactorBadge}
              <button
                type="button"
                onClick={handleEnable2FA}
                className="text-sm text-teal-600 dark:text-teal-400 hover:underline"
              >
                Configurar 2FA
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between p-3 rounded-lg border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800">
            <div>
              <div className="text-sm font-medium text-gray-900 dark:text-gray-100">Sesiones activas</div>
              <div className="text-xs text-gray-500 dark:text-gray-400">
                {sessionCount} sesión{sessionCount !== 1 ? 'es' : ''} activa{sessionCount !== 1 ? 's' : ''}
              </div>
            </div>
            <button
              type="button"
              onClick={handleCloseOtherSessions}
              disabled={saving}
              className="text-sm text-red-600 dark:text-red-400 hover:underline disabled:opacity-60"
            >
              {saving ? 'Cerrando…' : 'Cerrar otras sesiones'}
            </button>
          </div>
        </div>
      </section>

      <section className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm dark:border-gray-700 dark:bg-gray-800">
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
          Auto-bloqueo por inactividad
        </h2>
        <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">
          Bloquea/pantalla tras el tiempo de inactividad seleccionado (útil en tabletas compartidas).
        </p>
        <div className="flex items-center gap-3">
          <span className="text-sm text-gray-700 dark:text-gray-200">Bloquear tras:</span>
          <select
            value={autoLock == null ? '' : String(autoLock)}
            onChange={(e) => handleAutoLockChange(e.target.value)}
            className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-teal-500 focus:ring-1 focus:ring-teal-500 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100"
          >
            <option value="">Desactivado</option>
            {AUTO_LOCK_OPTIONS.map((o) => (
              <option key={o.value} value={String(o.value)}>
                {o.label}
              </option>
            ))}
          </select>
          <span className="text-xs text-gray-500 dark:text-gray-400">(guarda al cambiar)</span>
        </div>
      </section>
    </div>
  );
}
