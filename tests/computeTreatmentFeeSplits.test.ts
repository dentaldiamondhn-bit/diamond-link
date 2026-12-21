import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeTreatmentFeeSplits,
  type CatalogFeeSplitRule,
  type TreatmentDoctorInfo,
  type TreatmentProcedureLine,
} from '../src/lib/payments/computeTreatmentFeeSplits.ts';

const FIXED_RULE = (tratamientoId: number, value: number): CatalogFeeSplitRule => ({
  tratamiento_id: tratamientoId,
  mode: 'fixed_amount',
  value,
});

const PERCENT_RULE = (tratamientoId: number, value: number): CatalogFeeSplitRule => ({
  tratamiento_id: tratamientoId,
  mode: 'percentage',
  value,
});

const DOCTOR = (
  doctorId: string,
  overrides: Partial<TreatmentDoctorInfo> = {},
): TreatmentDoctorInfo => ({
  doctor_id: doctorId,
  doctor_name: 'Dr. Javier Cerros',
  is_owner: false,
  default_fee_percentage: 0,
  ...overrides,
});

const PROCEDURE = (
  tratamientoId: number,
  precioFinal: number,
  doctorId: string | null,
  overrides: Partial<TreatmentProcedureLine> = {},
): TreatmentProcedureLine => ({
  tratamiento_id: tratamientoId,
  nombre_tratamiento: `Procedimiento ${tratamientoId}`,
  precio_final: precioFinal,
  cantidad: 1,
  doctor_id: doctorId,
  doctor_name: 'Dr. Javier Cerros',
  ...overrides,
});

describe('computeTreatmentFeeSplits', () => {
  test('rolls up multiple fixed-rule procedures for the same specialist', () => {
    const result = computeTreatmentFeeSplits({
      totalOriginal: 7000,
      totalFinal: 6500,
      paymentHnl: 6500,
      saldoPendienteHnl: 6500,
      procedures: [
        PROCEDURE(238, 2500, 'doctor-1'),
        PROCEDURE(160, 4500, 'doctor-1'),
      ],
      doctors: [DOCTOR('doctor-1')],
      catalogRules: [FIXED_RULE(238, 2000), FIXED_RULE(160, 2000)],
    });

    assert.equal(result.splits.length, 1);
    assert.equal(result.splits[0].doctor_id, 'doctor-1');
    assert.equal(result.splits[0].specialist_amount_hnl, 4000);
    assert.equal(result.splits[0].clinic_amount_hnl, 2500);
    assert.equal(result.splits[0].percentage, 61.54);
    assert.equal(result.breakdown.length, 2);
    assert.equal(result.breakdown[0].specialistEntitlement, 2000);
    assert.equal(result.breakdown[1].specialistEntitlement, 2000);
    assert.equal(result.breakdown[0].specialistAmountHnl, 2000);
    assert.equal(result.breakdown[1].specialistAmountHnl, 2000);
    assert.equal(result.validation.valid, true);
  });

  test('keeps a single fixed-rule treatment unchanged', () => {
    const result = computeTreatmentFeeSplits({
      totalOriginal: 6500,
      totalFinal: 6500,
      paymentHnl: 6500,
      saldoPendienteHnl: 6500,
      procedures: [PROCEDURE(238, 2500, 'doctor-1')],
      doctors: [DOCTOR('doctor-1')],
      catalogRules: [FIXED_RULE(238, 2000)],
    });

    assert.equal(result.splits.length, 1);
    assert.equal(result.splits[0].specialist_amount_hnl, 2000);
    assert.equal(result.splits[0].clinic_amount_hnl, 4500);
    assert.equal(result.splits[0].percentage, 30.77);
    assert.equal(result.splits[0].split_mode, 'fixed_amount');
  });

  test('applies percentage rules to each discounted procedure share before rolling up', () => {
    const result = computeTreatmentFeeSplits({
      totalOriginal: 7000,
      totalFinal: 6500,
      paymentHnl: 6500,
      saldoPendienteHnl: 6500,
      procedures: [
        PROCEDURE(238, 2500, 'doctor-1'),
        PROCEDURE(160, 4500, 'doctor-1'),
      ],
      doctors: [DOCTOR('doctor-1')],
      catalogRules: [PERCENT_RULE(238, 60), PERCENT_RULE(160, 60)],
    });

    assert.equal(result.splits.length, 1);
    assert.equal(result.splits[0].specialist_amount_hnl, 3900);
    assert.equal(result.splits[0].clinic_amount_hnl, 2600);
    assert.equal(result.splits[0].percentage, 60);
    assert.equal(result.breakdown[0].discountedLineShare, 2321.43);
    assert.equal(result.breakdown[0].specialistEntitlement, 1392.86);
    assert.equal(result.breakdown[1].discountedLineShare, 4178.57);
    assert.equal(result.breakdown[1].specialistEntitlement, 2507.14);
  });

  test('multiplies fixed rules by procedure quantity', () => {
    const result = computeTreatmentFeeSplits({
      totalOriginal: 6000,
      totalFinal: 6000,
      paymentHnl: 6000,
      saldoPendienteHnl: 6000,
      procedures: [PROCEDURE(280, 3000, 'doctor-1', { cantidad: 2 })],
      doctors: [DOCTOR('doctor-1')],
      catalogRules: [FIXED_RULE(280, 1200)],
    });

    assert.equal(result.splits.length, 1);
    assert.equal(result.splits[0].specialist_amount_hnl, 2400);
    assert.equal(result.splits[0].clinic_amount_hnl, 3600);
    assert.equal(result.splits[0].percentage, 40);
  });

  test('creates one split row per distinct specialist and keeps clinic totals intact', () => {
    const result = computeTreatmentFeeSplits({
      totalOriginal: 7000,
      totalFinal: 6500,
      paymentHnl: 6500,
      saldoPendienteHnl: 6500,
      procedures: [
        PROCEDURE(238, 2500, 'doctor-1'),
        PROCEDURE(160, 4500, 'doctor-2', { doctor_name: 'Dra. Melissa Escalante' }),
      ],
      doctors: [
        DOCTOR('doctor-1'),
        DOCTOR('doctor-2', { doctor_name: 'Dra. Melissa Escalante' }),
      ],
      catalogRules: [FIXED_RULE(238, 2000), FIXED_RULE(160, 2000)],
    });

    assert.equal(result.splits.length, 2);
    assert.equal(result.splits[0].specialist_amount_hnl, 2000);
    assert.equal(result.splits[1].specialist_amount_hnl, 2000);
    assert.equal(result.totalSpecialist, 4000);
    assert.equal(result.totalClinic, 2500);
    assert.equal(
      result.splits.reduce((sum, split) => sum + split.clinic_amount_hnl, 0),
      2500,
    );
  });

  test('pro-rates fixed rules for a partial payment', () => {
    const result = computeTreatmentFeeSplits({
      totalOriginal: 7000,
      totalFinal: 6500,
      paymentHnl: 1000,
      saldoPendienteHnl: 6500,
      procedures: [PROCEDURE(238, 2500, 'doctor-1')],
      doctors: [DOCTOR('doctor-1')],
      catalogRules: [FIXED_RULE(238, 2000)],
    });

    assert.equal(result.splits[0].specialist_amount_hnl, 307.69);
    assert.equal(result.splits[0].clinic_amount_hnl, 692.31);
    assert.equal(result.splits[0].percentage, 30.77);
  });

  test('subtracts already recorded splits when a later partial payment is added', () => {
    const result = computeTreatmentFeeSplits({
      totalOriginal: 7000,
      totalFinal: 6500,
      paymentHnl: 2000,
      saldoPendienteHnl: 5500,
      procedures: [PROCEDURE(238, 2500, 'doctor-1')],
      doctors: [DOCTOR('doctor-1')],
      catalogRules: [FIXED_RULE(238, 2000)],
      existingSplits: [{ doctor_id: 'doctor-1', specialist_amount_hnl: 307.69 }],
    });

    assert.equal(result.splits[0].specialist_amount_hnl, 615.39);
    assert.equal(result.splits[0].clinic_amount_hnl, 1384.61);
  });

  test('caps the split base at the outstanding balance for overpayments', () => {
    const result = computeTreatmentFeeSplits({
      totalOriginal: 7000,
      totalFinal: 6500,
      paymentHnl: 8000,
      saldoPendienteHnl: 6500,
      procedures: [PROCEDURE(238, 2500, 'doctor-1')],
      doctors: [DOCTOR('doctor-1')],
      catalogRules: [FIXED_RULE(238, 2000)],
    });

    assert.equal(result.applicablePaymentHnl, 6500);
    assert.equal(result.splits[0].specialist_amount_hnl, 2000);
    assert.equal(result.splits[0].clinic_amount_hnl, 4500);
    assert.equal(result.validation.valid, true);
  });

  test('sums mixed fixed and percentage rules for the same specialist', () => {
    const result = computeTreatmentFeeSplits({
      totalOriginal: 10000,
      totalFinal: 10000,
      paymentHnl: 10000,
      saldoPendienteHnl: 10000,
      procedures: [
        PROCEDURE(238, 5000, 'doctor-1'),
        PROCEDURE(160, 5000, 'doctor-1'),
      ],
      doctors: [DOCTOR('doctor-1')],
      catalogRules: [FIXED_RULE(238, 2000), PERCENT_RULE(160, 40)],
    });

    assert.equal(result.splits.length, 1);
    assert.equal(result.splits[0].specialist_amount_hnl, 4000);
    assert.equal(result.splits[0].clinic_amount_hnl, 6000);
    assert.equal(result.splits[0].percentage, 40);
    assert.equal(result.splits[0].split_mode, 'fixed_amount');
  });

  test('skips owners, procedures without rules, and unknown doctors', () => {
    const result = computeTreatmentFeeSplits({
      totalOriginal: 7000,
      totalFinal: 6500,
      paymentHnl: 6500,
      saldoPendienteHnl: 6500,
      procedures: [
        PROCEDURE(238, 2500, 'owner-1'),
        PROCEDURE(160, 4500, 'doctor-1'),
        PROCEDURE(280, 1000, 'missing-doctor'),
      ],
      doctors: [
        DOCTOR('owner-1', { is_owner: true }),
        DOCTOR('doctor-1'),
      ],
      catalogRules: [FIXED_RULE(238, 2000), FIXED_RULE(999, 2000)],
    });

    assert.equal(result.splits.length, 0);
    assert.equal(result.breakdown[0].skippedReason, 'owner');
    assert.equal(result.breakdown[1].skippedReason, 'no_rule');
    assert.equal(result.breakdown[2].skippedReason, 'missing_doctor');
  });

  test('falls back to the doctor percentage when no catalog rule exists', () => {
    const result = computeTreatmentFeeSplits({
      totalOriginal: 4000,
      totalFinal: 4000,
      paymentHnl: 4000,
      saldoPendienteHnl: 4000,
      procedures: [PROCEDURE(999, 4000, 'doctor-1')],
      doctors: [DOCTOR('doctor-1', { default_fee_percentage: 25 })],
      catalogRules: [],
    });

    assert.equal(result.splits.length, 1);
    assert.equal(result.splits[0].specialist_amount_hnl, 1000);
    assert.equal(result.splits[0].clinic_amount_hnl, 3000);
    assert.equal(result.splits[0].percentage, 25);
  });

  test('honors a flexible fixed-amount override for this payment', () => {
    const result = computeTreatmentFeeSplits({
      totalOriginal: 7000,
      totalFinal: 6500,
      paymentHnl: 6500,
      saldoPendienteHnl: 6500,
      procedures: [PROCEDURE(238, 2500, 'doctor-1')],
      doctors: [DOCTOR('doctor-1')],
      catalogRules: [FIXED_RULE(238, 2000)],
      overrides: {
        'doctor-1': { split_mode: 'fixed_amount', specialist_amount_hnl: 3000 },
      },
    });

    assert.equal(result.splits[0].specialist_amount_hnl, 3000);
    assert.equal(result.splits[0].clinic_amount_hnl, 3500);
    assert.equal(result.splits[0].percentage, 46.15);
  });

  test('rejects overrides whose combined specialist amount exceeds the payment', () => {
    const result = computeTreatmentFeeSplits({
      totalOriginal: 7000,
      totalFinal: 6500,
      paymentHnl: 1000,
      saldoPendienteHnl: 6500,
      procedures: [
        PROCEDURE(238, 2500, 'doctor-1'),
        PROCEDURE(160, 4500, 'doctor-2', { doctor_name: 'Dra. Melissa Escalante' }),
      ],
      doctors: [
        DOCTOR('doctor-1'),
        DOCTOR('doctor-2', { doctor_name: 'Dra. Melissa Escalante' }),
      ],
      catalogRules: [FIXED_RULE(238, 2000), FIXED_RULE(160, 2000)],
      overrides: {
        'doctor-1': { split_mode: 'fixed_amount', specialist_amount_hnl: 1000 },
        'doctor-2': { split_mode: 'fixed_amount', specialist_amount_hnl: 1000 },
      },
    });

    assert.equal(result.validation.valid, false);
    assert.ok(result.totalSpecialist <= 1000);
    assert.equal(
      result.splits.reduce((sum, split) => sum + split.specialist_amount_hnl, 0),
      result.totalSpecialist,
    );
  });
});
