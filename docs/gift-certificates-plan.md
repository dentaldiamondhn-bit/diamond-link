# Digital Gift Certificates Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a secure, admin-managed Digital Gift Certificate system with HNL issuance, QR verification, one-time redemption into completed treatments and accounting, lifecycle controls, downloadable JPG/PDF certificates, and WhatsApp sharing.

**Architecture:** A server-only certificate repository calls atomic PostgreSQL RPCs through `createServerServiceClient()` after Clerk admin gates; gift tables fail closed under RLS. Pure domain modules own validation, effective status, redemption math, fee splits, view models, and dashboard aggregation so they can be tested without a browser or database. Issuance records real cash in `payments`; redemption records a capped `gift_certificate` settlement payment excluded from cash reports but included in honorarios attribution. Authenticated admin UI lives in a new Dashboard tab, while `/verificar/gift/[token]` is a public, token-gated verification page.

**Tech Stack:** Next.js 15 App Router, React 18, TypeScript, Tailwind CSS, Clerk, Supabase PostgreSQL, Node 24 test runner, Canvas 2D, `qrcode`, `jspdf`, `zod`, `lucide-react`.

**Spec:** User-provided Digital Gift Certificates brief in the planning conversation (no repository spec file exists).

## Global Constraints

- All monetary amounts for certificates and redemptions are HNL (`numeric(10,2)`, rounded to cents). Catalog prices in USD are normalized through `currencyConversionService` (existing fixed fallback `1 USD = 24.5 HNL`).
- Certificate expiry is 90 days from `issued_at`. A single courtesy extension adds 30 days using `GREATEST(now, expires_at)` as its base. Cancelled, redeemed, and already-extended certificates cannot be extended.
- Accepted issuance payment methods are exactly `efectivo`, `transferencia`, and `tarjeta_pos`. `gift_certificate` is an internal redemption settlement method and must never be offered in issuance forms.
- QR verification URLs use `/verificar/gift/<token>`. Resolve the canonical origin from `NEXT_PUBLIC_APP_URL`, falling back to `https://app.dentaldiamondhn.com`; never derive the printed URL from request `Host`.
- Tokens are 32 random bytes encoded as 43-character base64url. Public lookup returns a generic not-found response for malformed, unknown, or invalid lookup inputs and never returns internal UUIDs, payment IDs, tokens in DTOs, or actor IDs.
- Admin APIs require `requireAdmin()` from `src/lib/apiClerk.ts`. Public verification has no Clerk auth. New tables enable RLS and have no permissive policies; direct anon/authenticated table and RPC privileges are revoked.
- Clinic-local dates use `America/Tegucigalpa`. The completed-treatment `fecha_cita` is the clinic-local date of `redeemed_at`.
- Keep the exact legal copy on certificates: `No reembolsable ni canjeable por efectivo. Requiere cita previa vía WhatsApp al +504 9498-5346. Válido únicamente con código QR activo. Si el tratamiento elegido requiere una evaluación previa, esta se incluirá sin costo.`
- Dashboard integration is admin-only (`userRole === 'admin'`). UI must be responsive, keyboard accessible, and support light and dark themes.
- No new npm dependencies. Use installed `qrcode`, `jspdf`, `zod`, and `lucide-react`.
- The worktree already contains unrelated modified/untracked report-export files. Preserve them. Never stage `probe.mjs`, `src/lib/reports/exportChartImages.ts`, `tests/exportChartImages.test.ts`, unrelated changes in `src/lib/utils/exportReportToExcel.ts`, `components/reports/ExportStudioPreview.tsx`, `tests/exportStudio.test.ts`, or `tests/reportExports.test.ts`, or unrelated hunks in `src/services/reportsService.ts`, `src/lib/reports/exportStudio.ts`, `src/lib/reports/reportExports.ts`, or `components/reports/ExportReportStudioModal.tsx`.
- Existing logo asset is missing. The image tool cannot copy the uploaded attachment automatically; the human must save it as `public/images/diamond-logo.png` before visual acceptance.

## File Map

- `supabase/migrations/20261220000000_gift_certificates.sql`: enums, certificate/counter tables, indexes, RLS, revokes, trigger-safe RPCs.
- `src/lib/giftCertificates/types.ts`: record, DTO, render model, input/result types.
- `src/lib/giftCertificates/constants.ts`: copy, expiry, methods, dimensions, canonical URL fallback, status labels.
- `src/lib/giftCertificates/domain.ts`: status, dates, redemption math, extension/cancel predicates, view-model builders.
- `src/lib/giftCertificates/validation.ts`: `zod` issue/redeem/cancel schemas.
- `src/lib/giftCertificates/token.ts`: secure token generation and format guard.
- `src/lib/giftCertificates/accounting.ts`: HNL fee-split computation.
- `src/lib/giftCertificates/presentation.ts`: render models, WhatsApp text/share URL, and export filenames.
- `src/lib/giftCertificates/dashboard.ts`: admin summary and search/filter helpers.
- `src/lib/giftCertificates/errors.ts`: domain error class and safe HTTP mapping.
- `src/lib/giftCertificates/serverRepository.ts`: `server-only` Supabase service-role data access and RPC orchestration.
- `src/lib/giftCertificates/canvasRenderer.ts`: deterministic 1080×1920 certificate drawing.
- `src/lib/giftCertificates/qr.ts`, `download.ts`: QR data URL creation, JPG/PDF raster exports.
- `src/services/giftCertificateService.ts`: browser fetch wrapper for admin/public APIs.
- `src/lib/reports/nonCash.ts`: shared non-cash reference predicate for report widgets/exports.
- `app/api/gift-certificates/...`: admin list/issue, public verify, redeem, extend, cancel routes.
- `app/verificar/gift/[token]/page.tsx`: public verification page.
- `components/gift-certificates/...`: dashboard panel, table, KPIs, dialogs, live canvas, verification card.
- `middleware.ts`: mark `/verificar/(.*)` public.
- `app/(auth)/dashboard/page.tsx`: admin-only tab switch.
- `src/services/paymentAdvance.ts`, `src/services/paymentService.ts`, `src/services/reportsService.ts`, `app/(auth)/reports/page.tsx`, active report export files: non-cash classification and honorarios handling.

## Review Focus

1. Two simultaneous redemptions of one active certificate: exactly one must succeed; the other receives a conflict and creates no extra treatment, payment, credit, or fee split.
2. Redemption inside the expiry boundary and clinic timezone: `redeemed_at >= expires_at` must fail, `2027-03-21T03:00:00Z` must create `fecha_cita = 2027-03-20`, and extension of an already-expired certificate must provide 30 days from the extension instant.
3. Certificate value versus treatment value: a larger certificate creates exactly one `patient_credits` row for the excess while capping the payment at the treatment total; a smaller certificate leaves the treatment balance payable and never overpays.
4. Reporting: issuance is counted as cash once; redemption settlement is excluded from cash/Cobrado but its configured specialist split remains in honorarios and doctor attribution.
5. Untrusted public input: malformed/unknown tokens, prototype-pollution keys, oversized strings, and direct anon Supabase calls must fail closed without leaking schema, UUIDs, or payment/patient identifiers.
6. Missing logo/font/image or QR generation failure: the admin preview must remain usable, exports must not produce a broken/blank file, and no certificate can be issued with placeholder QR data.

---

### Task 1: Domain Types, Validation, Token, and Redemption Math

**Files:**
- Create: `src/lib/giftCertificates/types.ts`
- Create: `src/lib/giftCertificates/constants.ts`
- Create: `src/lib/giftCertificates/domain.ts`
- Create: `src/lib/giftCertificates/validation.ts`
- Create: `src/lib/giftCertificates/token.ts`
- Test: `tests/giftCertificateDomain.test.ts`

**Interfaces:**
- Consumes: `Currency` and `formatCurrencySimple` from `src/utils/currencyUtils.ts`; `zod`.
- Produces:
  - `GiftCertificateStatus = 'active' | 'redeemed' | 'expired' | 'cancelled'`
  - `GiftCertificateCoverageType = 'treatment' | 'fixed_amount'`
  - `GiftCertificatePaymentMethod = 'efectivo' | 'transferencia' | 'tarjeta_pos'`
  - `GiftCertificateRecord`, `PublicGiftCertificate`, `GiftRedemptionAmounts`
  - `effectiveGiftCertificateStatus(record: Pick<GiftCertificateRecord, 'status' | 'expires_at'>, now?: Date): GiftCertificateStatus`
  - `calculateGiftRedemption(certificateAmountHnl: number, treatmentTotalHnl: number): GiftRedemptionAmounts`
  - `clinicDateKeyFromInstant(value: string | Date): string`
  - `formatGiftCertificateDate(value: string | Date): string`
  - `formatGiftAmount(amountHnl: number): string`
  - `buildGiftCertificateVerificationUrl(token: string, baseUrl?: string): string`
  - `formatGiftCertificateFolio(year: number, sequence: number): string`
  - `createGiftCertificateToken(): string`, `isGiftCertificateToken(value: string): boolean`
  - `issueGiftCertificateSchema`, `redeemGiftCertificateSchema`, `cancelGiftCertificateSchema` and inferred input types.
  - `toPublicGiftCertificate(record: GiftCertificateRecord, now?: Date): PublicGiftCertificate`

- [ ] **Step 1: Write the failing domain test**

Create `tests/giftCertificateDomain.test.ts`:

```ts
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  GIFT_CERTIFICATE_DEFAULT_BASE_URL,
  GIFT_CERTIFICATE_EXPIRY_DAYS,
  GIFT_CERTIFICATE_EXTENSION_DAYS,
  GIFT_CERTIFICATE_LEGAL_COPY,
  GIFT_CERTIFICATE_PAYMENT_METHODS,
} from '../src/lib/giftCertificates/constants.ts';
import {
  buildGiftCertificateVerificationUrl,
  calculateGiftRedemption,
  clinicDateKeyFromInstant,
  effectiveGiftCertificateStatus,
  formatGiftAmount,
  formatGiftCertificateDate,
  formatGiftCertificateFolio,
  toPublicGiftCertificate,
} from '../src/lib/giftCertificates/domain.ts';
import {
  cancelGiftCertificateSchema,
  issueGiftCertificateSchema,
  redeemGiftCertificateSchema,
} from '../src/lib/giftCertificates/validation.ts';
import {
  createGiftCertificateToken,
  isGiftCertificateToken,
} from '../src/lib/giftCertificates/token.ts';

const record = {
  id: '9fca9e2a-5412-4c6d-87f2-8e94c0c9f222',
  token: 'a'.repeat(43),
  folio: 'CDD-GIFT-2026-0007',
  status: 'active' as const,
  coverage_type: 'fixed_amount' as const,
  treatment_id: null,
  treatment_name: null,
  coverage_amount_hnl: 2000,
  beneficiary_name: 'María López',
  purchaser_name: 'Juan Pérez',
  dedication: 'Feliz cumpleaños',
  payment_method: 'efectivo' as const,
  issued_at: '2026-12-20T18:00:00.000Z',
  expires_at: '2027-03-20T18:00:00.000Z',
  issued_by: 'user_admin',
  issuance_payment_id: '2bd06111-aa40-4140-aeb7-c369f8411311',
  redeemed_at: null,
  redemption_patient_id: null,
  redemption_patient_name: null,
  redemption_treatment_id: null,
  redemption_treatment_name: null,
  redemption_payment_id: null,
  redeemed_by: null,
  extended_at: null,
  extended_by: null,
  cancelled_at: null,
  cancelled_by: null,
  cancellation_reason: null,
  created_at: '2026-12-20T18:00:00.000Z',
  updated_at: '2026-12-20T18:00:00.000Z',
};

describe('gift certificate domain', () => {
  test('pins expiry, extension, accepted methods, dimensions and legal copy', () => {
    assert.equal(GIFT_CERTIFICATE_EXPIRY_DAYS, 90);
    assert.equal(GIFT_CERTIFICATE_EXTENSION_DAYS, 30);
    assert.deepEqual([...GIFT_CERTIFICATE_PAYMENT_METHODS], ['efectivo', 'transferencia', 'tarjeta_pos']);
    assert.equal(GIFT_CERTIFICATE_DEFAULT_BASE_URL, 'https://app.dentaldiamondhn.com');
    assert.equal(
      GIFT_CERTIFICATE_LEGAL_COPY,
      'No reembolsable ni canjeable por efectivo. Requiere cita previa vía WhatsApp al +504 9498-5346. Válido únicamente con código QR activo. Si el tratamiento elegido requiere una evaluación previa, esta se incluirá sin costo.',
    );
  });

  test('treats expiry as inclusive and preserves non-active states', () => {
    const before = new Date('2027-03-20T17:59:59.999Z');
    const atExpiry = new Date('2027-03-20T18:00:00.000Z');
    assert.equal(effectiveGiftCertificateStatus(record, before), 'active');
    assert.equal(effectiveGiftCertificateStatus(record, atExpiry), 'expired');
    assert.equal(effectiveGiftCertificateStatus({ ...record, status: 'redeemed' }, atExpiry), 'redeemed');
    assert.equal(effectiveGiftCertificateStatus({ ...record, status: 'cancelled' }, atExpiry), 'cancelled');
  });

  test('calculates applied value, excess credit and remaining balance to cents', () => {
    assert.deepEqual(calculateGiftRedemption(1000, 1500), {
      appliedAmountHnl: 1000,
      excessCreditHnl: 0,
      remainingBalanceHnl: 500,
    });
    assert.deepEqual(calculateGiftRedemption(2000, 700.5), {
      appliedAmountHnl: 700.5,
      excessCreditHnl: 1299.5,
      remainingBalanceHnl: 0,
    });
    assert.deepEqual(calculateGiftRedemption(100, 0), {
      appliedAmountHnl: 0,
      excessCreditHnl: 100,
      remainingBalanceHnl: 0,
    });
  });

  test('uses Honduras local dates for verification and certificate text', () => {
    assert.equal(clinicDateKeyFromInstant('2027-03-21T03:00:00.000Z'), '2027-03-20');
    assert.equal(clinicDateKeyFromInstant('2027-03-20T06:00:00.000Z'), '2027-03-20');
    assert.equal(formatGiftCertificateDate('2027-03-20T03:30:00.000Z'), '19 de marzo de 2027');
    assert.equal(formatGiftAmount(1234.5), 'L 1,234.50');
  });

  test('validates coverage discriminants, payment methods and bounded text', () => {
    const treatment = issueGiftCertificateSchema.safeParse({
      coverageType: 'treatment',
      treatmentId: 12,
      beneficiaryName: 'María López',
      purchaserName: 'Juan Pérez',
      dedication: 'Con cariño',
      paymentMethod: 'tarjeta_pos',
    });
    assert.equal(treatment.success, true);
    const fixed = issueGiftCertificateSchema.safeParse({
      coverageType: 'fixed_amount',
      amountHnl: 2500.5,
      beneficiaryName: 'María López',
      purchaserName: 'Juan Pérez',
      paymentMethod: 'transferencia',
    });
    assert.equal(fixed.success, true);
    assert.equal(issueGiftCertificateSchema.safeParse({
      coverageType: 'fixed_amount',
      amountHnl: 100,
      beneficiaryName: 'María',
      purchaserName: 'Juan',
      paymentMethod: 'cheque',
    }).success, false);
    assert.equal(issueGiftCertificateSchema.safeParse({
      coverageType: 'fixed_amount',
      amountHnl: 0,
      beneficiaryName: 'María',
      purchaserName: 'Juan',
      paymentMethod: 'efectivo',
    }).success, false);
    assert.equal(issueGiftCertificateSchema.safeParse({
      coverageType: 'treatment',
      treatmentId: 12,
      beneficiaryName: 'María',
      purchaserName: 'Juan',
      paymentMethod: 'efectivo',
      amountHnl: 50,
    }).success, false);
    assert.equal(issueGiftCertificateSchema.safeParse({
      coverageType: 'fixed_amount',
      amountHnl: 100.001,
      beneficiaryName: 'María',
      purchaserName: 'Juan',
      paymentMethod: 'efectivo',
    }).success, false);
    assert.equal(redeemGiftCertificateSchema.safeParse({
      patientId: '2bd06111-aa40-4140-aeb7-c369f8411311',
      treatmentId: 12,
      doctorId: '5bd06111-aa40-4140-aeb7-c369f8411555',
    }).success, true);
    assert.equal(cancelGiftCertificateSchema.safeParse({ reason: '   ' }).success, false);
    assert.equal(issueGiftCertificateSchema.safeParse({
      coverageType: 'fixed_amount',
      amountHnl: 100,
      beneficiaryName: 'x'.repeat(121),
      purchaserName: 'Juan',
      paymentMethod: 'efectivo',
    }).success, false);
    assert.equal(issueGiftCertificateSchema.safeParse({
      coverageType: 'fixed_amount',
      amountHnl: 100,
      beneficiaryName: 'María',
      purchaserName: 'Juan',
      dedication: 'x'.repeat(241),
      paymentMethod: 'efectivo',
    }).success, false);
    const polluted = JSON.parse('{"__proto__":{"polluted":true},"coverageType":"fixed_amount","amountHnl":100,"beneficiaryName":"María","purchaserName":"Juan","paymentMethod":"efectivo"}');
    assert.equal(issueGiftCertificateSchema.safeParse(polluted).success, false);
    assert.equal(({} as { polluted?: boolean }).polluted, undefined);
  });

  test('generates opaque base64url tokens and strict folios', () => {
    const a = createGiftCertificateToken();
    const b = createGiftCertificateToken();
    assert.match(a, /^[A-Za-z0-9_-]{43}$/);
    assert.equal(isGiftCertificateToken(a), true);
    assert.notEqual(a, b);
    assert.equal(isGiftCertificateToken('abc'), false);
    assert.equal(formatGiftCertificateFolio(2026, 7), 'CDD-GIFT-2026-0007');
    assert.throws(() => formatGiftCertificateFolio(2026, 0));
    assert.throws(() => formatGiftCertificateFolio(2026, 10000));
  });

  test('builds canonical verification URLs and rejects malformed tokens', () => {
    const token = 'a'.repeat(43);
    assert.equal(
      buildGiftCertificateVerificationUrl(token, 'https://example.test/'),
      `https://example.test/verificar/gift/${token}`,
    );
    assert.equal(buildGiftCertificateVerificationUrl(token), `https://app.dentaldiamondhn.com/verificar/gift/${token}`);
    assert.throws(() => buildGiftCertificateVerificationUrl('bad/token', 'https://example.test'));
  });

  test('public DTO exposes only verification fields and effective status', () => {
    const dto = toPublicGiftCertificate(record, new Date('2027-03-21T00:00:00.000Z'));
    assert.equal(dto.status, 'expired');
    assert.equal(dto.folio, record.folio);
    assert.equal(dto.beneficiaryName, record.beneficiary_name);
    assert.equal('id' in dto, false);
    assert.equal('token' in dto, false);
    assert.equal('purchaserName' in dto, false);
    assert.equal('issuancePaymentId' in dto, false);
    assert.equal('redemptionPaymentId' in dto, false);
    assert.equal('redeemedPatientId' in dto, false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/giftCertificateDomain.test.ts`
Expected: FAIL because the gift-certificate modules do not exist.

- [ ] **Step 3: Implement the domain modules**

Exact values and signatures:

- `constants.ts`: export the constants asserted above plus `GIFT_CERTIFICATE_REDEMPTION_METHOD = 'gift_certificate'`, `GIFT_CERTIFICATE_TIME_ZONE = 'America/Tegucigalpa'`, `GIFT_CERTIFICATE_WIDTH = 1080`, `GIFT_CERTIFICATE_HEIGHT = 1920`, `GIFT_CERTIFICATE_MAX_AMOUNT_HNL = 99999999.99`, `GIFT_CERTIFICATE_FOOTER = 'Clínica Dental Diamond · San Pedro Sula, Honduras'`, `GIFT_CERTIFICATE_CONTACT = 'WhatsApp +504 9498-5346 · www.dentaldiamondhn.com'`, and status labels `{ active: 'Activa', redeemed: 'Redimida', expired: 'Vencida', cancelled: 'Cancelada' }`.
- `types.ts`: define the `record` shape used by the test with snake_case database fields. `GiftRedemptionAmounts` has `{ appliedAmountHnl; excessCreditHnl; remainingBalanceHnl }`. `PublicGiftCertificate` has `{ folio; status; beneficiaryName; coverageType; treatmentName; coverageAmountHnl; issuedAt; expiresAt; redeemedAt; redeemedPatientName; redeemedTreatmentName }`.
- `domain.ts`:
  - Round money with `Math.round(value * 100) / 100`; reject non-finite/negative inputs by treating them as `0`.
  - `effectiveGiftCertificateStatus` compares `Date.parse(expires_at) <= now.getTime()`.
  - `calculateGiftRedemption` caps applied at treatment total, derives excess from certificate minus total, and clamps all values at zero.
  - `clinicDateKeyFromInstant` uses `Intl.DateTimeFormat('en-CA', { timeZone: 'America/Tegucigalpa', year: 'numeric', month: '2-digit', day: '2-digit' })`; `formatGiftCertificateDate` maps that `YYYY-MM-DD` key through a fixed Spanish month-name array.
  - `formatGiftAmount` calls `formatCurrencySimple(amountHnl, 'HNL')`.
  - `buildGiftCertificateVerificationUrl` accepts only an origin URL with `https:` (or `http:` only for `localhost`/`127.0.0.1`), removes a trailing slash, validates the token, and appends `/verificar/gift/${token}`.
  - `formatGiftCertificateFolio` pads sequence to 4 digits and throws outside `1..9999`.
  - `toPublicGiftCertificate` maps only the public fields and applies effective expiry.
- `validation.ts`: strict `zod` objects. Names are trimmed, 1–120 characters; dedication trims, max 240, and empty string becomes `undefined`; fixed amount is finite, at least `0.01`, at most `99999999.99`, and exactly two decimal places (within `1e-7`). Treatment input cannot include `amountHnl`; fixed input cannot include `treatmentId`. Redeem IDs must be UUIDs and treatment ID a positive integer. Cancel reason trims and is 3–240 characters.
- `token.ts`: use `randomBytes(32).toString('base64url')`; `isGiftCertificateToken` tests the exact 43-character regex.

- [ ] **Step 4: Run domain tests**

Run: `node --test tests/giftCertificateDomain.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/giftCertificates tests/giftCertificateDomain.test.ts
git commit -m "feat: add gift certificate domain rules"
```

---

### Task 2: Atomic Database Schema and RPCs

**Files:**
- Create: `supabase/migrations/20261220000000_gift_certificates.sql`
- Test: `tests/giftCertificateMigration.test.ts`

**Interfaces:**
- Produces database contract used by Task 3 and Task 4:
  - `public.issue_gift_certificate(p_token text, p_coverage_type public.gift_certificate_coverage_type, p_treatment_id integer, p_treatment_name text, p_coverage_amount_hnl numeric, p_beneficiary_name text, p_purchaser_name text, p_dedication text, p_payment_method text, p_actor_id text, p_issued_at timestamptz DEFAULT NULL) RETURNS public.gift_certificates`
  - `public.redeem_gift_certificate(p_certificate_id uuid, p_actor_id text, p_patient_id uuid, p_treatment_catalog_id integer, p_doctor_id uuid, p_treatment_total_hnl numeric, p_fee_splits jsonb, p_redeemed_at timestamptz DEFAULT NULL) RETURNS jsonb`
  - `public.expire_gift_certificates(p_now timestamptz DEFAULT NULL) RETURNS integer`
  - `extend_gift_certificate` and `cancel_gift_certificate` are added in the lifecycle migration in Task 5.

- [ ] **Step 1: Write the failing migration contract test**

Create `tests/giftCertificateMigration.test.ts`:

```ts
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/giftCertificateMigration.test.ts`
Expected: FAIL with `ENOENT` for the migration file.

- [ ] **Step 3: Implement the migration**

Create the migration with this exact contract:

1. Create enums `public.gift_certificate_status` and `public.gift_certificate_coverage_type`.
2. Create `public.gift_certificate_folio_counters(year integer PRIMARY KEY, last_value integer NOT NULL DEFAULT 0 CHECK (last_value BETWEEN 0 AND 9999), updated_at timestamptz NOT NULL DEFAULT now())`.
3. Create `public.gift_certificates` with:
   - `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
   - unique 43-character `token` check, unique folio check `^CDD-GIFT-[0-9]{4}-[0-9]{4}$`, `status` default `active`
   - coverage fields and shape check: treatment certificates require `treatment_id` and `treatment_name`; fixed certificates require both null; `treatment_id` is integer FK to `public.tratamientos(id) ON DELETE RESTRICT`
   - `coverage_amount_hnl numeric(10,2) NOT NULL CHECK (coverage_amount_hnl > 0)`
   - trimmed beneficiary/purchaser names 1–120 characters; dedication max 240 characters; payment method check for exactly the three accepted methods
   - `issued_at`, `expires_at` with `expires_at > issued_at`, `issued_by text NOT NULL`
   - `issuance_payment_id uuid NOT NULL UNIQUE REFERENCES public.payments(id) ON DELETE RESTRICT`
   - nullable redemption fields: `redeemed_at`, `redemption_patient_id` FK `patients(paciente_id) ON DELETE RESTRICT`, `redemption_patient_name`, `redemption_treatment_id` FK `tratamientos_completados(id) ON DELETE RESTRICT`, `redemption_treatment_name`, `redemption_payment_id uuid UNIQUE REFERENCES public.payments(id) ON DELETE RESTRICT`, `redeemed_by`
   - nullable lifecycle fields: `extended_at`, `extended_by`, `cancelled_at`, `cancelled_by`, `cancellation_reason`
   - `created_at`, `updated_at` timestamps
   - checks making all redemption fields non-null iff `status = 'redeemed'`, all cancellation fields non-null iff `status = 'cancelled'`, and cancellation reason non-blank when present
4. Add indexes on `(status, expires_at)` and `issued_at DESC`, enable RLS on both tables, and create no policies. Revoke all table privileges from `public`, `anon`, and `authenticated` (service role remains able to access).
5. Add a small `set_gift_certificate_updated_at()` trigger on updates.
6. Create `public.issue_gift_certificate(...)` as `SECURITY DEFINER SET search_path = public, pg_temp`:
   - validate nonblank actor, token, positive two-decimal amount, and accepted payment method
   - use `v_issued_at := COALESCE(p_issued_at, now())` and clinic-local year/day derived from `v_issued_at AT TIME ZONE 'America/Tegucigalpa'`
   - upsert the counter atomically with `INSERT ... ON CONFLICT (year) DO UPDATE SET last_value = ... RETURNING last_value`; raise `folio_exhausted` above 9999
   - format `CDD-GIFT-<year>-<lpad sequence>`; insert a treatment-less, patient-less cash payment dated `v_issued_at` with HNL amount, the accepted method, note `Emisión Tarjeta de Regalo <folio>`, and `creado_por = p_actor_id`
   - insert the certificate with `expires_at = v_issued_at + interval '90 days'`, link the payment, and return the certificate row. Any failure rolls back the counter, payment, and certificate together.
7. Create `public.redeem_gift_certificate(...)` as `SECURITY DEFINER SET search_path = public, pg_temp`:
   - validate actor, positive treatment total rounded to cents, and fee-split JSON shape
   - select the certificate `FOR UPDATE`; raise `gift_certificate_not_found` if absent, `gift_certificate_not_active` unless status is `active`, and `gift_certificate_expired` when `expires_at <= v_redeemed_at` (do not update status before raising)
   - load the catalog treatment, patient, and doctor; require the selected catalog treatment to equal `treatment_id` for treatment-specific certificates
   - compute `v_applied := LEAST(coverage_amount_hnl, p_treatment_total_hnl)` and `v_excess := GREATEST(0, coverage_amount_hnl - p_treatment_total_hnl)`
   - insert `public.tratamientos_completados` with patient, clinic-local `fecha_cita`, HNL original/final total equal to `p_treatment_total_hnl`, zero discount, `estado = 'pendiente_firma'`, catalog specialty, and redemption note
   - insert one `public.tratamientos_realizados` item with quantity 1, catalog id/code/name snapshot, HNL original/final prices equal to the treatment total, doctor id/name, timestamps; increment `public.tratamientos.veces_realizado`
   - insert one linked `public.payments` row for `v_applied` HNL with `metodo_pago = 'gift_certificate'`, date `v_redeemed_at`, actor, and note; existing status and fee-split triggers may run
   - if `v_excess > 0`, insert exactly one `patient_credits` row for the excess in HNL tied to the redemption payment/treatment with note naming the folio
   - allow zero or one split object; when present, validate nonnegative amounts whose specialist plus clinic total equals `v_applied`, upsert into `doctor_fee_splits` on `(payment_id, doctor_id)` with `payout_status = 'pendiente'` and `payout_method = 'pendiente'`, and set the treatment link
   - update the locked certificate to `redeemed` with redemption payment/treatment/patient ID, patient name, catalog treatment name, actor, and timestamp
   - return JSONB keys `certificate_id`, `treatment_id`, `payment_id`, `applied_amount_hnl`, `excess_credit_hnl`.
8. Create `public.expire_gift_certificates(p_now timestamptz DEFAULT NULL) RETURNS integer` updating `active` rows with `expires_at <= COALESCE(p_now, now())` to `expired` and returning the affected count.
9. Revoke execute on every new function from `PUBLIC`, `anon`, and `authenticated`; grant execute only to `service_role`.

The SQL must use the existing `payments`, `tratamientos_completados`, `tratamientos_realizados`, `patient_credits`, and `doctor_fee_splits` columns verified in `database/migrations/create_payments_table.sql`, `database/migrations/fix_payment_trigger_ultra_simple.sql`, `database/migrations/add_advance_payments.sql`, `supabase/migrations/20261217000000_doctor_fee_splits.sql`, and `src/services/completedTreatmentService.ts`.

- [ ] **Step 4: Run migration contract tests**

Run: `node --test tests/giftCertificateMigration.test.ts`
Expected: PASS.

- [ ] **Step 5: Validate SQL in staging before deploying**

Run the migration against a disposable/staging Supabase database using the project's normal migration workflow. Confirm the migration applies without syntax/FK errors and that issuing one test certificate creates one HNL payment. Do not run destructive smoke SQL against production.

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/20261220000000_gift_certificates.sql tests/giftCertificateMigration.test.ts
git commit -m "feat: add gift certificate schema and atomic RPCs"
```

---

### Task 3: Server Repository, Public/Admin APIs, and Verification Route Gate

**Files:**
- Create: `src/lib/giftCertificates/errors.ts`
- Create: `src/lib/giftCertificates/serverRepository.ts`
- Create: `src/services/giftCertificateService.ts`
- Create: `app/api/gift-certificates/route.ts`
- Create: `app/api/gift-certificates/verify/[token]/route.ts`
- Modify: `middleware.ts` (add public `/verificar/(.*)`)
- Modify: `.env.local.example` (document `NEXT_PUBLIC_APP_URL`)
- Test: `tests/giftCertificateErrors.test.ts`

**Interfaces:**
- Consumes Task 1 types/validation/token/domain, `createServerServiceClient()` from `src/lib/supabase/server.ts`, `requireAdmin()` from `src/lib/apiClerk.ts`, `currencyConversionService` from `src/services/currencyConversionService.ts`.
- Produces:
  - `class GiftCertificateError extends Error` with `code`: `'invalid_token' | 'not_found' | 'treatment_not_found' | 'invalid_state' | 'expired' | 'treatment_mismatch' | 'folio_exhausted' | 'conflict' | 'invalid_configuration'`.
  - `toGiftCertificateHttpError(error: unknown, publicLookup?: boolean): { status: number; message: string }`.
  - Server repository: `listGiftCertificates(): Promise<GiftCertificateRecord[]>`, `getPublicGiftCertificateByToken(token: string): Promise<PublicGiftCertificate | null>`, `issueGiftCertificate(input: GiftCertificateIssueInput, actorId: string): Promise<GiftCertificateRecord>`.
  - Browser `GiftCertificateService.list()`, `.issue(input)`, `.verify(token)`.
  - `GET/POST /api/gift-certificates`, `GET /api/gift-certificates/verify/[token]`.

- [ ] **Step 1: Write the failing error-mapping test**

Create `tests/giftCertificateErrors.test.ts`:

```ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GiftCertificateError, toGiftCertificateHttpError } from '../src/lib/giftCertificates/errors.ts';

test('maps known admin errors without leaking internals', () => {
  assert.deepEqual(toGiftCertificateHttpError(new GiftCertificateError('invalid_state')), {
    status: 409,
    message: 'El estado de la tarjeta no permite esta acción',
  });
  assert.deepEqual(toGiftCertificateHttpError(new GiftCertificateError('treatment_not_found')), {
    status: 404,
    message: 'Tratamiento no encontrado',
  });
  assert.deepEqual(toGiftCertificateHttpError(new Error('password=secret stack')), {
    status: 500,
    message: 'No se pudo procesar la solicitud',
  });
});

test('public lookup always masks invalid and missing tokens as 404', () => {
  assert.deepEqual(toGiftCertificateHttpError(new GiftCertificateError('invalid_token'), true), {
    status: 404,
    message: 'Tarjeta de regalo no encontrada',
  });
  assert.deepEqual(toGiftCertificateHttpError(new GiftCertificateError('not_found'), true), {
    status: 404,
    message: 'Tarjeta de regalo no encontrada',
  });
  assert.deepEqual(toGiftCertificateHttpError(new Error('database details'), true), {
    status: 500,
    message: 'No se pudo procesar la solicitud',
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/giftCertificateErrors.test.ts`
Expected: FAIL because `errors.ts` does not exist.

- [ ] **Step 3: Implement errors and server repository**

- `errors.ts` holds the class and mapping above; never include `error.message` for unknown errors in responses.
- `serverRepository.ts` starts with `import 'server-only'` and imports `createServerServiceClient`.
  - For treatment coverage, query `tratamientos` for `id, nombre, precio, moneda, activo`; reject missing/inactive rows with `treatment_not_found`; convert price to HNL through `currencyConversionService.convertAmount` even when already HNL; round to cents and reject nonpositive results.
  - Generate the token with `createGiftCertificateToken()`, compute `issuedAt = new Date().toISOString()`, and call `issue_gift_certificate` with all fields. Return the returned row.
  - `listGiftCertificates` calls `expire_gift_certificates` first, then selects certificate rows ordered by `issued_at DESC`; only stored valid status rows.
  - `getPublicGiftCertificateByToken` verifies `isGiftCertificateToken`; validates token else throws `invalid_token`; calls `expire_gift_certificates`; selects by token using `.maybeSingle()`; returns `toPublicGiftCertificate(row)` or `null`.
  - Translate missing PostgREST rows to `not_found`; log underlying errors server-side and throw domain errors without raw DB text.

- [ ] **Step 4: Implement admin/public API routes**

- `app/api/gift-certificates/route.ts`:
  - `GET`: call `requireAdmin()`, return `{ certificates: await listGiftCertificates() }`.
  - `POST`: call `requireAdmin()`, parse JSON, validate with `issueGiftCertificateSchema`, call repository with `session.userId`, return `201 { certificate }`.
  - Use `toGiftCertificateHttpError` for failures. Do not catch the `Response` returned by `requireAdmin`; return it directly.
- `app/api/gift-certificates/verify/[token]/route.ts`:
  - no Clerk call; read `token`; invalid or missing row returns `404 { error: 'Tarjeta de regalo no encontrada' }`; success returns `{ certificate: dto }`.
  - Never include the token or DB IDs in logs/responses. Rely on middleware's `Cache-Control: private, no-store` for API routes.
- Add `/verificar/(.*)` to `isPublicRoute` in `middleware.ts`; do not broaden auth exemptions elsewhere.
- Add `NEXT_PUBLIC_APP_URL=https://app.dentaldiamondhn.com` to `.env.local.example`.
- `GiftCertificateService` methods call same-origin APIs with `cache: 'no-store'`, parse `{ error }`, and throw `Error(message)`.

- [ ] **Step 5: Run focused tests**

Run: `node --test tests/giftCertificateDomain.test.ts tests/giftCertificateMigration.test.ts tests/giftCertificateErrors.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/lib/giftCertificates/errors.ts src/lib/giftCertificates/serverRepository.ts src/services/giftCertificateService.ts app/api/gift-certificates middleware.ts .env.local.example tests/giftCertificateErrors.test.ts
git commit -m "feat: add gift certificate APIs and repository"
```

### Task 4: Redemption Accounting, Fee Splits, and Report Classification

**Files:**
- Create: `src/lib/giftCertificates/accounting.ts`
- Create: `src/lib/reports/nonCash.ts`
- Modify: `src/lib/giftCertificates/serverRepository.ts`
- Modify: `src/lib/giftCertificates/errors.ts`
- Modify: `src/services/giftCertificateService.ts`
- Create: `app/api/gift-certificates/[id]/redeem/route.ts`
- Modify: `src/services/paymentAdvance.ts`
- Modify: `src/services/paymentService.ts`
- Modify: `src/services/reportsService.ts`
- Modify: `app/(auth)/reports/page.tsx`
- Modify: `components/reports/ExportReportStudioModal.tsx` (only the cash filter hunk)
- Modify: `src/lib/reports/exportStudio.ts` (only the cash filter hunk)
- Modify: `src/lib/reports/reportExports.ts` (only the transaction type/filter hunks)
- Test: `tests/giftCertificateAccounting.test.ts`

**Interfaces:**
- Consumes Task 1 `calculateGiftRedemption`, `GIFT_CERTIFICATE_REDEMPTION_METHOD`, `RedeemGiftCertificateInput`; `resolveTreatmentDefaultSplit` and `TreatmentDefaultSplit` from `src/lib/feeSplitDefaults.ts`; `currencyConversionService`; existing report and payment modules.
- Produces:
  - `GiftCertificateFeeSplitInput` with `{ doctor_id; doctor_name; split_mode; percentage; specialist_amount_hnl; clinic_amount_hnl; payout_status: 'pendiente'; payout_method: 'pendiente' }`.
  - `computeGiftCertificateFeeSplits(input: { doctor: { id; name; is_owner; default_fee_percentage }; treatmentDefault: TreatmentDefaultSplit | null; appliedAmountHnl: number }): GiftCertificateFeeSplitInput[]`.
  - `isGiftCertificateSettlementEntry(entry)`, `isNonCashSettlementEntry(entry)` in `paymentAdvance.ts`.
  - `isNonCashReferenceTransaction(transaction)`, `isCashFinancialTransaction(transaction)` in `src/lib/reports/nonCash.ts`.
  - `RedeemGiftCertificateResult = { certificateId; treatmentId; paymentId; appliedAmountHnl; excessCreditHnl }`.
  - `redeemGiftCertificate(certificateId: string, input: RedeemGiftCertificateInput, actorId: string): Promise<RedeemGiftCertificateResult>`.
  - `GiftCertificateService.redeem(id, input)`.
  - `POST /api/gift-certificates/[id]/redeem`.
  - Added payment method labels `gift_certificate -> 'Tarjeta de Regalo'`, `tarjeta_pos -> 'Tarjeta / POS'`.

- [ ] **Step 1: Write the failing accounting test**

Create `tests/giftCertificateAccounting.test.ts`:

```ts
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { computeGiftCertificateFeeSplits } from '../src/lib/giftCertificates/accounting.ts';
import {
  isGiftCertificateSettlementEntry,
  isNonCashSettlementEntry,
  isCashLedgerEntry,
  type CashLedgerEntry,
} from '../src/services/paymentAdvance.ts';
import {
  isCashFinancialTransaction,
  isNonCashReferenceTransaction,
} from '../src/lib/reports/nonCash.ts';

const specialist = {
  id: '5bd06111-aa40-4140-aeb7-c369f8411555',
  name: 'Dra. Specialist',
  is_owner: false,
  default_fee_percentage: 40,
};

describe('gift certificate accounting', () => {
  test('issuance methods remain cash, but gift_certificate settlement is non-cash', () => {
    for (const metodo_pago of ['efectivo', 'transferencia', 'tarjeta_pos']) {
      const entry: CashLedgerEntry = { metodo_pago, monto_pago: 1000 };
      assert.equal(isGiftCertificateSettlementEntry(entry), false);
      assert.equal(isNonCashSettlementEntry(entry), false);
      assert.equal(isCashLedgerEntry(entry), true);
    }
    const gift: CashLedgerEntry = { metodo_pago: 'gift_certificate', monto_pago: 450 };
    assert.equal(isGiftCertificateSettlementEntry(gift), true);
    assert.equal(isNonCashSettlementEntry(gift), true);
    assert.equal(isCashLedgerEntry(gift), false);
  });

  test('honorarios and financial transaction widgets exclude both reference methods', () => {
    assert.equal(isNonCashReferenceTransaction({ esSaldoPositivo: true }), true);
    assert.equal(isNonCashReferenceTransaction({ esTarjetaDeRegalo: true }), true);
    assert.equal(isCashFinancialTransaction({ esSaldoPositivo: true }), false);
    assert.equal(isCashFinancialTransaction({ esTarjetaDeRegalo: true }), false);
    assert.equal(isCashFinancialTransaction({}), true);
  });

  test('treatment default split takes precedence over doctor default', () => {
    const splits = computeGiftCertificateFeeSplits({
      doctor: specialist,
      treatmentDefault: { mode: 'fixed_amount', value: 300 },
      appliedAmountHnl: 1000,
    });
    assert.deepEqual(splits, [{
      doctor_id: specialist.id,
      doctor_name: specialist.name,
      split_mode: 'fixed_amount',
      percentage: 30,
      specialist_amount_hnl: 300,
      clinic_amount_hnl: 700,
      payout_status: 'pendiente',
      payout_method: 'pendiente',
    }]);
  });

  test('falls back to doctor percentage and scales with rounded applied amount', () => {
    const splits = computeGiftCertificateFeeSplits({
      doctor: specialist,
      treatmentDefault: null,
      appliedAmountHnl: 700.5,
    });
    assert.equal(splits.length, 1);
    assert.equal(splits[0].split_mode, 'percentage');
    assert.equal(splits[0].percentage, 40);
    assert.equal(splits[0].specialist_amount_hnl, 280.2);
    assert.equal(splits[0].clinic_amount_hnl, 420.3);
    assert.equal(
      splits[0].specialist_amount_hnl + splits[0].clinic_amount_hnl,
      700.5,
    );
  });

  test('owners, zero applied amounts, and unconfigured specialists produce no splits', () => {
    assert.deepEqual(computeGiftCertificateFeeSplits({
      doctor: { ...specialist, is_owner: true },
      treatmentDefault: null,
      appliedAmountHnl: 1000,
    }), []);
    assert.deepEqual(computeGiftCertificateFeeSplits({
      doctor: specialist,
      treatmentDefault: null,
      appliedAmountHnl: 0,
    }), []);
    assert.deepEqual(computeGiftCertificateFeeSplits({
      doctor: { ...specialist, default_fee_percentage: 0 },
      treatmentDefault: null,
      appliedAmountHnl: 1000,
    }), []);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/giftCertificateAccounting.test.ts`
Expected: FAIL because `accounting.ts` and `nonCash.ts` do not exist and settlement predicates are missing.

- [ ] **Step 3: Implement pure accounting and payment predicates**

- `accounting.ts`: return no split for an owner, nonpositive applied amount, or no positive treatment/doctor configuration. Prefer a positive `treatmentDefault`; otherwise use a positive doctor `default_fee_percentage`. Call `resolveTreatmentDefaultSplit(mode, value, appliedAmountHnl)` from `src/lib/feeSplitDefaults.ts`, map `specialistAmount`/`clinicAmount`/`percentage` to the fields below, and emit exactly one object matching `GiftCertificateFeeSplitInput`.
- `paymentAdvance.ts`: import `GIFT_CERTIFICATE_REDEMPTION_METHOD`; add the two exported predicates. `isGiftCertificateSettlementEntry` compares the lowercased `metodo_pago`; `isNonCashSettlementEntry` returns true for either `saldo_positivo` or `gift_certificate`. `isCashLedgerEntry` rejects `isNonCashSettlementEntry` instead of checking only `saldo_positivo`.
- `nonCash.ts`: treat a financial transaction as a non-cash reference when either `esSaldoPositivo` or `esTarjetaDeRegalo` is truthy; `isCashFinancialTransaction` is its inverse. Keep the helper tolerant of `null`/`undefined`.
- `paymentService.ts`: leave `getPaymentMethods()` unchanged and add only the two display labels to `formatPaymentMethod`.

- [ ] **Step 4: Apply report classifications**

- In `reportsService.ts`:
  - Replace the `isSaldoPositivoEntry` import with `isGiftCertificateSettlementEntry` and `isNonCashSettlementEntry`.
  - In `getMonthlyCashIncomeByPerformingDoctor`, rename the non-cash set to `nonCashPayments`, filter with `isNonCashSettlementEntry`, and keep attributing `doctor_fee_splits` for both old and new settlement methods. Cash payments continue using `isCashLedgerEntry`.
  - Add `esTarjetaDeRegalo?: boolean` to `FinancialTransaction`; in both financial-transaction mappers set it from `isGiftCertificateSettlementEntry(p)` while preserving `esSaldoPositivo`.
  - In `getDoctorPerformance` and `getHonorariosEgresosInRange`, keep passing every in-range payment to fee-split aggregation so gift-split honorarios remain included; only income/Cobrado uses the cash ledger filter. Update nearby comments to mention non-cash references rather than only `saldo_positivo`.
  - Do not alter existing unrelated hunks in this already-dirty file.
- Payment balance consumers: `PaymentService.getPaymentSummary` and `CompletedTreatmentService.getPatientTreatmentStatistics` currently exclude only `saldo_positivo`; gift-certificate settlements must remain included as paid value toward the treatment balance (they are a stored-value settlement, not new cash). Keep that behavior and add a focused assertion in `tests/giftCertificateAccounting.test.ts` if those helpers are refactored; do not replace their `saldo_positivo`-only exclusion with `isCashLedgerEntry`.
- In `app/(auth)/reports/page.tsx`, use `isCashFinancialTransaction` at every cash aggregation filter (`cashFinancialTransactions`, per-day/year filters, and any equivalent `!transaction.esSaldoPositivo` check). Treat `esSaldoPositivo || esTarjetaDeRegalo` as reference rows, show `Tarjeta de Regalo (referencia)` for gift settlements, and keep the existing `Saldo Positivo aplicado` label for saldo rows.
- In active export code (`components/reports/ExportReportStudioModal.tsx`, `src/lib/reports/exportStudio.ts`, `src/lib/reports/reportExports.ts`), replace cash-only filters with `isCashFinancialTransaction`. Add `esTarjetaDeRegalo?: boolean` to the export transaction type. Stage only these gift-related hunks in the already-dirty files. Leave untracked `src/lib/reports/exportChartImages.ts` untouched.

- [ ] **Step 5: Implement redemption repository, route, and client method**

- Extend `errors.ts` with `patient_not_found` and `doctor_not_found` mapped to 404 messages `Paciente no encontrado` and `Doctor no encontrado`; public lookup still masks them as the generic 404.
- In `serverRepository.ts`, implement `redeemGiftCertificate`:
  1. Select the certificate by id; require effective status `active` before computing (the RPC rechecks under lock).
  2. Select patient, active catalog treatment, and doctor with the fields listed in the interfaces. For a treatment-specific certificate, require the selected catalog id to match `cert.treatment_id`. Throw the corresponding domain error when any row is absent/inactive.
  3. Convert the catalog treatment's `precio` from its `moneda` to HNL using `currencyConversionService`, round to cents, and reject nonpositive totals.
  4. Build `treatmentDefault` only when mode is `percentage|fixed_amount` and value is positive; use `Number` for DB numeric strings.
  5. Compute `appliedAmountHnl` from `calculateGiftRedemption(cert.coverage_amount_hnl, totalHnl)` and call `computeGiftCertificateFeeSplits`. Pass zero or one split to the RPC.
  6. Call `redeem_gift_certificate` with snake_case named parameters. Map SQL exception text (`gift_certificate_not_active`, `gift_certificate_expired`, `gift_certificate_treatment_mismatch`, `gift_certificate_not_found`) into domain errors. Return the JSONB values as `RedeemGiftCertificateResult` with numeric fields coerced to numbers.
- Add `app/api/gift-certificates/[id]/redeem/route.ts`: `requireAdmin()`, await `params`, validate UUID id, parse body with `redeemGiftCertificateSchema`, call repository with `session.userId`, return `{ result }`; use the shared error mapper.
- Add `GiftCertificateService.redeem(id, input)` posting JSON and returning `{ result }`.

- [ ] **Step 6: Run accounting and existing payment/report tests**

Run: `node --test tests/giftCertificateAccounting.test.ts tests/paymentAdvance.test.ts tests/feeSplitAggregation.test.ts tests/reportExports.test.ts tests/exportStudio.test.ts`
Expected: PASS. If report export tests expose changed fixtures, update only gift-related assertions; do not discard pre-existing worktree edits.

- [ ] **Step 7: Commit only gift-related hunks**

```bash
git add src/lib/giftCertificates/accounting.ts src/lib/reports/nonCash.ts src/lib/giftCertificates/serverRepository.ts src/lib/giftCertificates/errors.ts src/services/giftCertificateService.ts app/api/gift-certificates/[id]/redeem/route.ts src/services/paymentAdvance.ts src/services/paymentService.ts tests/giftCertificateAccounting.test.ts app/\(auth\)/reports/page.tsx
git add -p src/services/reportsService.ts components/reports/ExportReportStudioModal.tsx src/lib/reports/exportStudio.ts src/lib/reports/reportExports.ts
git commit -m "feat: account for gift certificate redemptions"
```

### Task 5: Courtesy Extension, Cancellation, and Lifecycle Policy

**Files:**
- Modify: `src/lib/giftCertificates/domain.ts`
- Modify: `src/lib/giftCertificates/serverRepository.ts`
- Modify: `src/services/giftCertificateService.ts`
- Create: `supabase/migrations/20261220010000_gift_certificate_lifecycle.sql`
- Create: `app/api/gift-certificates/[id]/extend/route.ts`
- Create: `app/api/gift-certificates/[id]/cancel/route.ts`
- Test: `tests/giftCertificateLifecycle.test.ts`

**Interfaces:**
- Consumes Task 1 status helpers and `cancelGiftCertificateSchema`; Task 3 repository/error patterns; Task 2 certificate schema.
- Produces:
  - `canExtendGiftCertificate(record: GiftCertificateRecord, now?: Date): boolean`
  - `canCancelGiftCertificate(record: GiftCertificateRecord, now?: Date): boolean`
  - `calculateGiftCertificateExtensionExpiry(expiresAt: string | Date, now?: Date): string` (returns ISO)
  - SQL RPCs `public.extend_gift_certificate(p_certificate_id uuid, p_actor_id text, p_now timestamptz DEFAULT NULL)` and `public.cancel_gift_certificate(p_certificate_id uuid, p_actor_id text, p_reason text, p_now timestamptz DEFAULT NULL)`, both returning `public.gift_certificates`.
  - Repository/client/API `extendGiftCertificate(id, actorId)`, `cancelGiftCertificate(id, actorId, reason)`, `GiftCertificateService.extend(id)`, `.cancel(id, reason)`, `POST /api/gift-certificates/[id]/extend`, `POST /api/gift-certificates/[id]/cancel`.

- [ ] **Step 1: Write the failing lifecycle test**

Create `tests/giftCertificateLifecycle.test.ts`:

```ts
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  calculateGiftCertificateExtensionExpiry,
  canCancelGiftCertificate,
  canExtendGiftCertificate,
} from '../src/lib/giftCertificates/domain.ts';

const base = {
  status: 'active' as const,
  expires_at: '2027-03-20T18:00:00.000Z',
  extended_at: null,
} as any;
const now = new Date('2026-12-20T18:00:00.000Z');

describe('gift certificate lifecycle', () => {
  test('allows one extension for active or effectively expired cards only', () => {
    assert.equal(canExtendGiftCertificate(base, now), true);
    assert.equal(canExtendGiftCertificate(base, new Date('2027-03-21T18:00:00.000Z')), true);
    assert.equal(canExtendGiftCertificate({ ...base, status: 'expired' }, now), true);
    assert.equal(canExtendGiftCertificate({ ...base, extended_at: '2027-01-01T00:00:00.000Z' }, now), false);
    assert.equal(canExtendGiftCertificate({ ...base, status: 'redeemed' }, now), false);
    assert.equal(canExtendGiftCertificate({ ...base, status: 'cancelled' }, now), false);
  });

  test('cancels active or expired cards but never redeemed/cancelled cards', () => {
    assert.equal(canCancelGiftCertificate(base, now), true);
    assert.equal(canCancelGiftCertificate(base, new Date('2027-03-21T18:00:00.000Z')), true);
    assert.equal(canCancelGiftCertificate({ ...base, status: 'expired' }, now), true);
    assert.equal(canCancelGiftCertificate({ ...base, status: 'cancelled' }, now), false);
    assert.equal(canCancelGiftCertificate({ ...base, status: 'redeemed' }, now), false);
  });

  test('extension adds 30 days after the later of expiry and now', () => {
    assert.equal(
      calculateGiftCertificateExtensionExpiry('2027-03-20T18:00:00.000Z', now),
      '2027-04-19T18:00:00.000Z',
    );
    assert.equal(
      calculateGiftCertificateExtensionExpiry('2026-12-01T18:00:00.000Z', now),
      '2027-01-19T18:00:00.000Z',
    );
  });

  test('lifecycle migration is service-role-only and atomic', () => {
    const sql = readFileSync(
      'supabase/migrations/20261220010000_gift_certificate_lifecycle.sql',
      'utf8',
    ).toLowerCase().replace(/\s+/g, ' ');
    assert.match(sql, /create or replace function public\.extend_gift_certificate/);
    assert.match(sql, /create or replace function public\.cancel_gift_certificate/);
    assert.match(sql, /for update/);
    assert.match(sql, /greatest\(expires_at, v_now\) \+ interval '30 days'/);
    assert.match(sql, /extended_at is not null/);
    assert.match(sql, /revoke all on function public\.extend_gift_certificate[^;]+from public, anon, authenticated/);
    assert.match(sql, /revoke all on function public\.cancel_gift_certificate[^;]+from public, anon, authenticated/);
    assert.match(sql, /grant execute on function public\.extend_gift_certificate[^;]+to service_role/);
    assert.match(sql, /grant execute on function public\.cancel_gift_certificate[^;]+to service_role/);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/giftCertificateLifecycle.test.ts`
Expected: FAIL because the helpers and lifecycle migration do not exist.

- [ ] **Step 3: Implement pure lifecycle helpers**

- `canExtendGiftCertificate` checks effective status is `active` or `expired`, and `extended_at` is null.
- `canCancelGiftCertificate` checks effective status is `active` or `expired`.
- `calculateGiftCertificateExtensionExpiry` computes `max(expires, now) + 30 * 86_400_000` milliseconds and returns `toISOString()`. Invalid dates fall back to `now` for the comparison only by treating the invalid expiry as already elapsed.

- [ ] **Step 4: Implement lifecycle migration and RPC behavior**

Create `supabase/migrations/20261220010000_gift_certificate_lifecycle.sql`:

- `extend_gift_certificate`: `SECURITY DEFINER SET search_path = public, pg_temp`; require nonblank actor; lock the target row `FOR UPDATE`; raise `gift_certificate_not_found` if absent; reject `redeemed`/`cancelled` with `gift_certificate_not_active`; reject a non-null `extended_at` with `gift_certificate_extension_used`; define `v_now := COALESCE(p_now, now())`; set `status = 'active'`, `expires_at = GREATEST(expires_at, v_now) + INTERVAL '30 days'`, `extended_at = v_now`, `extended_by = p_actor_id`; return the updated row.
- `cancel_gift_certificate`: require actor and trimmed reason of 3–240 characters; lock `FOR UPDATE`; reject redeemed/cancelled with `gift_certificate_not_active`; set `status = 'cancelled'`, cancellation timestamp/actor/reason; return the row. Do not delete or refund payments/credits automatically.
- Revoke execute from `PUBLIC`, `anon`, and `authenticated`; grant only to `service_role`.

- [ ] **Step 5: Implement repository, routes, and client methods**

- Add `extendGiftCertificate` and `cancelGiftCertificate` to `serverRepository.ts`, calling the RPCs and mapping missing/state/extension-used errors to `GiftCertificateError('not_found' | 'invalid_state')`.
- Add the two POST routes using `requireAdmin()`, UUID validation for `id`, `app/api/gift-certificates/[id]/cancel/route.ts` parsing `cancelGiftCertificateSchema`, shared error mapping, and `{ certificate }` responses.
- Add `GiftCertificateService.extend(id)` and `.cancel(id, reason)`.

- [ ] **Step 6: Run lifecycle tests**

Run: `node --test tests/giftCertificateLifecycle.test.ts tests/giftCertificateDomain.test.ts tests/giftCertificateErrors.test.ts`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/lib/giftCertificates/domain.ts src/lib/giftCertificates/serverRepository.ts src/services/giftCertificateService.ts supabase/migrations/20261220010000_gift_certificate_lifecycle.sql app/api/gift-certificates/[id]/extend/route.ts app/api/gift-certificates/[id]/cancel/route.ts tests/giftCertificateLifecycle.test.ts
git commit -m "feat: add gift certificate lifecycle controls"
```

### Task 6: Certificate Presentation Model, Canvas Renderer, and Export Helpers

**Files:**
- Modify: `src/lib/giftCertificates/types.ts`
- Create: `src/lib/giftCertificates/presentation.ts`
- Create: `src/lib/giftCertificates/qr.ts`
- Create: `src/lib/giftCertificates/canvasRenderer.ts`
- Create: `src/lib/giftCertificates/download.ts`
- Create: `components/gift-certificates/GiftCertificateCanvas.tsx`
- Test: `tests/giftCertificatePresentation.test.ts`

**Interfaces:**
- Consumes Task 1 types/formatting/URL builders; installed `qrcode` and `jspdf`.
- Produces:
  - `GiftCertificateRenderModel` in `types.ts`: `{ isDraft; folio; beneficiaryName; purchaserName; coverageTitle: 'TRATAMIENTO' | 'VALOR'; coverageName: string | null; amountText; issuedDateText; expiresDateText; dedication; legalCopy; footer; contact; verificationUrl; qrDataUrl: string | null; logoUrl }`.
  - `buildGiftCertificateRenderModel(record: GiftCertificateRecord, options: { qrDataUrl?: string | null; baseUrl?: string }): GiftCertificateRenderModel`.
  - `buildDraftGiftCertificateRenderModel(draft: { beneficiaryName?: string; purchaserName?: string; coverageName?: string | null; amountHnl?: number | null; dedication?: string }, now?: Date): GiftCertificateRenderModel`.
  - `buildGiftWhatsAppMessage(record: GiftCertificateRecord, verificationUrl: string): string`.
  - `buildGiftWhatsAppShareUrl(message: string): string`.
  - `buildGiftCertificateFilename(folio: string, extension: 'jpg' | 'pdf'): string`.
  - `createGiftCertificateQrDataUrl(url: string): Promise<string>`.
  - `renderGiftCertificate(canvas: HTMLCanvasElement, model: GiftCertificateRenderModel): Promise<void>`.
  - `exportGiftCertificateJpg(canvas, folio): Promise<void>`, `exportGiftCertificatePdf(canvas, folio): Promise<void>`.
  - `GiftCertificateCanvas` component props `{ model: GiftCertificateRenderModel; onRenderStateChange?: (state: 'ready' | 'error') => void; onCanvasReady?: (canvas: HTMLCanvasElement | null) => void; className?: string }`. Call `onCanvasReady(canvas)` after mounting/ref assignment and `onCanvasReady(null)` on unmount so the preview dialog can pass the real canvas to the download helpers.

- [ ] **Step 1: Write the failing presentation test**

Create `tests/giftCertificatePresentation.test.ts`:

```ts
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDraftGiftCertificateRenderModel,
  buildGiftCertificateFilename,
  buildGiftCertificateRenderModel,
  buildGiftWhatsAppMessage,
  buildGiftWhatsAppShareUrl,
} from '../src/lib/giftCertificates/presentation.ts';

const record = {
  id: 'cert-id',
  token: 'a'.repeat(43),
  folio: 'CDD-GIFT-2026-0007',
  status: 'active' as const,
  coverage_type: 'fixed_amount' as const,
  treatment_id: null,
  treatment_name: null,
  coverage_amount_hnl: 2000,
  beneficiary_name: 'María López',
  purchaser_name: 'Juan Pérez',
  dedication: 'Feliz cumpleaños',
  payment_method: 'efectivo' as const,
  issued_at: '2026-12-20T18:00:00.000Z',
  expires_at: '2027-03-20T18:00:00.000Z',
  issued_by: 'user_admin',
  issuance_payment_id: 'pay-1',
  redeemed_at: null,
  redemption_patient_id: null,
  redemption_patient_name: null,
  redemption_treatment_id: null,
  redemption_treatment_name: null,
  redemption_payment_id: null,
  redeemed_by: null,
  extended_at: null,
  extended_by: null,
  cancelled_at: null,
  cancelled_by: null,
  cancellation_reason: null,
  created_at: '2026-12-20T18:00:00.000Z',
  updated_at: '2026-12-20T18:00:00.000Z',
};

describe('gift certificate presentation', () => {
  test('builds issued render model with canonical URL and localized values', () => {
    const model = buildGiftCertificateRenderModel(record, {
      qrDataUrl: 'data:image/png;base64,abc',
      baseUrl: 'https://example.test',
    });
    assert.equal(model.isDraft, false);
    assert.equal(model.folio, 'CDD-GIFT-2026-0007');
    assert.equal(model.coverageTitle, 'VALOR');
    assert.equal(model.coverageName, null);
    assert.equal(model.amountText, 'L 2,000.00');
    assert.equal(model.issuedDateText, '20 de diciembre de 2026');
    assert.equal(model.expiresDateText, '20 de marzo de 2027');
    assert.equal(model.verificationUrl, `https://example.test/verificar/gift/${'a'.repeat(43)}`);
    assert.equal(model.logoUrl, '/images/diamond-logo.png');
    assert.equal(model.qrDataUrl, 'data:image/png;base64,abc');
    assert.equal(model.legalCopy, 'No reembolsable ni canjeable por efectivo. Requiere cita previa vía WhatsApp al +504 9498-5346. Válido únicamente con código QR activo. Si el tratamiento elegido requiere una evaluación previa, esta se incluirá sin costo.');
  });

  test('treatment coverage renders the treatment snapshot alongside its value', () => {
    const model = buildGiftCertificateRenderModel({
      ...record,
      coverage_type: 'treatment',
      treatment_id: 12,
      treatment_name: 'Limpieza dental',
    }, {});
    assert.equal(model.coverageTitle, 'TRATAMIENTO');
    assert.equal(model.coverageName, 'Limpieza dental');
    assert.equal(model.amountText, 'L 2,000.00');
    assert.equal(model.qrDataUrl, null);
  });

  test('draft preview never fabricates a QR or real folio', () => {
    const model = buildDraftGiftCertificateRenderModel({
      beneficiaryName: 'Ana',
      amountHnl: 500,
    }, new Date('2026-12-20T18:00:00.000Z'));
    assert.equal(model.isDraft, true);
    assert.equal(model.qrDataUrl, null);
    assert.equal(model.folio.includes('•'), true);
    assert.equal(model.verificationUrl, '');
    assert.equal(model.amountText, 'L 500.00');
    assert.equal(model.expiresDateText, '20 de marzo de 2027');
  });

  test('builds an encoded WhatsApp share URL with fixed message content', () => {
    const url = `https://app.dentaldiamondhn.com/verificar/gift/${'a'.repeat(43)}`;
    const message = buildGiftWhatsAppMessage(record, url);
    assert.equal(message, `¡Hola! Te comparto una Tarjeta de Regalo Digital de Clínica Dental Diamond.\n\nPara: María López\nValor: L 2,000.00\nFolio: CDD-GIFT-2026-0007\nVálida hasta: 20 de marzo de 2027\nVerifica aquí: ${url}`);
    assert.equal(buildGiftWhatsAppShareUrl(message), `https://wa.me/?text=${encodeURIComponent(message)}`);
    assert.equal(buildGiftCertificateFilename('CDD-GIFT-2026-0007', 'jpg'), 'tarjeta-regalo-CDD-GIFT-2026-0007.jpg');
    assert.equal(buildGiftCertificateFilename('bad/../folio', 'pdf'), 'tarjeta-regalo-bad-folio.pdf');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/giftCertificatePresentation.test.ts`
Expected: FAIL because `presentation.ts` does not exist.

- [ ] **Step 3: Implement presentation helpers**

- `buildGiftCertificateRenderModel` maps fixed coverage to title `VALOR`, name `null`; treatment coverage to title `TRATAMIENTO`, name snapshot. Both include `amountText`. Dates use `formatGiftCertificateDate`. Dedication trims and returns `null` when blank. Use provided QR data URL or `null`.
- Treatment WhatsApp line format is `Tratamiento: <name>\nValor: <amount>`; fixed format is `Valor: <amount>`.
- `buildDraftGiftCertificateRenderModel` uses folio `CDD-GIFT-••••-••••`, issued date from `now`, expiry from `now + 90 days`, blank URL/QR, placeholders `Nombre del beneficiario` and `L ----` when fields are absent. It must return `isDraft: true` and legal copy unchanged.
- `buildGiftWhatsAppShareUrl` returns a phone-less `https://wa.me/?text=` URL; the UI tells the admin to attach the downloaded JPG when desired.
- `buildGiftCertificateFilename` replaces any character outside `[A-Za-z0-9-]` with `-` and collapses repeats.

- [ ] **Step 4: Implement QR, canvas renderer, and exports**

- `qr.ts`: use `QRCode.toDataURL(url, { errorCorrectionLevel: 'H', margin: 1, width: 480, color: { dark: '#0B0F17', light: '#FFFFFF' } })`.
- `canvasRenderer.ts`:
  - Always set the backing canvas to exactly `1080 × 1920`.
  - Wait for `document.fonts?.ready` when available. Use `Georgia, serif` for the recipient/display type and `Arial, sans-serif` for UI/legal copy; do not depend on remote fonts.
  - Draw a `#0B0F17 → #111827` vertical gradient, subtle gold/teal radial glows, a 56px inset gold/white double frame, and a dark glass value panel. Keep all text/QR inside the 56px safe inset.
  - Layout top-to-bottom: centered `drawImageContain` logo (fallback to a gold diamond monogram plus `DIAMOND` if loading fails), spaced gold title `TARJETA DE REGALO DIGITAL`, divider, `PARA` label + wrapped beneficiary name (max two lines), value panel (treatment name + value or large fixed value), optional italic dedication (max three lines), folio/valid-until row, QR card, wrapped legal copy, footer and contact line.
  - Load the QR into a white rounded card at least 340×340 including a 24px quiet zone. If `qrDataUrl` is null, draw a dashed placeholder labeled `QR / AL EMITIR`; never draw a fake storable QR.
  - Clamp/shrink long names and legal copy so nothing overlaps or exits the frame. Throw only for a missing 2D context or canvas failure; handle logo/image decode failures with fallbacks.
  - `loadImage(src)` resolves after `onload` and rejects on error; caller catches logo errors but treats QR errors as render errors.
- `download.ts`: convert canvas to a JPEG blob at quality `0.95` (throw if null). JPG saves via a temporary object URL. PDF dynamically imports `{ jsPDF }`, creates a portrait page sized `[1080, 1920]` px, adds the full-bleed raster JPEG at `0,0,1080,1920`, and saves with `buildGiftCertificateFilename`. PDFs contain only the raster image, not editable vector text. Revoke object URLs in `finally`.
- `GiftCertificateCanvas.tsx` is a client component that renders the canvas, calls `renderGiftCertificate` in an effect whenever the model changes, exposes `onRenderStateChange` and `onCanvasReady` (passing the canvas on mount and null on cleanup), shows a non-blocking error banner on failure, and uses `aria-label="Vista previa de la tarjeta de regalo"`. Responsive CSS keeps the 9:16 ratio.

- [ ] **Step 5: Run presentation tests and typecheck the touched file**

Run: `node --test tests/giftCertificatePresentation.test.ts`
Expected: PASS.
Run: `npx tsc --noEmit`
Expected: no errors from gift-certificate files.

- [ ] **Step 6: Commit**

```bash
git add src/lib/giftCertificates/types.ts src/lib/giftCertificates/presentation.ts src/lib/giftCertificates/qr.ts src/lib/giftCertificates/canvasRenderer.ts src/lib/giftCertificates/download.ts components/gift-certificates/GiftCertificateCanvas.tsx tests/giftCertificatePresentation.test.ts
git commit -m "feat: render and export gift certificate artwork"
```

### Task 7: Admin Dashboard Tab, Dialogs, and Public Verification Page

**Files:**
- Create: `src/lib/giftCertificates/dashboard.ts`
- Test: `tests/giftCertificateDashboard.test.ts`
- Create: `components/gift-certificates/GiftCertificatesPanel.tsx`
- Create: `components/gift-certificates/GiftCertificateStats.tsx`
- Create: `components/gift-certificates/GiftCertificateTable.tsx`
- Create: `components/gift-certificates/IssueGiftCertificateModal.tsx`
- Create: `components/gift-certificates/RedeemGiftCertificateModal.tsx`
- Create: `components/gift-certificates/GiftCertificatePreviewModal.tsx`
- Create: `components/gift-certificates/CancelGiftCertificateModal.tsx`
- Create: `app/verificar/gift/[token]/page.tsx`
- Create: `app/verificar/gift/[token]/not-found.tsx`
- Create: `components/gift-certificates/PublicGiftCertificateCard.tsx`
- Modify: `app/(auth)/dashboard/page.tsx` (admin-only tab shell and conditional overview)
- Modify: `components/gift-certificates/GiftCertificateCanvas.tsx` (expose canvas to dialog)

**Interfaces:**
- Consumes Tasks 1–6: types, constants, `effectiveGiftCertificateStatus`, lifecycle predicates, `buildDraftGiftCertificateRenderModel`, `buildGiftCertificateRenderModel`, `buildGiftCertificateVerificationUrl`, `buildGiftWhatsAppMessage`, `buildGiftWhatsAppShareUrl`, `createGiftCertificateQrDataUrl`, `GiftCertificateCanvas`, export helpers, `GiftCertificateService`, `getPublicGiftCertificateByToken`, existing `TreatmentService`, `PatientService`, and `SupabaseDoctorService`.
- Produces:
  - `GiftCertificateFilters = { query?: string; status?: 'all' | GiftCertificateStatus; coverage?: 'all' | GiftCertificateCoverageType }`.
  - `GiftCertificateSummary = { totalCount; activeCount; activeAmountHnl; redeemedCount; redeemedAmountHnl; expiredCount; cancelledCount; expiringSoonCount }`.
  - `summarizeGiftCertificates(records: GiftCertificateRecord[], now?: Date): GiftCertificateSummary`.
  - `filterGiftCertificates(records: GiftCertificateRecord[], filters: GiftCertificateFilters, now?: Date): GiftCertificateRecord[]`.
  - Admin panel and dialogs using the existing `GiftCertificateService` and installed `@radix-ui/react-dialog` primitives (no new dependency).

- [ ] **Step 1: Write the failing dashboard aggregation/filter test**

Create `tests/giftCertificateDashboard.test.ts`:

```ts
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { GiftCertificateRecord } from '../src/lib/giftCertificates/types.ts';
import {
  filterGiftCertificates,
  summarizeGiftCertificates,
} from '../src/lib/giftCertificates/dashboard.ts';

const now = new Date('2026-12-20T18:00:00.000Z');
const base: GiftCertificateRecord = {
  id: '00000000-0000-4000-8000-000000000000',
  token: 'a'.repeat(43),
  folio: 'CDD-GIFT-2026-0001',
  status: 'active',
  coverage_type: 'fixed_amount',
  treatment_id: null,
  treatment_name: null,
  coverage_amount_hnl: 1000,
  beneficiary_name: 'María López',
  purchaser_name: 'Juan Pérez',
  dedication: null,
  payment_method: 'efectivo',
  issued_at: '2026-12-20T18:00:00.000Z',
  expires_at: '2027-03-20T18:00:00.000Z',
  issued_by: 'user_admin',
  issuance_payment_id: '00000000-0000-4000-8000-000000000001',
  redeemed_at: null,
  redemption_patient_id: null,
  redemption_patient_name: null,
  redemption_treatment_id: null,
  redemption_treatment_name: null,
  redemption_payment_id: null,
  redeemed_by: null,
  extended_at: null,
  extended_by: null,
  cancelled_at: null,
  cancelled_by: null,
  cancellation_reason: null,
  created_at: '2026-12-20T18:00:00.000Z',
  updated_at: '2026-12-20T18:00:00.000Z',
};
const make = (overrides: Partial<GiftCertificateRecord>): GiftCertificateRecord => ({
  ...base,
  ...overrides,
});
const records: GiftCertificateRecord[] = [
  make({ id: '1', folio: 'CDD-GIFT-2026-0001' }),
  make({
    id: '2',
    folio: 'CDD-GIFT-2026-0002',
    coverage_type: 'treatment',
    treatment_id: 12,
    treatment_name: 'Limpieza dental',
    beneficiary_name: 'Ana Torres',
    coverage_amount_hnl: 500,
    expires_at: '2026-12-27T18:00:00.000Z',
  }),
  make({
    id: '3',
    folio: 'CDD-GIFT-2026-0003',
    beneficiary_name: 'Pedro Ruiz',
    expires_at: '2026-12-19T18:00:00.000Z',
  }),
  make({
    id: '4',
    folio: 'CDD-GIFT-2026-0004',
    status: 'redeemed',
    beneficiary_name: 'Rosa Díaz',
    coverage_amount_hnl: 500,
  }),
  make({
    id: '5',
    folio: 'CDD-GIFT-2026-0005',
    status: 'expired',
    beneficiary_name: 'Luis Gómez',
    coverage_amount_hnl: 200,
  }),
  make({
    id: '6',
    folio: 'CDD-GIFT-2026-0006',
    status: 'cancelled',
    beneficiary_name: 'Eva Mora',
    coverage_amount_hnl: 300,
  }),
];

describe('gift certificate dashboard helpers', () => {
  test('summarizes effective statuses, active/ redeemed values, and 7-day expiring count', () => {
    assert.deepEqual(summarizeGiftCertificates(records, now), {
      totalCount: 6,
      activeCount: 2,
      activeAmountHnl: 1500,
      redeemedCount: 1,
      redeemedAmountHnl: 500,
      expiredCount: 2,
      cancelledCount: 1,
      expiringSoonCount: 1,
    });
  });

  test('filters by accent-insensitive query, effective status, and coverage', () => {
    assert.deepEqual(
      filterGiftCertificates(records, { query: 'MARIA' }, now).map((r) => r.id),
      ['1'],
    );
    assert.deepEqual(
      filterGiftCertificates(records, { status: 'active', coverage: 'treatment' }, now).map((r) => r.id),
      ['2'],
    );
    assert.deepEqual(
      filterGiftCertificates(records, { status: 'expired' }, now).map((r) => r.id),
      ['3', '5'],
    );
    assert.deepEqual(
      filterGiftCertificates(records, { status: 'active', query: 'ana' }, now).map((r) => r.id),
      ['2'],
    );
    assert.deepEqual(
      filterGiftCertificates(records, { query: '0006' }, now).map((r) => r.id),
      ['6'],
    );
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/giftCertificateDashboard.test.ts`
Expected: FAIL because `dashboard.ts` does not exist.

- [ ] **Step 3: Implement pure dashboard helpers**

- `summarizeGiftCertificates`: compute statuses through `effectiveGiftCertificateStatus` with `now`; round summed amounts to cents. `expiringSoonCount` counts effective active records with `expires_at > now` and `expires_at <= now + 7 days`.
- `filterGiftCertificates`: apply effective status first; then exact coverage; then query normalized with `normalize('NFD')`, combining-diacritic removal, and lowercase, matching folio, beneficiary, or purchaser. Empty query matches all. Preserve input order.

- [ ] **Step 4: Build the admin Dashboard panel and dialogs**

- `GiftCertificatesPanel.tsx` (`'use client'`):
  - Load `GiftCertificateService.list()` on mount and after each successful mutation; track loading/error/empty separately. Never render fake KPI values while loading. If `public/images/diamond-logo.png` is required for visual acceptance, still allow the app to render using the canvas monogram fallback.
  - Header with title `Tarjetas de Regalo`, short description, and `Emitir tarjeta` button. KPI cards use `summarizeGiftCertificates`: total, active + active value, redeemed + redeemed value, expired, cancelled, expiring within 7 days. Use `formatGiftAmount`.
  - Search input labeled `Buscar por folio, beneficiario o comprador`, status select `Todas/Activas/Redimidas/Vencidas/Canceladas`, coverage select `Todos/Monto fijo/Tratamiento`. Table/card view uses `filterGiftCertificates`.
  - Show an `aria-live="polite"` status region for load errors and successful action messages. All controls have visible labels or `aria-label`; focus rings use existing teal/slate tokens.
- `GiftCertificateStats.tsx`: semantic KPI cards with icon + text labels, responsive `grid-cols-2 lg:grid-cols-6`, light/dark surfaces, no color-only meaning.
- `GiftCertificateTable.tsx`:
  - Desktop table columns Folio, Beneficiario, Cobertura, Valor, Emitida, Vence, Estado, Acciones; mobile renders stacked cards instead of horizontal scrolling.
  - Status badge text and colors: active `Activa` emerald, redeemed `Redimida` rose/red, expired `Vencida` amber, cancelled `Cancelada` slate. Include icon/text, not color alone.
  - Use `effectiveGiftCertificateStatus(record)` at render time. Actions: Preview/Descargar for all; Canjear only for effective active; Extender only when `canExtendGiftCertificate`; Cancelar only when `canCancelGiftCertificate`.
- `IssueGiftCertificateModal.tsx`:
  - Radix Dialog with Title/Description, Portal, focus trap, Escape/overlay close, and body scroll lock. Form fields: `beneficiario`, `comprador`, coverage radios `Monto fijo` / `Tratamiento`, conditional HNL amount input (`step=0.01`) or active treatment select loaded from `TreatmentService.getTreatments()` (`id`, `nombre`, `precio`, `moneda`, `activo !== false`), optional `dedicación` (max 240), and payment radio/select with exactly three options: `Efectivo`, `Transferencia`, `Tarjeta / POS`. Never offer `Tarjeta de Regalo` at issuance.
  - Validate with `issueGiftCertificateSchema`; map zod issues to Spanish field errors, set `aria-invalid`/`aria-describedby`. Disable submit while saving and prevent double-submit.
  - Pass a live draft built with `buildDraftGiftCertificateRenderModel` to `GiftCertificateCanvas` beside the form on desktop and below it on mobile. Clearly label it `Vista previa (borrador)`; draft QR placeholder is non-scannable.
  - On successful POST, close the issue form, refresh the list, and open `GiftCertificatePreviewModal` for the returned record. Do not fake/seed a record before the API returns.
- `GiftCertificatePreviewModal.tsx`:
  - Accept `record` and optional `onClose`; create the canonical verification URL with `buildGiftCertificateVerificationUrl(record.token)` (NEXT_PUBLIC_APP_URL fallback), then generate QR with `createGiftCertificateQrDataUrl`. While QR is pending show `Generando código QR…`; on QR failure show a retry button and an error; never substitute placeholder QR data into downloadable content.
  - Build the render model only with a real `qrDataUrl`, draw with `GiftCertificateCanvas`, and capture the canvas element. Enable `Descargar JPG`, `Descargar PDF` only after both QR generation and render readiness; wire buttons to `exportGiftCertificateJpg`/`exportGiftCertificatePdf`.
  - Build WhatsApp text via `buildGiftWhatsAppMessage(record, verificationUrl)`, link via `buildGiftWhatsAppShareUrl`, target `_blank` with `rel="noopener noreferrer"`, and helper text to attach the downloaded JPG. Show folio, beneficiary, value, and expiry date. No QR or token is generated in a GET/list call.
- `RedeemGiftCertificateModal.tsx`:
  - Shows certificate folio/beneficiary/coverage/value and requires patient, treatment, and doctor. For treatment coverage, display/lock the covered treatment; for fixed coverage, choose an active treatment from the catalog. Search/filter selectors for patient and treatment loaded from `PatientService.getPatients()` and `TreatmentService.getTreatments()`, and doctors from `SupabaseDoctorService.getDoctors()`. Map fields explicitly (`paciente_id`/`nombre_completo`, treatment `id`/`nombre`, doctor `id`/`name`).
  - Submit validated `redeemGiftCertificateSchema` via `GiftCertificateService.redeem`; handle 409/error text in the dialog without closing; after success show applied amount and, when nonzero, `exceso a favor del paciente` amount. Refresh list on close and never allow resubmitting a redeemed card.
- `CancelGiftCertificateModal.tsx`: require trimmed reason 3–240 characters, validate with `cancelGiftCertificateSchema`, explain no automatic refund, call `GiftCertificateService.cancel`, show API error inline, refresh on success. Extend uses a confirmation dialog displaying `calculateGiftCertificateExtensionExpiry(record.expires_at)` before calling `GiftCertificateService.extend`.
- All dialogs use `@radix-ui/react-dialog` (`Root`, `Portal`, `Overlay`, `Content`, `Title`, `Description`, `Close`) with `aria-modal`, labels, visible focus styles, and 44px minimum tap targets. Use `cn` from `src/lib/utils.ts` and existing glass/slate/tailwind conventions. Do not add a new UI library or CSS framework.

- [ ] **Step 5: Integrate the admin-only Dashboard tab**

- In `app/(auth)/dashboard/page.tsx`, add `const [dashboardTab, setDashboardTab] = useState<'overview' | 'gift-certificates'>('overview');` and keep overview as the default. Add an effect that resets to `'overview'` if `userRole !== 'admin'`.
- Show the tab switcher only when `userRole === 'admin'`; admins are the only role allowed by `requireAdmin()`. Place it after the welcome header: two buttons in `role="tablist"` labeled `Resumen` and `Tarjetas de Regalo`, with `role="tab"`, `aria-selected`, `aria-controls`, and roving `tabIndex`; ArrowLeft/ArrowRight switches tabs and moves focus. Add `role="tabpanel"` wrappers with `aria-labelledby`.
- When the gift tab is selected for an admin, render `<GiftCertificatesPanel />` in place of the overview statistics/charts/alerts; otherwise preserve existing dashboard overview JSX unchanged. Keep existing dashboard modals outside the tab panel. Do not change any non-dashboard route or permission logic.

- [ ] **Step 6: Build the public verification page**

- `app/verificar/gift/[token]/page.tsx`: server component with `export const dynamic = 'force-dynamic'` and `export const revalidate = 0`; await params, call `getPublicGiftCertificateByToken(token)`, call `notFound()` when a domain not-found/invalid-token error is thrown, and pass only the `PublicGiftCertificate` DTO to `PublicGiftCertificateCard`. Set static metadata title `Verificar Tarjeta de Regalo | Clínica Dental Diamond`. Do not log or render the token.
- `not-found.tsx`: friendly `Tarjeta de regalo no encontrada` message with no technical details and a link to the clinic home page.
- `PublicGiftCertificateCard.tsx`: mobile-first centered card with `h1` `Verificación de Tarjeta de Regalo`, clinic title, folio, status badge, coverage, value, issue date, expiry date, beneficiary, optional treatment/dedication, and exact legal copy. Status is conveyed by text+icon+color: active `Activa` emerald, redeemed `Redimida` rose/red, expired `Vencida` amber, cancelled `Cancelada` slate.
  - Active: `Válida hasta <date>`, canje instructions, WhatsApp contact CTA (`https://wa.me/50494985346`).
  - Redeemed: show `Canjeada el <date>` and redemption patient/treatment when present.
  - Expired: explain the card is no longer valid for redemption.
  - Cancelled: explain the card was cancelled and cannot be used.
  - Never show admin actions, internal IDs/payment IDs/tokens, or unauthenticated API links. Public page must work without Clerk and preserve light/dark/theme responsiveness.

- [ ] **Step 7: Verify tests, typing, and manual UI flows**

Run: `node --test tests/giftCertificateDashboard.test.ts tests/giftCertificateDomain.test.ts tests/giftCertificatePresentation.test.ts`
Expected: PASS.
Run: `npx tsc --noEmit`
Expected: no TypeScript errors.
Manual check with `npm run dev`: admin sees the tab, non-admin/doctor/staff do not; issue fixed and treatment cards; confirm draft preview has no scannable QR; download JPG/PDF only after issuance and verify QR opens `/verificar/gift/<token>`; test active/redeemed/expired/cancelled verification views; check 390×844 and 1440×900, light/dark, keyboard focus/ESC, and visible error states. If `public/images/diamond-logo.png` is absent, record the visual acceptance as blocked until the human saves the supplied logo.

- [ ] **Step 8: Commit**

```bash
git add src/lib/giftCertificates/dashboard.ts tests/giftCertificateDashboard.test.ts components/gift-certificates app/verificar/gift app/\(auth\)/dashboard/page.tsx
git commit -m "feat: add gift certificate dashboard and public verification UI"
```

### Task 8: End-to-End Verification, Staging Migration Check, and Release Gate

**Files:**
- No planned production files. Use this checklist to verify Tasks 1–7 and to fix only defects found.
- Prerequisite asset: `public/images/diamond-logo.png` (human-supplied upload; do not replace it with a generated logo).

**Interfaces:**
- Consumes every completed task and existing report/payment behavior.
- Produces verified evidence for tests, typing, build, database atomicity, accounting, UI, and security before declaring the feature complete.

- [ ] **Step 1: Preflight worktree and asset review**

Run: `git status --short`
Expected: only intended gift-certificate changes plus the pre-existing dirty report-export files are present. Confirm `public/images/diamond-logo.png` exists; if not, record visual acceptance as blocked and continue non-visual verification.
Confirm without editing that these are never staged: `probe.mjs`, `src/lib/reports/exportChartImages.ts`, `tests/exportChartImages.test.ts`, and unrelated hunks in the pre-existing dirty files.

- [ ] **Step 2: Run all focused gift-certificate tests**

Run:
```bash
node --test tests/giftCertificateDomain.test.ts tests/giftCertificateMigration.test.ts tests/giftCertificateErrors.test.ts tests/giftCertificateAccounting.test.ts tests/giftCertificateLifecycle.test.ts tests/giftCertificatePresentation.test.ts tests/giftCertificateDashboard.test.ts tests/paymentAdvance.test.ts tests/feeSplitAggregation.test.ts tests/reportExports.test.ts tests/exportStudio.test.ts
```
Expected: PASS with zero failures. If a pre-existing dirty report test fails, compare it against a baseline and do not stage unrelated edits.

- [ ] **Step 3: Run typecheck, lint, and production build**

Run:
```bash
npx tsc --noEmit
npx eslint src/lib/giftCertificates src/lib/reports/nonCash.ts src/services/giftCertificateService.ts src/services/paymentAdvance.ts src/services/paymentService.ts src/services/reportsService.ts app/api/gift-certificates app/verificar components/gift-certificates "app/(auth)/dashboard/page.tsx" "app/(auth)/reports/page.tsx" tests/giftCertificateDomain.test.ts tests/giftCertificateMigration.test.ts tests/giftCertificateErrors.test.ts tests/giftCertificateAccounting.test.ts tests/giftCertificateLifecycle.test.ts tests/giftCertificatePresentation.test.ts tests/giftCertificateDashboard.test.ts
npm run build
```
Expected: typecheck and build succeed; no new ESLint errors in touched files. Do not run `npm run lint` because its script uses `--fix` and can rewrite unrelated dirty files; if `npm run lint:check` is used, treat only new errors in feature files as blocking.

- [ ] **Step 4: Validate migrations and atomicity against staging/disposable Supabase**

Use the project's normal migration workflow against a disposable or staging database (never production). Apply `20261220000000_gift_certificates.sql` and `20261220010000_gift_certificate_lifecycle.sql`. Verify:
1. **Privileges:** an `anon`/`authenticated` client cannot select either table, call any gift RPC directly, or read policies; service-role access works.
2. **Issuance:** issuing a card creates exactly one certificate, one HNL cash payment in `payments`, and one incrementing folio; call it sequentially and confirm `CDD-GIFT-<year>-0001` increments with no duplicates.
3. **Concurrent redemption:** run two `redeem_gift_certificate` calls for the same active certificate concurrently against the same DB. Exactly one returns JSON success; the other fails with `gift_certificate_not_active` (or the equivalent locked-state error). Confirm only one `tratamientos_completados`, one redemption `payments` row, one split set, and one optional `patient_credits` row.
4. **Expiry boundary:** redeeming with `p_redeemed_at = expires_at` fails with `gift_certificate_expired`; redeeming at `expires_at - 1 second` succeeds and stores `fecha_cita = clinic-local redeemed date` (for example `2027-03-21T03:00:00Z -> 2027-03-20`). Extending a card after expiry sets `expires_at` to the extension instant + 30 days; a second extension fails and `extended_at` remains set once.
5. **Amount branches:** on a treatment total of `1500`, a `2000` certificate yields applied `1500`, excess credit `1000` in exactly one `patient_credits` row, and a `gift_certificate` payment of `1500`; a `1000` certificate yields applied `1000`, no credit row, and remaining treatment balance `500`.
6. **Fee splits:** a configured treatment/doctor split produces exactly the expected `doctor_fee_splits` amount; a zero/unconfigured split inserts no rows. Redeeming a gift settlement appears in honorarios aggregation but not as cash/Cobrado.
7. **Lifecycle:** cancel rejects blank reasons, sets cancellation fields and `cancelled`, and rejected/redeemed cards cannot be extended/cancelled. All RPC failures roll back certificate/payment/treatment/credit/split side effects.
8. **Clean-up:** remove test rows only via the staging reset workflow; do not run destructive cleanup against production.

- [ ] **Step 5: Verify accounting/report consumers end to end**

Create one fixed value card and one treatment card, redeem each through the admin UI/API, then verify in the browser and DB:
- Issuance payments (`efectivo`, `transferencia`, or `tarjeta_pos`) are counted once in cash/report income.
- Redemption `gift_certificate` payments are excluded from cash/Cobrado totals, `/reports` financial transaction totals, and Excel/PDF cash exports, and are visibly marked as reference rows where listed.
- `ReportsService.getMonthlyCashIncomeByPerformingDoctor` and `getHonorariosEgresosInRange` still include the gift settlement's configured specialist fee split and attribute it to the correct performing doctor.
- `PaymentService.getPaymentSummary` and `CompletedTreatmentService.getPatientTreatmentStatistics` include the gift settlement in amount paid / remaining balance (only `saldo_positivo` is excluded from those balance-total payment filters).
- No duplicate cash is created on redemption; the redemption treatment links to exactly one `tratamientos_completados`, one redemption payment, and expected fee split(s).

- [ ] **Step 6: Verify UI, downloads, and public security**

Run: `npm run dev`, then with an admin account:
- Confirm the `Tarjetas de Regalo` Dashboard tab appears only for `userRole === 'admin'` (including arrow-key tab navigation), not for doctor, staff, or tech support.
- Issue both coverage types and confirm the live draft preview shows a non-scannable QR placeholder and final preview shows a real QR only after a 201 response.
- Download JPG and PDF and scan the QR with an external phone; it must open `${NEXT_PUBLIC_APP_URL}/verificar/gift/<token>` (fallback `https://app.dentaldiamondhn.com`) and show active, redeemed, expired, or cancelled with the correct message and localized dates.
- Confirm downloads are disabled on draft/QR/render failure, a missing logo falls back gracefully, and no blank/broken file can be downloaded.
- Verify `/verificar/gift/<token>` is reachable without login, has no admin data/IDs/tokens in DOM or network response beyond the URL, and shows a generic not-found for malformed/unknown tokens, including prototype-pollution-like inputs.
- Check mobile `390×844` and desktop `1440×900`, light/dark themes, keyboard focus/ESC on dialogs, and 44px tap targets. If the supplied logo was not saved at `public/images/diamond-logo.png`, mark final visual acceptance blocked until the human adds it.

- [ ] **Step 7: Final commit hygiene and report**

Run `git diff --stat`, `git status --short`, and `git log --oneline -8`; confirm no secrets, generated test files, `probe.mjs`, untracked report files, or unrelated dirty hunks were staged. Commit only verified feature fixes (never amend a failed commit). Report exact test/build results, staging validation evidence, and any remaining external blocker (missing logo or unavailable staging credentials).






