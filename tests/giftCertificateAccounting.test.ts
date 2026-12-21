import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { computeGiftCertificateFeeSplits } from '../src/lib/giftCertificates/accounting.ts';
import {
  isGiftCertificateSettlementEntry,
  isNonCashSettlementEntry,
  isCashLedgerEntry,
  type CashLedgerEntry,
} from '../src/services/paymentAdvance.ts';
import {
  isCashFinancialTransaction,
  isNonCashReferenceTransaction,
} from '../src/lib/reports/nonCash.ts';

const specialist = {
  id: '5bd06111-aa40-4140-aeb7-c369f8411555',
  name: 'Dra. Specialist',
  is_owner: false,
  default_fee_percentage: 40,
};

describe('gift certificate accounting', () => {
  test('issuance methods remain cash, but gift_certificate settlement is non-cash', () => {
    for (const metodo_pago of ['efectivo', 'transferencia', 'tarjeta_pos']) {
      const entry: CashLedgerEntry = { metodo_pago, monto_pago: 1000 };
      assert.equal(isGiftCertificateSettlementEntry(entry), false);
      assert.equal(isNonCashSettlementEntry(entry), false);
      assert.equal(isCashLedgerEntry(entry), true);
    }
    const gift: CashLedgerEntry = { metodo_pago: 'gift_certificate', monto_pago: 450 };
    assert.equal(isGiftCertificateSettlementEntry(gift), true);
    assert.equal(isNonCashSettlementEntry(gift), true);
    assert.equal(isCashLedgerEntry(gift), false);
  });

  test('honorarios and financial transaction widgets exclude both reference methods', () => {
    assert.equal(isNonCashReferenceTransaction({ esSaldoPositivo: true }), true);
    assert.equal(isNonCashReferenceTransaction({ esTarjetaDeRegalo: true }), true);
    assert.equal(isCashFinancialTransaction({ esSaldoPositivo: true }), false);
    assert.equal(isCashFinancialTransaction({ esTarjetaDeRegalo: true }), false);
    assert.equal(isCashFinancialTransaction({}), true);
  });

  test('treatment default split takes precedence over doctor default', () => {
    const splits = computeGiftCertificateFeeSplits({
      doctor: specialist,
      treatmentDefault: { mode: 'fixed_amount', value: 300 },
      appliedAmountHnl: 1000,
    });
    assert.deepEqual(splits, [{
      doctor_id: specialist.id,
      doctor_name: specialist.name,
      split_mode: 'fixed_amount',
      percentage: 30,
      specialist_amount_hnl: 300,
      clinic_amount_hnl: 700,
      payout_status: 'pendiente',
      payout_method: 'pendiente',
    }]);
  });

  test('falls back to doctor percentage and scales with rounded applied amount', () => {
    const splits = computeGiftCertificateFeeSplits({
      doctor: specialist,
      treatmentDefault: null,
      appliedAmountHnl: 700.5,
    });
    assert.equal(splits.length, 1);
    assert.equal(splits[0].split_mode, 'percentage');
    assert.equal(splits[0].percentage, 40);
    assert.equal(splits[0].specialist_amount_hnl, 280.2);
    assert.equal(splits[0].clinic_amount_hnl, 420.3);
    assert.equal(
      splits[0].specialist_amount_hnl + splits[0].clinic_amount_hnl,
      700.5,
    );
  });

  test('owners, zero applied amounts, and unconfigured specialists produce no splits', () => {
    assert.deepEqual(computeGiftCertificateFeeSplits({
      doctor: { ...specialist, is_owner: true },
      treatmentDefault: null,
      appliedAmountHnl: 1000,
    }), []);
    assert.deepEqual(computeGiftCertificateFeeSplits({
      doctor: specialist,
      treatmentDefault: null,
      appliedAmountHnl: 0,
    }), []);
    assert.deepEqual(computeGiftCertificateFeeSplits({
      doctor: { ...specialist, default_fee_percentage: 0 },
      treatmentDefault: null,
      appliedAmountHnl: 1000,
    }), []);
  });
});
