# Reports & Resumen Tab Unslop — Implementation Roadmap

> **Execution protocol (live document):** During implementation, update this file as each task is completed. Mark task checkboxes `[x]`, update each phase progress bar (`0%` → `25%` → `50%` → `75%` → `100%`), update the Master Progress Summary statuses/bars, and recalculate **Total Overall Completion**. Do not mark a task done until its acceptance criteria are verified.

## Decisions Locked In

- **Option A (data-honest):** Never invent expenses. For `doctor` / `tech_support`, `Flujo Neto` equals `kpis.ingresos.value` with subtitle `"Sin fuente de egresos configurada"`. No synthetic `Total Neto`, `Resta`, or mock trend percentages.
- **Single source of truth:** Reports data continues to flow through `POST /api/reports/data` → `ReportsService`, using cash-ledger rules (`isCashLedgerEntry()` + `paymentToHNL()`). Doctor requests fail closed when doctor scope cannot be resolved.
- **Clinic timezone:** Date defaults, presets, and payment bucketing use `America/Tegucigalpa` (`en-CA` date keys), never UTC date slices for local-day decisions.
- **Inclusive payment ranges:** `payments.fecha_pago` is `timestamptz`, so date-key ranges are queried as `[local midnight, next local midnight)` in UTC (`06:00Z` because Honduras is UTC-6 without DST). ISO timestamp inputs keep their existing inclusive-end semantics.
- **Resumen insights:** Three deterministic live insights replace static marketing copy. Admin receives `Cartera por Cobrar`; doctors receive `Resumen de Actividad`.
- **Clinic-local date helpers:** `src/lib/reports/dateRange.ts` is the shared source for clinic-local presets, today, range detection, saved-preference validation, and API date normalization.
- **Blank-date resilience:** Reports state starts synchronously from the current clinic-local month; hydration validates saved tab ranges, falls back to monthly when invalid or future, persists the repaired range, and reloads only when the hydrated window changed.
- **Visual direction:** Reports matches the restrained dashboard language: neutral glass cards, teal accents, pill presets, plain tables, subtle motion only where functional; no decorative gradients, framer-motion transitions, hover scaling, or pulsing badges.
- **Server reporting client:** `ReportsService` uses the service-role client on the server (API routes) and the browser anon client in the browser. This is required because `events` revokes all access from `anon`; the browser client cannot query calendar events for overview metrics.
- **Date-only treatment dates:** `tratamientos_completados.fecha_cita` is stored as midnight UTC (`YYYY-MM-DDT00:00:00+00:00`) representing a clinic-local date. Overview grouping uses its date prefix instead of shifting it back one day through the UTC-6 conversion.
- **No silent zeros:** `/api/reports/data` returns per-section errors and logs `section: message`; `/reports` shows a dismissible alert with the exact failing sections, preserves prior data on partial failure, and never caches a response with errors.

## Master Progress Summary

| Phase | Name | Target Files | Status | Progress |
|---|---|---|---|---|
| 1 | ReportsService scoping, clinic dates & overview summary | `services/reportsService.ts`, `app/api/reports/data/route.ts` | Complete | `[██████████] 100%` |
| 2 | Filter presets, cache refresh, access order & KPI cards | `app/(auth)/reports/page.tsx` | Complete | `[██████████] 100%` |
| 3 | Real Resumen charts & live insights | `app/(auth)/reports/page.tsx`, `components/ui/CashFlowChart.tsx` (reuse) | Complete | `[██████████] 100%` |
| 4 | Verification, TypeScript, ESLint & roadmap update | `npx tsc --noEmit`, targeted `eslint` | Complete | `[██████████] 100%` |
| 5 | Date initialization fix, full Reports unslop & regression coverage | `src/lib/reports/dateRange.ts`, `tests/reportsDateRange.test.ts`, `app/(auth)/reports/page.tsx`, `app/api/reports/data/route.ts`, `src/services/reportsService.ts`, `components/ui/CashFlowChart.tsx` | Complete | `[██████████] 100%` |
| 6 | Header/filter layout polish & live overview data fix | `app/(auth)/reports/page.tsx`, `app/api/reports/data/route.ts`, `src/services/reportsService.ts` | Complete | `[██████████] 100%` |
| 7 | Doctores tab unslop | `src/services/reportsService.ts`, `src/lib/reports/doctorPerformance.ts`, `tests/doctorPerformance.test.ts`, `app/(auth)/reports/page.tsx` | Complete | `[██████████] 100%` |

**Total Overall Completion:** `[██████████] 100%` (7/7 phases complete)

---

## Phase 1 — ReportsService Scoping, Clinic Dates & Overview Summary
Progress: `[██████████] 100%`

| Task ID | Deliverable | Exact File(s) | Acceptance Criteria | Status |
|---|---|---|---|---|
| P1-T1 | Fail-closed doctor scoping for cash queries | `services/reportsService.ts` | `getCashPaymentsInRange()` and `getMonthlyCashIncome()` return `[]` / `0` (never clinic-wide rows) when doctor args are passed and `resolveDoctorName()` returns `null` or the doctor has zero `tratamientoIds`. | [x] Complete |
| P1-T2 | Clinic-local payment bucketing | `services/reportsService.ts` | `getDailyCashFlowSeries()` buckets timestamp `fecha_pago` via `new Date(payment.fecha_pago).toLocaleDateString('en-CA', { timeZone: 'America/Tegucigalpa' })`; date-only values remain stable. | [x] Complete |
| P1-T3 | Fix Cobrado vs Facturado doctor scoping | `services/reportsService.ts` | `getCobradoVsFacturadoSeries()` forwards `doctorEmail` / `doctorUserId` into `getDailyCashFlowSeries()` so cobrado respects doctor scope. | [x] Complete |
| P1-T4 | Add `getOverviewSummary()` | `services/reportsService.ts` | Returns inclusive current/prior window KPI deltas (`deltaPercent: null` when `prev <= 0`), ascending daily series `{ date, label, ingresos, facturado, pacientesAtendidos, tratamientosCompletados }` with `es-HN` labels, and 3 deterministic live insights. | [x] Complete |
| P1-T5 | Overview insights | `services/reportsService.ts` | Insight 1 reports real `Cobrado / Facturado %` (or empty-period message); Insight 2 reports real lowest-demand Mon–Sat weekday + count from non-cancelled `events` (doctor-filtered via `dentist`); Insight 3 is admin `Cartera por Cobrar` or doctor `Resumen de Actividad` (completed treatments + active paid patients). | [x] Complete |
| P1-T6 | Reports API validation, role handling & payload | `app/api/reports/data/route.ts` | `startDate`/`endDate` validated as `YYYY-MM-DD`; invalid range or `startDate > endDate` returns 400; `admin`/`master_admin` treated as `isAdmin`; `overviewSummary` added to `sectionMap`; `doctorPerformance` exposed only when `isAdmin`. | [x] Complete |
| P1-T7 | Inclusive clinic-local payment boundaries | `services/reportsService.ts` | Date-key payment ranges compare `fecha_pago` against `[local midnight, next local midnight)` in UTC (`06:00Z`); ISO timestamp inputs retain existing inclusive-end behavior; monthly cash income uses the same boundaries. | [x] Complete |

---

## Phase 2 — Filter Presets, Cache Refresh, Access Order & KPI Cards
Progress: `[██████████] 100%`

| Task ID | Deliverable | Exact File(s) | Acceptance Criteria | Status |
|---|---|---|---|---|
| P2-T1 | Clinic-local defaults & `activePreset` | `app/(auth)/reports/page.tsx` | Defaults use `getClinicTodayKey()` (`America/Tegucigalpa`); `activePreset` tracks `daily | weekly | monthly | yearly | custom`. | [x] Complete |
| P2-T2 | Working preset buttons | `app/(auth)/reports/page.tsx` | Clicking `Hoy`/`Semana`/`Mes`/`Año` computes clinic-local ranges (`Hoy` today..today; `Semana` today-6d..today; `Mes` month 1st..today; `Año` Jan 1..today), updates current/applied dates, and persists `tabDateRanges[activeTab]` (plus `timeRange`) in one `updatePagePrefs` call. | [x] Complete |
| P2-T3 | Manual custom range validation | `app/(auth)/reports/page.tsx` | Editing `Desde`/`Hasta` switches to `custom`, sets `max={getClinicTodayKey()}`, and validates `start <= end` before committing or persisting. | [x] Complete |
| P2-T4 | Refresh cache invalidation | `app/(auth)/reports/page.tsx` | `handleRefresh()` deletes `dataCache.current[cacheKey]` before incrementing `reloadTrigger`. | [x] Complete |
| P2-T5 | AccessDenied ordering | `app/(auth)/reports/page.tsx` | Render order is `if (!isLoaded)` → role check / `AccessDenied` → `if (loading)` → error, so unauthorized users never see loading skeletons. | [x] Complete |
| P2-T6 | Live KPI cards | `app/(auth)/reports/page.tsx` | Request `overviewSummary`; request `doctorPerformance` only for admin/master_admin. Replace KPI block with `overviewSummary.kpis`; remove `12.5%`, `8.2%`, synthetic `Total Neto`/`Resta`; Admin card 4 = `Cuentas por Cobrar`; doctor/tech_support card 4 = `Flujo Neto` Option A (subtitle `"Sin fuente de egresos configurada"`). | [x] Complete |

---

## Phase 3 — Real Resumen Charts & Live Insights
Progress: `[██████████] 100%`

| Task ID | Deliverable | Exact File(s) | Acceptance Criteria | Status |
|---|---|---|---|---|
| P3-T1 | Reuse `CashFlowChart` for income trend | `app/(auth)/reports/page.tsx`, `components/ui/CashFlowChart.tsx` | Admin uses `mode="admin-production"` with `adminData` mapped `{ date, label, cobrado: d.ingresos, facturado: d.facturado, citasProgramadas: d.tratamientosCompletados }`; doctor/tech_support uses `mode="clinical"` mapped `{ date, label, ingresos: d.ingresos, citasProgramadas: 0, tratamientosCompletados, pacientesAtendidos }`. | [x] Complete |
| P3-T2 | Chart type control | `app/(auth)/reports/page.tsx` | Reports page manages `chartType` (`area | bar | stacked | line | mixed`) and passes `onChartTypeChange` to `CashFlowChart`. | [x] Complete |
| P3-T3 | Bind patient & treatment charts | `app/(auth)/reports/page.tsx` | `Tendencia de Pacientes` and `Tratamientos Realizados` use `overviewSummary?.series`, `XAxis dataKey="label"`, `YAxis allowDecimals={false}`, `pacientesAtendidos` / `tratamientosCompletados`; `CustomTooltip` formats with `es-HN`. | [x] Complete |
| P3-T4 | Replace static insights | `app/(auth)/reports/page.tsx` | `Insights Inteligentes` renders `overviewSummary?.insights || []` with styling keyed by `type: 'opportunity' | 'optimization' | 'info'`. | [x] Complete |

---

## Phase 4 — Verification, TypeScript, ESLint & Roadmap Update
Progress: `[██████████] 100%`

| Task ID | Deliverable | Exact File(s) | Acceptance Criteria | Status |
|---|---|---|---|---|
| P4-T1 | TypeScript verification | `services/reportsService.ts`, `app/api/reports/data/route.ts`, `app/(auth)/reports/page.tsx` | `npx tsc --noEmit` exits 0 with no new errors. | [x] Complete |
| P4-T2 | Targeted ESLint | touched files | `npx eslint services/reportsService.ts app/api/reports/data/route.ts "app/(auth)/reports/page.tsx" components/ui/CashFlowChart.tsx --max-warnings=50` has 0 errors; remaining warnings are pre-existing `any` / hook-dependency warnings. | [x] Complete |
| P4-T3 | Final roadmap update | `docs/REPORTS_RESUMEN_UNSLOP_PLAN.md` | All completed tasks checked, all phase bars/statuses updated, total overall completion recalculated. | [x] Complete |

---

## Phase 5 — Date Initialization Fix, Full Reports Unslop & Regression Coverage
Progress: `[██████████] 100%`

| Task ID | Deliverable | Exact File(s) | Acceptance Criteria | Status |
|---|---|---|---|---|
| P5-T1 | Shared clinic-local date module + unit tests | `src/lib/reports/dateRange.ts`, `tests/reportsDateRange.test.ts` | Exports clinic today, daily/weekly/monthly/yearly presets (`Hoy` = today; `Semana` = today-6d..today; `Mes` = month 1st..today; `Año` = Jan 1..today), saved-range validation, preset detection, and API normalization; focused tests pass. | [x] Complete |
| P5-T2 | API normalization for blank/missing dates | `app/api/reports/data/route.ts` | Missing or empty `startDate`/`endDate` fill from the current clinic-local month before validation; explicit ranges preserve provided dates; malformed keys or reversed ranges still return 400 `Invalid date range`. | [x] Complete |
| P5-T3 | Synchronous monthly defaults + consolidated hydration | `app/(auth)/reports/page.tsx` | Initial state uses `getPresetDateRange('monthly')` for filter, applied/current dates, and ref; single hydration effect validates saved `tabDateRanges[activeTab]`, falls back to monthly for invalid/future saved values, persists repairs, and triggers reload only when the hydrated dates changed. | [x] Complete |
| P5-T4 | Custom range guards & data fallbacks | `app/(auth)/reports/page.tsx` | Date inputs reject empty/future values, cap at clinic today, commit on blur only through `isValidSavedReportRange`, and data/refresh fallbacks never send blank dates. | [x] Complete |
| P5-T5 | KPI promedio payload + dead state cleanup | `src/services/reportsService.ts`, `app/(auth)/reports/page.tsx` | Overview exposes `kpis.tratamientos.promedio = currentIngresos / currentTratamientos` (0 when no treatments); Reports displays it in the Tratamientos card and removes unused `revenueStats` state/cache handling and local `tabDateRanges`. | [x] Complete |
| P5-T6 | Full Reports page + embedded chart unslop | `app/(auth)/reports/page.tsx`, `components/ui/CashFlowChart.tsx` | All tabs use neutral card surfaces, pill presets, clean header/tabs/loading/error, 4-column KPI cards with sparklines, teal/amber/sky insight accents, plain tables and filters; removes framer-motion, decorative gradients, hover scaling, pulse dots, unused imports, and matches dashboard typography/colors. | [x] Complete |
| P5-T7 | Regression verification & roadmap update | tests, TypeScript, targeted ESLint, this document | `npm test`, `npx tsc --noEmit`, targeted ESLint, and `git diff --check` pass; roadmap records exact evidence and remaining browser-auth limitation. | [x] Complete |

## Phase 6 — Header/Filter Layout Polish & Live Overview Data Fix
Progress: `[██████████] 100%`

| Task ID | Deliverable | Exact File(s) | Acceptance Criteria | Status |
|---|---|---|---|---|
| P6-T1 | Remove duplicate Reports header | `app/(auth)/reports/page.tsx` | Remove the duplicate back-to-menu button, `<h1>Reportes</h1>`, subtitle, and top-right refresh header; retain global navigation and the page title in the sidebar. | [x] Complete |
| P6-T2 | Relocate refresh & tighten layout | `app/(auth)/reports/page.tsx` | Refresh button moves into the `Periodo` filter bar after `Hasta`, uses the same compact `h-9` glass control style as the date inputs, and page top spacing is reduced to `pt-4`. | [x] Complete |
| P6-T3 | Flatten Resumen trend chart | `app/(auth)/reports/page.tsx`, `components/ui/CashFlowChart.tsx` | Remove the outer `AnimatedChart`/`REPORT_CARD` title wrapper around the trend chart; render `CashFlowChart` inside a single Bento card at `h-[380px]`. | [x] Complete |
| P6-T4 | Fix server reporting client | `src/services/reportsService.ts` | Use `createServiceClient()` on the server and browser anon client in the browser; verified the prior all-zero overview was caused by `permission denied for table events` (`42501`) from the anon role. | [x] Complete |
| P6-T5 | Surface partial API errors | `app/api/reports/data/route.ts`, `app/(auth)/reports/page.tsx` | API logs and returns exact `section: message` errors; page shows a dismissible `role="alert"` banner, preserves prior overview data on partial failure, rejects malformed payloads, and never caches responses with errors. | [x] Complete |
| P6-T6 | Stop swallowing overview balance errors | `src/services/reportsService.ts` | `getOutstandingBalancesSummary()` propagates errors into `overviewSummary` instead of returning synthetic zero balances. | [x] Complete |
| P6-T7 | Date-only treatment bucketing | `src/services/reportsService.ts` | `tratamientos_completados.fecha_cita` timestamp prefixes are grouped as clinic dates without UTC-to-local previous-day shift; verified `59` treatments for `2026-12-01`–`2026-12-16`. | [x] Complete |
| P6-T8 | Final verification & roadmap update | tests, TypeScript, targeted ESLint, this document | `npx tsc --noEmit`, `npm test`, targeted ESLint, `git diff --check`, and live service diagnostic pass; roadmap records evidence and remaining browser-auth limitation. | [x] Complete |

## Phase 7 — Doctores Tab Unslop
Progress: `[██████████] 100%`

| Task ID | Deliverable | Exact File(s) | Acceptance Criteria | Status |
|---|---|---|---|---|
| P7-T1 | Clinic-bounded doctor metrics with real payments & appointments | `src/services/reportsService.ts`, `src/lib/reports/doctorPerformance.ts` | `getDoctorPerformance` respects `startDate`/`endDate` using clinic-local boundaries; aggregates `tratamientos` (completed treatment count), `pacientes` (distinct patients), `facturado` (sum `total_final` HNL), `cobrado` (cash received HNL via `isCashLedgerEntry` + `paymentToHNL`), `pendiente` (`max(0, facturado - cobrado)`), `citasAsignadas`/`citasCompletadas`/`citasCanceladas` from `events` matched by `dentist`, `tasaCumplimiento`, `ticketPromedio`, `topProcedimiento` (most frequent procedure by quantity), `participacionPct` (share of clinic `facturado`). | [x] Complete |
| P7-T2 | Pure aggregation helper with regression tests | `src/lib/reports/doctorPerformance.ts`, `tests/doctorPerformance.test.ts` | `aggregateDoctorPerformance` pure function handling multi-doctor treatment splits, out-of-period payment attribution, appointment statuses, procedure frequency, and activity filtering; unit tests cover unique patient/treatment counts, shared treatment payment allocation, unassigned fallback, and payment-linked out-of-period treatments. | [x] Complete |
| P7-T3 | Fix chart truncation, tooltip collision & table UI | `app/(auth)/reports/page.tsx` | X-axis uses `shortName` (e.g., "Dra. S. Calix") with `interval={0}`; tooltip shows `fullName`; two-column bento row: left chart (Tratamientos, Pacientes, Citas Completadas) and right chart (Facturado vs Cobrado) with `maxBarSize={36}`, `barGap={6}`, `radius={[6,6,0,0]}`; table columns: Doctor (avatar + initials + name + specialty), Procedimiento Top, Citas (Comp./Asig.) with % badge, Pacientes, Tratamientos, Ticket Prom., Facturado, Cobrado, Pendiente, Participación (progress bar + %); empty state "No hay actividad registrada por doctores en este período". | [x] Complete |
| P7-T4 | Verification & roadmap update | `npx tsc --noEmit`, `npm test`, targeted `eslint`, `git diff --check` | TypeScript clean, 335 tests pass, ESLint 0 errors (only pre-existing `any` warnings), no whitespace errors; live service diagnostic shows sane per-doctor metrics for Dec 2026 and full year 2026. | [x] Complete |

## Verification Evidence

- `npx tsc --noEmit` → exit 0, no output.
- `npx eslint "app/(auth)/reports/page.tsx" app/api/reports/data/route.ts src/services/reportsService.ts --max-warnings=50` → 0 errors, 42 warnings (pre-existing `@typescript-eslint/no-explicit-any`).
- `npm test` → 332 tests passed, 0 failed (includes 10 clinic date-range tests).
- `git diff --check` → no whitespace errors.
- Live `ReportsService.getOverviewSummary('2026-12-01', '2026-12-16')` diagnostic → `ingresos=108574`, `pacientes=52`, `tratamientos=59`, `promedio=1840.24`, `outstandingBalances=7650` across `5` patients, `16` series points, `3` insights.
- Root-cause diagnostic → anon client query on `events` returns `permission denied for table events` (`42501`); service-role server client returns live rows.
- `npm run build` → not used as a gate; the command exceeded the 600s timeout before producing build output. TypeScript verification passed independently.
- Browser check: `/reports` correctly redirects to `/sign-in?redirect_url=%2Freports` in the available local profile (no authenticated session), with no browser console errors; authenticated visual inspection of the reports tabs remains manual.
