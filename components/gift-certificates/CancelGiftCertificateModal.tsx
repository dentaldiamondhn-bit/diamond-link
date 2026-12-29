'use client';

import { useEffect, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { AlertTriangle, Loader2, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { cancelGiftCertificateSchema } from '@/lib/giftCertificates/validation';
import { GiftCertificateService } from '@/services/giftCertificateService';
import type { GiftCertificateRecord } from '@/lib/giftCertificates/types';

const DIALOG_CONTENT_CLASS =
  'fixed left-1/2 top-1/2 z-50 max-h-[92vh] w-[min(100vw-2rem,560px)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl focus:outline-none dark:border-white/[0.08] dark:bg-slate-900 sm:p-6';

const LABEL_CLASS = 'mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300';

interface CancelGiftCertificateModalProps {
  record: GiftCertificateRecord | null;
  onClose: () => void;
  onCancelled: () => void;
}

export function CancelGiftCertificateModal({ record, onClose, onCancelled }: CancelGiftCertificateModalProps) {
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  useEffect(() => {
    if (!record) return;
    setReason('');
    setReasonError(null);
    setSubmitError(null);
    setSaving(false);
    savingRef.current = false;
  }, [record]);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!record || savingRef.current) return;

    const parsed = cancelGiftCertificateSchema.safeParse({ reason });
    if (!parsed.success) {
      setReasonError('El motivo debe tener entre 3 y 240 caracteres.');
      setSubmitError(null);
      return;
    }

    setReasonError(null);
    setSubmitError(null);
    savingRef.current = true;
    setSaving(true);
    try {
      await GiftCertificateService.cancel(record.id, parsed.data.reason);
      onCancelled();
      onClose();
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : 'No se pudo cancelar la tarjeta de regalo.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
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
        <Dialog.Content className={DIALOG_CONTENT_CLASS} aria-describedby="cancel-gift-description">
          <div className="flex items-start justify-between gap-4">
            <div>
              <Dialog.Title className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                Cancelar tarjeta de regalo
              </Dialog.Title>
              <Dialog.Description id="cancel-gift-description" className="mt-1 text-sm text-slate-500 dark:text-slate-400">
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

          {record && (
            <form onSubmit={handleSubmit} className="mt-4 space-y-4" noValidate>
              <div className="flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-300">
                <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden />
                <p>
                  La cancelación desactiva la tarjeta de inmediato y elimina el
                  pago de adelanto (Pago Adelanto) generado al emitirla, junto
                  con los créditos o fraccionamientos relacionados. No genera un
                  reembolso automático.
                </p>
              </div>

              <div>
                <label htmlFor="cancel-gift-reason" className={LABEL_CLASS}>
                  Motivo de la cancelación
                </label>
                <textarea
                  id="cancel-gift-reason"
                  className={cn(
                    'min-h-24 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100',
                    reasonError && 'border-rose-400 dark:border-rose-600',
                  )}
                  value={reason}
                  maxLength={240}
                  onChange={(event) => setReason(event.target.value)}
                  aria-invalid={Boolean(reasonError)}
                  aria-describedby={reasonError ? 'cancel-gift-reason-error' : undefined}
                  required
                />
                {reasonError && (
                  <p id="cancel-gift-reason-error" className="mt-1 text-sm text-rose-600 dark:text-rose-400">
                    {reasonError}
                  </p>
                )}
              </div>

              {submitError && (
                <p role="alert" className="text-sm text-rose-600 dark:text-rose-400">
                  {submitError}
                </p>
              )}

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={saving}
                  className="inline-flex min-h-11 flex-1 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-500 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  Volver
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-rose-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-500 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {saving && <Loader2 size={16} className="animate-spin" aria-hidden />}
                  {saving ? 'Cancelando…' : 'Cancelar tarjeta'}
                </button>
              </div>
            </form>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
