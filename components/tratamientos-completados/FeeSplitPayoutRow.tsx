'use client';

import React, { useState } from 'react';
import { Check, Loader2 } from 'lucide-react';
import { formatCurrency } from '../../utils/currencyUtils';
import {
  resolvePayoutMethodForDisplay,
  type FeeSplitPayoutSavePayload,
  type PayoutMethod,
  type PayoutStatus,
} from '../../src/lib/feeSplitPayout';
import type { DoctorFeeSplit } from '../../services/paymentService';

const CONTROL_CLASS =
  'h-7 rounded-md border border-slate-700 bg-slate-950/70 px-2 text-[11px] text-slate-100 focus:outline-none focus:ring-1 focus:ring-amber-500/40 disabled:cursor-not-allowed disabled:opacity-50';

interface FeeSplitPayoutRowProps {
  split: DoctorFeeSplit;
  onSave: (splitId: string, payload: FeeSplitPayoutSavePayload) => Promise<void>;
}

export default function FeeSplitPayoutRow({ split, onSave }: FeeSplitPayoutRowProps) {
  const initialStatus: PayoutStatus = split.payout_status === 'pagado' ? 'pagado' : 'pendiente';
  const initialMethod = resolvePayoutMethodForDisplay(initialStatus, split.payout_method);
  const initialNotes = (split.notes || '').trim();

  const [draftStatus, setDraftStatus] = useState<PayoutStatus>(initialStatus);
  const [draftMethod, setDraftMethod] = useState<PayoutMethod>(initialMethod);
  const [draftNotes, setDraftNotes] = useState(initialNotes);
  const [baseline, setBaseline] = useState({
    status: initialStatus,
    method: initialMethod,
    notes: initialNotes,
  });
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dirty =
    draftStatus !== baseline.status ||
    draftMethod !== baseline.method ||
    draftNotes.trim() !== baseline.notes;

  const handleStatusChange = (nextStatus: PayoutStatus) => {
    setDraftStatus(nextStatus);
    setDraftMethod(
      nextStatus === 'pendiente'
        ? 'pendiente'
        : draftMethod === 'pendiente'
          ? 'efectivo'
          : draftMethod,
    );
    setSaved(false);
    setError(null);
  };

  const handleSave = async () => {
    if (!dirty || saving) return;
    setSaving(true);
    setSaved(false);
    setError(null);
    const payload: FeeSplitPayoutSavePayload = {
      payout_status: draftStatus,
      payout_method: draftMethod,
      notes: draftNotes.trim(),
    };
    try {
      await onSave(split.id, payload);
      setDraftNotes(payload.notes);
      setBaseline({
        status: payload.payout_status,
        method: payload.payout_method,
        notes: payload.notes,
      });
      setSaved(true);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'No se pudo guardar');
    } finally {
      setSaving(false);
    }
  };

  const statusPillClass = draftStatus === 'pagado'
    ? 'border-teal-500/30 bg-teal-500/10 text-teal-300'
    : 'border-amber-500/30 bg-amber-500/10 text-amber-300';

  return (
    <div className="mt-2 pt-2 border-t border-white/[0.06]">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 sm:flex-nowrap">
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <span className="truncate text-xs font-medium text-white">{split.doctor_name}</span>
          <span className="shrink-0 text-[11px] tabular-nums text-slate-300">
            {formatCurrency(split.specialist_amount_hnl)} · {split.percentage.toFixed(1)}%
          </span>
          <span className={`shrink-0 rounded-full border px-1.5 py-0.5 text-[10px] font-medium ${statusPillClass}`}>
            {draftStatus === 'pagado' ? 'Pagado' : 'Pendiente'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <select
            aria-label={`Estado de liquidación para ${split.doctor_name}`}
            value={draftStatus}
            onChange={(event) => handleStatusChange(event.target.value as PayoutStatus)}
            className={`${CONTROL_CLASS} min-w-[165px]`}
          >
            <option value="pendiente">Pendiente de liquidar</option>
            <option value="pagado">Pagado al especialista</option>
          </select>
          <select
            aria-label={`Método de liquidación para ${split.doctor_name}`}
            value={draftMethod}
            disabled={draftStatus === 'pendiente'}
            onChange={(event) => {
              setDraftMethod(event.target.value as PayoutMethod);
              setSaved(false);
              setError(null);
            }}
            className={`${CONTROL_CLASS} w-[6.75rem]`}
          >
            <option value="pendiente" disabled={draftStatus === 'pagado'}>Pendiente</option>
            <option value="efectivo">Efectivo</option>
            <option value="transferencia">Transferencia</option>
          </select>
          <input
            type="text"
            aria-label={`Notas de liquidación para ${split.doctor_name}`}
            value={draftNotes}
            onChange={(event) => {
              setDraftNotes(event.target.value);
              setSaved(false);
              setError(null);
            }}
            placeholder="Notas"
            className={`${CONTROL_CLASS} w-24`}
          />
          <button
            type="button"
            onClick={handleSave}
            disabled={!dirty || saving}
            className={`inline-flex h-7 shrink-0 items-center gap-1 rounded-md border px-2.5 text-[11px] font-medium transition-colors disabled:cursor-not-allowed ${
              saved && !dirty
                ? 'border-teal-500/40 bg-teal-500/10 text-teal-300'
                : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25 disabled:border-slate-700 disabled:bg-slate-800/60 disabled:text-slate-500'
            }`}
          >
            {saving ? (
              <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
            ) : saved ? (
              <Check className="h-3 w-3" aria-hidden="true" />
            ) : null}
            <span aria-live="polite">
              {saving ? 'Guardando...' : saved && !dirty ? 'Guardado' : 'Guardar'}
            </span>
          </button>
        </div>
      </div>
      {error ? (
        <p role="alert" className="mt-1 text-[11px] text-rose-300">{error}</p>
      ) : null}
    </div>
  );
}
