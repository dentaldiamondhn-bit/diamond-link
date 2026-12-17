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
