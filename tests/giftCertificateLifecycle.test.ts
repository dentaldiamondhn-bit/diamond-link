import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  calculateGiftCertificateExtensionExpiry,
  canCancelGiftCertificate,
  canExtendGiftCertificate,
} from '../src/lib/giftCertificates/domain.ts';

const base = {
  status: 'active' as const,
  expires_at: '2027-03-20T18:00:00.000Z',
  extended_at: null,
} as any;
const now = new Date('2026-12-20T18:00:00.000Z');

describe('gift certificate lifecycle', () => {
  test('allows one extension for active or effectively expired cards only', () => {
    assert.equal(canExtendGiftCertificate(base, now), true);
    assert.equal(canExtendGiftCertificate(base, new Date('2027-03-21T18:00:00.000Z')), true);
    assert.equal(canExtendGiftCertificate({ ...base, status: 'expired' }, now), true);
    assert.equal(canExtendGiftCertificate({ ...base, extended_at: '2027-01-01T00:00:00.000Z' }, now), false);
    assert.equal(canExtendGiftCertificate({ ...base, status: 'redeemed' }, now), false);
    assert.equal(canExtendGiftCertificate({ ...base, status: 'cancelled' }, now), false);
  });

  test('cancels active or expired cards but never redeemed/cancelled cards', () => {
    assert.equal(canCancelGiftCertificate(base, now), true);
    assert.equal(canCancelGiftCertificate(base, new Date('2027-03-21T18:00:00.000Z')), true);
    assert.equal(canCancelGiftCertificate({ ...base, status: 'expired' }, now), true);
    assert.equal(canCancelGiftCertificate({ ...base, status: 'cancelled' }, now), false);
    assert.equal(canCancelGiftCertificate({ ...base, status: 'redeemed' }, now), false);
  });

  test('extension adds 30 days after the later of expiry and now', () => {
    assert.equal(
      calculateGiftCertificateExtensionExpiry('2027-03-20T18:00:00.000Z', now),
      '2027-04-19T18:00:00.000Z',
    );
    assert.equal(
      calculateGiftCertificateExtensionExpiry('2026-12-01T18:00:00.000Z', now),
      '2027-01-19T18:00:00.000Z',
    );
  });

  test('lifecycle migration is service-role-only and atomic', () => {
    const sql = readFileSync(
      'supabase/migrations/20261220010000_gift_certificate_lifecycle.sql',
      'utf8',
    ).toLowerCase().replace(/\s+/g, ' ');
    assert.match(sql, /create or replace function public\.extend_gift_certificate/);
    assert.match(sql, /create or replace function public\.cancel_gift_certificate/);
    assert.match(sql, /for update/);
    assert.match(sql, /greatest\(expires_at, v_now\) \+ interval '30 days'/);
    assert.match(sql, /extended_at is not null/);
    assert.match(sql, /revoke all on function public\.extend_gift_certificate[^;]+from public, anon, authenticated/);
    assert.match(sql, /revoke all on function public\.cancel_gift_certificate[^;]+from public, anon, authenticated/);
    assert.match(sql, /grant execute on function public\.extend_gift_certificate[^;]+to service_role/);
    assert.match(sql, /grant execute on function public\.cancel_gift_certificate[^;]+to service_role/);
  });
});
