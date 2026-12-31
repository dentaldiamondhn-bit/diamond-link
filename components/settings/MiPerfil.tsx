'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useClerk } from '@clerk/nextjs';
import { FiUser, FiMail, FiShield, FiMapPin, FiPenTool } from 'react-icons/fi';
import HydratedUserButton from '@/components/HydratedUserButton';
import { UserPreferencesService } from '@/services/userPreferencesService';
import { StorageService } from '@/services/storageService';
import SignatureModal from '@/components/SignatureModal';

interface MiPerfilProps {
  user: any;
  showToast: (message: string, variant?: string) => void;
  clerkUserId: string;
}

export default function MiPerfil({ user, showToast, clerkUserId }: MiPerfilProps) {
  const { openUserProfile } = useClerk();
  const [locations, setLocations] = useState<Array<{ id: string; name: string; is_active: boolean }>>([]);
  const [activeLocationId, setActiveLocationId] = useState<string | null>(null);
  const [professionalTitle, setProfessionalTitle] = useState<string>('');
  const [licenseNumber, setLicenseNumber] = useState<string>('');
  const [signatureData, setSignatureData] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [signatureModalOpen, setSignatureModalOpen] = useState(false);

  const loadPreferences = useCallback(async () => {
    try {
      const prefs = await UserPreferencesService.getUserPreferences(clerkUserId);
      if (!prefs) return;
      setActiveLocationId(prefs.active_location_id ?? null);
      setProfessionalTitle(prefs.professional_title ?? '');
      setLicenseNumber(prefs.license_number ?? '');
      setSignatureData(prefs.signature_url ?? null);
    } catch {
      // preferences row may not exist yet; defaults are empty
    }
  }, [clerkUserId]);

  const loadLocations = useCallback(async () => {
    try {
      const res = await fetch('/api/clinic-locations', { cache: 'no-store' });
      if (!res.ok) return;
      const json = await res.json();
      const rows: Array<{ id: string; name: string; is_active: boolean }> = json.locations ?? [];
      setLocations(rows.filter((r) => r.is_active));
    } catch {
      // fail silently: location switcher stays empty
    }
  }, []);

  useEffect(() => {
    void loadPreferences();
    void loadLocations();
  }, [clerkUserId, loadPreferences, loadLocations]);

  const handleSave = useCallback(async () => {
    setSaving(true);
    try {
      const current = await UserPreferencesService.getUserPreferences(clerkUserId);
      await UserPreferencesService.saveUserPreferences({
        clerk_user_id: clerkUserId,
        favorite_invitees: current?.favorite_invitees,
        appointment_confirmation: current?.appointment_confirmation,
        page_preferences: current?.page_preferences ?? {},
        global_preferences: current?.global_preferences ?? {},
        active_location_id: activeLocationId,
        professional_title: professionalTitle || null,
        license_number: licenseNumber || null,
        signature_url: signatureData || null,
        updated_at: new Date().toISOString(),
      } as any);

      showToast('Perfil guardado', 'success');
    } catch (err) {
      showToast('No se pudo guardar el perfil', 'error');
      console.error(err);
    } finally {
      setSaving(false);
    }
  }, [
    clerkUserId,
    activeLocationId,
    professionalTitle,
    licenseNumber,
    signatureData,
    showToast,
  ]);

  const handleSignatureSave = useCallback((data: string) => {
    setSignatureData(data);
  }, []);

  const roleLabel = (user?.publicMetadata?.role as string) || 'Usuario';

  return (
    <div className="flex flex-col gap-6">
      <section className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm dark:border-gray-700 dark:bg-gray-800">
        <div className="flex items-center gap-4">
          <HydratedUserButton
            placeholderClassName="w-12 h-12"
            appearance={{ elements: { avatarBox: 'w-12 h-12 rounded-full' } }}
          />
          <div className="min-w-0 flex-1">
            <p className="text-base font-semibold text-gray-900 dark:text-gray-100">
              <FiUser className="h-4 w-4 shrink-0 text-gray-400 mr-2" />
              {user?.fullName || 'Usuario'}
            </p>
            {user?.primaryEmailAddress?.emailAddress && (
              <p className="mt-0.5 flex items-center gap-1 text-sm text-gray-500 dark:text-gray-400">
                <FiMail className="h-4 w-4 shrink-0 text-gray-400" />
                {user.primaryEmailAddress.emailAddress}
              </p>
            )}
            {user?.phoneNumber && (
              <p className="mt-0.5 flex items-center gap-1 text-sm text-gray-500 dark:text-gray-400">
                <FiMapPin className="h-4 w-4 shrink-0 text-gray-400" />
                {user.phoneNumber}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2">
            <span className={`rounded px-2 py-0.5 text-xs font-medium bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-300`}>
              {roleLabel}
            </span>
            <span className="flex items-center gap-1 truncate font-mono text-xs text-gray-400 dark:text-gray-500">
              <FiShield className="h-3 w-3 shrink-0" />
              {clerkUserId}
            </span>
          </div>
        </div>
        <div className="mt-4 flex items-center gap-2">
          <button
            type="button"
            onClick={() => openUserProfile?.()}
            className="inline-flex items-center gap-2 rounded-md border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 bg-white hover:bg-gray-50 dark:border-gray-600 dark:text-gray-200 dark:bg-gray-900 dark:hover:bg-gray-800"
          >
            Editar en Cuenta
          </button>
        </div>
      </section>

      <section className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm dark:border-gray-700 dark:bg-gray-800">
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
          Perfil clínico
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="flex flex-col gap-2">
            <label className="text-xs font-medium text-gray-600 dark:text-gray-300">
              Sucursal activa
            </label>
            <select
              value={activeLocationId ?? ''}
              onChange={(e) => setActiveLocationId(e.target.value || null)}
              className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-teal-500 focus:ring-1 focus:ring-teal-500 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100"
            >
              <option value="">Ninguna</option>
              {locations.map((loc) => (
                <option key={loc.id} value={loc.id}>
                  {loc.name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-2">
            <label className="text-xs font-medium text-gray-600 dark:text-gray-300">Título profesional</label>
            <input
              value={professionalTitle}
              onChange={(e) => setProfessionalTitle(e.target.value)}
              placeholder="Ej. Dra. Sully Calix"
              className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-teal-500 focus:ring-1 focus:ring-teal-500 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100"
            />
          </div>
          <div className="flex flex-col gap-2">
            <label className="text-xs font-medium text-gray-600 dark:text-gray-300">Número de colegiación (CCDH)</label>
            <input
              value={licenseNumber}
              onChange={(e) => setLicenseNumber(e.target.value)}
              placeholder="CCDH-12345"
              className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-teal-500 focus:ring-1 focus:ring-teal-500 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100"
            />
          </div>
          <div className="flex flex-col gap-2">
            <label className="text-xs font-medium text-gray-600 dark:text-gray-300">Firma digital</label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSignatureModalOpen(true)}
                className="inline-flex items-center gap-2 rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-200 dark:hover:bg-gray-800"
              >
                <FiPenTool className="h-4 w-4" />
                {signatureData ? 'Editar firma' : 'Crear firma'}
              </button>
              {signatureData && (
                <button
                  type="button"
                  onClick={() => setSignatureData(null)}
                  className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-700 hover:bg-red-100 dark:border-red-900/30 dark:bg-red-900/20 dark:text-red-300"
                >
                  Eliminar
                </button>
              )}
            </div>
            {signatureData && (
              <div className="mt-2 relative inline-block">
                <img
                  src={signatureData}
                  alt="Firma digital"
                  className="h-16 w-auto rounded border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-800"
                />
                <p className="text-xs text-teal-600 dark:text-teal-400 mt-1">
                  Firma guardada
                </p>
              </div>
            )}
          </div>
        </div>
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
      </section>

      <SignatureModal
        isOpen={signatureModalOpen}
        onClose={() => setSignatureModalOpen(false)}
        onSave={handleSignatureSave}
        title="Firma digital"
        subtitle="Dibuja tu firma con el ratón o el dedo"
        value={signatureData}
      />
    </div>
  );
}
