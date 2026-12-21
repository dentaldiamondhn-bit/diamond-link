// ---------------------------------------------------------------------------
// Pure classification helpers for /reports cash vs non-cash reference rows.
// No React, no Supabase, no runtime imports — unit-testable under `node --test`.
// ---------------------------------------------------------------------------

export interface NonCashReferenceFlags {
  esSaldoPositivo?: boolean | null;
  esTarjetaDeRegalo?: boolean | null;
}

/**
 * A financial transaction is a non-cash reference when it settles a treatment
 * with stored value that was already counted as clinic cash when received:
 * patient-credit (saldo_positivo) applications and gift-certificate
 * settlements. Neither may be aggregated as cash income.
 */
export function isNonCashReferenceTransaction(
  transaction: NonCashReferenceFlags | null | undefined,
): boolean {
  if (!transaction) return false;
  return Boolean(transaction.esSaldoPositivo) || Boolean(transaction.esTarjetaDeRegalo);
}

export function isCashFinancialTransaction(
  transaction: NonCashReferenceFlags | null | undefined,
): boolean {
  return !isNonCashReferenceTransaction(transaction);
}
