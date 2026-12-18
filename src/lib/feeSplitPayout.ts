import { resolveTreatmentDefaultSplit, type TreatmentDefaultSplit } from './feeSplitDefaults.ts';

export type PayoutStatus = 'pendiente' | 'pagado';
export type PayoutMethod = 'efectivo' | 'transferencia' | 'pendiente';
export type SettlementPayoutMethod = Exclude<PayoutMethod, 'pendiente'>;

export const FEE_SPLIT_MANAGER_ROLES = ['admin', 'master_admin', 'doctor'] as const;

export interface FeeSplitPayoutUpdate {
  payout_status: PayoutStatus;
  payout_method: PayoutMethod;
  notes?: string | null;
}

export interface FeeSplitPayoutSavePayload {
  payout_status: PayoutStatus;
  payout_method: PayoutMethod;
  notes: string;
}

export type FeeSplitPayoutUpdateResult =
  | { ok: true; data: FeeSplitPayoutUpdate }
  | { ok: false; error: string };

export function isFeeSplitManagerRole(role: unknown): boolean {
  return typeof role === 'string' && (FEE_SPLIT_MANAGER_ROLES as readonly string[]).includes(role.toLowerCase());
}

export function isPayoutStatus(value: unknown): value is PayoutStatus {
  return value === 'pendiente' || value === 'pagado';
}

export function isSettlementPayoutMethod(value: unknown): value is SettlementPayoutMethod {
  return value === 'efectivo' || value === 'transferencia';
}

export function isPayoutMethod(value: unknown): value is PayoutMethod {
  return value === 'efectivo' || value === 'transferencia' || value === 'pendiente';
}

export function resolvePayoutMethodForDisplay(status: PayoutStatus, method: unknown): PayoutMethod {
  if (status === 'pendiente') return 'pendiente';
  return isSettlementPayoutMethod(method) ? method : 'efectivo';
}

export function parseFeeSplitPayoutUpdate(input: unknown): FeeSplitPayoutUpdateResult {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, error: 'Invalid request body' };
  }

  const body = input as Record<string, unknown>;
  if (!isPayoutStatus(body.payout_status)) {
    return { ok: false, error: 'Payout status must be "pendiente" or "pagado"' };
  }

  let payoutMethod: PayoutMethod;
  if (body.payout_status === 'pendiente') {
    payoutMethod = 'pendiente';
  } else {
    if (!isSettlementPayoutMethod(body.payout_method)) {
      return {
        ok: false,
        error: 'Payout method must be "efectivo" or "transferencia" when payout status is "pagado"',
      };
    }
    payoutMethod = body.payout_method;
  }

  let notes: string | null | undefined;
  if (body.notes !== undefined) {
    if (body.notes !== null && typeof body.notes !== 'string') {
      return { ok: false, error: 'Notes must be a string' };
    }
    const trimmed = typeof body.notes === 'string' ? body.notes.trim() : '';
    notes = trimmed ? trimmed : null;
  }

  return {
    ok: true,
    data: {
      payout_status: body.payout_status,
      payout_method: payoutMethod,
      notes,
    },
  };
}

export interface FeeSplitComputationRow {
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

/**
 * Compute per-doctor fee-split amounts for a given payment amount.
 *
 * When a treatment-level default split rule exists and the doctor is not
 * flagged flexible, the rule wins (amounts re-derived from the rule).
 * Otherwise each row's own split_mode is re-normalized against the amount.
 * Fixed amounts are capped at the payment so the split never exceeds it.
 *
 * Used for both cash payments and 'saldo_positivo' credit applications:
 * credit applications still record doctor_fee_splits (the specialist's
 * honorarios owed/paid on the treatment) even though the payment itself
 * is excluded from cash inflow by isCashLedgerEntry().
 */
export function computeFeeSplitsForPayment(
  amount: number,
  rows: readonly FeeSplitComputationRow[],
  defaultSplit: TreatmentDefaultSplit | null,
  flexibleDoctorIds: Record<string, boolean> = {},
): FeeSplitComputationRow[] {
  const base = amount;

  return rows.map((row) => {
    if (!flexibleDoctorIds[row.doctor_id] && defaultSplit) {
      const resolved = resolveTreatmentDefaultSplit(defaultSplit.mode, defaultSplit.value, base);
      return {
        ...row,
        split_mode: defaultSplit.mode,
        percentage: resolved.percentage,
        specialist_amount_hnl: resolved.specialistAmount,
        clinic_amount_hnl: resolved.clinicAmount,
      };
    }

    if (!(base > 0)) return row;

    if (row.split_mode === 'percentage') {
      const percentage = Math.min(100, Math.max(0, Number(row.percentage) || 0));
      const specialistAmount = Math.round(((base * percentage) / 100) * 100) / 100;
      return {
        ...row,
        percentage,
        specialist_amount_hnl: specialistAmount,
        clinic_amount_hnl: Math.max(0, Math.round((base - specialistAmount) * 100) / 100),
      };
    }

    const rawSpecialistAmount = Number(row.specialist_amount_hnl);
    const requestedAmount = Number.isFinite(rawSpecialistAmount) ? Math.max(0, rawSpecialistAmount) : 0;
    const specialistAmount = Math.min(base, requestedAmount);
    return {
      ...row,
      percentage: Math.round((specialistAmount / base) * 10000) / 100,
      specialist_amount_hnl: specialistAmount,
      clinic_amount_hnl: Math.max(0, Math.round((base - specialistAmount) * 100) / 100),
    };
  });
}
