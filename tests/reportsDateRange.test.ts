import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  detectReportPreset,
  getPresetDateRange,
  isValidSavedReportRange,
  normalizeReportDateRange,
} from '../src/lib/reports/dateRange.ts';

const TODAY = '2026-12-16';

describe('getPresetDateRange', () => {
  test('monthly starts on the first day of the clinic month', () => {
    assert.deepEqual(getPresetDateRange('monthly', TODAY), {
      startDate: '2026-12-01',
      endDate: TODAY,
    });
  });

  test('weekly covers the last seven clinic-local days', () => {
    assert.deepEqual(getPresetDateRange('weekly', TODAY), {
      startDate: '2026-12-10',
      endDate: TODAY,
    });
  });

  test('yearly starts on January 1', () => {
    assert.deepEqual(getPresetDateRange('yearly', TODAY), {
      startDate: '2026-01-01',
      endDate: TODAY,
    });
  });
});

describe('normalizeReportDateRange', () => {
  test('falls back to the current clinic month when both dates are blank', () => {
    assert.deepEqual(normalizeReportDateRange('', '', TODAY), {
      startDate: '2026-12-01',
      endDate: TODAY,
    });
  });

  test('fills only the missing boundaries', () => {
    assert.deepEqual(normalizeReportDateRange('2026-12-05', '', TODAY), {
      startDate: '2026-12-05',
      endDate: TODAY,
    });
    assert.deepEqual(normalizeReportDateRange(undefined, '2026-12-10', TODAY), {
      startDate: '2026-12-01',
      endDate: '2026-12-10',
    });
  });

  test('trims valid provided date keys', () => {
    assert.deepEqual(normalizeReportDateRange(' 2026-12-02 ', ' 2026-12-08 ', TODAY), {
      startDate: '2026-12-02',
      endDate: '2026-12-08',
    });
  });
});

describe('isValidSavedReportRange', () => {
  test('accepts valid clinic-local ranges including future dates', () => {
    assert.equal(isValidSavedReportRange('2026-12-01', TODAY), true);
    assert.equal(isValidSavedReportRange('2026-12-01', '2027-01-15'), true);
    assert.equal(isValidSavedReportRange('2027-01-01', '2027-01-15'), true);
  });

  test('rejects blank, reversed, or invalid ranges', () => {
    assert.equal(isValidSavedReportRange('', TODAY), false);
    assert.equal(isValidSavedReportRange('2026-12-10', '2026-12-01'), false);
    assert.equal(isValidSavedReportRange('2026-13-01', TODAY), false);
  });
});

describe('detectReportPreset', () => {
  test('detects the monthly preset from a saved range', () => {
    assert.equal(detectReportPreset('2026-12-01', TODAY, TODAY), 'monthly');
  });

  test('returns custom for a range that matches no preset', () => {
    assert.equal(detectReportPreset('2026-12-02', '2026-12-08', TODAY), 'custom');
  });
});
