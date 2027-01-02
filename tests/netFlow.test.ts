import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateCardProcessingFee,
  calculateNetFlow,
  getCardProcessingFeeRate,
} from '../src/lib/reports/netFlow.ts';

describe('net flow calculation', () => {
  test('uses the same card processing fee rates as financial transactions', () => {
    assert.equal(getCardProcessingFeeRate('tarjeta_credito'), 0.0295);
    assert.equal(getCardProcessingFeeRate('TARJETA_DEBITO'), 0.0295);
    assert.equal(getCardProcessingFeeRate('extra_bac_3meses'), 0.06);
    assert.equal(getCardProcessingFeeRate('extra_bac_6meses'), 0.08);
    assert.equal(getCardProcessingFeeRate('extra_bac_9meses'), 0.1);
    assert.equal(getCardProcessingFeeRate('efectivo'), 0);
    assert.equal(getCardProcessingFeeRate(null), 0);
  });

  test('calculates card fees from the converted HNL amount', () => {
    assert.equal(calculateCardProcessingFee(10000, 'tarjeta_credito'), 295);
    assert.equal(calculateCardProcessingFee(10000, 'extra_bac_9meses'), 1000);
    assert.equal(calculateCardProcessingFee(Number.NaN, 'tarjeta_credito'), 0);
  });

  test('subtracts card fees and specialist honorarios from gross income', () => {
    assert.deepEqual(
      calculateNetFlow({
        grossIncome: 195679,
        cardFees: 2441.5575,
        specialistFees: 17800,
      }),
      {
        grossIncome: 195679,
        cardFees: 2441.56,
        specialistFees: 17800,
        totalDeductions: 20241.56,
        value: 175437.44,
      },
    );
  });

  test('preserves the gross amount when there are no deductions', () => {
    assert.deepEqual(
      calculateNetFlow({ grossIncome: 999, cardFees: 0, specialistFees: 0 }),
      {
        grossIncome: 999,
        cardFees: 0,
        specialistFees: 0,
        totalDeductions: 0,
        value: 999,
      },
    );
  });

  test('allows a negative net flow when deductions exceed gross income', () => {
    assert.deepEqual(
      calculateNetFlow({ grossIncome: 0, cardFees: 0, specialistFees: 5000 }),
      {
        grossIncome: 0,
        cardFees: 0,
        specialistFees: 5000,
        totalDeductions: 5000,
        value: -5000,
      },
    );
  });
});
