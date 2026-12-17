import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { formatNumber, parseAmountInput } from '../utils/currencyUtils.ts';

describe('parseAmountInput', () => {
  test('strips commas from formatted amounts', () => {
    assert.equal(parseAmountInput('6,500.00'), 6500);
    assert.equal(parseAmountInput('4,000.50'), 4000.5);
  });

  test('parses raw numeric drafts', () => {
    assert.equal(parseAmountInput('6500.'), 6500);
    assert.equal(parseAmountInput('.5'), 0.5);
  });

  test('returns null for blank or malformed input', () => {
    assert.equal(parseAmountInput(''), null);
    assert.equal(parseAmountInput('.'), null);
    assert.equal(parseAmountInput('abc'), null);
  });
});

describe('formatNumber', () => {
  test('formats amounts as x,xxx.xx', () => {
    assert.equal(formatNumber(6500), '6,500.00');
    assert.equal(formatNumber(4000), '4,000.00');
  });
});
