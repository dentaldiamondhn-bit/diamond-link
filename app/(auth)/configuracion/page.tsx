'use client';

import { useUser } from '@clerk/nextjs';
import { useRoleBasedAccess } from '@/hooks/useRoleBasedAccess';
import { useState, Suspense, lazy } from 'react';

import { SettingsTabContent } from '@/components/SettingsTabContent';

interface Toast {
  message: string;
  variant: 'success' | 'error' | 'info';
}

export default function SettingsPage() {
  const { user, isLoaded: userLoaded } = useUser();
  const { userRole, isLoaded: roleLoaded } = useRoleBasedAccess();
  const ready = userLoaded && roleLoaded && !!user;

  const [toast, setToast] = useState<Toast | null>(null);
  const showToast = (message: string, variant: Toast['variant'] = 'success') => {
    setToast({ message, variant });
    setTimeout(() => setToast(null), 3500);
  };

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

      <Suspense fallback={<div className="flex-1 min-h-[400px] flex items-center justify-center" />}>
        <SettingsTabContent
          user={user}
          userRole={userRole || 'staff'}
          showToast={showToast}
          clerkUserId={user.id}
        />
      </Suspense>
    </div>
  );
}