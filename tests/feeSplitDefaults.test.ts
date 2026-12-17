import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveTreatmentDefaultSplit } from '../src/lib/feeSplitDefaults.ts';

describe('resolveTreatmentDefaultSplit', () => {
  test('percentage default scales specialist and clinic amounts with the payment', () => {
    assert.deepEqual(resolveTreatmentDefaultSplit('percentage', 60, 6500), {
      percentage: 60,
      specialistAmount: 3900,
      clinicAmount: 2600,
    });
  });

  test('percentage default keeps the configured percentage when no payment amount is entered yet', () => {
    assert.deepEqual(resolveTreatmentDefaultSplit('percentage', 60, 0), {
      percentage: 60,
      specialistAmount: 0,
      clinicAmount: 0,
    });
  });

  test('fixed default computes the equivalent percentage against the amount', () => {
    assert.deepEqual(resolveTreatmentDefaultSplit('fixed_amount', 3500, 6500), {
      percentage: 53.85,
      specialistAmount: 3500,
      clinicAmount: 3000,
    });
  });

  test('fixed default is capped at a partial payment amount', () => {
    assert.deepEqual(resolveTreatmentDefaultSplit('fixed_amount', 3500, 2000), {
      percentage: 100,
      specialistAmount: 2000,
      clinicAmount: 0,
    });
  });

  test('clamps out-of-range percentages and negative values', () => {
    assert.deepEqual(resolveTreatmentDefaultSplit('percentage', 140, 1000), {
      percentage: 100,
      specialistAmount: 1000,
      clinicAmount: 0,
    });
    assert.deepEqual(resolveTreatmentDefaultSplit('fixed_amount', -50, 1000), {
      percentage: 0,
      specialistAmount: 0,
      clinicAmount: 1000,
    });
  });
});
