'use client';

import { useCallback, useEffect, useState } from 'react';
import { FiPlus, FiPhone, FiImage, FiShieldOff, FiShield, FiCheck, FiX, FiEdit } from 'react-icons/fi';
import { useRoleBasedAccess } from '@/hooks/useRoleBasedAccess';
import { clinicLocationsService } from '@/services/clinicLocationsService';
import { StorageService } from '@/services/storageService';
import { ClinicaLocationForm } from '@/components/settings/ClinicaLocationForm';
import { ClinicLocation, AssignedClinicUser } from '@/services/clinicLocationsService';

interface ClinicaSucursalesProps {
  user: any;
  showToast: (message: string, variant?: string) => void;
}

const avatarFor = (u: AssignedClinicUser) =>
  u.profileImageUrl ||
  `https://ui-avatars.com/api/?name=${encodeURIComponent((u.first_name || '') + ' ' + (u.last_name || ''))}&background=random`;

export default function ClinicaSucursales({ showToast }: ClinicaSucursalesProps) {
  const { userRole } = useRoleBasedAccess();

  const [locations, setLocations] = useState<ClinicLocation[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<ClinicLocation | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const rows = await clinicLocationsService.list();
      setLocations(rows);
    } catch {
      showToast('No se pudieron cargar las sucursales', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSave = useCallback(
    async (input, logoFile, logoDarkFile) => {
      let location: ClinicLocation | null = null;

      if (editing) {
        setSavingId(editing.id);
        try {
          const updated = await clinicLocationsService.update(editing.id, {
            ...input,
            cubicles: input.cubicles,
          });
          location = updated;
        } catch (err) {
          setSavingId(null);
          showToast('No se pudo actualizar la sucursal', 'error');
          console.error(err);
          return;
        } finally {
          setSavingId(null);
        }
      } else {
        setSavingId('new');
        try {
          const created = await clinicLocationsService.create(input);
          location = created;
        } catch (err) {
          setSavingId(null);
          showToast('No se pudo crear la sucursal', 'error');
          console.error(err);
          return;
        } finally {
          setSavingId(null);
        }
      }

      if (location) {
        const updates: Record<string, unknown> = {};
        let hasLogoUpdate = false;

        if (logoFile) {
          const url = await StorageService.uploadClinicLogo(logoFile, location.id);
          if (url) {
            updates.logo_url = url;
            hasLogoUpdate = true;
          }
        }
        if (logoDarkFile) {
          const url = await StorageService.uploadClinicLogo(logoDarkFile, location.id);
          if (url) {
            updates.logo_dark_url = url;
            hasLogoUpdate = true;
          }
        }

        if (hasLogoUpdate) {
          setSavingId(location.id);
          try {
            await clinicLocationsService.update(location.id, updates);
          } catch (err) {
            showToast('Sucursal guardada, pero no se pudo subir el logo', 'error');
            console.error(err);
          } finally {
            setSavingId(null);
          }
        }
      }

      showToast('Sucursal guardada', 'success');
      setOpen(false);
      setEditing(null);
      void load();
    },
    [editing, showToast, load]
  );

  const handleToggleActive = useCallback(
    async (location: ClinicLocation) => {
      setSavingId(location.id);
      try {
        await clinicLocationsService.update(location.id, {
          is_active: !location.is_active,
        });
        showToast(
          location.is_active ? 'Sucursal desactivada' : 'Sucursal activada',
          'success'
        );
        void load();
      } catch {
        showToast('No se pudo cambiar el estado de la sucursal', 'error');
      } finally {
        setSavingId(null);
      }
    },
    [showToast, load]
  );

  const handleDelete = useCallback(
    async (location: ClinicLocation) => {
      if (
        !window.confirm(
          `¿Desactivar "${location.name}"? Se ocultará del listado y del switcher de sucursal activa.`
        )
      ) {
        return;
      }
      await handleToggleActive(location);
    },
    [handleToggleActive]
  );

  // Role gate (after all hooks): only Administrador can manage branches.
  if (userRole !== 'admin') {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <FiShieldOff className="mx-auto h-12 w-12 text-gray-400 dark:text-gray-600 mb-3" />
        <h2 className="text-base font-semibold text-gray-900 dark:text-gray-100">
          Acceso restringido
        </h2>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          La gestión de sucursales está disponible solo para el rol
          <strong>Administrador</strong>.
        </p>
      </div>
    );
  }

  if (loading) {
    return <p className="text-sm text-gray-500 dark:text-gray-400">Cargando sucursales…</p>;
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100">
            Clínica y sucursales
          </h2>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Gestiona las sucursales de la clínica, sus cubículos, logos y datos fiscales.
          </p>
        </div>
        <button
          type="button"
          onClick={() => { setEditing(null); setOpen(true); }}
          className="inline-flex items-center gap-2 rounded-md border border-teal-200 bg-teal-50 px-4 py-2 text-sm font-medium text-teal-700 dark:border-teal-900/30 dark:bg-teal-900/20 dark:text-teal-300 hover:bg-teal-100 dark:hover:bg-teal-800/30"
        >
          <FiPlus className="h-4 w-4" /> Nueva sucursal
        </button>
      </div>

      <div className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm dark:border-gray-700 dark:bg-gray-800">
        {locations.length === 0 ? (
          <p className="text-sm text-gray-500 dark:text-gray-400 text-center py-10">
            No hay sucursales registradas.
          </p>
        ) : (
          <div className="space-y-3">
            {locations.map((loc) => (
              <div
                key={loc.id}
                className="rounded-lg border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800"
              >
                <div className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg overflow-hidden bg-gray-100 dark:bg-gray-900 flex items-center justify-center">
                      {loc.logo_url ? (
                        <img
                          src={loc.logo_url}
                          alt={`Logo ${loc.name}`}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <FiImage className="h-5 w-5 text-gray-400" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm font-medium text-gray-900 dark:text-gray-100 truncate">
                          {loc.name}
                        </span>
                        {loc.is_active ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-teal-100 text-teal-800 dark:bg-teal-900/20 dark:text-teal-300 px-2 py-0.5 text-[10px] font-medium">
                            <FiCheck className="h-3 w-3" /> Activa
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-900/20 dark:text-amber-300 px-2 py-0.5 text-[10px] font-medium">
                            <FiX className="h-3 w-3" /> Inactiva
                          </span>
                        )}
                      </div>
                      {loc.address && (
                        <p className="text-xs text-gray-500 dark:text-gray-400 truncate max-w-[220px]">
                          {loc.address}
                        </p>
                      )}
                      <p className="text-xs text-gray-500 dark:text-gray-400 flex items-center gap-1">
                        <FiPhone className="h-3 w-3 shrink-0 text-gray-400" />
                        {loc.phone_country} {loc.phone_number ?? ''}
                      </p>
                      {loc.rtn && (
                        <p className="text-xs text-gray-500 dark:text-gray-400">
                          RTN: {loc.rtn}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => { setEditing(loc); setOpen(true); }}
                      disabled={savingId === loc.id}
                      className="rounded-md hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-500"
                      title="Editar"
                    >
                      <FiEdit className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(loc)}
                      disabled={savingId === loc.id}
                      className="rounded-md hover:bg-red-50 text-red-600 dark:hover:bg-red-900/20 dark:text-red-400"
                      title="Desactivar"
                    >
                      <FiShieldOff className="h-4 w-4" />
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 border-t border-white/10 px-4 py-2">
                  {(loc.assigned_users ?? []).length === 0 ? (
                    <span className="text-xs text-gray-500 dark:text-gray-400">
                      Sin usuarios asignados
                    </span>
                  ) : (
                    loc.assigned_users!.map((assigned) => (
                      <span
                        key={assigned.id}
                        className="inline-flex items-center gap-1.5 rounded-full bg-slate-100/80 dark:bg-white/5 pl-1 pr-2 py-1 text-xs text-gray-700 dark:text-gray-200"
                      >
                        <img
                          src={avatarFor(assigned)}
                          alt={`${assigned.first_name || ''} ${assigned.last_name || ''}`.trim()}
                          className="w-6 h-6 rounded-full object-cover"
                          onError={(e) => {
                            e.currentTarget.src = avatarFor({ ...assigned, profileImageUrl: null });
                          }}
                        />
                        <span className="max-w-[140px] truncate">
                          {assigned.name ||
                            `${assigned.first_name || ''} ${assigned.last_name || ''}`.trim() ||
                            assigned.email ||
                            'Usuario'}
                        </span>
                      </span>
                    ))
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <ClinicaLocationForm
        open={open}
        onClose={() => setOpen(false)}
        location={editing}
        onSave={handleSave}
      />
    </div>
  );
}
