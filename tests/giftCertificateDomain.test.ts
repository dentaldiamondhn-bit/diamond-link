import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  GIFT_CERTIFICATE_DEFAULT_BASE_URL,
  GIFT_CERTIFICATE_EXPIRY_DAYS,
  GIFT_CERTIFICATE_EXTENSION_DAYS,
  GIFT_CERTIFICATE_LEGAL_COPY,
  GIFT_CERTIFICATE_PAYMENT_METHODS,
} from '../src/lib/giftCertificates/constants.ts';
import {
  buildGiftCertificateVerificationUrl,
  calculateGiftRedemption,
  clinicDateKeyFromInstant,
  effectiveGiftCertificateStatus,
  formatGiftAmount,
  formatGiftCertificateDate,
  formatGiftCertificateDateShort,
  formatGiftCertificateFolio,
  toPublicGiftCertificate,
} from '../src/lib/giftCertificates/domain.ts';
import {
  cancelGiftCertificateSchema,
  issueGiftCertificateSchema,
  redeemGiftCertificateSchema,
} from '../src/lib/giftCertificates/validation.ts';
import {
  createGiftCertificateToken,
  isGiftCertificateToken,
} from '../src/lib/giftCertificates/token.ts';

const record = {
  id: '9fca9e2a-5412-4c6d-87f2-8e94c0c9f222',
  token: 'a'.repeat(43),
  folio: 'CDD-GIFT-2026-0007',
  status: 'active' as const,
  coverage_type: 'fixed_amount' as const,
  treatment_id: null,
  treatment_name: null,
  coverage_amount_hnl: 2000,
  beneficiary_name: 'María López',
  purchaser_name: 'Juan Pérez',
  purchaser_phone: null,
  dedication: 'Feliz cumpleaños',
  payment_method: 'efectivo' as const,
  issued_at: '2026-12-20T18:00:00.000Z',
  expires_at: '2027-03-20T18:00:00.000Z',
  issued_by: 'user_admin',
  issuance_payment_id: '2bd06111-aa40-4140-aeb7-c369f8411311',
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

describe('gift certificate domain', () => {
  test('pins expiry, extension, accepted methods, dimensions and legal copy', () => {
    assert.equal(GIFT_CERTIFICATE_EXPIRY_DAYS, 90);
    assert.equal(GIFT_CERTIFICATE_EXTENSION_DAYS, 30);
    assert.deepEqual([...GIFT_CERTIFICATE_PAYMENT_METHODS], ['efectivo', 'transferencia', 'tarjeta_pos']);
    assert.equal(GIFT_CERTIFICATE_DEFAULT_BASE_URL, 'https://app.dentaldiamondhn.com');
    assert.equal(
      GIFT_CERTIFICATE_LEGAL_COPY,
      'No reembolsable ni canjeable por efectivo. Requiere cita previa vía WhatsApp al +504 9498-5346. Válido únicamente con código QR activo. Si el tratamiento elegido requiere una evaluación previa, esta se incluirá sin costo.',
    );
  });

  test('treats expiry as inclusive and preserves non-active states', () => {
    const before = new Date('2027-03-20T17:59:59.999Z');
    const atExpiry = new Date('2027-03-20T18:00:00.000Z');
    assert.equal(effectiveGiftCertificateStatus(record, before), 'active');
    assert.equal(effectiveGiftCertificateStatus(record, atExpiry), 'expired');
    assert.equal(effectiveGiftCertificateStatus({ ...record, status: 'redeemed' }, atExpiry), 'redeemed');
    assert.equal(effectiveGiftCertificateStatus({ ...record, status: 'cancelled' }, atExpiry), 'cancelled');
  });

  test('calculates applied value, excess credit and remaining balance to cents', () => {
    assert.deepEqual(calculateGiftRedemption(1000, 1500), {
      appliedAmountHnl: 1000,
      excessCreditHnl: 0,
      remainingBalanceHnl: 500,
    });
    assert.deepEqual(calculateGiftRedemption(2000, 700.5), {
      appliedAmountHnl: 700.5,
      excessCreditHnl: 1299.5,
      remainingBalanceHnl: 0,
    });
    assert.deepEqual(calculateGiftRedemption(100, 0), {
      appliedAmountHnl: 0,
      excessCreditHnl: 100,
      remainingBalanceHnl: 0,
    });
  });

  test('uses Honduras local dates for verification and certificate text', () => {
    assert.equal(clinicDateKeyFromInstant('2027-03-21T03:00:00.000Z'), '2027-03-20');
    assert.equal(clinicDateKeyFromInstant('2027-03-20T06:00:00.000Z'), '2027-03-20');
    assert.equal(formatGiftCertificateDate('2027-03-20T03:30:00.000Z'), '19 de marzo de 2027');
    assert.equal(formatGiftAmount(1234.5), 'L 1,234.50');
  });

  test('formats compact clinic-local dates for dense tables', () => {
    assert.equal(formatGiftCertificateDateShort('2026-12-20T18:00:00.000Z'), '20 dic 2026');
    assert.equal(formatGiftCertificateDateShort('2027-03-21T03:00:00Z'), '20 mar 2027');
    assert.equal(formatGiftCertificateDateShort('2027-01-01T05:00:00Z'), '31 dic 2026');
  });

  test('accepts an optional E.164 purchaser phone and rejects malformed ones', () => {
    const base = {
      coverageType: 'fixed_amount' as const,
      amountHnl: 100,
      beneficiaryName: 'María López',
      purchaserName: 'Juan Pérez',
      paymentMethod: 'efectivo' as const,
    };
    const withPhone = issueGiftCertificateSchema.safeParse({ ...base, purchaserPhone: '+50499999999' });
    assert.equal(withPhone.success, true);
    if (withPhone.success) assert.equal(withPhone.data.purchaserPhone, '+50499999999');

    const empty = issueGiftCertificateSchema.safeParse({ ...base, purchaserPhone: '' });
    assert.equal(empty.success, true);
    if (empty.success) assert.equal(empty.data.purchaserPhone, undefined);

    const absent = issueGiftCertificateSchema.safeParse(base);
    assert.equal(absent.success, true);
    if (absent.success) assert.equal(absent.data.purchaserPhone, undefined);

    assert.equal(issueGiftCertificateSchema.safeParse({ ...base, purchaserPhone: '9999' }).success, false);
    assert.equal(issueGiftCertificateSchema.safeParse({ ...base, purchaserPhone: 'teléfono' }).success, false);

    const treatment = issueGiftCertificateSchema.safeParse({
      coverageType: 'treatment',
      treatmentId: 12,
      beneficiaryName: 'María López',
      purchaserName: 'Juan Pérez',
      paymentMethod: 'efectivo',
      purchaserPhone: '+50412345678',
    });
    assert.equal(treatment.success, true);
  });

  test('validates coverage discriminants, payment methods and bounded text', () => {
    const treatment = issueGiftCertificateSchema.safeParse({
      coverageType: 'treatment',
      treatmentId: 12,
      beneficiaryName: 'María López',
      purchaserName: 'Juan Pérez',
      dedication: 'Con cariño',
      paymentMethod: 'tarjeta_pos',
    });
    assert.equal(treatment.success, true);
    const fixed = issueGiftCertificateSchema.safeParse({
      coverageType: 'fixed_amount',
      amountHnl: 2500.5,
      beneficiaryName: 'María López',
      purchaserName: 'Juan Pérez',
      paymentMethod: 'transferencia',
    });
    assert.equal(fixed.success, true);
    assert.equal(issueGiftCertificateSchema.safeParse({
      coverageType: 'fixed_amount',
      amountHnl: 100,
      beneficiaryName: 'María',
      purchaserName: 'Juan',
      paymentMethod: 'cheque',
    }).success, false);
    assert.equal(issueGiftCertificateSchema.safeParse({
      coverageType: 'fixed_amount',
      amountHnl: 0,
      beneficiaryName: 'María',
      purchaserName: 'Juan',
      paymentMethod: 'efectivo',
    }).success, false);
    assert.equal(issueGiftCertificateSchema.safeParse({
      coverageType: 'treatment',
      treatmentId: 12,
      beneficiaryName: 'María',
      purchaserName: 'Juan',
      paymentMethod: 'efectivo',
      amountHnl: 50,
    }).success, false);
    assert.equal(issueGiftCertificateSchema.safeParse({
      coverageType: 'fixed_amount',
      amountHnl: 100.001,
      beneficiaryName: 'María',
      purchaserName: 'Juan',
      paymentMethod: 'efectivo',
    }).success, false);
    assert.equal(redeemGiftCertificateSchema.safeParse({
      patientId: '2bd06111-aa40-4140-aeb7-c369f8411311',
      treatmentId: 12,
      doctorId: '5bd06111-aa40-4140-aeb7-c369f8411555',
    }).success, true);
    assert.equal(cancelGiftCertificateSchema.safeParse({ reason: '   ' }).success, false);
    assert.equal(issueGiftCertificateSchema.safeParse({
      coverageType: 'fixed_amount',
      amountHnl: 100,
      beneficiaryName: 'x'.repeat(121),
      purchaserName: 'Juan',
      paymentMethod: 'efectivo',
    }).success, false);
    assert.equal(issueGiftCertificateSchema.safeParse({
      coverageType: 'fixed_amount',
      amountHnl: 100,
      beneficiaryName: 'María',
      purchaserName: 'Juan',
      dedication: 'x'.repeat(241),
      paymentMethod: 'efectivo',
    }).success, false);
    const polluted = JSON.parse('{"__proto__":{"polluted":true},"coverageType":"fixed_amount","amountHnl":100,"beneficiaryName":"María","purchaserName":"Juan","paymentMethod":"efectivo"}');
    assert.equal(issueGiftCertificateSchema.safeParse(polluted).success, false);
    assert.equal(({} as { polluted?: boolean }).polluted, undefined);
  });

  test('generates opaque base64url tokens and strict folios', () => {
    const a = createGiftCertificateToken();
    const b = createGiftCertificateToken();
    assert.match(a, /^[A-Za-z0-9_-]{43}$/);
    assert.equal(isGiftCertificateToken(a), true);
    assert.notEqual(a, b);
    assert.equal(isGiftCertificateToken('abc'), false);
    assert.equal(formatGiftCertificateFolio(2026, 7), 'CDD-GIFT-2026-0007');
    assert.throws(() => formatGiftCertificateFolio(2026, 0));
    assert.throws(() => formatGiftCertificateFolio(2026, 10000));
  });

  test('builds canonical verification URLs and rejects malformed tokens', () => {
    const token = 'a'.repeat(43);
    assert.equal(
      buildGiftCertificateVerificationUrl(token, 'https://example.test/'),
      `https://example.test/verificar/gift/${token}`,
    );
    assert.equal(buildGiftCertificateVerificationUrl(token), `https://app.dentaldiamondhn.com/verificar/gift/${token}`);
    assert.throws(() => buildGiftCertificateVerificationUrl('bad/token', 'https://example.test'));
  });

  test('public DTO exposes only verification fields and effective status', () => {
    const dto = toPublicGiftCertificate(record, new Date('2027-03-21T00:00:00.000Z'));
    assert.equal(dto.status, 'expired');
    assert.equal(dto.folio, record.folio);
    assert.equal(dto.beneficiaryName, record.beneficiary_name);
    assert.equal('id' in dto, false);
    assert.equal('token' in dto, false);
    assert.equal('purchaserName' in dto, false);
    assert.equal('issuancePaymentId' in dto, false);
    assert.equal('redemptionPaymentId' in dto, false);
    assert.equal('redeemedPatientId' in dto, false);
  });
});
