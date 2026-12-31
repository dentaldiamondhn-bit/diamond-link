'use client';

import { useUser } from '@clerk/nextjs';
import { useRoleBasedAccess } from '@/hooks/useRoleBasedAccess';
import { useSettingsTabs, SettingsTabNav } from '@/components/SettingsTabNav';
import { useState, Suspense } from 'react';

import MiPerfil from '@/components/settings/MiPerfil';
import Apariencia from '@/components/settings/Apariencia';
import Notificaciones from '@/components/settings/Notificaciones';
import Seguridad from '@/components/settings/Seguridad';
import ClinicaSucursales from '@/components/settings/ClinicaSucursales';
import PreferenciasClinicas from '@/components/settings/PreferenciasClinicas';

interface Toast {
  message: string;
  variant: 'success' | 'error' | 'info';
}

export default function SettingsPage() {
  const { user, isLoaded: userLoaded } = useUser();
  const { userRole, isLoaded: roleLoaded } = useRoleBasedAccess();
  const ready = userLoaded && roleLoaded && !!user;
  const { visible: tabs, activeTab, setTab } = useSettingsTabs({
    userRole: userRole || 'staff',
  });

  const [toast, setToast] = useState<Toast | null>(null);
  const showToast = (message: string, variant: Toast['variant'] = 'success') => {
    setToast({ message, variant });
    setTimeout(() => setToast(null), 3500);
  };

  const TabComponents: Record<string, React.ComponentType<any>> = {
    'mi-perfil': MiPerfil,
    apariencia: Apariencia,
    notificaciones: Notificaciones,
    seguridad: Seguridad,
    'clinica-sucursales': ClinicaSucursales,
    'preferencias-clinicas': PreferenciasClinicas,
  };

  const Tab = TabComponents[activeTab];

  if (!ready) {
    return (
      <div className="w-full px-4 py-6 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-xl flex flex-col items-center justify-center min-h-[400px]">
          <p className="text-sm text-gray-500 dark:text-gray-400">Cargando configuración…</p>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full px-4 py-6 sm:px-6 lg:px-8">
      <header className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">Configuración</h1>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
          Preferencias de usuario y gestión de la clínica.
        </p>
      </header>

      {toast && (
        <div
          className="mb-4 rounded-lg border border-teal-200 bg-teal-50/50 px-4 py-3 text-sm text-teal-800 dark:border-teal-900/30 dark:bg-teal-900/20 dark:text-teal-300"
          role="status"
          aria-live="polite"
        >
          {toast.message}
        </div>
      )}

      <div className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm dark:border-gray-700 dark:bg-gray-800 flex flex-col lg:flex-row gap-6">
        {/* Desktop vertical nav / Mobile pills */}
        <div className="flex-1 lg:w-64 shrink-0">
          <div className="hidden lg:flex flex-col gap-1">
            <Suspense fallback={<div className="flex flex-col gap-1" />}>
              <SettingsTabNav tabs={tabs} activeTab={activeTab} onTabChange={setTab} />
            </Suspense>
          </div>
          {/* Mobile: scrollable horizontal pills */}
          <div className="lg:hidden mt-4 overflow-x-auto border-b border-gray-200 dark:border-gray-700 pb-2">
            <Suspense fallback={<div className="flex gap-2 min-w-fit" />}>
              <div className="flex gap-2 min-w-fit">
                {tabs.map((tab) => {
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setTab(tab.id)}
                      aria-pressed={active}
                      className={`whitespace-nowrap shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                        active
                          ? 'bg-teal-600 border-teal-500 text-white'
                          : 'border-transparent text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </Suspense>
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 min-w-0">
          {Tab ? (
            <Tab
              user={user}
              userRole={userRole}
              showToast={showToast}
              clerkUserId={user.id}
            />
          ) : (
            <p className="text-sm text-gray-500 dark:text-gray-400">Pestaña no disponible.</p>
          )}
        </div>
      </div>
    </div>
  );
}
