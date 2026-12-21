'use client';

import React from 'react';
import { Lock } from 'lucide-react';
import { formatCurrency } from '../../utils/currencyUtils';
import type { PayoutMethod, PayoutStatus } from '../../src/lib/feeSplitPayout';
import type { ProcedureFeeSplitBreakdown } from '../../src/lib/payments/computeTreatmentFeeSplits';
import CurrencyAmountInput from '../ui/CurrencyAmountInput';

export interface FeeSplitRow {
  doctor_id: string;
  doctor_name: string;
  split_mode: 'percentage' | 'fixed_amount';
  percentage: number;
  specialist_amount_hnl: number;
  clinic_amount_hnl: number;
  payout_status: PayoutStatus;
  payout_method: PayoutMethod;
  notes?: string;
}

interface TreatingDoctor {
  doctor_id: string;
  doctor_name: string;
  specialty: string | null;
  is_owner: boolean;
  default_fee_percentage: number;
}

export interface FeeSplitSectionProps {
  treatingDoctors: TreatingDoctor[];
  feeSplits: FeeSplitRow[];
  setFeeSplits: React.Dispatch<React.SetStateAction<FeeSplitRow[]>>;
  showFeeSplitExpanded: boolean;
  setShowFeeSplitExpanded: React.Dispatch<React.SetStateAction<boolean>>;
  loadingDoctors: boolean;
  paymentHnl: number;
  feeSplitValidation: { valid: boolean; error?: string };
  feeSplitTotals: { totalSpecialist: number; totalClinic: number; total: number };
  procedureBreakdown?: ProcedureFeeSplitBreakdown[];
  flexibleDoctorIds: Record<string, boolean>;
  onSetSplitFlexible: (doctorId: string, flexible: boolean) => void;
}

const FIELD_CLASS =
  'w-full px-2.5 py-1.5 text-sm bg-slate-800 border border-slate-600 rounded-lg text-white focus:outline-none focus:ring-1 focus:ring-amber-500/40';

export default function FeeSplitSection({
  treatingDoctors,
  feeSplits,
  setFeeSplits,
  showFeeSplitExpanded,
  setShowFeeSplitExpanded,
  loadingDoctors,
  paymentHnl,
  feeSplitValidation,
  feeSplitTotals,
  procedureBreakdown = [],
  flexibleDoctorIds,
  onSetSplitFlexible,
}: FeeSplitSectionProps) {
  const hasSpecialists = treatingDoctors.some((d) => !d.is_owner)
    || feeSplits.length > 0
    || procedureBreakdown.some((item) => item.ruleMode !== null);
  if (!hasSpecialists) {
    return null;
  }

  const updateSplit = (index: number, patch: Partial<FeeSplitRow>) => {
    setFeeSplits((prev) => prev.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  };

  return (
    <div className="mt-4">
      <button
        type="button"
        onClick={() => setShowFeeSplitExpanded(!showFeeSplitExpanded)}
        aria-expanded={showFeeSplitExpanded}
        className="w-full flex items-center justify-between gap-2 p-2.5 text-left rounded-xl border border-slate-700 bg-slate-900/50 hover:bg-slate-800/50 transition-colors"
      >
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
          <span className="font-medium text-white">División de Honorarios (Especialista / Clínica)</span>
          {feeSplits.length > 0 ? (
            <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-amber-500/20 text-amber-300 border border-amber-500/30">
              {feeSplits.length} especialista{feeSplits.length > 1 ? 's' : ''}
            </span>
          ) : null}
          {paymentHnl <= 0 ? (
            <span className="text-xs font-normal text-amber-200/80">
              Ingrese el monto del pago para calcular la división
            </span>
          ) : null}
        </div>
        <span aria-hidden="true" className="shrink-0 text-xs text-slate-400">
          {showFeeSplitExpanded ? '▲' : '▼'}
        </span>
      </button>

      {showFeeSplitExpanded ? (
        <div className="mt-2 space-y-2.5">
          {loadingDoctors ? (
            <div className="flex items-center justify-center py-3 rounded-xl border border-slate-700 bg-slate-900/50">
              <div className="h-4 w-4 animate-spin rounded-full border-2 border-amber-400 border-t-transparent" />
              <span className="ml-2 text-sm text-slate-400">Cargando especialistas...</span>
            </div>
          ) : (
            <>
              {procedureBreakdown.length > 0 ? (
                <div className="rounded-xl border border-slate-700 bg-slate-900/50 p-3">
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                    Desglose por procedimiento
                  </p>
                  <div className="space-y-1.5">
                    {procedureBreakdown.map((item, index) => (
                      <div
                        key={`${item.procedureId ?? item.tratamientoId ?? 'procedure'}-${index}`}
                        className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-xs"
                      >
                        <span className="min-w-0 text-slate-300">
                          {item.nombre}
                          {item.cantidad > 1 ? ` × ${item.cantidad}` : ''}
                          <span className="text-slate-500"> · {item.doctorName}</span>
                        </span>
                        {item.skippedReason ? (
                          <span className="text-slate-500">
                            {item.skippedReason === 'owner'
                              ? 'Propietaria (sin honorario)'
                              : item.skippedReason === 'missing_doctor'
                                ? 'Sin especialista'
                                : 'Sin regla de honorario'}
                          </span>
                        ) : (
                          <span className="text-amber-300">
                            {item.ruleMode === 'percentage' && item.ruleValue !== null
                              ? `${item.ruleValue}%`
                              : formatCurrency(item.ruleValue ?? 0)}
                            {' → '}
                            {formatCurrency(item.specialistAmountHnl)}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              {feeSplits.map((split, index) => {
                const doctor = treatingDoctors.find((d) => d.doctor_id === split.doctor_id);
                const isFlexible = Boolean(flexibleDoctorIds[split.doctor_id]);
                const isLocked = !isFlexible;
                const specialistPct = split.percentage || 0;
                const clinicPct = 100 - specialistPct;
                const barSpecialistPct = Math.min(100, Math.max(0, specialistPct));
                const showBar = paymentHnl > 0 || split.split_mode === 'percentage';
                const statusId = `fee-split-status-${split.doctor_id}`;
                const methodId = `fee-split-method-${split.doctor_id}`;
                const notesId = `fee-split-notes-${split.doctor_id}`;

                return (
                  <div key={split.doctor_id} className="rounded-xl border border-slate-700 bg-slate-900/50 p-3 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="truncate font-medium text-white">{split.doctor_name}</p>
                          {isLocked ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
                              <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                              Regla del tratamiento
                            </span>
                          ) : null}
                        </div>
                        <p className="truncate text-xs text-slate-400">
                          {doctor?.specialty || 'Especialista'}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <div
                          role="group"
                          aria-label={`Modo de división para ${split.doctor_name}`}
                          className="inline-flex shrink-0 rounded-lg border border-slate-600 bg-slate-800 p-0.5"
                        >
                          <button
                            type="button"
                            aria-label="Regla automática de honorarios"
                            aria-pressed={!isFlexible}
                            onClick={() => onSetSplitFlexible(split.doctor_id, false)}
                            className={`rounded-md px-2 py-1 text-xs font-medium transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-amber-500/60 ${
                              !isFlexible
                                ? 'bg-amber-500/20 text-amber-200'
                                : 'text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            Regla
                          </button>
                          <button
                            type="button"
                            aria-label="Flexible (editar división)"
                            aria-pressed={isFlexible}
                            onClick={() => onSetSplitFlexible(split.doctor_id, true)}
                            className={`rounded-md px-2 py-1 text-xs font-medium transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-amber-500/60 ${
                              isFlexible
                                ? 'bg-amber-500/20 text-amber-200'
                                : 'text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            Flexible
                          </button>
                        </div>
                        <div
                          role="group"
                          aria-label={`Tipo de división para ${split.doctor_name}`}
                          className="inline-flex shrink-0 rounded-lg border border-slate-600 bg-slate-800 p-0.5"
                        >
                          <button
                            type="button"
                            aria-label="Porcentaje"
                            aria-pressed={split.split_mode === 'percentage'}
                            disabled={isLocked}
                            onClick={() => {
                              if (split.split_mode !== 'percentage') {
                                updateSplit(index, {
                                  split_mode: 'percentage',
                                  specialist_amount_hnl: 0,
                                  clinic_amount_hnl: 0,
                                });
                              }
                            }}
                            className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-amber-500/60 disabled:cursor-not-allowed disabled:opacity-50 ${
                              split.split_mode === 'percentage'
                                ? 'bg-amber-500/20 text-amber-300'
                                : 'text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            %
                          </button>
                          <button
                            type="button"
                            aria-label="Monto fijo (L)"
                            aria-pressed={split.split_mode === 'fixed_amount'}
                            disabled={isLocked}
                            onClick={() => {
                              if (split.split_mode !== 'fixed_amount') {
                                updateSplit(index, {
                                  split_mode: 'fixed_amount',
                                  specialist_amount_hnl: 0,
                                  clinic_amount_hnl: 0,
                                });
                              }
                            }}
                            className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-amber-500/60 disabled:cursor-not-allowed disabled:opacity-50 ${
                              split.split_mode === 'fixed_amount'
                                ? 'bg-amber-500/20 text-amber-300'
                                : 'text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            L
                          </button>
                        </div>

                        {split.split_mode === 'percentage' ? (
                          <input
                            type="number"
                            aria-label={`Porcentaje del especialista (%) para ${split.doctor_name}`}
                            value={split.percentage}
                            min="0"
                            max="100"
                            step="0.5"
                            disabled={isLocked}
                            onChange={(event) => {
                              const pct = Math.min(100, Math.max(0, Number(event.target.value) || 0));
                              const specialistAmount = paymentHnl > 0
                                ? Math.round(((paymentHnl * pct) / 100) * 100) / 100
                                : 0;
                              updateSplit(index, {
                                percentage: pct,
                                specialist_amount_hnl: specialistAmount,
                                clinic_amount_hnl: Math.max(0, Math.round((paymentHnl - specialistAmount) * 100) / 100),
                              });
                            }}
                            className={`${FIELD_CLASS} w-24 disabled:cursor-not-allowed disabled:opacity-60`}
                          />
                        ) : isLocked ? (
                          <CurrencyAmountInput
                            value={split.specialist_amount_hnl}
                            onValueChange={() => undefined}
                            disabled={isLocked}
                            ariaLabel={`Monto del especialista (HNL) para ${split.doctor_name}`}
                            className={`${FIELD_CLASS} w-28 disabled:cursor-not-allowed disabled:opacity-60`}
                          />
                        ) : (
                          <input
                            type="number"
                            aria-label={`Monto del especialista (HNL) para ${split.doctor_name}`}
                            value={split.specialist_amount_hnl}
                            min="0"
                            step="0.01"
                            disabled={isLocked}
                            onChange={(event) => {
                              const rawAmount = Math.max(0, Number(event.target.value) || 0);
                              const amount = paymentHnl > 0 ? Math.min(paymentHnl, rawAmount) : rawAmount;
                              updateSplit(index, {
                                specialist_amount_hnl: amount,
                                clinic_amount_hnl: paymentHnl > 0
                                  ? Math.max(0, Math.round((paymentHnl - amount) * 100) / 100)
                                  : 0,
                                percentage: paymentHnl > 0 ? Math.round((amount / paymentHnl) * 10000) / 100 : 0,
                              });
                            }}
                            className={`${FIELD_CLASS} w-28 disabled:cursor-not-allowed disabled:opacity-60`}
                          />
                        )}
                      </div>
                    </div>

                    <div>
                      {showBar ? (
                        <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-slate-800" aria-hidden="true">
                          <div className="bg-amber-400" style={{ width: `${barSpecialistPct}%` }} />
                          <div className="bg-emerald-400" style={{ width: `${100 - barSpecialistPct}%` }} />
                        </div>
                      ) : null}
                      <div className="mt-1 flex flex-wrap items-center justify-between gap-x-2 text-[11px]">
                        <span className="text-amber-300">
                          Especialista: {formatCurrency(split.specialist_amount_hnl || 0)} ({specialistPct.toFixed(1)}%){split.split_mode === 'fixed_amount' ? ' · Fijo' : ''}
                        </span>
                        <span aria-hidden="true" className="text-slate-600">|</span>
                        <span className="text-emerald-300">
                          Clínica: {formatCurrency(split.clinic_amount_hnl || 0)} ({clinicPct.toFixed(1)}%)
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                      <div>
                        <label htmlFor={statusId} className="mb-0.5 block text-[11px] font-medium text-slate-400">
                          Estado
                        </label>
                        <select
                          id={statusId}
                          value={split.payout_status}
                          onChange={(event) => {
                            const payoutStatus = event.target.value as PayoutStatus;
                            updateSplit(index, {
                              payout_status: payoutStatus,
                              payout_method: payoutStatus === 'pendiente'
                                ? 'pendiente'
                                : split.payout_method === 'pendiente'
                                  ? 'efectivo'
                                  : split.payout_method,
                            });
                          }}
                          className={FIELD_CLASS}
                        >
                          <option value="pendiente">Pendiente de liquidar</option>
                          <option value="pagado">Pagado al especialista</option>
                        </select>
                      </div>
                      <div>
                        <label htmlFor={methodId} className="mb-0.5 block text-[11px] font-medium text-slate-400">
                          Método
                        </label>
                        <select
                          id={methodId}
                          value={split.payout_method}
                          disabled={split.payout_status === 'pendiente'}
                          onChange={(event) =>
                            updateSplit(index, {
                              payout_method: event.target.value as PayoutMethod,
                            })
                          }
                          className={`${FIELD_CLASS} disabled:cursor-not-allowed disabled:opacity-50`}
                        >
                          <option value="pendiente" disabled={split.payout_status === 'pagado'}>Pendiente</option>
                          <option value="efectivo">Efectivo</option>
                          <option value="transferencia">Transferencia</option>
                        </select>
                      </div>
                      <div>
                        <label htmlFor={notesId} className="mb-0.5 block text-[11px] font-medium text-slate-400">
                          Notas (opcional)
                        </label>
                        <input
                          id={notesId}
                          type="text"
                          value={split.notes || ''}
                          onChange={(event) => updateSplit(index, { notes: event.target.value })}
                          className={FIELD_CLASS}
                          placeholder="Referencia de pago, comprobante, etc."
                        />
                      </div>
                    </div>
                  </div>
                );
              })}

              {feeSplits.length > 1 ? (
                <div className="p-3 rounded-xl border border-slate-700 bg-slate-900/50">
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-slate-300">Total Especialista</span>
                    <span className="font-semibold text-amber-300">{formatCurrency(feeSplitTotals.totalSpecialist)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-slate-300">Total Clínica</span>
                    <span className="font-semibold text-emerald-300">{formatCurrency(feeSplitTotals.totalClinic)}</span>
                  </div>
                  <div className="flex items-center justify-between border-t border-slate-700 pt-2 mt-2">
                    <span className="font-medium text-white">Total</span>
                    <span className="font-bold text-white">{formatCurrency(feeSplitTotals.total)}</span>
                  </div>
                </div>
              ) : null}

              {!feeSplitValidation.valid ? (
                <p role="alert" className="text-xs text-rose-300">⚠ {feeSplitValidation.error}</p>
              ) : null}
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
