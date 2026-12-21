'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Loader2, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { redeemGiftCertificateSchema } from '@/lib/giftCertificates/validation';
import { formatGiftAmount } from '@/lib/giftCertificates/domain';
import { GiftCertificateService } from '@/services/giftCertificateService';
import { PatientService } from '@/services/patientService';
import { TreatmentService } from '@/services/treatmentService';
import { SupabaseDoctorService } from '@/services/supabaseDoctorService';
import type { Patient } from '@/types/patient';
import type { Treatment } from '@/types/treatment';
import type { Doctor } from '@/config/doctors';
import type { GiftCertificateRecord } from '@/lib/giftCertificates/types';

const DIALOG_CONTENT_CLASS =
  'fixed left-1/2 top-1/2 z-50 max-h-[92vh] w-[min(100vw-2rem,720px)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl focus:outline-none dark:border-white/[0.08] dark:bg-slate-900 sm:p-6';

const FIELD_CLASS =
  'min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 shadow-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100';

const LABEL_CLASS = 'mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300';

const normalizeForSearch = (value: string): string =>
  value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

interface RedeemGiftCertificateModalProps {
  record: GiftCertificateRecord | null;
  onClose: () => void;
  onRedeemed: () => void;
}

export function RedeemGiftCertificateModal({ record, onClose, onRedeemed }: RedeemGiftCertificateModalProps) {
  const [patientSearch, setPatientSearch] = useState('');
  const [patients, setPatients] = useState<Patient[]>([]);
  const [patientsError, setPatientsError] = useState<string | null>(null);
  const [patientId, setPatientId] = useState('');
  const [treatments, setTreatments] = useState<Treatment[]>([]);
  const [treatmentsError, setTreatmentsError] = useState<string | null>(null);
  const [treatmentId, setTreatmentId] = useState('');
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [doctorsError, setDoctorsError] = useState<string | null>(null);
  const [doctorId, setDoctorId] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<{ appliedAmountHnl: number; excessCreditHnl: number } | null>(null);
  const savingRef = useRef(false);

  useEffect(() => {
    if (!record) return;
    setPatientSearch('');
    setPatientId('');
    setTreatmentId(record.coverage_type === 'treatment' && record.treatment_id !== null ? String(record.treatment_id) : '');
    setDoctorId('');
    setFieldErrors({});
    setSubmitError(null);
    setSaving(false);
    setResult(null);
    savingRef.current = false;

    let cancelled = false;
    setPatientsError(null);
    PatientService.getPatients()
      .then((rows) => {
        if (!cancelled) setPatients((rows as Patient[]) || []);
      })
      .catch(() => {
        if (!cancelled) {
          setPatients([]);
          setPatientsError('No se pudieron cargar los pacientes.');
        }
      });

    setTreatmentsError(null);
    TreatmentService.getTreatments()
      .then((rows) => {
        if (cancelled) return;
        setTreatments(((rows as Treatment[]) || []).filter((treatment) => treatment.activo !== false));
      })
      .catch(() => {
        if (!cancelled) {
          setTreatments([]);
          setTreatmentsError('No se pudieron cargar los tratamientos.');
        }
      });

    setDoctorsError(null);
    SupabaseDoctorService.getDoctors()
      .then((rows) => {
        if (!cancelled) setDoctors(rows || []);
      })
      .catch(() => {
        if (!cancelled) {
          setDoctors([]);
          setDoctorsError('No se pudieron cargar los doctores.');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [record]);

  const filteredPatients = useMemo(() => {
    const query = normalizeForSearch(patientSearch.trim());
    if (!query) return patients;
    return patients.filter((patient) =>
      normalizeForSearch(patient.nombre_completo || '').includes(query),
    );
  }, [patients, patientSearch]);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!record || savingRef.current || result) return;

    const payload = {
      patientId,
      treatmentId: treatmentId === '' ? Number.NaN : Number(treatmentId),
      doctorId,
    };
    const parsed = redeemGiftCertificateSchema.safeParse(payload);
    if (!parsed.success) {
      const messages: Record<string, string> = {
        patientId: 'Selecciona un paciente.',
        treatmentId: 'Selecciona un tratamiento.',
        doctorId: 'Selecciona un doctor.',
      };
      const nextErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const field = String(issue.path[0] ?? '');
        if (!nextErrors[field]) {
          nextErrors[field] = messages[field] ?? 'Revisa los datos del canje.';
        }
      }
      setFieldErrors(nextErrors);
      setSubmitError('Revisa los campos marcados.');
      return;
    }

    setFieldErrors({});
    setSubmitError(null);
    savingRef.current = true;
    setSaving(true);
    try {
      const redeemResult = await GiftCertificateService.redeem(record.id, parsed.data);
      setResult({
        appliedAmountHnl: redeemResult.appliedAmountHnl,
        excessCreditHnl: redeemResult.excessCreditHnl,
      });
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : 'No se pudo canjear la tarjeta de regalo.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const handleDone = () => {
    onRedeemed();
    onClose();
  };

  return (
    <Dialog.Root
      open={Boolean(record)}
      onOpenChange={(open) => {
        if (!open && !savingRef.current) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm" />
        <Dialog.Content className={DIALOG_CONTENT_CLASS} aria-describedby="redeem-gift-description">
          <div className="flex items-start justify-between gap-4">
            <div>
              <Dialog.Title className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                Canjear tarjeta de regalo
              </Dialog.Title>
              <Dialog.Description id="redeem-gift-description" className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                {record ? `${record.folio} · ${record.beneficiary_name}` : ''}
              </Dialog.Description>
            </div>
            <Dialog.Close
              type="button"
              aria-label="Cerrar"
              disabled={saving}
              className="flex min-h-11 min-w-11 items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-500 disabled:opacity-50 dark:text-slate-400 dark:hover:bg-slate-800"
            >
              <X size={20} aria-hidden />
            </Dialog.Close>
          </div>

          {record && result ? (
            <div className="mt-5 space-y-4">
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-900/60 dark:bg-emerald-950/30">
                <p className="text-sm font-medium text-emerald-800 dark:text-emerald-300">Canje completado</p>
                <p className="mt-2 text-sm text-emerald-700 dark:text-emerald-400">
                  Aplicado al tratamiento:{' '}
                  <span className="font-semibold">{formatGiftAmount(result.appliedAmountHnl)}</span>
                </p>
                {result.excessCreditHnl > 0 && (
                  <p className="mt-1 text-sm text-emerald-700 dark:text-emerald-400">
                    Exceso a favor del paciente:{' '}
                    <span className="font-semibold">{formatGiftAmount(result.excessCreditHnl)}</span>
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={handleDone}
                className="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-teal-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-teal-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-500"
              >
                Listo
              </button>
            </div>
          ) : record ? (
            <>
              <dl className="mt-4 grid grid-cols-2 gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm dark:border-white/[0.08] dark:bg-slate-800/40">
                <div>
                  <dt className="text-xs text-slate-500 dark:text-slate-400">Folio</dt>
                  <dd className="font-mono text-slate-900 dark:text-slate-100">{record.folio}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500 dark:text-slate-400">Beneficiario</dt>
                  <dd className="text-slate-900 dark:text-slate-100">{record.beneficiary_name}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500 dark:text-slate-400">Cobertura</dt>
                  <dd className="text-slate-900 dark:text-slate-100">
                    {record.coverage_type === 'treatment'
                      ? `Tratamiento: ${record.treatment_name ?? '—'}`
                      : 'Monto fijo'}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500 dark:text-slate-400">Valor</dt>
                  <dd className="font-semibold text-slate-900 dark:text-slate-100">
                    {formatGiftAmount(record.coverage_amount_hnl)}
                  </dd>
                </div>
              </dl>

              <form onSubmit={handleSubmit} className="mt-4 space-y-4" noValidate>
                <div>
                  <label htmlFor="redeem-patient-search" className={LABEL_CLASS}>
                    Buscar paciente
                  </label>
                  <input
                    id="redeem-patient-search"
                    className={FIELD_CLASS}
                    value={patientSearch}
                    onChange={(event) => setPatientSearch(event.target.value)}
                    placeholder="Nombre del paciente…"
                  />
                </div>

                <div>
                  <label htmlFor="redeem-patient" className={LABEL_CLASS}>
                    Paciente
                  </label>
                  <select
                    id="redeem-patient"
                    className={FIELD_CLASS}
                    value={patientId}
                    onChange={(event) => setPatientId(event.target.value)}
                    aria-invalid={Boolean(fieldErrors.patientId)}
                    aria-describedby={fieldErrors.patientId ? 'redeem-patient-error' : undefined}
                    required
                  >
                    <option value="">Selecciona un paciente…</option>
                    {filteredPatients.map((patient) => (
                      <option key={patient.paciente_id} value={patient.paciente_id}>
                        {patient.nombre_completo}
                      </option>
                    ))}
                  </select>
                  {patientsError && (
                    <p className="mt-1 text-sm text-amber-600 dark:text-amber-400">{patientsError}</p>
                  )}
                  {fieldErrors.patientId && (
                    <p id="redeem-patient-error" className="mt-1 text-sm text-rose-600 dark:text-rose-400">
                      {fieldErrors.patientId}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="redeem-treatment" className={LABEL_CLASS}>
                    Tratamiento a realizar
                  </label>
                  {record.coverage_type === 'treatment' ? (
                    <input
                      id="redeem-treatment"
                      className={cn(FIELD_CLASS, 'bg-slate-100 dark:bg-slate-800')}
                      value={record.treatment_name ?? ''}
                      readOnly
                      disabled
                    />
                  ) : (
                    <select
                      id="redeem-treatment"
                      className={FIELD_CLASS}
                      value={treatmentId}
                      onChange={(event) => setTreatmentId(event.target.value)}
                      aria-invalid={Boolean(fieldErrors.treatmentId)}
                      aria-describedby={fieldErrors.treatmentId ? 'redeem-treatment-error' : undefined}
                      required
                    >
                      <option value="">Selecciona un tratamiento…</option>
                      {treatments.map((treatment) => (
                        <option key={treatment.id} value={String(treatment.id)}>
                          {treatment.nombre} — {treatment.precio} {treatment.moneda}
                        </option>
                      ))}
                    </select>
                  )}
                  {treatmentsError && (
                    <p className="mt-1 text-sm text-amber-600 dark:text-amber-400">{treatmentsError}</p>
                  )}
                  {fieldErrors.treatmentId && (
                    <p id="redeem-treatment-error" className="mt-1 text-sm text-rose-600 dark:text-rose-400">
                      {fieldErrors.treatmentId}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="redeem-doctor" className={LABEL_CLASS}>
                    Doctor que realiza el tratamiento
                  </label>
                  <select
                    id="redeem-doctor"
                    className={FIELD_CLASS}
                    value={doctorId}
                    onChange={(event) => setDoctorId(event.target.value)}
                    aria-invalid={Boolean(fieldErrors.doctorId)}
                    aria-describedby={fieldErrors.doctorId ? 'redeem-doctor-error' : undefined}
                    required
                  >
                    <option value="">Selecciona un doctor…</option>
                    {doctors.map((doctor) => (
                      <option key={doctor.id} value={doctor.id}>
                        {doctor.name}
                      </option>
                    ))}
                  </select>
                  {doctorsError && (
                    <p className="mt-1 text-sm text-amber-600 dark:text-amber-400">{doctorsError}</p>
                  )}
                  {fieldErrors.doctorId && (
                    <p id="redeem-doctor-error" className="mt-1 text-sm text-rose-600 dark:text-rose-400">
                      {fieldErrors.doctorId}
                    </p>
                  )}
                </div>

                {submitError && (
                  <p role="alert" className="text-sm text-rose-600 dark:text-rose-400">
                    {submitError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-teal-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-teal-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-500 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {saving && <Loader2 size={16} className="animate-spin" aria-hidden />}
                  {saving ? 'Canjeando…' : 'Canjear tarjeta'}
                </button>
              </form>
            </>
          ) : null}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
