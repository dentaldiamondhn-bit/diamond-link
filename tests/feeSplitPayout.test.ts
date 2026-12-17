import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  isFeeSplitManagerRole,
  parseFeeSplitPayoutUpdate,
  resolvePayoutMethodForDisplay,
} from '../src/lib/feeSplitPayout.ts';

describe('feeSplitPayout helpers', () => {
  test('allows admin, master_admin, and doctor roles', () => {
    assert.equal(isFeeSplitManagerRole('admin'), true);
    assert.equal(isFeeSplitManagerRole('master_admin'), true);
    assert.equal(isFeeSplitManagerRole('DOCTOR'), true);
    assert.equal(isFeeSplitManagerRole('staff'), false);
    assert.equal(isFeeSplitManagerRole(null), false);
  });

  test('accepts pagado only with efectivo or transferencia', () => {
    assert.deepEqual(parseFeeSplitPayoutUpdate({
      payout_status: 'pagado',
      payout_method: 'efectivo',
      notes: '  Recibo 123  ',
    }), {
      ok: true,
      data: {
        payout_status: 'pagado',
        payout_method: 'efectivo',
        notes: 'Recibo 123',
      },
    });

    assert.equal(parseFeeSplitPayoutUpdate({
      payout_status: 'pagado',
      payout_method: 'transferencia',
    }).ok, true);

    assert.equal(parseFeeSplitPayoutUpdate({
      payout_status: 'pagado',
      payout_method: 'pendiente',
    }).ok, false);

    assert.equal(parseFeeSplitPayoutUpdate({
      payout_status: 'pagado',
      payout_method: 'cheque',
    }).ok, false);
  });

  test('forces pendiente splits to method pendiente and normalizes blank notes', () => {
    assert.deepEqual(parseFeeSplitPayoutUpdate({
      payout_status: 'pendiente',
      payout_method: 'transferencia',
      notes: '   ',
    }), {
      ok: true,
      data: {
        payout_status: 'pendiente',
        payout_method: 'pendiente',
        notes: null,
      },
    });

    const omittedNotes = parseFeeSplitPayoutUpdate({ payout_status: 'pendiente' });
    assert.equal(omittedNotes.ok, true);
    if (omittedNotes.ok) {
      assert.equal(omittedNotes.data.payout_method, 'pendiente');
      assert.equal(omittedNotes.data.notes, undefined);
    }
  });

  test('rejects missing status and non-string notes', () => {
    assert.equal(parseFeeSplitPayoutUpdate({}).ok, false);
    assert.equal(parseFeeSplitPayoutUpdate(null).ok, false);
    assert.equal(parseFeeSplitPayoutUpdate({
      payout_status: 'pagado',
      payout_method: 'efectivo',
      notes: 42,
    }).ok, false);
  });

  test('maps legacy cheque rows to a safe payout method for display', () => {
    assert.equal(resolvePayoutMethodForDisplay('pagado', 'cheque'), 'efectivo');
    assert.equal(resolvePayoutMethodForDisplay('pagado', 'transferencia'), 'transferencia');
    assert.equal(resolvePayoutMethodForDisplay('pendiente', 'transferencia'), 'pendiente');
  });
});
