'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';

export interface SettingsTab {
  id: string;
  label: string;
  /** One of 'all' | 'admin' | 'doctor-admin'. */
  access: 'all' | 'admin' | 'doctor-admin';
}

const ALL_TABS: SettingsTab[] = [
  { id: 'mi-perfil', label: 'Mi Perfil', access: 'all' },
  { id: 'apariencia', label: 'Apariencia', access: 'all' },
  { id: 'notificaciones', label: 'Notificaciones', access: 'all' },
  { id: 'seguridad', label: 'Seguridad', access: 'all' },
  { id: 'clinica-sucursales', label: 'Clínica y Sucursales', access: 'admin' },
  { id: 'preferencias-clinicas', label: 'Preferencias Clínicas', access: 'doctor-admin' },
];

const DEFAULT_TAB = 'mi-perfil';

function tabAllowed(tab: SettingsTab, userRole: string): boolean {
  if (tab.access === 'all') return true;
  if (tab.access === 'admin') return userRole === 'admin';
  return userRole === 'admin' || userRole === 'doctor';
}

export interface SettingsTabNavProps {
  tabs: SettingsTab[];
  activeTab: string;
  onTabChange: (id: string) => void;
}

export function SettingsTabNav({
  tabs,
  activeTab,
  onTabChange,
}: SettingsTabNavProps) {
  return (
    <nav className="flex flex-col gap-1">
      {tabs.map((tab) => {
        const active = activeTab === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => onTabChange(tab.id)}
            aria-pressed={active}
            className={`w-full flex items-center gap-3 rounded-lg border px-3 py-2 text-sm font-medium whitespace-nowrap transition-colors ${
              active
                ? 'bg-teal-600/10 border-teal-500/50 text-teal-600 dark:text-teal-400 dark:border-teal-500/40 dark:bg-teal-900/20'
                : 'bg-transparent border-transparent text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/50'
            }`}
          >
            {tab.label}
          </button>
        );
      })}
    </nav>
  );
}

/**
 * Resolve the tabs visible to the current role and the active tab id,
 * honouring the ?tab= query param and falling back to the default.
 */
export function useSettingsTabs({
  userRole,
}: {
  userRole: string;
}) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  const visible = useMemo(
    () => ALL_TABS.filter((tab) => tabAllowed(tab, userRole)),
    [userRole]
  );

  const paramTab = searchParams.get('tab');
  const requested =
    paramTab && visible.some((t) => t.id === paramTab)
      ? paramTab
      : visible[0]?.id ?? DEFAULT_TAB;

  const [activeTab, setActiveTab] = useState(requested);

  const setTab = (id: string) => {
    if (!visible.some((t) => t.id === id)) return;
    setActiveTab(id);
    const params = new URLSearchParams(searchParams);
    params.set('tab', id);
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  };

  return { visible, activeTab, setTab };
}
