'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { Check, Coins, CreditCard,Loader2,  Plus, Trash2, Wallet } from 'lucide-react';
import { formatCurrency, parseAmountInput, Currency } from '../../utils/currencyUtils';
import CurrencyAmountInput from '../ui/CurrencyAmountInput';
import { PaymentService, type PaymentSummary, type TreatmentFeeSplitContext } from '../../services/paymentService';
import { SimpleTimezoneFix } from '../../services/simpleTimezoneFix';
import type { CompletedTreatment } from '../../services/completedTreatmentService';
import FeeSplitSection, { type FeeSplitSectionProps } from './FeeSplitSection';
import FeeSplitPayoutRow from './FeeSplitPayoutRow';
import { cn } from '@/lib/utils';
import {
  computeTreatmentFeeSplits,
  type FeeSplitOverride,
} from '../../src/lib/payments/computeTreatmentFeeSplits';
import {
  type FeeSplitComputationRow,
  type FeeSplitPayoutSavePayload,
  type PayoutMethod,
  type PayoutStatus,
} from '../../src/lib/feeSplitPayout';

export interface NewPaymentForm {
  monto_pago: string;
  moneda: Currency;
  metodo_pago: string;
  notas_pago: string;
}

interface FeeSplitRow {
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

const FIELD_CLASS =
  'w-full px-3 py-2 text-sm bg-slate-800 border border-slate-600 rounded-xl text-white focus:outline-none focus:ring-1 focus:ring-amber-500/40 disabled:cursor-not-allowed disabled:opacity-50';

export default function PaymentManagementModal({
  open,
  onClose,
  treatment,
  paymentSummary,
  loadingPayments,
  newPayment,
  conversionInfo,
  applyCredit,
  creditAmount,
  applyingCredit,
  onStartApplyCredit,
  onCreditAmountChange,
  onApplyCredit,
  onCancelCredit,
  onAddPayment,
  onDeletePayment,
  onUpdateFeeSplitPayout,
  onPaymentAmountChange,
  onPaymentCurrencyChange,
  onPaymentMethodChange,
  onPaymentNotesChange,
}: {
  open: boolean;
  onClose: () => void;
  treatment: CompletedTreatment | null;
  paymentSummary: PaymentSummary | null;
  loadingPayments: boolean;
  newPayment: NewPaymentForm;
  conversionInfo: { convertedAmount: number; exchangeRate: number } | null;
  applyCredit: boolean;
  creditAmount: string;
  applyingCredit: boolean;
  onStartApplyCredit: () => void;
  onCreditAmountChange: (value: string) => void;
  onApplyCredit: (feeSplits?: FeeSplitComputationRow[], applicablePaymentHnl?: number) => void;
  onCancelCredit: () => void;
  onAddPayment: (feeSplits?: FeeSplitComputationRow[], applicablePaymentHnl?: number) => void;
  onDeletePayment: (paymentId: string) => void;
  onUpdateFeeSplitPayout: (splitId: string, payload: FeeSplitPayoutSavePayload) => Promise<void>;
  onPaymentAmountChange: (value: string) => void;
  onPaymentCurrencyChange: (currency: Currency) => void;
  onPaymentMethodChange: (value: string) => void;
  onPaymentNotesChange: (value: string) => void;
}) {
  const [treatingDoctors, setTreatingDoctors] = useState<Array<{
    doctor_id: string;
    doctor_name: string;
    specialty: string | null;
    is_owner: boolean;
    default_fee_percentage: number;
  }>>([]);
  const [feeContext, setFeeContext] = useState<TreatmentFeeSplitContext | null>(null);
  const [feeSplits, setFeeSplits] = useState<FeeSplitRow[]>([]);
  const [loadingDoctors, setLoadingDoctors] = useState(false);
  const [showFeeSplitExpanded, setShowFeeSplitExpanded] = useState(false);
  const [flexibleDoctorIds, setFlexibleDoctorIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!treatment?.id) return;
    let cancelled = false;

    const loadFeeSplitContext = async () => {
      setLoadingDoctors(true);
      setFlexibleDoctorIds({});
      setFeeContext(null);

      try {
        const context = await PaymentService.getTreatmentFeeSplitContext(treatment.id);
        if (cancelled) return;

        setFeeContext(context);
        setTreatingDoctors(
          context.doctors.map((doctor) => ({
            doctor_id: doctor.doctor_id,
            doctor_name: doctor.doctor_name || '',
            specialty: doctor.specialty || null,
            is_owner: Boolean(doctor.is_owner),
            default_fee_percentage: Number(doctor.default_fee_percentage) || 0,
          })),
        );

        const initialResult = computeTreatmentFeeSplits({
          totalFinal: context.totalFinal,
          totalOriginal: context.totalOriginal,
          paymentHnl: 0,
          saldoPendienteHnl: context.saldoPendienteHnl,
          procedures: context.procedures,
          doctors: context.doctors,
          catalogRules: context.catalogRules,
          existingSplits: context.existingSplits,
        });

        setFeeSplits(
          initialResult.splits.map((split): FeeSplitRow => ({
            doctor_id: split.doctor_id,
            doctor_name: split.doctor_name,
            split_mode: split.split_mode,
            percentage: split.percentage,
            specialist_amount_hnl: split.specialist_amount_hnl,
            clinic_amount_hnl: split.clinic_amount_hnl,
            payout_status: split.payout_status,
            payout_method: split.payout_method,
            notes: '',
          })),
        );
        setShowFeeSplitExpanded(initialResult.splits.length > 0);
      } catch (err) {
        if (cancelled) return;
        console.error('Error loading fee split context:', err);
        setTreatingDoctors([]);
        setFeeSplits([]);
      } finally {
        if (!cancelled) setLoadingDoctors(false);
      }
    };

    loadFeeSplitContext();
    return () => {
      cancelled = true;
    };
  }, [treatment?.id]);

  const paymentAmount = parseFloat(newPayment.monto_pago || '0');
  const paymentHnl =
    paymentAmount > 0 && newPayment.moneda
      ? PaymentService.paymentToHNL(paymentAmount, newPayment.moneda)
      : 0;

  const saldoPendienteHnl = paymentSummary
    ? Number(paymentSummary.saldo_pendiente) || 0
    : feeContext?.saldoPendienteHnl ?? null;

  const existingSplits = useMemo(() => {
    if (paymentSummary) {
      return paymentSummary.pagos.flatMap((payment) =>
        (payment.fee_splits || []).map((split) => ({
          doctor_id: split.doctor_id,
          specialist_amount_hnl: Number(split.specialist_amount_hnl) || 0,
        })),
      );
    }
    return feeContext?.existingSplits ?? [];
  }, [feeContext, paymentSummary]);

  const feeSplitResult = useMemo(() => {
    if (!feeContext) return null;

    const overrides: Record<string, FeeSplitOverride> = {};
    for (const row of feeSplits) {
      if (!flexibleDoctorIds[row.doctor_id]) continue;
      overrides[row.doctor_id] = row.split_mode === 'percentage'
        ? { split_mode: 'percentage', percentage: row.percentage }
        : { split_mode: 'fixed_amount', specialist_amount_hnl: row.specialist_amount_hnl };
    }

    return computeTreatmentFeeSplits({
      totalFinal: feeContext.totalFinal,
      totalOriginal: feeContext.totalOriginal,
      paymentHnl,
      saldoPendienteHnl,
      procedures: feeContext.procedures,
      doctors: feeContext.doctors,
      catalogRules: feeContext.catalogRules,
      existingSplits,
      overrides,
    });
  }, [existingSplits, feeContext, feeSplits, flexibleDoctorIds, paymentHnl, saldoPendienteHnl]);

  const applicablePaymentBase = feeSplitResult?.applicablePaymentHnl
    ?? (paymentHnl > 0 ? Math.min(paymentHnl, Math.max(0, saldoPendienteHnl ?? paymentHnl)) : 0);

  const effectiveFeeSplits = useMemo<FeeSplitRow[]>(() => {
    if (!feeSplitResult) return feeSplits;

    return feeSplitResult.splits.map((split) => {
      const existing = feeSplits.find((row) => row.doctor_id === split.doctor_id);
      return {
        doctor_id: split.doctor_id,
        doctor_name: split.doctor_name,
        split_mode: split.split_mode,
        percentage: split.percentage,
        specialist_amount_hnl: split.specialist_amount_hnl,
        clinic_amount_hnl: split.clinic_amount_hnl,
        payout_status: existing?.payout_status ?? split.payout_status,
        payout_method: existing?.payout_method ?? split.payout_method,
        notes: existing?.notes ?? '',
      };
    });
  }, [feeSplitResult, feeSplits]);

  const handleSetSplitFlexible = (doctorId: string, flexible: boolean) => {
    if (flexible) {
      const current = effectiveFeeSplits.find((row) => row.doctor_id === doctorId);
      if (current) {
        setFeeSplits((prev) =>
          prev.map((row) =>
            row.doctor_id === doctorId
              ? {
                  ...row,
                  split_mode: current.split_mode,
                  percentage: current.percentage,
                  specialist_amount_hnl: current.specialist_amount_hnl,
                  clinic_amount_hnl: current.clinic_amount_hnl,
                }
              : row,
          ),
        );
      }
    }
    setFlexibleDoctorIds((prev) => {
      if (!flexible) {
        if (!prev[doctorId]) return prev;
        const next = { ...prev };
        delete next[doctorId];
        return next;
      }
      if (prev[doctorId]) return prev;
      return { ...prev, [doctorId]: true };
    });
  };

  const feeSplitTotals = useMemo(() => {
    const totalSpecialist = effectiveFeeSplits.reduce((sum, s) => sum + s.specialist_amount_hnl, 0);
    const totalClinic = effectiveFeeSplits.reduce((sum, s) => sum + s.clinic_amount_hnl, 0);
    return { totalSpecialist, totalClinic, total: totalSpecialist + totalClinic };
  }, [effectiveFeeSplits]);

  const feeSplitValidation = useMemo(() => {
    if (effectiveFeeSplits.length === 0) return { valid: true as const };
    if (feeSplitResult && !feeSplitResult.validation.valid) {
      return {
        valid: false as const,
        error: feeSplitResult.validation.error || 'La división de honorarios no es válida',
      };
    }
    const total = feeSplitTotals.total;
    if (feeSplitResult && feeSplitResult.applicablePaymentHnl > 0 && Math.abs(total - feeSplitResult.applicablePaymentHnl) > 0.05) {
      return {
        valid: false as const,
        error: `Total división (L ${total.toFixed(2)}) no coincide con monto aplicable (L ${feeSplitResult.applicablePaymentHnl.toFixed(2)})`,
      };
    }
    for (const split of effectiveFeeSplits) {
      if (split.specialist_amount_hnl < 0 || split.clinic_amount_hnl < 0) {
        return { valid: false as const, error: 'Los montos no pueden ser negativos' };
      }
      if (split.percentage < 0 || split.percentage > 100) {
        return { valid: false as const, error: 'El porcentaje debe estar entre 0 y 100' };
      }
    }
    return { valid: true as const };
  }, [effectiveFeeSplits, feeSplitResult, feeSplitTotals.total]);

  if (!treatment) return null;

  const treatmentCurrency = treatment.moneda || 'HNL';

  const totalLabel = (() => {
    if (treatment.total_final) {
      return formatCurrency(treatment.total_final, treatmentCurrency);
    }
    if (treatment.tratamientos_realizados && treatment.tratamientos_realizados.length > 0) {
      const calculatedTotal = treatment.tratamientos_realizados.reduce(
        (sum, item) => sum + (item.precio_final || 0) * (item.cantidad || 0),
        0,
      );
      if (calculatedTotal > 0) {
        return formatCurrency(calculatedTotal, treatmentCurrency);
      }
    }
    if (paymentSummary?.total_tratamiento) {
      return formatCurrency(paymentSummary.total_tratamiento, paymentSummary.moneda_principal || 'HNL');
    }
    return 'No definido';
  })();

  const creditAvailable = paymentSummary?.credito_disponible
    ? treatmentCurrency === 'USD'
      ? paymentSummary.credito_disponible.disponible_usd
      : paymentSummary.credito_disponible.disponible_hnl
    : 0;

  const creditMax = Math.min(creditAvailable, paymentSummary?.saldo_pendiente || 0);
  const canAddPayment = Boolean(paymentSummary && paymentSummary.saldo_pendiente > 0);
  const showCurrencyWarning = Boolean(
    newPayment.moneda && treatment.moneda && newPayment.moneda !== treatment.moneda,
  );

  let content: React.ReactNode = null;

  if (!open) {
    content = null;
  } else {
    const summarySection = paymentSummary ? (
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-slate-300">Monto Pagado</span>
          <span className="font-semibold text-emerald-400">
            {formatCurrency(paymentSummary.monto_pagado, paymentSummary.moneda_principal)}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-slate-300">Saldo Pendiente</span>
          <span
            className={cn(
              'font-semibold',
              paymentSummary.saldo_pendiente > 0 ? 'text-rose-400' : 'text-emerald-400',
            )}
          >
            {formatCurrency(paymentSummary.saldo_pendiente, paymentSummary.moneda_principal)}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-slate-300">Estado del Pago</span>
          <span
            className={cn(
              'rounded-full px-2 py-0.5 text-xs font-medium',
              PaymentService.getPaymentStatusBadge(paymentSummary.estado_pago),
            )}
          >
            {PaymentService.getPaymentStatusText(paymentSummary.estado_pago)}
          </span>
        </div>
      </div>
    ) : null;

    const creditSection =
      paymentSummary?.credito_disponible && treatment.paciente_id && creditAvailable > 0 ? (
        <div className="mt-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h4 className="flex items-center gap-2 font-medium text-emerald-300">
              <Coins className="h-4 w-4" aria-hidden="true" />
              Saldo Positivo Disponible
            </h4>
            <span className="text-lg font-bold text-emerald-300">
              {formatCurrency(creditAvailable, treatmentCurrency)}
            </span>
          </div>
          <p className="mb-3 text-sm text-emerald-200/80">
            Este paciente tiene crédito disponible de sobre-pagos anteriores. Puede aplicarlo a este
            tratamiento.
          </p>
          {!applyCredit ? (
            <button
              type="button"
              onClick={onStartApplyCredit}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-600"
              disabled={(paymentSummary.saldo_pendiente || 0) <= 0}
            >
              <Coins className="h-4 w-4" aria-hidden="true" />
              Aplicar Saldo Positivo
            </button>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-3">
                <label className="text-sm font-medium text-emerald-200">Monto a aplicar:</label>
                <input
                  type="number"
                  value={creditAmount}
                  onChange={(event) => onCreditAmountChange(event.target.value)}
                  className="w-32 px-3 py-1.5 text-sm"
                  min="0"
                  max={creditMax}
                  step="0.01"
                />
                <span className="text-sm text-emerald-300">
                  / {formatCurrency(creditAvailable, treatmentCurrency)}
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (applyingCredit || !creditAmount || parseFloat(creditAmount) <= 0 || !feeSplitValidation.valid) return;
                    const amount = parseFloat(creditAmount);
                    onApplyCredit(
                      effectiveFeeSplits,
                      feeSplitResult?.applicablePaymentHnl ?? amount,
                    );
                  }}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-600 disabled:cursor-not-allowed disabled:opacity-50"
                  disabled={applyingCredit || !creditAmount || parseFloat(creditAmount) <= 0 || !feeSplitValidation.valid}
                >
                  {applyingCredit ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Check className="h-4 w-4" aria-hidden="true" />
                  )}
                  {applyingCredit ? 'Aplicando...' : 'Confirmar'}
                </button>
                <button
                  type="button"
                  onClick={onCancelCredit}
                  className="inline-flex items-center rounded-xl border border-slate-600 px-4 py-2.5 text-sm font-medium text-slate-300 transition-colors hover:bg-slate-800"
                >
                  Cancelar
                </button>
              </div>
              {!feeSplitValidation.valid ? (
                <p role="alert" className="text-xs text-rose-300">{feeSplitValidation.error}</p>
              ) : null}
            </div>
          )}
        </div>
      ) : null;

    const feeSplitProps: FeeSplitSectionProps = {
      treatingDoctors,
      feeSplits: effectiveFeeSplits,
      setFeeSplits,
      showFeeSplitExpanded,
      setShowFeeSplitExpanded,
      loadingDoctors,
      paymentHnl: applicablePaymentBase,
      feeSplitValidation,
      feeSplitTotals,
      procedureBreakdown: feeSplitResult?.breakdown ?? [],
      flexibleDoctorIds,
      onSetSplitFlexible: handleSetSplitFlexible,
    };

    const showDraftFeeSplit = !paymentSummary || (paymentSummary.saldo_pendiente || 0) > 0;
    const addPaymentSection = showDraftFeeSplit ? (
      <div className="mt-4 rounded-xl border border-slate-700 bg-slate-900/50 p-4">
        <h4 className="mb-3 flex items-center gap-2 font-medium text-white">
          <CreditCard className="h-4 w-4 text-emerald-400" aria-hidden="true" />
          Agregar Nuevo Pago
        </h4>

        {!paymentSummary ? (
          <p className="mb-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2 text-sm text-amber-200">
            Cargando información de pago...
          </p>
        ) : null}

        {paymentSummary && (paymentSummary.saldo_pendiente || 0) <= 0 && (treatment.total_final || 0) > 0 ? (
          <p className="mb-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-2 text-sm text-emerald-200">
            Este tratamiento ya está completamente pagado.
          </p>
        ) : null}

        {canAddPayment && paymentSummary ? (
          <div className="mb-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-2 text-sm font-normal text-emerald-300">
            Saldo pendiente: {formatCurrency(paymentSummary.saldo_pendiente, paymentSummary.moneda_principal)}
          </div>
        ) : null}

        {showCurrencyWarning ? (
          <div className="mb-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3">
            <p className="text-sm font-medium text-amber-200">
              Conversión automática: {newPayment.moneda} → {treatment.moneda}
            </p>
            {conversionInfo ? (
              <div className="mt-2 space-y-1">
                <p className="text-xs text-amber-200/80">
                  {formatCurrency(parseFloat(newPayment.monto_pago || '0'), newPayment.moneda)} →{' '}
                  {formatCurrency(conversionInfo.convertedAmount, treatment.moneda || 'HNL')}
                  <span className="ml-1 text-amber-300/70">({conversionInfo.exchangeRate.toFixed(4)})</span>
                </p>
                <p className="text-xs text-amber-200/70">
                  El pago será convertido automáticamente a la moneda del tratamiento
                </p>
              </div>
            ) : null}
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
          <div>
            <label htmlFor="payment-monto" className="mb-1 block text-xs font-medium text-slate-400">Monto</label>
            <CurrencyAmountInput
              id="payment-monto"
              value={parseAmountInput(newPayment.monto_pago)}
              onValueChange={(value) => onPaymentAmountChange(value === null ? '' : String(value))}
              min={0}
              className={FIELD_CLASS}
              placeholder="0.00"
              showZeroWhenEmpty
              disabled={!canAddPayment}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-400">Moneda</label>
            <select
              value={newPayment.moneda || 'HNL'}
              onChange={(event) => onPaymentCurrencyChange((event.target.value || 'HNL') as Currency)}
              className={FIELD_CLASS}
              disabled={!canAddPayment}
            >
              <option value="HNL">HNL</option>
              <option value="USD">USD</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-400">Método de Pago</label>
            <select
              value={newPayment.metodo_pago}
              onChange={(event) => onPaymentMethodChange(event.target.value)}
              className={FIELD_CLASS}
              disabled={!canAddPayment}
            >
              {PaymentService.getPaymentMethods().map((method) => (
                <option key={method} value={method}>
                  {PaymentService.formatPaymentMethod(method)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-400">Notas (Opcional)</label>
            <input
              type="text"
              value={newPayment.notas_pago}
              onChange={(event) => onPaymentNotesChange(event.target.value)}
              className={FIELD_CLASS}
              placeholder="Notas del pago"
              disabled={!canAddPayment}
            />
          </div>
        </div>

        <button
          type="button"
          onClick={() => onAddPayment(effectiveFeeSplits, feeSplitResult?.applicablePaymentHnl)}
          className="mt-3 inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-600"
          disabled={!canAddPayment || !feeSplitValidation.valid}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Agregar Pago
        </button>

        {!feeSplitValidation.valid && effectiveFeeSplits.length > 0 ? (
          <p className="mt-2 text-xs text-rose-300">⚠ {feeSplitValidation.error}</p>
        ) : null}
      </div>
    ) : null;

    const paymentHistorySection =
      paymentSummary && paymentSummary.pagos.length > 0 ? (
        <div className="mt-4 rounded-xl border border-slate-200/80 dark:border-white/10 bg-white/50 dark:bg-slate-900/40 p-3.5">
          <h4 className="mb-3 font-medium text-white">Historial de Pagos</h4>
          <div className="max-h-56 divide-y divide-white/10 overflow-y-auto custom-scrollbar">
            {paymentSummary.pagos.map((payment) => (
              <div
                key={payment.id}
                className="py-2 first:pt-0 last:pb-0"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-white">
                        {formatCurrency(payment.monto_pago, payment.moneda)}
                      </span>
                      <span className="rounded-full bg-slate-800 px-2 py-0.5 text-xs text-slate-300">
                        {payment.moneda}
                      </span>
                      <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-xs text-emerald-300">
                        {PaymentService.formatPaymentMethod(payment.metodo_pago)}
                      </span>
                    </div>
                    <div className="mt-1 text-sm text-slate-400">
                      {SimpleTimezoneFix.formatDateForConsultationAge(payment.fecha_pago)}
                      {payment.notas_pago ? ` - ${payment.notas_pago}` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeletePayment(payment.id)}
                    aria-label="Eliminar pago"
                    className="shrink-0 rounded-lg p-2 text-rose-400 transition-colors hover:bg-rose-500/10 hover:text-rose-300"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                {payment.fee_splits && payment.fee_splits.length > 0
                  ? payment.fee_splits.map((split) => (
                      <FeeSplitPayoutRow
                        key={split.id}
                        split={split}
                        onSave={onUpdateFeeSplitPayout}
                      />
                    ))
                  : null}
              </div>
            ))}
          </div>
        </div>
      ) : null;

    content = (
      <div className="relative z-50">
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} />
        <div className="fixed inset-0 flex items-center justify-center p-4">
          <div className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-slate-700 bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-700 p-4">
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-300">
                  <Wallet className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <span className="block text-lg font-bold text-white">Gestión de Pagos</span>
                  <span className="block text-xs text-slate-400">
                    Registra pagos, aplica Saldo Positivo y revisa el historial
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl bg-slate-800 p-2 text-slate-300 transition-colors hover:bg-slate-700 hover:text-white"
                aria-label="Cerrar"
              >
                <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div className="max-h-[calc(90vh-80px)] space-y-4 overflow-y-auto p-4">
              <div className="rounded-xl border border-slate-700 bg-slate-900/50 p-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <p className="text-sm text-slate-400">Paciente</p>
                    <p className="font-medium text-white">{treatment.paciente?.nombre_completo}</p>
                  </div>
                  <div>
                    <p className="text-sm text-slate-400">Total del Tratamiento</p>
                    <p className="font-medium text-white">{totalLabel}</p>
                  </div>
                </div>

                {loadingPayments ? (
                  <div className="flex flex-col items-center justify-center py-6">
                    <Loader2 className="h-6 w-6 animate-spin text-emerald-400" aria-hidden="true" />
                    <p className="mt-2 text-sm text-slate-400">Cargando información de pagos...</p>
                  </div>
                ) : (
                  summarySection
                )}
              </div>

              {creditSection}

              {showDraftFeeSplit ? <FeeSplitSection {...feeSplitProps} /> : null}

              {addPaymentSection}

              {paymentHistorySection}
            </div>
            </div>
          </div>
        </div>
      );
    }

  return <>{content}</>;
}
