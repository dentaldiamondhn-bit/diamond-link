import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildE164,
  formatPhoneNumber,
  getPhoneFormat,
  getPhonePlaceholder,
  inferCountryCode,
  normalizePhoneToE164,
  splitStoredPhone,
} from '../src/lib/contacts/phoneUtils.ts';

/**
 * Reference implementation of the legacy formatToE164(phone, '+504') from
 * vcard.ts, used to prove normalizePhoneToE164 does not regress Honduras
 * numbers when no country is selected.
 */
function legacyE164(phone: string, cc = '+504'): string {
  const cleaned = phone.trim();
  if (!cleaned) return '';
  if (cleaned.startsWith('+')) return '+' + cleaned.slice(1).replace(/[^\d]/g, '');
  if (cleaned.startsWith('00')) return '+' + cleaned.slice(2).replace(/[^\d]/g, '');
  const digits = cleaned.replace(/[^\d]/g, '');
  if (!digits) return '';
  const c = cc.replace(/[^\d]/g, '');
  if (digits.length <= 8) return `+${c}${digits}`;
  if (digits.startsWith(c)) return `+${digits}`;
  return `+${digits}`;
}

describe('per-country masks', () => {
  test('Honduras groups XXXX-XXXX', () => {
    assert.equal(formatPhoneNumber('99999999', '504'), '9999-9999');
    assert.equal(formatPhoneNumber('9999', '504'), '9999');
  });

  test('USA/Canada groups (XXX) XXX-XXXX', () => {
    assert.equal(formatPhoneNumber('5048855983', '1'), '(504) 885-5983');
  });

  test('Mexico groups XXX-XXX-XXXX', () => {
    assert.equal(formatPhoneNumber('5512345678', '52'), '551-234-5678');
  });

  test('Spain groups XXX XXX XXX', () => {
    assert.equal(formatPhoneNumber('666123456', '34'), '666 123 456');
  });

  test('placeholders follow the country', () => {
    assert.equal(getPhonePlaceholder('504'), 'XXXX-XXXX');
    assert.equal(getPhonePlaceholder('1'), '(XXX) XXX-XXXX');
  });

  test('unknown calling codes pass through without truncation', () => {
    assert.equal(getPhoneFormat('999').format('123456789012345678'), '123456789012345');
  });
});

describe('inferCountryCode', () => {
  test('longest calling code wins', () => {
    assert.equal(inferCountryCode('+504 9999-9999'), '504');
    assert.equal(inferCountryCode('+1 (504) 885-5983'), '1');
    assert.equal(inferCountryCode('+52 55 1234 5678'), '52');
    assert.equal(inferCountryCode('+34666123456'), '34');
    assert.equal(inferCountryCode('+5491123456789'), '54');
    assert.equal(inferCountryCode('+573001234567'), '57');
  });

  test('returns null when no known code prefixes the digits', () => {
    assert.equal(inferCountryCode('9999-9999'), null);
    assert.equal(inferCountryCode('+99812345678'), null);
  });
});

describe('splitStoredPhone', () => {
  test('splits E.164 into country + masked national number', () => {
    assert.deepEqual(splitStoredPhone('+50499999999'), { country: '504', national: '9999-9999' });
    assert.deepEqual(splitStoredPhone('+15048855983'), { country: '1', national: '(504) 885-5983' });
    assert.deepEqual(splitStoredPhone('+525512345678'), { country: '52', national: '551-234-5678' });
  });

  test('legacy local display form round-trips', () => {
    assert.deepEqual(splitStoredPhone('+504 9999-9999'), { country: '504', national: '9999-9999' });
    assert.deepEqual(splitStoredPhone('9999-9999', '504'), { country: '504', national: '9999-9999' });
  });

  test('an 8-digit local number starting with 504 is not stripped', () => {
    assert.deepEqual(splitStoredPhone('50412345'), { country: '504', national: '5041-2345' });
  });

  test('stored country wins only when the digits agree', () => {
    assert.deepEqual(splitStoredPhone('+15048855983', '1'), { country: '1', national: '(504) 885-5983' });
    assert.deepEqual(splitStoredPhone('+50499999999', '1'), { country: '504', national: '9999-9999' });
  });

  test('empty input falls back to Honduras', () => {
    assert.deepEqual(splitStoredPhone(null), { country: '504', national: '' });
  });
});

describe('buildE164', () => {
  test('concatenates country code and national digits', () => {
    assert.equal(buildE164('9999-9999', '504'), '+50499999999');
    assert.equal(buildE164('(504) 885-5983', '1'), '+15048855983');
  });

  test('empty national number yields empty string', () => {
    assert.equal(buildE164('', '504'), '');
  });
});

describe('normalizePhoneToE164', () => {
  test('reproduces the legacy Honduras behavior digit-for-digit', () => {
    const inputs = [
      '99999999',
      '50499999999',
      '+504 9999-9999',
      '0050499999999',
      '1234567890',
      '50412345',
      '5041234567',
      '504123456789',
      '999999999',
      '1234567890123456789',
      '',
      '9999-9999',
    ];
    for (const input of inputs) {
      assert.equal(normalizePhoneToE164(input, '504'), legacyE164(input), `parity for ${JSON.stringify(input)}`);
    }
  });

  test('handles non-Honduras national numbers', () => {
    assert.equal(normalizePhoneToE164('5048855983', '1'), '+15048855983');
    assert.equal(normalizePhoneToE164('15048855983', '1'), '+15048855983');
    assert.equal(normalizePhoneToE164('5512345678', '52'), '+525512345678');
  });

  test('explicit E.164 input is kept as-is', () => {
    assert.equal(normalizePhoneToE164('+50499999999', '52'), '+50499999999');
  });
});

describe('display rendering (formatPhoneDisplay logic)', () => {
  function display(phone: string): string {
    const e164 = normalizePhoneToE164(phone);
    if (!e164) return phone;
    const digits = e164.slice(1);
    const cc = inferCountryCode(digits);
    if (!cc) return e164;
    if (!digits.startsWith(cc)) return e164;
    const national = digits.slice(cc.length);
    if (!national) return e164;
    return `+${cc} ${getPhoneFormat(cc).format(national)}`;
  }

  test('Honduras rendering is unchanged', () => {
    assert.equal(display('+50499999999'), '+504 9999-9999');
    assert.equal(display('9999-9999'), '+504 9999-9999');
  });

  test('other known countries get their mask', () => {
    assert.equal(display('+15048855983'), '+1 (504) 885-5983');
    assert.equal(display('+525512345678'), '+52 551-234-5678');
  });

  test('unknown calling codes stay raw E.164', () => {
    assert.equal(display('+99812345678'), '+99812345678');
  });
});