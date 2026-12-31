'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Cubicle, ClinicLocation, ClinicLocationInput } from '@/services/clinicLocationsService';
import { formatClinicPhone, type ClinicLocationDisplay } from '@/lib/clinicDisplay';

interface ClinicaLocationFormProps {
  open: boolean;
  onClose: () => void;
  /** When set, edits this location; when undefined, creates a new one. */
  location?: ClinicLocation | null;
  onSave: (
    input: ClinicLocationInput,
    logoFile: File | null,
    logoDarkFile: File | null
  ) => void | Promise<void>;
}

const DEFAULT_COUNTRY = '+504';

// Helper to create a display location object for formatting
const createDisplayLocation = (phoneCountry: string, phoneNumber: string): ClinicLocationDisplay => ({
  id: '',
  name: '',
  address: null,
  phone_country: phoneCountry,
  phone_number: phoneNumber,
  logo_url: null,
  logo_dark_url: null,
  rtn: null,
  is_active: true,
});

export function ClinicaLocationForm({
  open,
  onClose,
  location,
  onSave,
}: ClinicaLocationFormProps) {
  const initialName = location?.name ?? '';
  const initialAddress = location?.address ?? '';
  const initialPhoneCountry = location?.phone_country ?? DEFAULT_COUNTRY;
  const initialPhoneNumber = location?.phone_number ?? '';
  const initialRtn = location?.rtn ?? '';
  const initialIsActive = location?.is_active ?? true;
  const initialCubicles: Cubicle[] = location?.cubicles?.length
    ? [...location.cubicles]
    : [{ id: 1, name: 'Cubículo 1', color: '#06b6d4', is_active: true }];

  const [name, setName] = useState(initialName);
  const [address, setAddress] = useState(initialAddress);
  const [phoneCountry, setPhoneCountry] = useState(initialPhoneCountry);
  const [phoneNumber, setPhoneNumber] = useState(initialPhoneNumber);
  const [rtn, setRtn] = useState(initialRtn);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoDarkFile, setLogoDarkFile] = useState<File | null>(null);
  const [isActive, setIsActive] = useState(initialIsActive);
  const [cubicles, setCubicles] = useState<Cubicle[]>(initialCubicles);

  const logoFileInputRef = useRef<HTMLInputElement>(null);
  const logoDarkFileInputRef = useRef<HTMLInputElement>(null);

  // Current logo URLs for preview (from location prop)
  const currentLogoUrl = location?.logo_url ?? null;
  const currentLogoDarkUrl = location?.logo_dark_url ?? null;

  // Sync form state when location prop changes (e.g., switching between editing different branches)
  // This is a safety net in addition to the key-based remount on the parent wrapper.
  useEffect(() => {
    if (!location) {
      // Reset to defaults for new location
      setName('');
      setAddress('');
      setPhoneCountry(DEFAULT_COUNTRY);
      setPhoneNumber('');
      setRtn('');
      setIsActive(true);
      setCubicles([{ id: 1, name: 'Cubículo 1', color: '#06b6d4', is_active: true }]);
      setLogoFile(null);
      setLogoDarkFile(null);
      return;
    }
    setName(location.name ?? '');
    setAddress(location.address ?? '');
    setPhoneCountry(location.phone_country ?? DEFAULT_COUNTRY);
    setPhoneNumber(location.phone_number ?? '');
    setRtn(location.rtn ?? '');
    setIsActive(location.is_active ?? true);
    setCubicles(location.cubicles?.length ? [...location.cubicles] : [{ id: 1, name: 'Cubículo 1', color: '#06b6d4', is_active: true }]);
    setLogoFile(null);
    setLogoDarkFile(null);
  }, [location?.id, location?.name, location?.address, location?.phone_country, location?.phone_number, location?.rtn, location?.is_active, location?.cubicles]);

  const addCubicle = useCallback(() => {
    const nextId =
      cubicles.reduce((max, c) => (typeof c.id === 'number' && c.id > max ? c.id : max), 0) +
      1;
    setCubicles((prev) => [
      ...prev,
      { id: nextId, name: `Cubículo ${nextId}`, color: '#06b6d4', is_active: true },
    ]);
  }, [cubicles]);

  const removeCubicle = useCallback((id: number | string) => {
    setCubicles((prev) => prev.filter((c) => c.id !== id));
  }, []);

  const handleSave = useCallback(() => {
    if (!name.trim()) return;
    const input: ClinicLocationInput = {
      name: name.trim(),
      address: address.trim() || null,
      phone_country: phoneCountry.trim() || DEFAULT_COUNTRY,
      phone_number: phoneNumber.trim() || null,
      logo_url: null,
      logo_dark_url: null,
      rtn: rtn.trim() || null,
      cubicles,
      is_active: isActive,
    };
    void onSave(input, logoFile, logoDarkFile);
    onClose();
  }, [
    name, address, phoneCountry, phoneNumber, rtn,
    cubicles, isActive, logoFile, logoDarkFile, onSave, onClose,
  ]);

  if (!open) return null;

  // Keying on the edited location id makes React remount the form (resetting
  // all local state) whenever the user switches between editing different
  // locations, without calling setState inside an effect.
  return (
    <div
      key={`locform-${location?.id ?? 'new'}`}
      className="fixed inset-0 z-50 flex items-center justify-center"
      role="dialog"
      aria-modal="true"
    >
      <div
        className="fixed inset-0 bg-black/40 backdrop-blur-sm"
        onClick={onClose}
      />
          <div className="relative w-full max-w-2xl mx-4 lg:mx-0 lg:max-w-lg">
            <div className="rounded-xl border border-gray-200 bg-white p-6 shadow-xl dark:border-gray-700 dark:bg-gray-800 max-h-[90vh] overflow-y-auto">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100">
              {location ? 'Editar sucursal' : 'Nueva sucursal'}
            </h2>
            <button
              type="button"
              onClick={onClose}
              className="rounded-md hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-500"
              aria-label="Cerrar"
            >
              ✕
            </button>
          </div>

           <form onSubmit={(e) => { e.preventDefault(); handleSave(); }} className="space-y-4">
            {/* Row 1: Nombre | Dirección */}
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-2">
                <label className="text-xs font-medium text-gray-600 dark:text-gray-300">
                  Nombre de la clínica
                </label>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-teal-500 focus:ring-1 focus:ring-teal-500 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100"
                />
              </div>
              <div className="flex flex-col gap-2">
                <label className="text-xs font-medium text-gray-600 dark:text-gray-300">
                  Dirección
                </label>
                <input
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-teal-500 focus:ring-1 focus:ring-teal-500 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100"
                />
              </div>
            </div>

            {/* Row 2: País teléfono | Número teléfono */}
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-2">
                <label className="text-xs font-medium text-gray-600 dark:text-gray-300">
                  País del teléfono
                </label>
                <input
                  value={phoneCountry}
                  onChange={(e) => setPhoneCountry(e.target.value)}
                  className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-teal-500 focus:ring-1 focus:ring-teal-500 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100"
                />
              </div>
              <div className="flex flex-col gap-2">
                <label className="text-xs font-medium text-gray-600 dark:text-gray-300">
                  Número de teléfono / WhatsApp
                </label>
                <input
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-teal-500 focus:ring-1 focus:ring-teal-500 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100"
                />
                {(phoneCountry && phoneNumber) && (
                  <p className="text-xs text-teal-600 dark:text-teal-400 font-mono">
                    Formato: {formatClinicPhone(createDisplayLocation(phoneCountry, phoneNumber))}
                  </p>
                )}
              </div>
            </div>

            {/* Row 3: RTN (full width) */}
            <div className="flex flex-col gap-2">
              <label className="text-xs font-medium text-gray-600 dark:text-gray-300">
                RTN (datos fiscales)
              </label>
              <input
                value={rtn}
                onChange={(e) => setRtn(e.target.value)}
                className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-teal-500 focus:ring-1 focus:ring-teal-500 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100"
              />
            </div>

            {/* Row 4: Logo (claro) | Logo (oscuro) - side by side with dark mode friendly previews */}
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-2">
                <label className="text-xs font-medium text-gray-600 dark:text-gray-300">
                  Logo (claro)
                </label>
                {currentLogoUrl && !logoFile && (
                  <div className="mb-2">
                    <div className="relative inline-block bg-gray-100 dark:bg-gray-200 rounded border border-gray-200 dark:border-gray-600 p-1">
                      <img
                        src={currentLogoUrl}
                        alt="Logo actual"
                        className="h-12 w-auto rounded"
                      />
                    </div>
                    <span className="text-xs text-gray-500 dark:text-gray-400">Logo actual</span>
                  </div>
                )}
                <div className="flex items-end gap-2">
                  <input
                    ref={logoFileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/svg+xml"
                    className="sr-only"
                    onChange={(e) => setLogoFile(e.target.files?.[0] ?? null)}
                  />
                  <button
                    type="button"
                    onClick={() => logoFileInputRef.current?.click()}
                    className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-200"
                  >
                    {logoFile ? logoFile.name : currentLogoUrl ? 'Reemplazar logo claro' : 'Subir logo claro'}
                  </button>
                </div>
              </div>
              <div className="flex flex-col gap-2">
                <label className="text-xs font-medium text-gray-600 dark:text-gray-300">
                  Logo (oscuro)
                </label>
                {currentLogoDarkUrl && !logoDarkFile && (
                  <div className="mb-2">
                    <div className="relative inline-block bg-gray-100 dark:bg-gray-200 rounded border border-gray-200 dark:border-gray-600 p-1">
                      <img
                        src={currentLogoDarkUrl}
                        alt="Logo actual (oscuro)"
                        className="h-12 w-auto rounded"
                      />
                    </div>
                    <span className="text-xs text-gray-500 dark:text-gray-400">Logo actual</span>
                  </div>
                )}
                <div className="flex items-end gap-2">
                  <input
                    ref={logoDarkFileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/svg+xml"
                    className="sr-only"
                    onChange={(e) => setLogoDarkFile(e.target.files?.[0] ?? null)}
                  />
                  <button
                    type="button"
                    onClick={() => logoDarkFileInputRef.current?.click()}
                    className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-200"
                  >
                    {logoDarkFile ? logoDarkFile.name : currentLogoDarkUrl ? 'Reemplazar logo oscuro' : 'Subir logo oscuro'}
                  </button>
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <label className="text-xs font-medium text-gray-600 dark:text-gray-300">
                Cubículos
              </label>
              <div className="space-y-2">
                {cubicles.map((c) => (
                  <div key={c.id} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={c.is_active}
                      onChange={() =>
                        setCubicles((prev) =>
                          prev.map((x) =>
                            x.id === c.id ? { ...x, is_active: !x.is_active } : x
                          )
                        )
                      }
                      className="rounded border-gray-300 text-teal-600 focus:ring-teal-500 dark:border-gray-600"
                    />
                    <input
                      value={c.name}
                      onChange={(e) =>
                        setCubicles((prev) =>
                          prev.map((x) =>
                            x.id === c.id ? { ...x, name: e.target.value } : x
                          )
                        )
                      }
                      className="rounded-md border border-gray-300 bg-white px-2 py-1 text-sm text-gray-900 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100"
                    />
                    <input
                      value={c.color}
                      type="color"
                      onChange={(e) =>
                        setCubicles((prev) =>
                          prev.map((x) =>
                            x.id === c.id ? { ...x, color: e.target.value } : x
                          )
                        )
                      }
                      className="h-7 w-10 rounded border-0 p-0 cursor-pointer"
                    />
                    <button
                      type="button"
                      onClick={() => removeCubicle(c.id)}
                      disabled={cubicles.length === 1}
                      className="rounded-md hover:bg-red-50 text-red-600 dark:hover:bg-red-900/20 dark:text-red-400 px-2 py-1 text-xs disabled:opacity-50"
                    >
                      −
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={addCubicle}
                  className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-200"
                >
                  + Añadir cubículo
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="rounded border-gray-300 text-teal-600 focus:ring-teal-500 dark:border-gray-600 dark:ring-teal-500"
              />
              <label className="text-sm text-gray-700 dark:text-gray-200">
                Sucursal activa
              </label>
            </div>

            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-200"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="rounded-md border border-teal-200 bg-teal-50 px-4 py-2 text-sm font-medium text-teal-700 dark:border-teal-900/30 dark:bg-teal-900/20 dark:text-teal-300 hover:bg-teal-100 dark:hover:bg-teal-800/30"
              >
                Guardar sucursal
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
