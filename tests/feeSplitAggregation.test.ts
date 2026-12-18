import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  aggregateFeeSplitsByDoctor,
  selectFeeSplitPaymentIds,
} from '../src/lib/reports/doctorPerformance.ts';
import { isCashLedgerEntry, type CashLedgerEntry } from '../src/services/paymentAdvance.ts';

describe('fee split (honorarios) scoping and aggregation', () => {
  test('selectFeeSplitPaymentIds includes saldo_positivo payments so credit-backed splits are eligible', () => {
    // 'pay-credit' is a saldo_positivo application — the scope function must
    // not filter by payment method (that's Cobrado's job), so its id stays.
    const payments = [
      { id: 'pay-cash' },
      { id: 'pay-credit' },
      { id: null },
      { id: undefined },
    ];

    assert.deepEqual(selectFeeSplitPaymentIds(payments), ['pay-cash', 'pay-credit']);
  });

  test('isCashLedgerEntry still excludes saldo_positivo so Cobrado never double-counts credit applications', () => {
    const credit: CashLedgerEntry = { metodo_pago: 'saldo_positivo', monto_pago: 8500 };
    const cash: CashLedgerEntry = { metodo_pago: 'efectivo', monto_pago: 5000 };

    assert.equal(isCashLedgerEntry(credit), false);
    assert.equal(isCashLedgerEntry(cash), true);
  });

  test('splits linked to saldo_positivo payments sum into honorarios totals (Dra. Melissa Escalante L 5,000 case)', () => {
    // pay-credit is a saldo_positivo application; selectFeeSplitPaymentIds keeps
    // it eligible, so aggregateFeeSplitsByDoctor must sum its splits.
    // pay-credit is the saldo_positivo application; pay-cash is a normal
    // efectivo payment. Both ids must be eligible for honorarios scoping.
    const eligibleIds = new Set(
      selectFeeSplitPaymentIds([
        { id: 'pay-cash' },
        { id: 'pay-credit' },
      ]),
    );
    assert.ok(eligibleIds.has('pay-credit'));

    const splits = [
      {
        payment_id: 'pay-credit',
        doctor_name: 'Dra. Melissa Escalante',
        specialist_amount_hnl: 5000,
        clinic_amount_hnl: 3500,
        payout_status: 'pendiente',
      },
      {
        payment_id: 'pay-cash',
        doctor_name: 'Dra. Melissa Escalante',
        specialist_amount_hnl: 2000,
        clinic_amount_hnl: 1000,
        payout_status: 'pagado',
      },
      {
        payment_id: 'pay-credit',
        doctor_name: 'Dra. Sully Calix',
        specialist_amount_hnl: 0,
        clinic_amount_hnl: 8500,
        payout_status: 'pendiente',
      },
      {
        payment_id: 'pay-credit',
        doctor_name: '   ',
        specialist_amount_hnl: 999,
        clinic_amount_hnl: 0,
        payout_status: 'pagado',
      },
    ];

    const totals = aggregateFeeSplitsByDoctor(splits);

    const melissa = totals.get('Dra. Melissa Escalante');
    assert.ok(melissa, 'Melissa must have a totals entry');
    assert.equal(melissa.total, 7000);
    assert.equal(melissa.paid, 2000);
    assert.equal(melissa.pending, 5000);
    assert.equal(melissa.clinic, 4500);

    const sully = totals.get('Dra. Sully Calix');
    assert.ok(sully, 'Sully (owner) keeps a zero-specialist row');
    assert.equal(sully.total, 0);
    assert.equal(sully.clinic, 8500);

    // Blank doctor names are skipped.
    assert.equal(totals.size, 2);
    assert.equal(totals.has(''), false);
  });

  test('aggregateFeeSplitsByDoctor coerces numeric strings and rounds to cents', () => {
    const totals = aggregateFeeSplitsByDoctor([
      {
        doctor_name: 'Dr. Test',
        specialist_amount_hnl: '1234.567',
        clinic_amount_hnl: '100.001',
        payout_status: 'pagado',
      },
      {
        doctor_name: 'Dr. Test',
        specialist_amount_hnl: 0.004,
        clinic_amount_hnl: 0,
        payout_status: 'pendiente',
      },
    ]);

    const row = totals.get('Dr. Test');
    assert.ok(row);
    assert.equal(row.total, 1234.57);
    assert.equal(row.paid, 1234.57);
    assert.equal(row.pending, 0);
    assert.equal(row.clinic, 100);
  });

  test('aggregateFeeSplitsByDoctor returns an empty map for no rows', () => {
    assert.equal(aggregateFeeSplitsByDoctor([]).size, 0);
  });
});