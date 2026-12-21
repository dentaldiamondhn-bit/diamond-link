import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const path = 'supabase/migrations/20261220020000_gift_certificate_purchaser_phone.sql';
const sql = readFileSync(path, 'utf8').toLowerCase().replace(/\s+/g, ' ');

const ISSUE_SIGNATURE =
  'public.issue_gift_certificate(text, public.gift_certificate_coverage_type, integer, text, numeric, text, text, text, text, text, timestamptz, text)';

test('adds purchaser_phone with an E.164 format check', () => {
  assert.match(sql, /alter table public\.gift_certificates add column if not exists purchaser_phone text/);
  assert.ok(
    sql.includes("purchaser_phone ~ '^\\+[1-9]\\d{6,14}$'"),
    'the column must carry the E.164 check constraint',
  );
});

test('recreates the issuance RPC with the phone parameter and re-locks its privileges', () => {
  assert.match(sql, /drop function if exists public\.issue_gift_certificate/);
  assert.match(sql, /create or replace function public\.issue_gift_certificate/);
  assert.match(sql, /p_purchaser_phone text default null/);
  assert.match(sql, /invalid_phone/);
  assert.match(sql, new RegExp(`revoke all on function ${ISSUE_SIGNATURE.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} from public, anon, authenticated`));
  assert.match(sql, new RegExp(`grant execute on function ${ISSUE_SIGNATURE.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} to service_role`));
});
