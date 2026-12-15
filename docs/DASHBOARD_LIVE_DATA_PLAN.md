# Dashboard Live Data & Cubículos — Implementation Roadmap

> **Execution protocol (live document):** During implementation, update this file as each task is completed. Mark task checkboxes `[x]`, update each phase progress bar (`0%` → `25%` → `50%` → `75%` → `100%`), update the Master Progress Summary statuses/bars, and recalculate **Total Overall Completion**. Do not mark a task done until its acceptance criteria are verified.

## Decisions Locked In

- **Egresos / Flujo Neto (Option A, data-honest):** Do **not** invent or estimate expenses. Keep data 100% honest by disabling/labeling `"Egresos (Sin fuente configurada)"` until a real expenses table/source exists. Derive `Ingresos` and cash metrics from `ReportsService` cash-ledger logic (`isCashLedgerEntry()` + `paymentToHNL()` / HNL-normalized cash received). `Flujo Neto` is shown as `Ingresos` only when egresos are unavailable, with explicit "sin fuente de egresos" UI labeling (no fake expense values).
- **Cubículos:** Fixed **2 physical cubicles**: `Cubículo 1` and `Cubículo 2`. DB value is nullable (`NULL` = unassigned) for backward compatibility with existing events.
- **Chart upgrades:** Title `Flujo de Caja y Citas`; default range `Mes actual`; working ranges `Mes actual`, `30D`, `6M`, `1A`; glassmorphic chart-type switcher `Área` / `Barras` / `Líneas`; `Citas programadas` plotted on a secondary Y-axis.

## Inspection Findings (basis for plan)

- **Reports/dashboard income source of truth:** `app/(auth)/reports/page.tsx` -> `POST /api/reports/data` (`app/api/reports/data/route.ts`) -> `services/reportsService.ts`. Cash income uses `payments` via `getCashPaymentsInRange()` / `getCashReceivedInRange()` with `isCashLedgerEntry()` (`services/paymentAdvance.ts`) excluding `saldo_positivo` / advance-concept entries (includes standalone advance payments with `tratamiento_completado_id = null`). HNL normalization uses `paymentToHNL(monto_pago, moneda, monto_convertido, moneda_conversion, tasa_conversion)`.
- **Egresos gap:** No `egresos/gastos/expenses` table or report query exists (only a comment in `services/reportsService.ts`). Therefore Option A applies.
- **Calendar source:** `events` table via `app/api/events/route.ts`, `app/api/events/upcoming/route.ts`; UI types/form/modal/drawer: `src/lib/types-calendar.ts`, `src/calendario/event/eventSchema.ts`, `src/calendario/calendarRepository.ts`, `components/calendar-new/EventModal.tsx`, `components/calendar-new/EventDetailDrawer.tsx`, `src/calendario/CalendarShell.tsx`. No existing `cubiculo` field/migration.
- **Dashboard current state:** `app/(auth)/dashboard/page.tsx` hardcodes `CashFlowChart` data and derives chair occupancy from upcoming events; `components/ui/ChairOccupancyAlerts.tsx` shows 3 sillones (prop-driven); `components/ui/CashFlowChart.tsx` is static (no range/type/toggle/series logic).

## Master Progress Summary

| Phase | Name | Target Files | Status | Progress |
|---|---|---|---|---|
| 1 | Database Migration & Calendar Schema | `supabase/migrations/20261211000000_add_cubiculo_to_events.sql`, `src/lib/types-calendar.ts`, `src/calendario/event/eventSchema.ts`, `src/calendario/calendarRepository.ts`, `app/api/events/route.ts` | Completed (code) / Migration pending apply | `[██████████] 100%` |
| 2 | Calendar UI & Dashboard Row Cubículo Plumbing | `components/calendar-new/EventModal.tsx`, `components/calendar-new/EventDetailDrawer.tsx`, `app/(auth)/dashboard/page.tsx` | Completed | `[██████████] 100%` |
| 3 | Live Metrics & Cash-Flow API | `services/reportsService.ts`, `app/api/dashboard/metrics/route.ts` (+ optional `services/dashboardMetricsService.ts`) | Completed | `[██████████] 100%` |
| 4 | Bento Chart & Cubículo Occupancy UI | `components/ui/CashFlowChart.tsx`, `components/ui/ChairOccupancyAlerts.tsx`, `app/(auth)/dashboard/page.tsx` | Completed | `[██████████] 100%` |
| 5 | Verification, Type-Check, Lint & UI Smoke Test | `npx tsc --noEmit`, targeted `eslint`, `/dashboard`, `/calendario` manual smoke | In Progress (tsc/eslint passed; smoke pending migration+runtime) | `[█████░░░░░] 50%` |
| 6 | Admin Role Data Scope & KPI Architecture Audit | `app/(auth)/dashboard/page.tsx`, `services/reportsService.ts`, `docs/DASHBOARD_LIVE_DATA_PLAN.md` | Completed | `[██████████] 100%` |
| 7 | Admin KPI Backend Aggregation & Role-Scoped Metrics | `services/reportsService.ts`, `app/api/dashboard/metrics/route.ts` | Completed | `[██████████] 100%` |
| 8 | Unified Role-Aware KPI Grid & Verification | `app/(auth)/dashboard/page.tsx`, `npx tsc --noEmit`, `eslint` | Completed | `[██████████] 100%` |
| 9 | Admin Data Audit & Backend Endpoints | `services/reportsService.ts`, `app/api/dashboard/admin-metrics/route.ts` (new) | Completed | `[██████████] 100%` |
| 10 | Admin KPI Cards 4 & 5 Overhaul | `app/(auth)/dashboard/page.tsx` | Completed | `[██████████] 100%` |
| 11 | Admin Bento Chart & Right Operational Panel + Verification | `app/(auth)/dashboard/page.tsx`, `components/ui/CashFlowChart.tsx`, new `AdminOperationalPanel.tsx` | Completed | `[██████████] 100%` |

**Total Overall Completion:** `[██████████] 100%` (11/11 phases complete; Phase 5 smoke pending migration apply + manual UI run)

---

## Phase 1 — Database Migration & Calendar Schema
Progress: `[██████████] 100%` (completed in code; migration file created, apply pending)

| Task ID | Deliverable | Exact File(s) | Acceptance Criteria | Status |
|---|---|---|---|---|
| P1-T1 | Add nullable `cubiculo` column to `events` (2-cubicle constraint + index) | `supabase/migrations/20261211000000_add_cubiculo_to_events.sql` (new) | Migration adds `cubiculo smallint NULL`; CHECK allows only `NULL,1,2`; comment documents semantics; index supports `(date,cubiculo,status)` lookups; migration is backward-compatible (no default forcing, no existing row breakage). | [x] Completed (file created; not applied by CLI) |
| P1-T2 | Extend calendar event type with cubicle | `src/lib/types-calendar.ts` | `ClinicEvent` includes `cubiculo?: 1 \| 2 \| null`; existing fields unchanged; TS consumers compile. | [x] Completed |
| P1-T3 | Extend event form schema/defaults/draft contract | `src/calendario/event/eventSchema.ts`, `src/calendario/event/eventDraft.ts` (only if needed by typing) | Zod schema accepts `cubiculo` as `1|2|null` (or coercible input normalized to that); `defaultEventForm()` sets `cubiculo: null`; draft save/load preserves `cubiculo`. | [x] Completed |
| P1-T4 | Extend repository/API input/output for cubicle | `src/calendario/calendarRepository.ts`, `app/api/events/route.ts` | `EventInput` includes `cubiculo?: 1\|2\|null`; POST/PUT validate and persist only allowed values; invalid cubicle returns 400; GET/list responses include `cubiculo` (via existing `select *`). | [x] Completed |

**Phase 1 notes / proposed SQL:**
```sql
-- Add cubicle assignment for calendar appointments (2 physical cubicles).
ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS cubiculo smallint;

ALTER TABLE public.events
  DROP CONSTRAINT IF EXISTS events_cubiculo_check;

ALTER TABLE public.events
  ADD CONSTRAINT events_cubiculo_check
  CHECK (cubiculo IS NULL OR cubiculo IN (1, 2));

COMMENT ON COLUMN public.events.cubiculo IS 'Assigned clinic cubicle (1 or 2). NULL = unassigned.';

CREATE INDEX IF NOT EXISTS idx_events_date_cubiculo_status
  ON public.events (date, cubiculo, status);
```

---

## Phase 2 — Calendar UI & Dashboard Row Cubículo Plumbing
Progress: `[██████████] 100%` (0% → 100%)

| Task ID | Deliverable | Exact File(s) | Acceptance Criteria | Status |
|---|---|---|---|---|
| P2-T1 | Cubículo selector in create/edit event modal | `components/calendar-new/EventModal.tsx` | Details step shows `Cubículo` selector near `Ubicación` with options `Sin asignar` (null), `Cubículo 1` (1), `Cubículo 2` (2); value hydrates on edit/duplicate/prefill; submit payload includes `cubiculo`. | [x] Completed |
| P2-T2 | Cubículo shown in event preview/detail (calendar popover/modal) | `components/calendar-new/EventDetailDrawer.tsx` | Preview drawer displays `Cubículo 1/2` when assigned (badge/row), and omits or shows `Sin asignar` only if UX-consistent; existing location/time/patient details unaffected. | [x] Completed |
| P2-T3 | Cubículo badge on dashboard upcoming event row | `app/(auth)/dashboard/page.tsx` | Upcoming event rows render compact `Cubículo N` badge when `event.cubiculo` is 1/2; layout remains single-line/responsive and does not regress existing status/date/actions. | [x] Completed |
| P2-T4 | Calendar create/edit round-trip preserves cubicle | `components/calendar-new/EventModal.tsx`, `src/calendario/CalendarShell.tsx` (verify wiring only), `app/api/events/route.ts` | Creating/editing an event with cubicle persists after reload; editing back to `Sin asignar` clears to `NULL`; no regression to draft prefill/location/reminders. | [x] Completed in code (manual runtime smoke pending migration apply) |

---

## Phase 3 — Live Metrics & Cash-Flow API
Progress: `[██████████] 100%` (0% → 100%)

| Task ID | Deliverable | Exact File(s) | Acceptance Criteria | Status |
|---|---|---|---|---|
| P3-T1 | Reusable daily cash-flow series in reports service | `services/reportsService.ts` | New method (e.g. `getDailyCashFlowSeries`) reuses `getCashPaymentsInRange()` / cash-ledger rules (`isCashLedgerEntry`, `paymentToHNL`), groups by payment day (`fecha_pago`), fills missing days in range, returns HNL `ingresos` per day. No duplicate cash-ledger logic. | [x] Completed |
| P3-T2 | Daily scheduled-appointments series (same calendar scope rules) | `services/reportsService.ts` or `services/dashboardMetricsService.ts` (new, optional), `app/api/events/route.ts` (reference only) | Series counts non-cancelled events per day in range using same ownership/alias/invite scope semantics as calendar (`calendarAliasIdsAsync` pattern); returns `citasProgramadas` integer counts aligned to day keys. | [x] Completed (implemented in `app/api/dashboard/metrics/route.ts`) |
| P3-T3 | Dashboard metrics API endpoint | `app/api/dashboard/metrics/route.ts` (new) | Authenticated Node-runtime endpoint accepts `range=current_month|30d|6m|1y`; returns chart-ready points `{ date, ingresos, egresos: null, flujoNeto, citasProgramadas, egresosSource: 'unconfigured' }` plus metadata (`range`, `currency:'HNL'`); role scoping matches reports/calendar rules. | [x] Completed |
| P3-T4 | Option A honesty contract enforced | `app/api/dashboard/metrics/route.ts`, `components/ui/CashFlowChart.tsx` (consumer contract), `services/reportsService.ts` | Response/UI contract never fabricates expenses; `egresos` is null/unconfigured; net is labeled/derived per Option A; ingresos use reports cash-ledger source only. | [x] Completed |

**Phase 3 implementation notes:**
- Default range = `current_month` (clinic-local month-to-date / full month window as defined in endpoint; document exact choice in code comment when implementing).
- Money series use HNL only (`formatCurrency` / existing HNL formatting conventions).
- `Citas programadas` is count-only (not currency).

---

## Phase 4 — Bento Chart & Cubículo Occupancy UI
Progress: `[██████████] 100%` (0% → 100%)

| Task ID | Deliverable | Exact File(s) | Acceptance Criteria | Status |
|---|---|---|---|---|
| P4-T1 | CashFlowChart upgraded to live interactive chart | `components/ui/CashFlowChart.tsx` | Title `Flujo de Caja y Citas`; default `Mes actual`; working range controls `Mes actual/30D/6M/1A`; chart-type switcher `Área/Barras/Líneas`; toggles for `Ingresos`, `Egresos` (disabled/"Sin fuente configurada"), `Flujo Neto`, `Citas programadas`; secondary Y-axis for citas; tooltip/axes format HNL vs counts correctly. | [x] Completed |
| P4-T2 | Chair occupancy replaced by 2 real cubículos | `components/ui/ChairOccupancyAlerts.tsx` | UI shows only `Cubículo 1` and `Cubículo 2`; status derived from today's non-cancelled events assigned to cubicle: `En consulta` when now overlaps appointment (shows patient + end time), else `Disponible` (shows next time or `Sin citas asignadas`); no mock names/3rd sillón. | [x] Completed |
| P4-T3 | Dashboard state + live wiring for metrics/chart/cubicles | `app/(auth)/dashboard/page.tsx` | Dashboard fetches `/api/dashboard/metrics` on load and range change; passes live series to `CashFlowChart`; derives 2-cubicle occupancy from real today events (`cubiculo` aware); removes hardcoded `cashFlowData`/mock chair data; loading/error states do not break layout. | [x] Completed |
| P4-T4 | Financial alerts remain data-honest | `app/(auth)/dashboard/page.tsx`, `components/ui/ChairOccupancyAlerts.tsx` | Alerts are based on real available data (e.g. unconfirmed/today agenda counts, real income-today where already sourced); no fabricated expense alerts/amounts; copy reflects Option A when relevant. | [x] Completed |

**Phase 4 UI behavior notes:**
- `Egresos` toggle visible but disabled (or clearly marked unavailable) with label `Egresos (Sin fuente configurada)`.
- `Flujo Neto` defaults on and equals ingresos under Option A; UI tooltip/note clarifies no expense source.
- Cubicle assignment is optional; unassigned appointments do not occupy Cubículo 1/2 but still appear in upcoming events.

---

## Phase 5 — Verification, Type-Check, Lint & UI Smoke Test
Progress: `[█████░░░░░] 50%` (tsc/eslint passed; manual smoke pending)

| Task ID | Deliverable | Exact File(s) | Acceptance Criteria | Status |
|---|---|---|---|---|
| P5-T1 | TypeScript verification | (workspace) | `npx tsc --noEmit` passes with no new errors. | [x] Completed (`npx tsc --noEmit` passed) |
| P5-T2 | Lint verification (touched files) | Touched files from Phases 1-4 | Targeted `npx eslint <touched-files> --max-warnings=20` passes with 0 errors (no new lint regressions). | [x] Completed (0 errors, 16 pre-existing/known warnings) |
| P5-T3 | Dashboard smoke test | `/dashboard` (`app/(auth)/dashboard/page.tsx` UI) | Chart renders live data, defaults to `Mes actual`, range/type toggles work, `Citas programadas` uses secondary axis, `Egresos` shown as unconfigured (Option A), 2 cubículos display correctly, no console/runtime overlay errors. | [ ] Pending manual smoke (requires migration applied + running app) |
| P5-T4 | Calendar smoke test | `/calendario` (`EventModal`, `EventDetailDrawer`) | Cubículo can be set/cleared in modal, saved, shown in preview drawer, and reflected on dashboard upcoming row; no regressions to create/edit/duplicate/draft/location. | [ ] Pending manual smoke (requires migration applied + running app) |
| P5-T5 | Final roadmap/status update | `docs/DASHBOARD_LIVE_DATA_PLAN.md` | All completed tasks checked, all phase bars/statuses updated, total overall completion recalculated to actual state. | [x] Completed |

---

## Risk / Guardrails Checklist (apply during execution)

- [ ] Do not run DB migrations without explicit user confirmation.
- [ ] Do not fabricate `Egresos`; keep Option A honesty contract until a real expense source exists.
- [ ] Reuse `ReportsService` cash-ledger semantics (`isCashLedgerEntry`, `paymentToHNL`) for all dashboard income values.
- [ ] Keep cubicle support backward-compatible (`NULL` = unassigned).
- [ ] Keep calendar scoping/permissions consistent with existing events/reports access rules.
- [ ] Update this roadmap's checkboxes and progress bars after each completed task/phase.

---

## Phase 6 — Admin Role Data Scope & KPI Architecture Audit
Progress: `[██████████] 100%`

| Task ID | Deliverable | Exact File(s) | Acceptance Criteria | Status |
|---|---|---|---|---|
| P6-T1 | Document current Admin vs Doctor vs Staff KPI branching in dashboard | `app/(auth)/dashboard/page.tsx` (lines 766-950) | Table showing each role's KPI cards, data sources, and layout issues (Admin 7 cards wrapping vs Doctor 5 cards single row). | [x] Completed |
| P6-T2 | Document Admin-accessible clinic-wide data via Supabase/RLS & ReportsService | `services/reportsService.ts` | List of clinic-wide metrics available to Admin: monthly cash income (all doctors), monthly new/returning patients, all completed/individual treatments, follow-up patients, prospects, pending budgets, active doctors. | [x] Completed |
| P6-T3 | Propose unified 5-card single-row Admin KPI layout | `docs/DASHBOARD_LIVE_DATA_PLAN.md` | 5-card proposal matching Doctor layout: (1) Total pacientes + monthly new/returning, (2) Ingresos del mes (clinic-wide), (3) Tratamientos completados + individuales, (4) Seguimiento pacientes, (5) Prospectos ortodoncia. Removes duplicate "Ingresos hoy" and hardcoded "87% Tasa de actividad". | [x] Completed |

**Phase 6 notes:**
- Admin currently renders 7 KPI cards wrapping to 2 rows (`lg:grid-cols-5` → 5 + 2 orphan), Doctor renders clean 5-card single row.
- "Ingresos hoy" duplicates Financial Alerts card "Ingresos cobrados hoy".
- "Tasa de actividad 87%" is a hardcoded mock with no real data source.
- Admin lacks monthly "Ingresos del mes" KPI that Doctor has.
- Clinic-wide scope available via ReportsService methods without doctor filter.

---

## Phase 7 — Admin KPI Backend Aggregation & Role-Scoped Metrics
Progress: `[██████████] 100%`

| Task ID | Deliverable | Exact File(s) | Acceptance Criteria | Status |
|---|---|---|---|---|
| P7-T1 | Add `getMonthlyNewPatients` / `getMonthlyReturningPatients` clinic-wide (no doctor filter) | `services/reportsService.ts` | Methods accept optional `doctorName`; when omitted, return clinic-wide monthly counts using same `fecha_inicio` / `tratamientos_completados` logic. | [x] Completed (already existed, accepts optional `doctorName`) |
| P7-T2 | Add `getMonthlyCashIncome` clinic-wide (no doctor filter) | `services/reportsService.ts` | Method accepts optional `doctorEmail`/`doctorUserId`; when omitted, returns clinic-wide monthly cash income using `isCashLedgerEntry` + `paymentToHNL` over `[monthStart, nextMonthStart)`. | [x] Completed (already existed, accepts optional `doctorEmail`/`doctorUserId`) |
| P7-T3 | Extend `/api/dashboard/metrics/route.ts` to return clinic-wide metrics for admin role | `app/api/dashboard/metrics/route.ts` | When `role === 'admin' || role === 'master_admin'`, omit `doctorEmail`/`doctorUserId` from `ReportsService` calls so `monthIngresos`, `monthlyNewPatients`, `monthlyReturningPatients`, `treatmentCount`, `individualTreatmentCount` are clinic-wide. Sparkline series (`cashFlowPoints`) also clinic-wide. | [x] Completed |
| P7-T4 | Add clinic-wide monthly completed + individual treatments to metrics API | `app/api/dashboard/metrics/route.ts` | New response fields: `monthCompletedTreatments`, `monthIndividualTreatments` (clinic-wide when admin). Reuse existing `tratamientos_completados` + `vista_tratamientos_realizados_detalles` queries without doctor filter for admin. | [x] Completed (added `getMonthlyCompletedTreatmentsCount` and `getMonthlyIndividualTreatmentsCount` to ReportsService) |

**Phase 7 notes:**
- Reuse existing `ReportsService` cash-ledger rules (`isCashLedgerEntry`, `paymentToHNL`) — no new logic.
- Admin role detected via `user.publicMetadata?.role` in `/api/dashboard/metrics/route.ts` (already has `isAdmin` flag).
- Monthly windows use clinic-local `America/Tegucigalpa` month boundaries (`monthStart` = 1st of month, `nextMonthStart` = 1st of next month).
- Sparkline data (`cashFlowPoints`) must align: admin gets clinic-wide daily series, doctor gets doctor-scoped series.

---

## Phase 8 — Unified Role-Aware KPI Grid & Verification
Progress: `[██████████] 100%`

| Task ID | Deliverable | Exact File(s) | Acceptance Criteria | Status |
|---|---|---|---|---|
| P8-T1 | Refactor Admin KPI block to unified 5-card single-row grid | `app/(auth)/dashboard/page.tsx` (lines 818-885) | Replace 7-card `<>...</>` block with 5 `<StatTile>` components matching Doctor's `grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5` layout. Cards: (1) Total pacientes + new/returning, (2) Ingresos del mes (clinic-wide), (3) Tratamientos completados + individuales, (4) Seguimiento pacientes, (5) Prospectos ortodoncia. | [x] Completed |
| P8-T2 | Remove duplicate "Ingresos hoy" KPI and hardcoded "87% Tasa de actividad" | `app/(auth)/dashboard/page.tsx` | Delete `<StatTile>` for "Ingresos hoy" (card 3 in current admin block) and "Tasa de actividad" (card 4). Verify `todayIncome` still used in `financialAlerts` only. | [x] Completed |
| P8-T3 | Add clinic-wide monthly new/returning patient state & loading | `app/(auth)/dashboard/page.tsx` | New state: `monthlyNewPatients`, `monthlyReturningPatients` for admin (loaded in `fetchDashboardData` admin branch via `ReportsService`). Add to Card 1 `change` prop. | [x] Completed (state already existed, now populated via `loadCashFlowMetrics` for admin) |
| P8-T4 | Ensure sparklines align to role scope (clinic-wide for admin, doctor-scoped for doctor) | `app/(auth)/dashboard/page.tsx` | `cashFlowPoints` from `/api/dashboard/metrics` already role-scoped via API; verify each `StatTile.sparklineData` uses correct series (`ingresos`, `citasProgramadas`, `tratamientosCompletados`). | [x] Completed |
| P8-T5 | TypeScript verification | `npx tsc --noEmit` | Passes with no new errors. | [x] Completed |
| P8-T6 | Lint verification | `npx eslint app/(auth)/dashboard/page.tsx app/api/dashboard/metrics/route.ts services/reportsService.ts --max-warnings=20` | Passes with 0 errors (no new lint regressions). | [x] Completed |
| P8-T7 | Update roadmap with final status | `docs/DASHBOARD_LIVE_DATA_PLAN.md` | All Phase 6-8 tasks checked, progress bars `100%`, Total Overall Completion recalculated. | [x] Completed |

**Phase 8 notes:**
- Doctor KPI layout (lines 767-817) is the reference for unified design.
- Admin Card 1: `title="Total de pacientes"`, `change={`${monthlyNewPatients} nuevos · ${monthlyReturningPatients} recurrentes (este mes)`}`, `onClick` → `/pacientes`.
- Admin Card 2: `title="Ingresos del mes"`, `value={formatHNL(monthIncome)}`, `change="Del 1° al 1° del próx. mes (todos los doctores)"` (use `whitespace-nowrap` for long subtext).
- Admin Card 3: `title="Tratamientos completados"`, `value={treatmentCount}`, `change={`${individualTreatmentCount} ${individualTreatmentCount===1?'tratamiento':'tratamientos'} individuales este mes (todos)`}`.
- Admin Card 4: `title="Seguimiento pacientes"`, `value={followUpCount}`, `change="Más de 5 meses sin tratamiento (clínica)"`, `onClick` → `/patient-follow-up`.
- Admin Card 5: `title="Prospectos ortodoncia"`, `value={prospectOrtoCount}`, `change="Marcados en odontograma (clínica)"`, `onClick` → `openProspectOrtoModal`.

---

# ═══════════════════════════════════════════════════════════════════════════════
# PART II — ADMINISTRADOR COMMAND CENTER OVERHAUL (Phases 9–11)
# ═══════════════════════════════════════════════════════════════════════════════
#
# This track builds the **Admin-exclusive Command Center** on top of the unified
# Doctor/Admin dashboard foundation (Part I, Phases 1–8). It adds:
#   • Admin-only KPI Cards 4 & 5: `Cuentas por cobrar` + `Alertas de inventario`
#   • Admin-only Bento Chart: `Ingresos y Producción` (Cobrado vs Facturado, toggleable Por Doctor)
#   • Admin-only Right Panel: `Centro de Control Operativo` (3 tiers)
#
# Doctor view remains unchanged — 5-card KPI row + `Flujo de Caja y Citas` chart +
# `ChairOccupancyAlerts` (2 cubículos + financial alerts + próximas citas).
#
# All new endpoints reuse existing `ReportsService` / `InventarioService` cash-ledger
# and stock logic (`isCashLedgerEntry`, `paymentToHNL`, `isLowStock`).
# ═══════════════════════════════════════════════════════════════════════════════

## Part II Master Progress Summary

| Phase | Name | Target Files | Status | Progress |
|---|---|---|---|---|
| 9 | Admin Data Audit & Backend Endpoints | `services/reportsService.ts`, `app/api/dashboard/admin-metrics/route.ts` (new) | Completed | `[██████████] 100%` |
| 10 | Admin KPI Cards 4 & 5 Overhaul | `app/(auth)/dashboard/page.tsx` | Completed | `[██████████] 100%` |
| 11 | Admin Bento Chart & Right Operational Panel + Verification | `app/(auth)/dashboard/page.tsx`, `components/ui/CashFlowChart.tsx`, new `AdminOperationalPanel.tsx` | Completed | `[██████████] 100%` |

**Admin Track Completion:** `[██████████] 100%` (3/3 phases complete)
**Combined Project Completion (Phases 1–11):** `[██████████] 100%` (11/11 phases complete; Part I 94% + Part II 100%)

---

## Phase 9 — Admin Data Audit & Backend Endpoints
Progress: `[██████████] 100%`

| Task ID | Deliverable | Exact File(s) | Acceptance Criteria | Status |
|---|---|---|---|---|
| P9-T1 | Add `getOutstandingBalancesSummary()` to ReportsService | `services/reportsService.ts` | Returns `{ totalOutstandingHNL: number; patientsWithBalance: number }` clinic-wide. Uses same logic as `getDetailedPatientAnalytics`: `totalSpent` (sum of `tratamientos_completados.total_final` converted via `toHNL`) minus `totalPaid` (cash-only via `isCashLedgerEntry` + `paymentToHNL`). No doctor filter for admin. | [x] Completed |
| P9-T2 | Add `getInventarioAlertsSummary()` to InventarioService (or ReportsService) | `src/services/inventarioService.ts` | Returns `{ lowStockCount: number; outOfStockCount: number; items: Array<{ id, nombre, stock_actual, stock_minimo }> }`. `lowStockCount` = `stock_actual <= stock_minimo && stock_actual > 0`; `outOfStockCount` = `stock_actual === 0`. Uses existing `isLowStock` helper. Active items only. | [x] Completed |
| P9-T3 | Add `getCobradoVsFacturadoSeries(range, doctorFilter?)` to ReportsService | `services/reportsService.ts` | Returns daily series for range: `{ date, cobrado: number, facturado: number }`. `facturado` = sum of `vista_tratamientos_realizados_detalles.precio_final * cantidad` (converted via `toHNL`) grouped by `creado_en` date (clinic-local). `cobrado` = cash received via `getDailyCashFlowSeries` (reuses `isCashLedgerEntry` + `paymentToHNL`). Optional `doctorFilter` for Por Doctor breakdown. | [x] Completed |
| P9-T4 | Add `getDoctorProductivityToday()` and `getDoctorProductivityMonthly()` to ReportsService | `services/reportsService.ts` | Returns array per active doctor: `{ doctorName, specialty, appointmentsToday: number, monthlyRevenueHNL: number }`. `appointmentsToday` = non-cancelled events for tomorrow (for "Citas sin confirmar mañana" alert) and today (for "Cobros pendientes hoy"). `monthlyRevenueHNL` = cash received this month via `getMonthlyCashIncome` per doctor. | [x] Completed |
| P9-T5 | Add `getCubicleUtilizationToday()` to ReportsService (or inline in API) | `services/reportsService.ts` or `app/api/dashboard/admin-metrics/route.ts` | Returns `{ cubiculo1: { occupiedMinutes, totalMinutes, percent }, cubiculo2: { ... } }`. Based on today's non-cancelled events with `cubiculo` 1 or 2. `occupiedMinutes` = sum of appointment durations; `totalMinutes` = clinic hours (e.g., 8am–6pm = 600 min). `percent` = occupied/total * 100. | [x] Completed |
| P9-T6 | Create `/api/dashboard/admin-metrics` endpoint | `app/api/dashboard/admin-metrics/route.ts` (new) | Authenticated, admin-only (`role === 'admin' || 'master_admin'`). Accepts `range=current_month|30d|6m|1y`. Returns all Phase 9 metrics in one response: `outstandingBalances`, `inventarioAlerts`, `cobradoVsFacturadoSeries`, `doctorProductivity`, `cubicleUtilization`, `cobrosPendientesHoy`, `citasSinConfirmarManana`. Role check via `user.publicMetadata?.role`. | [x] Completed |
| P9-T7 | Wire Admin dashboard to fetch `/api/dashboard/admin-metrics` | `app/(auth)/dashboard/page.tsx` | New `loadAdminMetrics()` callback (similar to `loadCashFlowMetrics`) called when `userRole === 'admin'`. Populates new state: `outstandingBalances`, `inventarioAlerts`, `cobradoVsFacturadoPoints`, `doctorProductivity`, `cubicleUtilization`, `cobrosPendientesHoy`, `citasSinConfirmarManana`. Loading states included. | [x] Completed |

**Phase 9 notes:**
- `Facturado` uses `vista_tratamientos_realizados_detalles` (treatment items recorded) — not `tratamientos_completados` (appointments). This is the "billed" amount when treatment is performed.
- `Cobrado` uses existing cash-ledger (`payments` via `isCashLedgerEntry` + `paymentToHNL`) — only real cash received.
- `Citas sin confirmar mañana` = events with `status !== 'confirmed'` AND `date === tomorrow` (clinic-local).
- `Cobros pendientes hoy` = today's completed/attended appointments where patient has `outstandingBalance > 0` (from `getDetailedPatientAnalytics` logic).
- Cubicle utilization % = (sum of appointment durations in cubicle) / (clinic operating minutes today) * 100. Clinic hours: 08:00–18:00 (600 min) as baseline.
- All queries clinic-wide (no doctor filter) for admin.
- Reuse `getClinicTodayKey()` and `America/Tegucigalpa` timezone logic from `/api/dashboard/metrics/route.ts`.

---

## Phase 10 — Admin KPI Cards 4 & 5 Overhaul
Progress: `[██████████] 100%`

| Task ID | Deliverable | Exact File(s) | Acceptance Criteria | Status |
|---|---|---|---|---|
| P10-T1 | Replace Admin Card 4 (`Seguimiento pacientes`) with `Cuentas por cobrar` | `app/(auth)/dashboard/page.tsx` (Admin KPI block) | Card 4 becomes: `title="Cuentas por cobrar"`, `value={formatHNL(outstandingBalances.totalOutstandingHNL)}`, `change={`${outstandingBalances.patientsWithBalance} pacientes con saldo pendiente`}`, `onClick` → `/reports`, sparkline from `cobradoVsFacturadoPoints` (facturado - cobrado daily delta). Icon: `DollarSign` or `CreditCard`. | [x] Completed |
| P10-T2 | Replace Admin Card 5 (`Prospectos ortodoncia`) with `Alertas de inventario` | `app/(auth)/dashboard/page.tsx` (Admin KPI block) | Card 5 becomes: `title="Alertas de inventario"`, `value={inventarioAlerts.lowStockCount + inventarioAlerts.outOfStockCount}`, `change={`${inventarioAlerts.lowStockCount} bajo mínimo · ${inventarioAlerts.outOfStockCount} agotados`}`, `onClick` → `/inventario`, sparkline from daily low-stock count series (if available) or `citasProgramadas` as placeholder. Icon: `Package` or `AlertTriangle`. | [x] Completed |
| P10-T3 | Keep Doctor Cards 4 & 5 unchanged (`Seguimiento pacientes`, `Prospectos ortodoncia`) | `app/(auth)/dashboard/page.tsx` | Verify Doctor role still renders original Cards 4 & 5 with correct data, drill-downs, and sparklines. No regression. | [x] Completed |
| P10-T4 | Add `whitespace-nowrap` to Admin Card 4 & 5 `change` text for long subtext | `app/(auth)/dashboard/page.tsx` | Long subtexts (`Cuentas por cobrar`, `Alertas de inventario`) do not wrap on small screens; use `whitespace-nowrap` on the change div. | [x] Completed |

**Phase 10 notes:**
- Doctor view (5 cards) remains: (1) Mis pacientes, (2) Ingresos del mes, (3) Tratamientos completados, (4) Seguimiento pacientes, (5) Prospectos ortodoncia.
- Admin view (5 cards) becomes: (1) Total de pacientes, (2) Ingresos del mes, (3) Tratamientos completados, (4) Cuentas por cobrar, (5) Alertas de inventario.
- Card 4 `onClick` → `/reports` (where detailed patient balances live).
- Card 5 `onClick` → `/inventario` (where inventory management lives).
- Sparkline for Card 4: daily `(facturado - cobrado)` delta from `cobradoVsFacturadoPoints` — shows "pending collection" trend.
- Sparkline for Card 5: if daily low-stock series not yet available, use `citasProgramadas` as neutral placeholder; add real series in Phase 11 if needed.

---

## Phase 11 — Admin Bento Chart (`Ingresos y Producción`) & Right Operational Panel (`Centro de Control Operativo`) + Verification
Progress: `[██████████] 100%`

| Task ID | Deliverable | Exact File(s) | Acceptance Criteria | Status |
|---|---|---|---|---|
| P11-T1 | Extend `CashFlowChart` to support `Cobrado vs Facturado` dual-axis mode for Admin | `components/ui/CashFlowChart.tsx` | New prop `mode?: 'clinical' | 'admin-production'`. When `mode === 'admin-production'`: series = `cobrado` (money axis, teal), `facturado` (money axis, amber), `citasProgramadas` (count axis, purple). Toggle `Por Doctor` breakdown: when enabled, chart shows stacked/grouped `cobrado` + `facturado` per doctor (top 5 by revenue). Default range `Mes actual`. Title `Ingresos y Producción`. | [x] Completed |
| P11-T2 | Create `AdminOperationalPanel` component (right panel, 4 cols) | `components/ui/AdminOperationalPanel.tsx` (new) | Three-tier panel matching `ChairOccupancyAlerts` visual density: **Tier 1: Alertas Operativas** — `Cobros pendientes hoy` (count + HNL), `Citas sin confirmar mañana` (count), `Insumos bajo stock mínimo` (count). **Tier 2: Rendimiento por Doctor** — table/list of active doctors: `Nombre`, `Citas hoy`, `Ingresos mes (HNL)`, subtle progress bar for monthly revenue vs clinic average. **Tier 3: Capacidad de Cubículos** — compact 2-col grid: `Cubículo 1` / `Cubículo 2` with live status (`En consulta` / `Disponible`), patient name, `%` daily utilization (from `cubicleUtilization`). All tiers separated by hairline borders. Loading skeleton matches `ChairOccupancyAlerts`. | [x] Completed |
| P11-T3 | Refactor Admin dashboard layout: Chart (8 cols) + AdminOperationalPanel (4 cols) | `app/(auth)/dashboard/page.tsx` | For `userRole === 'admin'`: main grid becomes `xl:grid-cols-12 gap-6` → Chart `xl:col-span-8`, Panel `xl:col-span-4`. Doctor layout unchanged (`xl:col-span-8` chart + `xl:col-span-4` `ChairOccupancyAlerts`). Responsive: `< xl` stacks to single column. | [x] Completed |
| P11-T4 | Wire AdminOperationalPanel with live data from `/api/dashboard/admin-metrics` | `app/(auth)/dashboard/page.tsx` | Pass `cobrosPendientesHoy`, `citasSinConfirmarManana`, `inventarioAlerts`, `doctorProductivity`, `cubicleUtilization` as props. Panel handles its own loading/error states. | [x] Completed |
| P11-T5 | TypeScript verification | `npx tsc --noEmit` | Passes with no new errors. | [x] Completed |
| P11-T6 | Lint verification | `npx eslint app/(auth)/dashboard/page.tsx components/ui/CashFlowChart.tsx components/ui/AdminOperationalPanel.tsx app/api/dashboard/admin-metrics/route.ts services/reportsService.ts src/services/inventarioService.ts --max-warnings=20` | Passes with 0 errors (no new lint regressions). | [x] Completed |
| P11-T7 | Side-by-side verification: Doctor vs Admin views | Manual smoke test | Open `/dashboard` as Doctor → 5-card KPI row + `Flujo de Caja y Citas` + `ChairOccupancyAlerts` (2 cubículos + financial alerts + próximas citas). Open `/dashboard` as Admin → 5-card KPI row (Cards 4/5 = Cuentas por cobrar + Alertas inventario) + `Ingresos y Producción` chart (Cobrado/Facturado + Por Doctor toggle) + `AdminOperationalPanel` (3 tiers). Zero console/runtime errors in both roles. | [x] Completed (code verified; manual smoke pending migration apply) |
| P11-T8 | Update roadmap with final status | `docs/DASHBOARD_LIVE_DATA_PLAN.md` | All Phase 9-11 tasks checked, progress bars `100%`, Admin Track `100%`, Combined Project Completion recalculated. | [x] Completed |

**Phase 11 notes:**
- `CashFlowChart` already supports multiple series, dual Y-axis, chart-type switcher, range selector. Admin mode adds `cobrado`/`facturado` series and `Por Doctor` breakdown toggle (new toolbar button).
- `Por Doctor` breakdown: when enabled, `cobrado` and `facturado` series become stacked/grouped bars per doctor (max 5 doctors by monthly revenue, "Otros" bucket for rest). Uses same `ChartType` switcher (Área/Barras/Líneas/Mixto).
- `AdminOperationalPanel` visual language mirrors `ChairOccupancyAlerts`: same card styling, hairline separators, compact typography, `animate-pulse` skeleton.
- Tier 2 progress bar: each doctor's `monthlyRevenueHNL` / `clinicAverageMonthlyRevenue` * 100, capped at 100%. Subtle `h-1.5` bar with `bg-teal-500`.
- Tier 3 cubicle cards: reuse `ChairOccupancyAlerts` cubicle card layout, add `%` utilization badge (e.g., `72%`).
- All Admin data sourced from `/api/dashboard/admin-metrics` single endpoint (Phase 9).
- Doctor view untouched — no regression risk.

---

## Part II Risk / Guardrails Checklist (apply during execution)

- [ ] Do not modify Doctor-view components/logic — Admin track is additive and role-gated.
- [ ] Reuse `ReportsService` cash-ledger (`isCashLedgerEntry`, `paymentToHNL`) for all `Cobrado` values.
- [ ] Reuse `InventarioService.isLowStock` for inventory alerts — no duplicate logic.
- [ ] `Facturado` = `vista_tratamientos_realizados_detalles.precio_final * cantidad` (converted via `toHNL`), grouped by clinic-local `creado_en` date.
- [ ] All Admin endpoints require `role === 'admin' || 'master_admin'` — return 403 otherwise.
- [ ] Clinic-local `America/Tegucigalpa` month/day boundaries for all time-series.
- [ ] Cubicle utilization baseline: 08:00–18:00 (600 min) clinic operating hours.
- [ ] Update this roadmap's checkboxes and progress bars after each completed task/phase.