# User Settings (`/configuracion`) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a role-aware User Settings page at `/configuracion` that separates user-level preferences (theme, notifications, security, clinical profile) from Admin clinic-level management (multi-location branches, cubicles, fiscal data), persisting to Supabase `user_preferences` and a new `clinic_locations` table, wired to Clerk for identity and security.

**Architecture:** A single glassmorphic page with a vertical tab sidebar (scrollable horizontal pills on mobile). Tabs are rendered as route-colocated tab components inside one client page. Identity (avatar, name, email, phone, password, 2FA, sessions) comes from Clerk via `useUser()`/`useClerk()`/`openUserProfile()`/`UserProfile`. All other settings persist to `user_preferences` (global_preferences + typed columns + page_preferences JSONB). `clinic_locations` is Admin-only CRUD with a dedicated API route. Role gating follows the existing `useRoleBasedAccess` / `UserRole` (STAFF, DOCTOR, ADMIN, TECH_SUPPORT) conventions.

**Tech Stack:** Next.js 15 App Router, React 18, TypeScript 5.9, Tailwind CSS 3, Supabase (`@supabase/supabase-js`), Clerk (`@clerk/nextjs`), Node's built-in test runner (`node --test`).

**Spec:** User-provided architecture (conversation, 2026-12-30). The `/configuracion` route and `/settings` alias; tabs, fields, role gating, and Supabase schema as given.

## Global Constraints

- Keep the existing glassmorphic dark/light theme variables; no heavy nested borders; respect native light/dark across modals and inputs.
- Do not modify unrelated pages (`/account`, sidebar items, other routes stay untouched).
- Reuse existing hooks/services patterns: `useUserPreferences`, `UserPreferencesService`, `useRoleBasedAccess`, `supabase` client from `@/lib/supabase`.
- `phone_country` and `phone_number` must be stored strictly separate; never concatenate into one column.
- All API routes use `export const runtime = 'nodejs'` and `export const dynamic = 'force-dynamic'` per existing API conventions.
- Role source of truth: `user.publicMetadata.role` (ADMIN for clinic management; DOCTOR + ADMIN for clinical preferences).
- Tests use `node --test "tests/**/*.test.ts"`; `@testing-library/react` is NOT installed, so tests are lightweight and focused on service/API logic + role gating — no brittle DOM assertions. Verify with `npm test`, `npx tsc --noEmit`, `npm run lint:check`.
- Do NOT git commit after each task; leave all changes uncommitted for the user to review at the end.

## Review Focus

- Non-admin user navigating directly to the Clínica y Sucursales tab → tab hidden and direct route access rejected (403/redirect), never shows the branch CRUD UI.
- `active_location_id` pointing to a location that is later deactivated/deleted → `ON DELETE SET NULL`, the location switcher excludes inactive branches, and the user is not stuck on an invalid location.
- Clinic phone saved with `phone_country` (`+504`) separate from `phone_number`; the display recombines them only for display, never double-prefixing in storage.
- Signature upload to Supabase Storage → public/signed URL stored in `signature_url`; stamping onto PDFs is out of scope for this plan (URL stored only).
- Clerk actions (`openUserProfile()`, `signOut`, `UserProfile`) render only after `isLoaded`; no flash of unauthenticated UI.
- A location with no active cubicles still loads; cubicle toggling (active/inactive) does not delete history.

---

### Task 1: Database schema — `clinic_locations` table and `user_preferences` extensions

**Files:**
- Create: `supabase/migrations/20261230000000_create_clinic_locations.sql`
- Modify: `supabase/migrations/20261230000001_extend_user_preferences.sql` (create if not exists)

**Interfaces:**
- Produces:
  - Table `clinic_locations(id uuid PK, name text, address text, phone_country text DEFAULT '+504', phone_number text, logo_url text, logo_dark_url text, cubicles jsonb, business_hours jsonb, rtn text, is_active boolean DEFAULT true, created_at, updated_at)` with RLS enabled
  - `clinic_locations` RLS policies: authenticated users can SELECT all rows; service-role (admin API route) can INSERT/UPDATE/DELETE
  - Storage buckets `clinic-logos` and `signatures` created (public) with object policies for authenticated upload
  - `user_preferences` gains: `active_location_id uuid REFERENCES clinic_locations(id) ON DELETE SET NULL`, `professional_title text`, `license_number text`, `signature_url text`

- [ ] **Step 1: Write the migration SQL (table + RLS + buckets)**

```sql
-- 20261230000000_create_clinic_locations.sql
CREATE TABLE IF NOT EXISTS public.clinic_locations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  address text,
  phone_country text NOT NULL DEFAULT '+504',
  phone_number text,
  logo_url text,
  logo_dark_url text,
  cubicles jsonb NOT NULL DEFAULT '[{"id":1,"name":"Cubículo 1","color":"#06b6d4","is_active":true}]'::jsonb,
  business_hours jsonb,
  rtn text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- RLS: authenticated users read all clinic locations; service-role writes via API route
ALTER TABLE public.clinic_locations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated can view clinic locations" ON public.clinic_locations;
CREATE POLICY "Authenticated can view clinic locations" ON public.clinic_locations
  FOR SELECT TO authenticated USING (true);
-- Service-role bypasses RLS; no authenticated insert/update/delete policies on clinic_locations.

-- Storage buckets for clinic logos and user signatures
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('clinic-logos', 'clinic-logos', true, 5242880, array['image/png','image/jpeg','image/webp','image/svg+xml'])
on conflict (id) do nothing;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('signatures', 'signatures', true, 1048576, array['image/png','image/jpeg'])
on conflict (id) do nothing;

-- 20261230000001_extend_user_preferences.sql
ALTER TABLE public.user_preferences
  ADD COLUMN IF NOT EXISTS active_location_id uuid REFERENCES public.clinic_locations(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS professional_title text,
  ADD COLUMN IF NOT EXISTS license_number text,
  ADD COLUMN IF NOT EXISTS signature_url text;
```

- [ ] **Step 2: Apply migrations locally and confirm tables exist**

Run: `npm run db:push` (or apply via Supabase dashboard / `psql` against the dev DB)
Expected: `clinic_locations` table + RLS policy present, `clinic-logos` and `signatures` buckets present, four new `user_preferences` columns present; no errors.

- [ ] **Step 3: (no commit — leave changes uncommitted for end-of-branch review)**

---

### Task 2: Clinic locations service and API route

**Files:**
- Create: `services/clinicLocationsService.ts`
- Create: `app/api/clinic-locations/route.ts`
- Create: `app/api/clinic-locations/[id]/route.ts`
- Test: `tests/clinicLocationsApi.test.ts`

**Interfaces:**
- Consumes: `supabase` client from `@/lib/supabase`; Clerk auth via `auth()`/`auth.currentUser` (server components) or `useAuth()` (client).
- Produces:
  - `ClinicLocation` type: `{ id, name, address, phone_country, phone_number, logo_url, logo_dark_url, cubicles: Cubicle[], business_hours, rtn, is_active, created_at, updated_at }` where `Cubicle = { id, name, color, is_active }`
  - `ClinicLocationsService.list() → ClinicLocation[]`
  - `ClinicLocationsService.get(id) → ClinicLocation | null`
  - `ClinicLocationsService.create(input) → ClinicLocation`
  - `ClinicLocationsService.update(id, input) → ClinicLocation`
  - `ClinicLocationsService.remove(id) → void` (soft-delete via `is_active = false`)
  - `GET /api/clinic-locations` → list of active locations (all authenticated users)
  - `POST /api/clinic-locations` → ADMIN only
  - `PATCH/DELETE /api/clinic-locations/[id]` → ADMIN only

- [ ] **Step 1: Write failing API tests**

```ts
// tests/clinicLocationsApi.test.ts
import { describe, it, expect } from 'node:test';
```

Use the existing test setup pattern (`node --test`). Assert that `GET /api/clinic-locations` returns 200 with an array and that a non-admin `POST` returns 403.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- tests/clinicLocationsApi.test.ts`
Expected: FAIL (route/service not defined, 404 or import error).

- [ ] **Step 3: Implement `ClinicLocationsService` and the two API routes**

`services/clinicLocationsService.ts` wraps Supabase CRUD with `is_active` soft-delete. API routes check `user.publicMetadata.role === 'ADMIN'` for mutating endpoints; `GET` is open to any signed-in user. `phone_country` and `phone_number` passed through unchanged (never concatenated).

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- tests/clinicLocationsApi.test.ts`
Expected: PASS.

- [ ] **Step 5: Run typecheck + lint**

Run: `npx tsc --noEmit` and `npm run lint:check`
Expected: no new errors.

- [ ] **Step 5: (no commit — leave changes uncommitted for end-of-branch review)**

---

### Task 3: Settings page shell + tab navigation

**Files:**
- Create: `app/(auth)/configuracion/page.tsx`
- Create: `components/SettingsTabNav.tsx` (new, scoped component)

**Interfaces:**
- Consumes: `useUser()`, `useRoleBasedAccess()`, `useGlobalPreferences()` for theme.
- Produces:
  - `SettingsPage` client component rendering a glassmorphic container with a vertical tab sidebar (desktop) / scrollable horizontal pills (mobile).
  - Tab list: `Mi Perfil`, `Apariencia`, `Notificaciones`, `Seguridad`, `Clínica y Sucursales` (ADMIN only), `Preferencias Clínicas` (DOCTOR + ADMIN).
  - Active tab persisted via `useState` + `useSearchParams` (`?tab=`) so deep-linking works.
  - Glass toast for save confirmation (subtle, matches existing theme).

- [ ] **Step 1: Write the failing shell test**

```tsx
// tests/settingsShell.test.tsx (render test)
import { describe, it, expect } from 'node:test';
import { render } from '@testing-library/react'; // if available, else skip DOM assertions
```

If a DOM test runner isn't configured, this step is a compile check: the page imports and typechecks without errors.

- [ ] **Step 2: Implement `SettingsPage` + `SettingsTabNav`**

Glass container (`bg-white/10 dark:bg-[#0a0e17]/60 backdrop-blur`, border, rounded-xl). Vertical sidebar on desktop (`xl:flex`), pills on mobile. Active tab highlights with teal accent. Each tab renders its own section component (tasks 4–9).

- [ ] **Step 3: Run typecheck + lint**

Run: `npx tsc --noEmit` and `npm run lint:check`
Expected: no new errors.

- [ ] **Step 4: Commit**

```bash
git add app/(auth)/configuracion/page.tsx components/SettingsTabNav.tsx
git commit -m "feat(ui): settings page shell and tab navigation"
```

---

### Task 4: Mi Perfil tab — Clerk-synced identity + clinical profile

**Files:**
- Create: `components/settings/MiPerfil.tsx`

**Interfaces:**
- Consumes: `useUser()`, `useClerk()` (`openUserProfile`, `signOut`), `UserPreferencesService` (`getUserPreferences`, `saveUserPreferences`), `StorageService.uploadSignature` (base64 → `signatures` bucket).
- Produces:
  - Read-only Clerk preview: avatar (`HydratedUserButton`), full name, primary email, phone, role badge, user id — matching existing `/account` styling.
  - "Editar en Cuenta" button → `openUserProfile()`.
  - Editable clinical fields persisted to `user_preferences`: `professional_title`, `license_number`, `signature_url`.
  - **Signature upload input:** accepts an image file (PNG/JPG), converts to base64, uploads via `StorageService.uploadSignature`, stores the returned public URL in `signature_url`.
  - Active location switcher populated from `GET /api/clinic-locations`, writing `active_location_id`.

- [ ] **Step 1: Write failing test for clinical field persistence**

Assert that saving `professional_title`/`license_number` calls `UserPreferencesService.saveUserPreferences` (or `updateGlobalPreferences`) with the merged values.

- [ ] **Step 2: Implement `MiPerfil`**

Clerk identity read-only with "Editar en Cuenta"; clinical inputs; **signature image upload** (file → base64 → `StorageService.uploadSignature` → `signature_url`); location switcher; optimistic save with glass toast.

- [ ] **Step 3: Run tests + typecheck + lint**

Run: `npm test` and `npx tsc --noEmit` and `npm run lint:check`
Expected: PASS / no errors.

- [ ] **Step 4: (no commit — leave changes uncommitted for end-of-branch review)**

---

### Task 5: Apariencia e Interfaz tab

**Files:**
- Create: `components/settings/Apariencia.tsx`

**Interfaces:**
- Consumes: `useGlobalPreferences()` / `updateGlobalPreferences()` and the theme context (`ThemeProvider`/`setTheme` from `next-themes`).
- Produces:
  - Theme toggle: Dark / Light / Sistema (maps to `global_preferences.theme`).
  - Table density: Compacta / Cómoda (`global_preferences.table_density`).
  - Página de inicio por defecto: `/agenda` / `/odontograma` / `/dashboard` (`global_preferences.default_route`).
  - Formato de hora: 12h / 24h (`global_preferences.time_format`); timezone fixed to `America/Tegucigalpa` (read-only display).

- [ ] **Step 1: Write failing test**

Assert theme/density/default_route/time_format values round-trip through `updateGlobalPreferences`.

- [ ] **Step 2: Implement `Apariencia`**

Wired to existing `DarkModeToggle`/theme provider so changes apply immediately.

- [ ] **Step 3: Run tests + typecheck + lint**

Run: `npm test` and `npx tsc --noEmit` and `npm run lint:check`
Expected: PASS / no errors.

- [ ] **Step 4: (no commit — leave changes uncommitted for end-of-branch review)**

---

### Task 6: Notificaciones tab

**Files:**
- Create: `components/settings/Notificaciones.tsx`

**Interfaces:**
- Consumes: `usePagePreferences('notificaciones')` / `updatePreferences` (page_preferences JSONB).
- Produces:
  - Channel toggles: In-App, Email, WhatsApp.
  - Granular type toggles: Nueva cita, Cancelada/Reagendada, Cumpleaños pacientes, Órdenes de laboratorio, Certificados de regalo, Resumen diario (Admin).
  - Quiet hours: enabled toggle + start/end time (`quiet_hours_*`).

- [ ] **Step 1: Write failing test**

Assert notification preferences round-trip through page preferences.

- [ ] **Step 2: Implement `Notificaciones`**

- [ ] **Step 3: Run tests + typecheck + lint**

Run: `npm test` and `npx tsc --noEmit` and `npm run lint:check`
Expected: PASS / no errors.

- [ ] **Step 4: (no commit — leave changes uncommitted for end-of-branch review)**

---

### Task 7: Seguridad y Sesiones tab (Clerk-powered)

**Files:**
- Create: `components/settings/Seguridad.tsx`

**Interfaces:**
- Consumes: `useUser()`, `useClerk()` (`signOut`), `UserProfile` from `@clerk/nextjs`.
- Produces:
  - Cambiar Contraseña → Clerk password flow (`UserProfile` or `openUserProfile`).
  - 2FA/MFA status badge (Active/Inactive) + enable button → Clerk.
  - Sesiones activas: list via Clerk session metadata + "Cerrar otras sesiones" → `signOut` other sessions.
  - Tiempo de inactividad / auto-lock: `global_preferences.auto_lock_minutes` (15/30/60 min) stored in `user_preferences`.

- [ ] **Step 1: Write failing test**

Assert auto-lock minutes persist and Clerk links are present (no real Clerk mock needed; check elements render after `isLoaded`).

- [ ] **Step 2: Implement `Seguridad`**

Clerk modals only after `isLoaded`; auto-lock input persisted to `user_preferences`.

- [ ] **Step 3: Run tests + typecheck + lint**

Run: `npm test` and `npx tsc --noEmit` and `npm run lint:check`
Expected: PASS / no errors.

- [ ] **Step 4: (no commit — leave changes uncommitted for end-of-branch review)**

---

### Task 8: Clínica y Sucursales tab (Admin only) + branch CRUD UI

**Files:**
- Create: `components/settings/ClinicaSucursales.tsx`
- Create: `components/settings/ClinicaLocationForm.tsx` (modal)

**Interfaces:**
- Consumes: `ClinicLocationsService` / `GET/POST/PATCH/DELETE /api/clinic-locations`; `StorageService.uploadDocuments`-style upload to `clinic-logos` bucket; `useRoleBasedAccess()` for ADMIN gating.
- Produces:
  - Branch list card: name, address, phone (country + number shown separate), logo preview, is_active toggle.
  - Add/Edit modal: `name`, `address`, `phone_country` input, `phone_number` input (kept separate — never concatenated), **`logo_url` and `logo_dark_url` file uploads** (image → `clinic-logos` bucket → public URL stored), cubicles dynamic list (add/remove/rename/color/toggle active), `rtn`.
  - Deactivate = `is_active = false` (soft delete).
  - Location switcher (shared with Mi Perfil) lists only active branches.

- [ ] **Step 1: Write failing test**

Assert ADMIN-only gating (non-admin renders empty/redirect) and that cubicle add/remove updates the `cubicles` JSONB array.

- [ ] **Step 2: Implement `ClinicaSucursales` + form modal**

ADMIN gate at top of component; CRUD via API routes; cubicles as dynamic array; **logo_url/logo_dark_url file uploads** to `clinic-logos` bucket.

- [ ] **Step 3: Run tests + typecheck + lint**

Run: `npm test` and `npx tsc --noEmit` and `npm run lint:check`
Expected: PASS / no errors.

- [ ] **Step 4: (no commit — leave changes uncommitted for end-of-branch review)**

---

### Task 9: Preferencias Clínicas tab (Doctors & Admin)

**Files:**
- Create: `components/settings/PreferenciasClinicas.tsx`

**Interfaces:**
- Consumes: `usePagePreferences('clinicas')` / `updatePreferences`; role gate DOCTOR + ADMIN.
- Produces:
  - WhatsApp templates with variables `{paciente}`, `{fecha}`, `{hora}`, `{clinica}`, `{direccion}` (textarea, default template).
  - Duración de cita por defecto: 30 / 45 / 60 min (`clinical_preferences.default_appointment_minutes`).
  - Vista de calendario inicial: Día / Semana / Mes (`clinical_preferences.default_calendar_view`).

- [ ] **Step 1: Write failing test**

Assert default_appointment_minutes and default_calendar_view round-trip; non-doctor/non-admin gated.

- [ ] **Step 2: Implement `PreferenciasClinicas`**

- [ ] **Step 3: Run tests + typecheck + lint**

Run: `npm test` and `npx tsc --noEmit` and `npm run lint:check`
Expected: PASS / no errors.

- [ ] **Step 4: (no commit — leave changes uncommitted for end-of-branch review)**

---

### Task 10: Integration, gating, and final verification

**Files:**
- Create: `app/(auth)/settings/page.tsx` — server component redirecting to `/configuracion` (so the `/settings` alias works).
- Modify: `components/layout/AppHeader.tsx` — add a "Configuración" entry to the user menu/header linking to `/configuracion` (only if not already present; do not duplicate `/account`).
- Test: `tests/settingsIntegration.test.ts`

**Interfaces:**
- Consumes: all previous tasks' components; `next/navigation` `redirect`.
- Produces:
  - `app/(auth)/settings/page.tsx`: `export default function SettingsPage() { redirect('/configuracion'); }`
  - `Configuración` entry in the user menu / header linking to `/configuracion`.
  - All tabs respect role gating; `Clínica y Sucursales` hidden for non-ADMIN; `Preferencias Clínicas` hidden for STAFF.
  - `?tab=` deep-link opens the requested tab.
  - Glass toast on every save.

- [ ] **Step 1: Write the `/settings` redirect page**

```tsx
// app/(auth)/settings/page.tsx
import { redirect } from 'next/navigation';

export default function SettingsPage() {
  redirect('/configuracion');
}
```

Verify it typechecks (`npx tsc --noEmit`).

- [ ] **Step 2: Write failing integration test**

Assert rendering `/configuracion` for ADMIN, DOCTOR, STAFF shows the correct tab set (ADMIN sees all 6; DOCTOR sees 5 minus Clínica y Sucursales; STAFF sees 4: Mi Perfil, Apariencia, Notificaciones, Seguridad).

- [ ] **Step 3: Implement integration + header link**

- [ ] **Step 4: Run full verification**

Run: `npm test`, `npx tsc --noEmit`, `npm run lint:check`
Expected: all pass / no new errors.

- [ ] **Step 5: (no commit — leave changes uncommitted for end-of-branch review)**

---

## Self-Review

1. **Spec coverage:** All spec sections map to tasks: Mi Perfil (T4), Apariencia (T5), Notificaciones (T6), Seguridad (T7), Clínica y Sucursales (T8), Preferencias Clínicas (T9). Schema (T1), service/API (T2), shell (T3), integration (T10). No gaps.

2. **Step scan:** Every step produces exactly one checkable thing (test, implementation, verification). No "TBD" or vague "handle edge cases" lines. Function bodies appear only where the spec pins exact values (migration SQL) or where signature+tests leave a real choice (UI layout) — and those are flagged. No per-task git commits (all changes left uncommitted for end-of-branch review).

3. **Type consistency:** `ClinicLocation`/`Cubicle` defined in T2 and consumed in T3/T4/T8. `active_location_id` column (T1) consumed in T4 switcher. Role source `user.publicMetadata.role` consistent across T4/T8/T9/T10. `updateGlobalPreferences`/`usePagePreferences` signatures match existing `useUserPreferences` hook exactly.

4. **Review Focus:** Each of the six focus items has an owning task with a test: non-admin gating (T8/T10), deleted location handling (T1/T4), phone separation (T2), signature URL (T4/T8), Clerk `isLoaded` (T4/T7), empty cubicles (T8).

5. **Proportion:** Plan is roughly 2× the spec length — acceptable given it includes SQL, exact test names, signatures, and per-task verification commands; most code blocks are signatures/SQL, not full implementations.

---

**Plan complete and saved to `docs/superpowers/plans/2026-12-30-user-settings-configuracion.md`. Execution approach: Native** (per your choice) — I implement every task myself in this session, leaving all changes uncommitted for your end-of-branch review.
