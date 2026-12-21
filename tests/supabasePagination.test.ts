import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SUPABASE_MAX_ROWS,
  fetchAllPages,
} from '../src/lib/supabase/pagination.ts';

describe('fetchAllPages', () => {
  test('collects every row beyond the Supabase 1000-row cap', async () => {
    const total = 1390;
    const rows = Array.from({ length: total }, (_, i) => i);
    const requestedRanges: Array<[number, number]> = [];

    const result = await fetchAllPages(async (from, to) => {
      requestedRanges.push([from, to]);
      return rows.slice(from, to + 1);
    });

    assert.equal(SUPABASE_MAX_ROWS, 1000);
    assert.equal(result.length, total);
    assert.deepEqual(requestedRanges, [
      [0, 999],
      [1000, 1999],
    ]);
    assert.deepEqual(result, rows);
  });

  test('requests one extra empty page when the total is an exact page multiple', async () => {
    const rows = Array.from({ length: 1000 }, (_, i) => i);
    const requestedRanges: Array<[number, number]> = [];

    const result = await fetchAllPages(async (from, to) => {
      requestedRanges.push([from, to]);
      return rows.slice(from, to + 1);
    });

    assert.equal(result.length, 1000);
    assert.deepEqual(requestedRanges, [
      [0, 999],
      [1000, 1999],
    ]);
  });

  test('returns an empty array when there are no rows', async () => {
    const requestedRanges: Array<[number, number]> = [];

    const result = await fetchAllPages(async (from, to) => {
      requestedRanges.push([from, to]);
      return [];
    });

    assert.deepEqual(result, []);
    assert.deepEqual(requestedRanges, [[0, 999]]);
  });

  test('propagates fetch errors instead of returning partial data', async () => {
    let calls = 0;

    await assert.rejects(
      fetchAllPages(async () => {
        calls += 1;
        throw new Error('boom');
      }),
      /boom/,
    );
    assert.equal(calls, 1);
  });
});
