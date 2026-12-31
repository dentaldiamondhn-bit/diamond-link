import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDraftGiftCertificateRenderModel,
  buildGiftCertificateFilename,
  buildGiftCertificateRenderModel,
  buildGiftWhatsAppMessage,
  buildGiftWhatsAppShareUrl,
} from '../src/lib/giftCertificates/presentation.ts';

const record = {
  id: 'cert-id',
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
  clinic_location_id: null,
  issuance_payment_id: 'pay-1',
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

const testLocation = {
  id: 'loc-test',
  name: 'Clínica Dental Prueba',
  address: 'Av. Principal 123, San Pedro Sula, Honduras',
  phone_country: '+504',
  phone_number: '9999-1111',
  logo_url: '/clinic-light.png',
  logo_dark_url: '/clinic-dark.png',
  rtn: 'TEST-RTN',
  is_active: true,
};

describe('gift certificate presentation', () => {
  test('builds issued render model with canonical URL and localized values', () => {
    const model = buildGiftCertificateRenderModel(record, {
      qrDataUrl: 'data:image/png;base64,abc',
      baseUrl: 'https://example.test',
      location: testLocation,
    });
    assert.equal(model.isDraft, false);
    assert.equal(model.folio, 'CDD-GIFT-2026-0007');
    assert.equal(model.coverageTitle, 'VALOR');
    assert.equal(model.coverageName, null);
    assert.equal(model.amountText, 'L 2,000.00');
    assert.equal(model.issuedDateText, '20 de diciembre de 2026');
    assert.equal(model.expiresDateText, '20 de marzo de 2027');
    assert.equal(model.verificationUrl, `https://example.test/verificar/gift/${'a'.repeat(43)}`);
    assert.equal(model.logoUrl, '/clinic-dark.png');
    assert.equal(model.qrDataUrl, 'data:image/png;base64,abc');
    assert.equal(model.clinicName, 'Clínica Dental Prueba');
    assert.equal(model.legalCopy, 'No reembolsable ni canjeable por efectivo. Requiere cita previa vía WhatsApp al +504 9999-1111. Válido únicamente con código QR activo. Si el tratamiento elegido requiere una evaluación previa, esta se incluirá sin costo.');
  });

  test('treatment coverage renders the treatment snapshot alongside its value', () => {
    const model = buildGiftCertificateRenderModel({
      ...record,
      coverage_type: 'treatment',
      treatment_id: 12,
      treatment_name: 'Limpieza dental',
    }, {});
    assert.equal(model.coverageTitle, 'TRATAMIENTO');
    assert.equal(model.coverageName, 'Limpieza dental');
    assert.equal(model.amountText, 'L 2,000.00');
    assert.equal(model.qrDataUrl, null);
  });

  test('draft preview never fabricates a QR or real folio', () => {
    const model = buildDraftGiftCertificateRenderModel({
      beneficiaryName: 'Ana',
      amountHnl: 500,
    }, new Date('2026-12-20T18:00:00.000Z'), testLocation);
    assert.equal(model.isDraft, true);
    assert.equal(model.qrDataUrl, null);
    assert.equal(model.folio.includes('•'), true);
    assert.equal(model.verificationUrl, '');
    assert.equal(model.amountText, 'L 500.00');
    assert.equal(model.expiresDateText, '20 de marzo de 2027');
  });

  test('builds an encoded WhatsApp share URL with fixed message content', () => {
    const url = `https://app.dentaldiamondhn.com/verificar/gift/${'a'.repeat(43)}`;
    const message = buildGiftWhatsAppMessage(record, url, testLocation);
    assert.equal(message, `¡Hola! Te comparto una Tarjeta de Regalo Digital de Clínica Dental Prueba.\n\nPara: María López\nValor: L 2,000.00\nFolio: CDD-GIFT-2026-0007\nVálida hasta: 20 de marzo de 2027\nVerifica aquí: ${url}`);
    assert.equal(buildGiftWhatsAppShareUrl(message), `https://wa.me/?text=${encodeURIComponent(message)}`);
    assert.equal(buildGiftCertificateFilename('CDD-GIFT-2026-0007', 'jpg'), 'tarjeta-regalo-CDD-GIFT-2026-0007.jpg');
    assert.equal(buildGiftCertificateFilename('bad/../folio', 'pdf'), 'tarjeta-regalo-bad-folio.pdf');
  });

  test('prefills the WhatsApp recipient from the purchaser phone when present', () => {
    const message = 'Hola';
    const text = encodeURIComponent(message);
    assert.equal(buildGiftWhatsAppShareUrl(message, '+504 9999-9999'), `https://wa.me/50499999999?text=${text}`);
    assert.equal(buildGiftWhatsAppShareUrl(message, '+50499999999'), `https://wa.me/50499999999?text=${text}`);
    // No usable number: fall back to the phone-less share link.
    assert.equal(buildGiftWhatsAppShareUrl(message), `https://wa.me/?text=${text}`);
    assert.equal(buildGiftWhatsAppShareUrl(message, ''), `https://wa.me/?text=${text}`);
    assert.equal(buildGiftWhatsAppShareUrl(message, null), `https://wa.me/?text=${text}`);
    assert.equal(buildGiftWhatsAppShareUrl(message, 'abc'), `https://wa.me/?text=${text}`);
    assert.equal(buildGiftWhatsAppShareUrl(message, '12345'), `https://wa.me/?text=${text}`);
  });
});
