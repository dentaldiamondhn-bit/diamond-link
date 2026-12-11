'use client';

import { memo, useCallback, useMemo } from 'react';
import { useUser } from '@clerk/nextjs';
import { useRoleBasedAccess } from '@/hooks/useRoleBasedAccess';
import HydratedUserButton from './HydratedUserButton';
import { useTutorial } from '../contexts/TutorialContext';
import SidebarNavigation from '@/components/layout/SidebarNavigation';
import { ChevronRight, GraduationCap } from 'lucide-react';
import { cn } from '@/lib/utils';

function getRoleBadgeInfo(role: string | null) {
  switch (role) {
    case 'tech_support':
      return {
        bgColor: 'bg-yellow-100 dark:bg-yellow-900/30',
        textColor: 'text-yellow-800 dark:text-yellow-400',
        borderColor: 'border-yellow-200 dark:border-yellow-500/30',
        label: 'Soporte Técnico',
      };
    case 'admin':
      return {
        bgColor: 'bg-purple-100 dark:bg-purple-900/30',
        textColor: 'text-purple-800 dark:text-purple-400',
        borderColor: 'border-purple-200 dark:border-purple-500/30',
        label: 'Administrador',
      };
    case 'doctor':
      return {
        bgColor: 'bg-teal-100 dark:bg-teal-900/30',
        textColor: 'text-teal-800 dark:text-teal-400',
        borderColor: 'border-teal-200 dark:border-teal-500/30',
        label: 'Doctor',
      };
    case 'staff':
      return {
        bgColor: 'bg-blue-100 dark:bg-blue-900/30',
        textColor: 'text-blue-800 dark:text-blue-400',
        borderColor: 'border-blue-200 dark:border-blue-500/30',
        label: 'Personal',
      };
    default:
      return {
        bgColor: 'bg-slate-100 dark:bg-slate-900/30',
        textColor: 'text-slate-800 dark:text-slate-400',
        borderColor: 'border-slate-200 dark:border-slate-700/30',
        label: 'Usuario',
      };
  }
}

interface UnifiedSidebarProps {
  setSidebarOpen?: (open: boolean) => void;
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
}

const USER_BUTTON_APPEARANCE = {
  elements: {
    avatarBox: 'w-9 h-9 rounded-full border !border-white/30',
    userButton: 'rounded-full overflow-visible',
  },
};

function UnifiedSidebar({
  setSidebarOpen,
  collapsed = false,
  onToggleCollapsed,
}: UnifiedSidebarProps) {
  const { user } = useUser();
  const { userRole } = useRoleBasedAccess();
  const { startTutorial } = useTutorial();

  const roleBadgeInfo = useMemo(() => getRoleBadgeInfo(userRole), [userRole]);

  const handleLinkClick = useCallback(() => {
    setSidebarOpen?.(false);
  }, [setSidebarOpen]);

  const userButtonAppearance = useMemo(() => USER_BUTTON_APPEARANCE, []);

  return (
    <div className="z-[60] bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-300 flex flex-col h-screen overflow-y-auto overflow-x-hidden transition-all duration-300 ease-in-out group/sidebar ${collapsed ? 'w-16 hover:w-64' : 'w-64'}">
      {/* HEADER BLOCK */}
      <div className="relative flex items-center justify-between px-4 py-4 border-b border-slate-200 dark:border-white/10 w-full min-h-[64px]">
        <div className={cn(
          'flex items-center gap-3 transition-all duration-200',
          collapsed ? 'justify-center' : 'justify-start',
        )}>
          <img src="/Logo.svg" alt="Diamond Link" className="w-8 h-8 flex-shrink-0" />
          <div
            className={cn(
              'flex flex-col truncate transition-opacity duration-200',
              collapsed ? 'hidden group-hover/sidebar:flex' : 'flex',
            )}
          >
            <span className="font-medium text-slate-900 dark:text-slate-100 text-base leading-tight truncate">Diamond Link</span>
            <span className="text-xs text-slate-500 dark:text-slate-400 truncate">{roleBadgeInfo.label}</span>
          </div>
        </div>

        {onToggleCollapsed && (
          <button
            onClick={onToggleCollapsed}
            className={cn(
              'absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-gray-100 dark:hover:bg-white/5 rounded-lg transition-colors',
            )}
            title={collapsed ? 'Expandir sidebar' : 'Colapsar sidebar'}
            aria-label={collapsed ? 'Expandir sidebar' : 'Colapsar sidebar'}
          >
            <ChevronRight
              className={cn(
                'w-4 h-4 transition-transform duration-200',
                collapsed ? 'rotate-0' : '-rotate-180',
              )}
            />
          </button>
        )}
      </div>

      {/* Navigation */}
      <SidebarNavigation
        collapsed={collapsed}
        onNavigate={handleLinkClick}
      />

      {/* FOOTER BLOCK */}
      <div className="mt-auto border-t border-slate-200 dark:border-white/10 px-3 pt-3 pb-4 w-full flex flex-col gap-2.5">
        <div className={cn(
          'flex items-center gap-3 w-full overflow-visible transition-all duration-200',
          collapsed ? 'justify-center' : 'justify-start',
        )}>
          <div className="relative flex-shrink-0 overflow-visible">
            <HydratedUserButton appearance={userButtonAppearance} />
          </div>
          <div
            className={cn(
              'flex flex-col min-w-0 flex-1 overflow-hidden transition-opacity duration-200 justify-center',
              collapsed ? 'hidden group-hover/sidebar:flex' : 'flex',
            )}
          >
            <div className="flex items-center gap-2 w-full">
              <span className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate max-w-[110px]">
                {user?.firstName || 'Usuario'} {user?.lastName || ''}
              </span>
              <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full border ${roleBadgeInfo.bgColor} ${roleBadgeInfo.textColor} ${roleBadgeInfo.borderColor} text-[10px] font-medium flex-shrink-0`}>
                {roleBadgeInfo.label}
              </span>
            </div>
            <span className="text-[10px] text-slate-500 dark:text-slate-400 truncate w-full mt-0.5">
              {user?.emailAddresses?.[0]?.emailAddress || ''}
            </span>
          </div>
        </div>

        <div
          className={cn(
            'w-full',
            collapsed ? 'hidden group-hover/sidebar:block' : 'block',
          )}
        >
          <button
            onClick={startTutorial}
            className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 w-full px-2 py-1.5 rounded-6 hover:bg-gray-100 dark:hover:bg-white/5 transition-colors"
          >
            <GraduationCap className="w-3.5 h-3.5" />
            <span>Ver tutorial</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export default memo(UnifiedSidebar);
