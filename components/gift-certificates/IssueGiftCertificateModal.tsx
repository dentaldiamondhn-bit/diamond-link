'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Loader2, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { issueGiftCertificateSchema, type IssueGiftCertificateInput } from '@/lib/giftCertificates/validation';
import { buildDraftGiftCertificateRenderModel } from '@/lib/giftCertificates/presentation';
import { GIFT_CERTIFICATE_PAYMENT_METHODS } from '@/lib/giftCertificates/constants';
import { GiftCertificateService } from '@/services/giftCertificateService';
import { TreatmentService } from '@/services/treatmentService';
import { GiftCertificateCanvas } from '@/components/gift-certificates/GiftCertificateCanvas';
import type { Treatment } from '@/types/treatment';
import type { GiftCertificateRecord } from '@/lib/giftCertificates/types';

const PAYMENT_METHOD_LABELS: Record<(typeof GIFT_CERTIFICATE_PAYMENT_METHODS)[number], string> = {
  efectivo: 'Efectivo',
  transferencia: 'Transferencia',
  tarjeta_pos: 'Tarjeta / POS',
};

const FIELD_ERROR_MESSAGES: Record<string, string> = {
  coverageType: 'Selecciona el tipo de cobertura.',
  beneficiaryName: 'Ingresa el nombre del beneficiario (1-120 caracteres).',
  purchaserName: 'Ingresa el nombre del comprador (1-120 caracteres).',
  amountHnl: 'Ingresa un monto válido en Lempiras (mayor a 0, hasta 2 decimales).',
  treatmentId: 'Selecciona un tratamiento activo.',
  dedication: 'La dedicatoria debe tener como máximo 240 caracteres.',
  paymentMethod: 'Selecciona un método de pago válido.',
};

const DIALOG_CONTENT_CLASS =
  'fixed left-1/2 top-1/2 z-50 max-h-[92vh] w-[min(100vw-2rem,1040px)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl focus:outline-none dark:border-white/[0.08] dark:bg-slate-900 sm:p-6';

const FIELD_CLASS =
  'min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 shadow-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100';

const FIELD_ERROR_CLASS = 'border-rose-400 dark:border-rose-600';

const LABEL_CLASS = 'mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300';

interface IssueGiftCertificateModalProps {
  open: boolean;
  onClose: () => void;
  onIssued: (record: GiftCertificateRecord) => void;
}

export function IssueGiftCertificateModal({ open, onClose, onIssued }: IssueGiftCertificateModalProps) {
  const [beneficiaryName, setBeneficiaryName] = useState('');
  const [purchaserName, setPurchaserName] = useState('');
  const [dedication, setDedication] = useState('');
  const [coverageType, setCoverageType] = useState<'fixed_amount' | 'treatment'>('fixed_amount');
  const [amountText, setAmountText] = useState('');
  const [treatmentId, setTreatmentId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<(typeof GIFT_CERTIFICATE_PAYMENT_METHODS)[number]>('efectivo');
  const [treatments, setTreatments] = useState<Treatment[]>([]);
  const [treatmentsError, setTreatmentsError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const draftNowRef = useRef(new Date());

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setTreatmentsError(null);
    TreatmentService.getTreatments()
      .then((rows) => {
        if (cancelled) return;
        setTreatments(((rows as Treatment[]) || []).filter((treatment) => treatment.activo !== false));
      })
      .catch(() => {
        if (cancelled) return;
        setTreatments([]);
        setTreatmentsError('No se pudieron cargar los tratamientos.');
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  const selectedTreatment = useMemo(
    () => treatments.find((treatment) => String(treatment.id) === treatmentId) ?? null,
    [treatments, treatmentId],
  );

  const draftModel = useMemo(
    () =>
      buildDraftGiftCertificateRenderModel(
        {
          beneficiaryName: beneficiaryName.trim() || undefined,
          purchaserName: purchaserName.trim() || undefined,
          coverageName: coverageType === 'treatment' ? selectedTreatment?.nombre ?? null : null,
          amountHnl:
            coverageType === 'fixed_amount' && amountText.trim() !== '' && Number.isFinite(Number(amountText)) && Number(amountText) > 0
              ? Number(amountText)
              : null,
          dedication: dedication.trim() || undefined,
        },
        draftNowRef.current,
      ),
    [beneficiaryName, purchaserName, coverageType, selectedTreatment, amountText, dedication],
  );

  const resetForm = () => {
    setBeneficiaryName('');
    setPurchaserName('');
    setDedication('');
    setCoverageType('fixed_amount');
    setAmountText('');
    setTreatmentId('');
    setPaymentMethod('efectivo');
    setFieldErrors({});
    setSubmitError(null);
  };

  const handleClose = () => {
    if (savingRef.current) return;
    resetForm();
    onClose();
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (savingRef.current) return;

    const amountValue = amountText.trim() === '' ? Number.NaN : Number(amountText);
    const treatmentValue = treatmentId === '' ? Number.NaN : Number(treatmentId);

    const payload: IssueGiftCertificateInput =
      coverageType === 'treatment'
        ? {
            coverageType: 'treatment',
            treatmentId: treatmentValue,
            beneficiaryName,
            purchaserName,
            dedication: dedication.trim() || undefined,
            paymentMethod,
          }
        : {
            coverageType: 'fixed_amount',
            amountHnl: amountValue,
            beneficiaryName,
            purchaserName,
            dedication: dedication.trim() || undefined,
            paymentMethod,
          };

    const parsed = issueGiftCertificateSchema.safeParse(payload);
    if (!parsed.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const field = String(issue.path[0] ?? '');
        if (!nextErrors[field]) {
          nextErrors[field] = FIELD_ERROR_MESSAGES[field] ?? 'Revisa los datos del formulario.';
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
      const record = await GiftCertificateService.issue(parsed.data);
      resetForm();
      onIssued(record);
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : 'No se pudo emitir la tarjeta de regalo.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const fieldError = (field: string) => fieldErrors[field];

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) handleClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm" />
        <Dialog.Content className={DIALOG_CONTENT_CLASS} aria-describedby="issue-gift-description">
          <div className="flex items-start justify-between gap-4">
            <div>
              <Dialog.Title className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                Emitir tarjeta de regalo
              </Dialog.Title>
              <Dialog.Description id="issue-gift-description" className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Registra el pago de emisión y genera la tarjeta con su código QR de verificación.
              </Dialog.Description>
            </div>
            <Dialog.Close
              type="button"
              aria-label="Cerrar"
              className="flex min-h-11 min-w-11 items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-500 dark:text-slate-400 dark:hover:bg-slate-800"
            >
              <X size={20} aria-hidden />
            </Dialog.Close>
          </div>

          <form onSubmit={handleSubmit} className="mt-5 grid gap-6 lg:grid-cols-2" noValidate>
            <div className="space-y-4">
              <div>
                <label htmlFor="gift-beneficiary" className={LABEL_CLASS}>
                  Beneficiario
                </label>
                <input
                  id="gift-beneficiary"
                  className={cn(FIELD_CLASS, fieldError('beneficiaryName') && FIELD_ERROR_CLASS)}
                  value={beneficiaryName}
                  maxLength={120}
                  onChange={(event) => setBeneficiaryName(event.target.value)}
                  aria-invalid={Boolean(fieldError('beneficiaryName'))}
                  aria-describedby={fieldError('beneficiaryName') ? 'gift-beneficiary-error' : undefined}
                  required
                />
                {fieldError('beneficiaryName') && (
                  <p id="gift-beneficiary-error" className="mt-1 text-sm text-rose-600 dark:text-rose-400">
                    {fieldError('beneficiaryName')}
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="gift-purchaser" className={LABEL_CLASS}>
                  Comprador
                </label>
                <input
                  id="gift-purchaser"
                  className={cn(FIELD_CLASS, fieldError('purchaserName') && FIELD_ERROR_CLASS)}
                  value={purchaserName}
                  maxLength={120}
                  onChange={(event) => setPurchaserName(event.target.value)}
                  aria-invalid={Boolean(fieldError('purchaserName'))}
                  aria-describedby={fieldError('purchaserName') ? 'gift-purchaser-error' : undefined}
                  required
                />
                {fieldError('purchaserName') && (
                  <p id="gift-purchaser-error" className="mt-1 text-sm text-rose-600 dark:text-rose-400">
                    {fieldError('purchaserName')}
                  </p>
                )}
              </div>

              <fieldset>
                <legend className={LABEL_CLASS}>Cobertura</legend>
                <div className="flex flex-wrap gap-2">
                  <label
                    className={cn(
                      'flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-3 text-sm font-medium',
                      coverageType === 'fixed_amount'
                        ? 'border-teal-500 bg-teal-50 text-teal-700 dark:bg-teal-900/30 dark:text-teal-300'
                        : 'border-slate-300 text-slate-600 dark:border-slate-700 dark:text-slate-300',
                    )}
                  >
                    <input
                      type="radio"
                      name="gift-coverage"
                      className="h-4 w-4 accent-teal-600"
                      checked={coverageType === 'fixed_amount'}
                      onChange={() => setCoverageType('fixed_amount')}
                    />
                    Monto fijo
                  </label>
                  <label
                    className={cn(
                      'flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-3 text-sm font-medium',
                      coverageType === 'treatment'
                        ? 'border-teal-500 bg-teal-50 text-teal-700 dark:bg-teal-900/30 dark:text-teal-300'
                        : 'border-slate-300 text-slate-600 dark:border-slate-700 dark:text-slate-300',
                    )}
                  >
                    <input
                      type="radio"
                      name="gift-coverage"
                      className="h-4 w-4 accent-teal-600"
                      checked={coverageType === 'treatment'}
                      onChange={() => setCoverageType('treatment')}
                    />
                    Tratamiento
                  </label>
                </div>
                {fieldError('coverageType') && (
                  <p className="mt-1 text-sm text-rose-600 dark:text-rose-400">{fieldError('coverageType')}</p>
                )}
              </fieldset>

              {coverageType === 'fixed_amount' ? (
                <div>
                  <label htmlFor="gift-amount" className={LABEL_CLASS}>
                    Monto (HNL)
                  </label>
                  <input
                    id="gift-amount"
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="0.01"
                    className={cn(FIELD_CLASS, fieldError('amountHnl') && FIELD_ERROR_CLASS)}
                    value={amountText}
                    onChange={(event) => setAmountText(event.target.value)}
                    aria-invalid={Boolean(fieldError('amountHnl'))}
                    aria-describedby={fieldError('amountHnl') ? 'gift-amount-error' : undefined}
                    required
                  />
                  {fieldError('amountHnl') && (
                    <p id="gift-amount-error" className="mt-1 text-sm text-rose-600 dark:text-rose-400">
                      {fieldError('amountHnl')}
                    </p>
                  )}
                </div>
              ) : (
                <div>
                  <label htmlFor="gift-treatment" className={LABEL_CLASS}>
                    Tratamiento
                  </label>
                  <select
                    id="gift-treatment"
                    className={cn(FIELD_CLASS, fieldError('treatmentId') && FIELD_ERROR_CLASS)}
                    value={treatmentId}
                    onChange={(event) => setTreatmentId(event.target.value)}
                    aria-invalid={Boolean(fieldError('treatmentId'))}
                    aria-describedby={fieldError('treatmentId') ? 'gift-treatment-error' : undefined}
                    required
                  >
                    <option value="">Selecciona un tratamiento…</option>
                    {treatments.map((treatment) => (
                      <option key={treatment.id} value={String(treatment.id)}>
                        {treatment.nombre} — {treatment.precio} {treatment.moneda}
                      </option>
                    ))}
                  </select>
                  {treatmentsError && (
                    <p className="mt-1 text-sm text-amber-600 dark:text-amber-400">{treatmentsError}</p>
                  )}
                  {fieldError('treatmentId') && (
                    <p id="gift-treatment-error" className="mt-1 text-sm text-rose-600 dark:text-rose-400">
                      {fieldError('treatmentId')}
                    </p>
                  )}
                </div>
              )}

              <div>
                <label htmlFor="gift-dedication" className={LABEL_CLASS}>
                  Dedicatoria (opcional)
                </label>
                <textarea
                  id="gift-dedication"
                  className={cn(FIELD_CLASS, 'min-h-20 py-2', fieldError('dedication') && FIELD_ERROR_CLASS)}
                  value={dedication}
                  maxLength={240}
                  onChange={(event) => setDedication(event.target.value)}
                  aria-invalid={Boolean(fieldError('dedication'))}
                  aria-describedby={fieldError('dedication') ? 'gift-dedication-error' : undefined}
                />
                {fieldError('dedication') && (
                  <p id="gift-dedication-error" className="mt-1 text-sm text-rose-600 dark:text-rose-400">
                    {fieldError('dedication')}
                  </p>
                )}
              </div>

              <fieldset>
                <legend className={LABEL_CLASS}>Método de pago de la emisión</legend>
                <div className="flex flex-wrap gap-2">
                  {GIFT_CERTIFICATE_PAYMENT_METHODS.map((method) => (
                    <label
                      key={method}
                      className={cn(
                        'flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-3 text-sm font-medium',
                        paymentMethod === method
                          ? 'border-teal-500 bg-teal-50 text-teal-700 dark:bg-teal-900/30 dark:text-teal-300'
                          : 'border-slate-300 text-slate-600 dark:border-slate-700 dark:text-slate-300',
                      )}
                    >
                      <input
                        type="radio"
                        name="gift-payment-method"
                        className="h-4 w-4 accent-teal-600"
                        checked={paymentMethod === method}
                        onChange={() => setPaymentMethod(method)}
                      />
                      {PAYMENT_METHOD_LABELS[method]}
                    </label>
                  ))}
                </div>
                {fieldError('paymentMethod') && (
                  <p className="mt-1 text-sm text-rose-600 dark:text-rose-400">{fieldError('paymentMethod')}</p>
                )}
              </fieldset>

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
                {saving ? 'Emitiendo…' : 'Emitir tarjeta'}
              </button>
            </div>

            <div>
              <p className="mb-2 text-sm font-medium text-slate-700 dark:text-slate-300">
                Vista previa (borrador)
              </p>
              <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">
                La vista previa no incluye un código QR real; se genera al emitir la tarjeta.
              </p>
              <div className="mx-auto w-full max-w-[380px]">
                <GiftCertificateCanvas model={draftModel} />
              </div>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
