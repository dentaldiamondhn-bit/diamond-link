'use client';

import { memo, useMemo } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';
import { useRoleBasedAccess } from '@/hooks/useRoleBasedAccess';
import { NAV_ITEMS } from '@/components/layout/sidebarNavItems';

interface SidebarNavigationProps {
  collapsed: boolean;
  onNavigate?: () => void;
}

function SidebarNavigation({ collapsed, onNavigate }: SidebarNavigationProps) {
  const pathname = usePathname();
  const { userRole } = useRoleBasedAccess();

  const visibleItems = useMemo(
    () => NAV_ITEMS.filter(item => item.roles.includes(userRole || '')),
    [userRole],
  );

  const navItemClasses = (isActive: boolean) => {
    if (collapsed) {
      const base = 'flex items-center justify-center mx-auto w-10 h-10 rounded-xl transition-colors duration-150 group-hover/sidebar:justify-start group-hover/sidebar:gap-3 group-hover/sidebar:w-full group-hover/sidebar:px-4 group-hover/sidebar:py-2.5 group-hover/sidebar:rounded-xl';
      if (isActive) return `${base} bg-slate-800 text-slate-100 border border-slate-700`;
      return `${base} text-slate-400 hover:bg-white/5 hover:text-slate-200`;
    }
    const base = 'flex items-center gap-3 w-full px-3 py-2.5 rounded-xl transition-colors duration-150';
    if (isActive) return `${base} bg-slate-800 text-slate-100 border border-slate-700`;
    return `${base} text-slate-400 hover:bg-white/5 hover:text-slate-200`;
  };

  const navLabelClasses = () =>
    cn(
      'text-sm font-medium whitespace-nowrap',
      collapsed ? 'hidden group-hover/sidebar:inline' : 'inline',
    );

  return (
    <nav className="flex-1 p-4 space-y-2">
      {visibleItems.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          onClick={onNavigate}
          className={navItemClasses(pathname === item.href || pathname.startsWith(item.href + '/'))}
        >
          {typeof item.icon === 'string' ? (
            <i className={`${item.icon} w-5 h-5 flex-shrink-0`}></i>
          ) : (
            <div className="w-5 h-5 flex-shrink-0 flex items-center justify-center">{item.icon}</div>
          )}
          <span className={navLabelClasses()}>{item.label}</span>
        </Link>
      ))}
    </nav>
  );
}

export default memo(SidebarNavigation);
