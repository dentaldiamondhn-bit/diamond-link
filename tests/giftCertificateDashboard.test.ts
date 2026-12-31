import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { GiftCertificateRecord } from '../src/lib/giftCertificates/types.ts';
import {
  filterGiftCertificates,
  summarizeGiftCertificates,
} from '../src/lib/giftCertificates/dashboard.ts';

const now = new Date('2026-12-20T18:00:00.000Z');
const base: GiftCertificateRecord = {
  id: '00000000-0000-4000-8000-000000000000',
  token: 'a'.repeat(43),
  folio: 'CDD-GIFT-2026-0001',
  status: 'active',
  coverage_type: 'fixed_amount',
  treatment_id: null,
  treatment_name: null,
  coverage_amount_hnl: 1000,
  beneficiary_name: 'María López',
  purchaser_name: 'Juan Pérez',
  purchaser_phone: null,
  dedication: null,
  payment_method: 'efectivo',
  issued_at: '2026-12-20T18:00:00.000Z',
  expires_at: '2027-03-20T18:00:00.000Z',
  issued_by: 'user_admin',
  clinic_location_id: null,
  issuance_payment_id: '00000000-0000-4000-8000-000000000001',
  redeemed_at: null,
  redemption_patient_id: null,
  redemption_patient_name: null,
  redemption_treatment_id: null,
  redemption_treatment_name: null,
  redemption_payment_id: null,
  redeemed_by: null,
  extended_at: null,
  extended_by: null,
  cancelled_at: null,
  cancelled_by: null,
  cancellation_reason: null,
  created_at: '2026-12-20T18:00:00.000Z',
  updated_at: '2026-12-20T18:00:00.000Z',
};
const make = (overrides: Partial<GiftCertificateRecord>): GiftCertificateRecord => ({
  ...base,
  ...overrides,
});
const records: GiftCertificateRecord[] = [
  make({ id: '1', folio: 'CDD-GIFT-2026-0001' }),
  make({
    id: '2',
    folio: 'CDD-GIFT-2026-0002',
    coverage_type: 'treatment',
    treatment_id: 12,
    treatment_name: 'Limpieza dental',
    beneficiary_name: 'Ana Torres',
    coverage_amount_hnl: 500,
    expires_at: '2026-12-27T18:00:00.000Z',
  }),
  make({
    id: '3',
    folio: 'CDD-GIFT-2026-0003',
    beneficiary_name: 'Pedro Ruiz',
    expires_at: '2026-12-19T18:00:00.000Z',
  }),
  make({
    id: '4',
    folio: 'CDD-GIFT-2026-0004',
    status: 'redeemed',
    beneficiary_name: 'Rosa Díaz',
    coverage_amount_hnl: 500,
  }),
  make({
    id: '5',
    folio: 'CDD-GIFT-2026-0005',
    status: 'expired',
    beneficiary_name: 'Luis Gómez',
    coverage_amount_hnl: 200,
  }),
  make({
    id: '6',
    folio: 'CDD-GIFT-2026-0006',
    status: 'cancelled',
    beneficiary_name: 'Eva Mora',
    coverage_amount_hnl: 300,
  }),
];

describe('gift certificate dashboard helpers', () => {
  test('summarizes effective statuses, active/ redeemed values, and 7-day expiring count', () => {
    assert.deepEqual(summarizeGiftCertificates(records, now), {
      totalCount: 6,
      activeCount: 2,
      activeAmountHnl: 1500,
      redeemedCount: 1,
      redeemedAmountHnl: 500,
      expiredCount: 2,
      cancelledCount: 1,
      expiringSoonCount: 1,
    });
  });

  test('filters by accent-insensitive query, effective status, and coverage', () => {
    assert.deepEqual(
      filterGiftCertificates(records, { query: 'MARIA' }, now).map((r) => r.id),
      ['1'],
    );
    assert.deepEqual(
      filterGiftCertificates(records, { status: 'active', coverage: 'treatment' }, now).map((r) => r.id),
      ['2'],
    );
    assert.deepEqual(
      filterGiftCertificates(records, { status: 'expired' }, now).map((r) => r.id),
      ['3', '5'],
    );
    assert.deepEqual(
      filterGiftCertificates(records, { status: 'active', query: 'ana' }, now).map((r) => r.id),
      ['2'],
    );
    assert.deepEqual(
      filterGiftCertificates(records, { query: '0006' }, now).map((r) => r.id),
      ['6'],
    );
  });
});
