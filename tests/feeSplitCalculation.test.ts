import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { computeFeeSplitsForPayment } from '../src/lib/feeSplitPayout.ts';
import type { TreatmentDefaultSplit } from '../src/lib/feeSplitDefaults.ts';

interface Row {
  doctor_id: string;
  doctor_name: string;
  split_mode: 'percentage' | 'fixed_amount';
  percentage: number;
  specialist_amount_hnl: number;
  clinic_amount_hnl: number;
  payout_status: 'pendiente' | 'pagado';
  payout_method: 'efectivo' | 'transferencia' | 'pendiente';
  notes?: string;
}

const FIXED_SPLIT_RULE: TreatmentDefaultSplit = { mode: 'fixed_amount', value: 5000 };

describe('computeFeeSplitsForPayment (Saldo Positivo credit applications)', () => {
  test('applies a L 5,000.00 fixed specialist rule to an L 8,500.00 credit', () => {
    const rows: Row[] = [
      {
        doctor_id: 'doctor-1',
        doctor_name: 'Dra. Melissa Escalante',
        split_mode: 'fixed_amount',
        percentage: 0,
        specialist_amount_hnl: 0,
        clinic_amount_hnl: 0,
        payout_status: 'pendiente',
        payout_method: 'pendiente',
      },
    ];

    const result = computeFeeSplitsForPayment(8500, rows, FIXED_SPLIT_RULE, {});

    assert.equal(result.length, 1);
    assert.equal(result[0].specialist_amount_hnl, 5000);
    assert.equal(result[0].clinic_amount_hnl, 3500);
    assert.equal(result[0].percentage, 58.82);
    assert.equal(result[0].split_mode, 'fixed_amount');
    assert.equal(result[0].doctor_name, 'Dra. Melissa Escalante');
  });

  test('never zeroes the split when the base amount is positive', () => {
    const rows: Row[] = [
      {
        doctor_id: 'doctor-2',
        doctor_name: 'Dr. Example',
        split_mode: 'fixed_amount',
        percentage: 0,
        specialist_amount_hnl: 0,
        clinic_amount_hnl: 0,
        payout_status: 'pendiente',
        payout_method: 'pendiente',
      },
    ];

    const result = computeFeeSplitsForPayment(8500, rows, FIXED_SPLIT_RULE, {});

    assert.ok(result[0].specialist_amount_hnl > 0, 'specialist share must not be 0 for a positive credit');
  });

  test('scales percentage rules against the applied credit amount', () => {
    const rows: Row[] = [
      {
        doctor_id: 'doctor-3',
        doctor_name: 'Dra. Percentage',
        split_mode: 'percentage',
        percentage: 58.82,
        specialist_amount_hnl: 0,
        clinic_amount_hnl: 0,
        payout_status: 'pendiente',
        payout_method: 'pendiente',
      },
    ];
    const rule: TreatmentDefaultSplit = { mode: 'percentage', value: 58.82 };

    const result = computeFeeSplitsForPayment(8500, rows, rule, {});

    assert.equal(result[0].specialist_amount_hnl, 4999.7);
    assert.equal(result[0].clinic_amount_hnl, 3500.3);
    assert.equal(result[0].percentage, 58.82);
  });

  test('respects the flexible override when no treatment rule exists', () => {
    const rows: Row[] = [
      {
        doctor_id: 'doctor-4',
        doctor_name: 'Flexible Doctor',
        split_mode: 'fixed_amount',
        percentage: 0,
        specialist_amount_hnl: 2000,
        clinic_amount_hnl: 0,
        payout_status: 'pendiente',
        payout_method: 'pendiente',
      },
    ];

    const result = computeFeeSplitsForPayment(8500, rows, null, { 'doctor-4': true });

    assert.equal(result[0].specialist_amount_hnl, 2000);
    assert.equal(result[0].clinic_amount_hnl, 6500);
    assert.equal(result[0].percentage, 23.53);
  });

  test('caps a fixed amount at the applied credit when the credit is smaller', () => {
    const rows: Row[] = [
      {
        doctor_id: 'doctor-5',
        doctor_name: 'Dra. Melissa Escalante',
        split_mode: 'fixed_amount',
        percentage: 0,
        specialist_amount_hnl: 0,
        clinic_amount_hnl: 0,
        payout_status: 'pendiente',
        payout_method: 'pendiente',
      },
    ];

    const result = computeFeeSplitsForPayment(1000, rows, { mode: 'fixed_amount', value: 5000 }, {});

    assert.equal(result[0].specialist_amount_hnl, 1000);
    assert.equal(result[0].clinic_amount_hnl, 0);
    assert.equal(result[0].percentage, 100);
  });
});