import { effectiveGiftCertificateStatus } from './domain.ts';
import type {
  GiftCertificateCoverageType,
  GiftCertificateRecord,
  GiftCertificateStatus,
} from './types.ts';

export type GiftCertificateStatusFilter = 'all' | GiftCertificateStatus;
export type GiftCertificateCoverageFilter = 'all' | GiftCertificateCoverageType;

export interface GiftCertificateFilters {
  query?: string;
  status?: GiftCertificateStatusFilter;
  coverage?: GiftCertificateCoverageFilter;
}

export interface GiftCertificateSummary {
  totalCount: number;
  activeCount: number;
  activeAmountHnl: number;
  redeemedCount: number;
  redeemedAmountHnl: number;
  expiredCount: number;
  cancelledCount: number;
  expiringSoonCount: number;
}

const SEVEN_DAYS_MS = 7 * 86_400_000;

const roundCents = (value: number): number => Math.round(value * 100) / 100;

function normalizeForSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
}

export function summarizeGiftCertificates(
  records: GiftCertificateRecord[],
  now: Date = new Date(),
): GiftCertificateSummary {
  const soonLimit = now.getTime() + SEVEN_DAYS_MS;
  const summary: GiftCertificateSummary = {
    totalCount: records.length,
    activeCount: 0,
    activeAmountHnl: 0,
    redeemedCount: 0,
    redeemedAmountHnl: 0,
    expiredCount: 0,
    cancelledCount: 0,
    expiringSoonCount: 0,
  };

  for (const record of records) {
    const status = effectiveGiftCertificateStatus(record, now);
    switch (status) {
      case 'active': {
        summary.activeCount += 1;
        summary.activeAmountHnl += Number(record.coverage_amount_hnl) || 0;
        const expiresAt = Date.parse(record.expires_at);
        if (Number.isFinite(expiresAt) && expiresAt > now.getTime() && expiresAt <= soonLimit) {
          summary.expiringSoonCount += 1;
        }
        break;
      }
      case 'redeemed':
        summary.redeemedCount += 1;
        summary.redeemedAmountHnl += Number(record.coverage_amount_hnl) || 0;
        break;
      case 'expired':
        summary.expiredCount += 1;
        break;
      case 'cancelled':
        summary.cancelledCount += 1;
        break;
    }
  }

  summary.activeAmountHnl = roundCents(summary.activeAmountHnl);
  summary.redeemedAmountHnl = roundCents(summary.redeemedAmountHnl);
  return summary;
}

export function filterGiftCertificates(
  records: GiftCertificateRecord[],
  filters: GiftCertificateFilters,
  now: Date = new Date(),
): GiftCertificateRecord[] {
  const query = filters.query ? normalizeForSearch(filters.query.trim()) : '';

  return records.filter((record) => {
    if (filters.status && filters.status !== 'all') {
      if (effectiveGiftCertificateStatus(record, now) !== filters.status) return false;
    }
    if (filters.coverage && filters.coverage !== 'all') {
      if (record.coverage_type !== filters.coverage) return false;
    }
    if (query) {
      const haystack = normalizeForSearch(
        `${record.folio} ${record.beneficiary_name} ${record.purchaser_name}`,
      );
      if (!haystack.includes(query)) return false;
    }
    return true;
  });
}
