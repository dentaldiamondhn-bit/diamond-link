import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const path = 'supabase/migrations/20261220000000_gift_certificates.sql';
const sql = readFileSync(path, 'utf8').toLowerCase().replace(/\s+/g, ' ');

test('creates fail-closed certificate tables with required uniqueness and state checks', () => {
  assert.match(sql, /create type public\.gift_certificate_status as enum/);
  assert.match(sql, /create type public\.gift_certificate_coverage_type as enum/);
  for (const value of ['active', 'redeemed', 'expired', 'cancelled']) assert.ok(sql.includes(`'${value}'`));
  assert.match(sql, /create table public\.gift_certificates/);
  assert.match(sql, /create table public\.gift_certificate_folio_counters/);
  assert.match(sql, /token text not null unique/);
  assert.match(sql, /folio text not null unique/);
  assert.match(sql, /issuance_payment_id uuid not null unique/);
  assert.match(sql, /redemption_payment_id uuid unique/);
  assert.match(sql, /alter table public\.gift_certificates enable row level security/);
  assert.match(sql, /alter table public\.gift_certificate_folio_counters enable row level security/);
  assert.doesNotMatch(sql, /create policy[^;]+on public\.gift_certificates/);
  assert.doesNotMatch(sql, /create policy[^;]+on public\.gift_certificate_folio_counters/);
  assert.match(sql, /revoke all on table public\.gift_certificates from anon, authenticated/);
  assert.match(sql, /revoke all on table public\.gift_certificate_folio_counters from anon, authenticated/);
});

test('defines service-only atomic issuance and redemption RPCs', () => {
  assert.match(sql, /create or replace function public\.issue_gift_certificate/);
  assert.match(sql, /create or replace function public\.redeem_gift_certificate/);
  assert.match(sql, /create or replace function public\.expire_gift_certificates/);
  assert.match(sql, /insert into public\.gift_certificate_folio_counters/);
  assert.match(sql, /on conflict \(year\) do update/);
  assert.match(sql, /select \* into v_certificate from public\.gift_certificates where id = p_certificate_id for update/);
  assert.match(sql, /gift_certificate_not_active/);
  assert.match(sql, /gift_certificate_expired/);
  assert.match(sql, /expires_at <= v_redeemed_at/);
  assert.match(sql, /interval '90 days'/);
  assert.match(sql, /least\(v_certificate\.coverage_amount_hnl, p_treatment_total_hnl\)/);
  assert.match(sql, /greatest\(0, v_certificate\.coverage_amount_hnl - p_treatment_total_hnl\)/);
  assert.match(sql, /metodo_pago[\s\S]*'gift_certificate'/);
  assert.match(sql, /insert into public\.patient_credits/);
  assert.match(sql, /'pending_firma'|'pendiente_firma'/);
  assert.match(sql, /revoke all on function public\.issue_gift_certificate[^;]+from public, anon, authenticated/);
  assert.match(sql, /revoke all on function public\.redeem_gift_certificate[^;]+from public, anon, authenticated/);
  assert.match(sql, /grant execute on function public\.issue_gift_certificate[^;]+to service_role/);
  assert.match(sql, /grant execute on function public\.redeem_gift_certificate[^;]+to service_role/);
});
