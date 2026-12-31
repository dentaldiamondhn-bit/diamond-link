import { formatCurrencySimple } from '../../utils/currencyUtils.ts';
import {
  GIFT_CERTIFICATE_DEFAULT_BASE_URL,
  GIFT_CERTIFICATE_EXTENSION_DAYS,
  GIFT_CERTIFICATE_TIME_ZONE,
} from './constants.ts';
import { isGiftCertificateToken } from './token.ts';
import type {
  GiftCertificateRecord,
  GiftCertificateStatus,
  GiftRedemptionAmounts,
  PublicGiftCertificate,
} from './types.ts';

const SPANISH_MONTHS = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

const SPANISH_MONTHS_SHORT = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
];

const clinicDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: GIFT_CERTIFICATE_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

function normalizeMoney(value: number): number {
  if (!Number.isFinite(value) || value < 0) {
    return 0;
  }

  return Math.round(value * 100) / 100;
}

function normalizeBaseUrl(baseUrl: string): string {
  let url: URL;

  try {
    url = new URL(baseUrl);
  } catch {
    throw new Error('Invalid gift certificate base URL');
  }

  const isLocalhost = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  const isAllowedProtocol = url.protocol === 'https:' || (url.protocol === 'http:' && isLocalhost);
  const hasPath = url.pathname !== '' && url.pathname !== '/';

  if (!isAllowedProtocol || hasPath || url.search || url.hash || url.username || url.password) {
    throw new Error('Invalid gift certificate base URL');
  }

  return url.origin;
}

export function effectiveGiftCertificateStatus(
  record: Pick<GiftCertificateRecord, 'status' | 'expires_at'>,
  now: Date = new Date(),
): GiftCertificateStatus {
  if (record.status !== 'active') {
    return record.status;
  }

  return Date.parse(record.expires_at) <= now.getTime() ? 'expired' : 'active';
}

/**
 * A card may receive exactly one courtesy extension: its effective status
 * must be active (or already expired) and it must not have been extended
 * before. Redeemed and cancelled cards are never extendable.
 */
export function canExtendGiftCertificate(
  record: Pick<GiftCertificateRecord, 'status' | 'expires_at' | 'extended_at'>,
  now: Date = new Date(),
): boolean {
  const effective = effectiveGiftCertificateStatus(record, now);
  if (effective !== 'active' && effective !== 'expired') return false;
  return record.extended_at === null || record.extended_at === undefined;
}

/**
 * Active or effectively expired cards can be cancelled; redeemed and already
 * cancelled cards cannot.
 */
export function canCancelGiftCertificate(
  record: Pick<GiftCertificateRecord, 'status' | 'expires_at'>,
  now: Date = new Date(),
): boolean {
  const effective = effectiveGiftCertificateStatus(record, now);
  return effective === 'active' || effective === 'expired';
}

/**
 * Extension expiry is `max(expires_at, now) + 30 days`, returned as ISO. An
 * invalid expiry is treated as already elapsed, so the extension is measured
 * from `now`.
 */
export function calculateGiftCertificateExtensionExpiry(
  expiresAt: string | Date,
  now: Date = new Date(),
): string {
  const nowTime = now instanceof Date ? now.getTime() : new Date(now).getTime();
  const expiresTime = expiresAt instanceof Date ? expiresAt.getTime() : Date.parse(expiresAt);
  const baseTime =
    Number.isFinite(expiresTime) && Number.isFinite(nowTime)
      ? Math.max(expiresTime, nowTime)
      : Number.isFinite(nowTime)
        ? nowTime
        : expiresTime;
  return new Date(baseTime + GIFT_CERTIFICATE_EXTENSION_DAYS * 86_400_000).toISOString();
}

export function calculateGiftRedemption(
  certificateAmountHnl: number,
  treatmentTotalHnl: number,
): GiftRedemptionAmounts {
  const certificateAmount = normalizeMoney(certificateAmountHnl);
  const treatmentTotal = normalizeMoney(treatmentTotalHnl);

  return {
    appliedAmountHnl: normalizeMoney(Math.min(certificateAmount, treatmentTotal)),
    excessCreditHnl: normalizeMoney(Math.max(0, certificateAmount - treatmentTotal)),
    remainingBalanceHnl: normalizeMoney(Math.max(0, treatmentTotal - certificateAmount)),
  };
}

export function clinicDateKeyFromInstant(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value);

  if (Number.isNaN(date.getTime())) {
    throw new Error('Invalid gift certificate date');
  }

  const parts = clinicDateFormatter.formatToParts(date);
  const year = parts.find((part) => part.type === 'year')?.value;
  const month = parts.find((part) => part.type === 'month')?.value;
  const day = parts.find((part) => part.type === 'day')?.value;

  if (!year || !month || !day) {
    throw new Error('Unable to format gift certificate date');
  }

  return `${year}-${month}-${day}`;
}

export function formatGiftCertificateDate(value: string | Date): string {
  const [year, month, day] = clinicDateKeyFromInstant(value).split('-');
  const monthName = SPANISH_MONTHS[Number(month) - 1];

  if (!monthName) {
    throw new Error('Invalid gift certificate month');
  }

  return `${Number(day)} de ${monthName} de ${year}`;
}

/**
 * Compact clinic-local date for dense surfaces (tables): `20 dic 2026`.
 * Full localized dates stay in preview and verification views.
 */
export function formatGiftCertificateDateShort(value: string | Date): string {
  const [year, month, day] = clinicDateKeyFromInstant(value).split('-');
  const monthName = SPANISH_MONTHS_SHORT[Number(month) - 1];

  if (!monthName) {
    throw new Error('Invalid gift certificate month');
  }

  return `${Number(day)} ${monthName} ${year}`;
}

export function formatGiftAmount(amountHnl: number): string {
  return formatCurrencySimple(amountHnl, 'HNL').replace(/^L\./, 'L');
}

export function buildGiftCertificateVerificationUrl(
  token: string,
  baseUrl: string = GIFT_CERTIFICATE_DEFAULT_BASE_URL,
): string {
  if (!isGiftCertificateToken(token)) {
    throw new Error('Invalid gift certificate token');
  }

  return `${normalizeBaseUrl(baseUrl)}/verificar/gift/${token}`;
}

export function formatGiftCertificateFolio(year: number, sequence: number): string {
  if (!Number.isInteger(year) || year < 1 || year > 9999) {
    throw new Error('Invalid gift certificate year');
  }

  if (!Number.isInteger(sequence) || sequence < 1 || sequence > 9999) {
    throw new Error('Invalid gift certificate sequence');
  }

  return `CDD-GIFT-${year}-${String(sequence).padStart(4, '0')}`;
}

export function toPublicGiftCertificate(
  record: GiftCertificateRecord,
  now: Date = new Date(),
): PublicGiftCertificate {
  return {
    folio: record.folio,
    status: effectiveGiftCertificateStatus(record, now),
    beneficiaryName: record.beneficiary_name,
    coverageType: record.coverage_type,
    treatmentName: record.treatment_name,
    coverageAmountHnl: record.coverage_amount_hnl,
    issuedAt: record.issued_at,
    expiresAt: record.expires_at,
    redeemedAt: record.redeemed_at,
    redeemedPatientName: record.redemption_patient_name,
    redeemedTreatmentName: record.redemption_treatment_name,
    issuedByUserId: record.issued_by,
    clinicLocationId: record.clinic_location_id,
  };
}
