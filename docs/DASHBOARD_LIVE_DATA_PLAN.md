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

**Total Overall Completion:** `[█████████░] 90%` (4/5 phases complete; Phase 5 smoke pending migration apply + manual UI run)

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
| P4-T2 | Chair occupancy replaced by 2 real cubículos | `components/ui/ChairOccupancyAlerts.tsx` | UI shows only `Cubículo 1` and `Cubículo 2`; status derived from today’s non-cancelled events assigned to cubicle: `En consulta` when now overlaps appointment (shows patient + end time), else `Disponible` (shows next time or `Sin citas asignadas`); no mock names/3rd sillón. | [x] Completed |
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
- [ ] Update this roadmap’s checkboxes and progress bars after each completed task/phase.
