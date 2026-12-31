'use client';

import { memo, useMemo } from 'react';
import Link from 'next/link';
import { useUser } from '@clerk/nextjs';
import { useRoleBasedAccess } from '@/hooks/useRoleBasedAccess';
import HydratedUserButton from '@/components/HydratedUserButton';
import { DarkModeToggle } from '@/components/DarkModeToggle';
import { NotificationDropdown } from '@/components/NotificationDropdown';
import GlobalSearch from '@/components/GlobalSearch';
import { SupportWidget } from '@/components/support/SupportWidget';
import PageHeaderTitle from '@/components/layout/PageHeaderTitle';
import { Settings } from 'lucide-react';

const USER_BUTTON_APPEARANCE = {
  elements: {
    avatarBox: 'w-8 h-8 lg:w-10 lg:h-10 shadow-md',
    userButton: 'hover:bg-white/10 rounded-lg transition-colors',
  },
};

// Role badge colors and styles (semantic, soft pills)
function getRoleBadgeInfo(role: string) {
  switch (role) {
    case 'tech_support':
      return {
        bgColor: 'bg-yellow-100 dark:bg-yellow-900/30',
        textColor: 'text-yellow-800 dark:text-yellow-400',
        borderColor: 'border-yellow-200 dark:border-yellow-500/30',
        icon: 'fas fa-tools',
        label: 'Soporte Técnico',
      };
    case 'admin':
      return {
        bgColor: 'bg-purple-100 dark:bg-purple-900/30',
        textColor: 'text-purple-800 dark:text-purple-400',
        borderColor: 'border-purple-200 dark:border-purple-500/30',
        icon: 'fas fa-crown',
        label: 'Administrador',
      };
    case 'doctor':
      return {
        bgColor: 'bg-teal-100 dark:bg-teal-900/30',
        textColor: 'text-teal-800 dark:text-teal-400',
        borderColor: 'border-teal-200 dark:border-teal-500/30',
        icon: 'fas fa-user-md',
        label: 'Doctor',
      };
    case 'staff':
      return {
        bgColor: 'bg-blue-100 dark:bg-blue-900/30',
        textColor: 'text-blue-800 dark:text-blue-400',
        borderColor: 'border-blue-200 dark:border-blue-500/30',
        icon: 'fas fa-user',
        label: 'Personal',
      };
    default:
      return {
        bgColor: 'bg-slate-100 dark:bg-slate-900/30',
        textColor: 'text-slate-800 dark:text-slate-400',
        borderColor: 'border-slate-200 dark:border-slate-700/30',
        icon: 'fas fa-user',
        label: 'Usuario',
      };
  }
}

function AppHeader() {
  const { user, isLoaded: userLoaded } = useUser();
  const { userRole } = useRoleBasedAccess();

  const ready = userLoaded && !!user;
  const roleBadgeInfo = useMemo(
    () => getRoleBadgeInfo(userRole || 'staff'),
    [userRole],
  );

  return (
    <header className={`transition-opacity duration-300 relative z-30 ${ready ? 'opacity-100' : 'opacity-0'} border-b border-slate-200 dark:border-white/10 bg-white dark:bg-slate-950/90 backdrop-blur-xl text-slate-800 dark:text-slate-100 px-3 sm:px-4 py-3 print:hidden`}>
      <div className="flex items-center justify-between">
        <PageHeaderTitle />

        <div className="flex items-center space-x-2 sm:space-x-4 flex-shrink-0">
          <div className="hidden sm:flex items-center space-x-3">
            {ready && <SupportWidget variant="header" />}
            <GlobalSearch />
            <DarkModeToggle />
            <NotificationDropdown />
          </div>

          <div className="flex sm:hidden items-center space-x-2">
            {ready && <SupportWidget variant="header" />}
            <GlobalSearch />
            <DarkModeToggle />
            <NotificationDropdown />
          </div>

          <div className="flex items-center space-x-2 sm:space-x-3">
            <div className="hidden sm:block text-right">
              <div className="flex items-center space-x-2">
                <h2 className="text-sm lg:text-lg font-medium text-slate-900 dark:text-slate-100 truncate max-w-[100px] lg:max-w-none">
                  {user?.firstName || 'Usuario'} {user?.lastName || ''}
                </h2>
                <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full border ${roleBadgeInfo.bgColor} ${roleBadgeInfo.textColor} ${roleBadgeInfo.borderColor} text-[10px] font-medium`}>
                  <i className={`${roleBadgeInfo.icon} mr-1.5`}></i>
                  {roleBadgeInfo.label}
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 truncate max-w-[120px] lg:max-w-none">
                {user?.emailAddresses?.[0]?.emailAddress || 'usuario@ejemplo.com'}
              </p>
              <Link
                href="/configuracion"
                className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-teal-600 dark:text-teal-400 hover:underline"
              >
                <Settings className="h-3 w-3" aria-hidden="true" />
                Configuración
              </Link>
            </div>

            <div className="relative flex-shrink-0">
              <HydratedUserButton
                placeholderClassName="w-8 h-8 lg:w-10 lg:h-10"
                showOnlineDot
                appearance={USER_BUTTON_APPEARANCE}
              />
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}

export default memo(AppHeader);
