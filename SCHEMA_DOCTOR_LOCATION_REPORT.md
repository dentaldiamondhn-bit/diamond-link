# Schema Report: Location & Doctor Reference Columns

**Date:** 2026-12-31
**Scope:** All `.sql` migration files under `supabase/migrations/` and `database/migrations/`
**Tables inspected:** `tratamientos`, `tratamientos_completados`, `tratamientos_realizados`, `payments`, `events`, `patients`, `doctors`, `clinic_locations`, plus derived tables (`presupuestos`, `laboratorios`, `laboratorios_ordenes`, `doctor_fee_splits`, `estudios_periodontales`, `gift_certificates`, `user_preferences`).

---

## 1. Tables with DIRECT Location / Branch Columns

All location columns are UUID foreign keys to `clinic_locations.id`.

| Table | Column | Type | FK Target | Source Migration |
|-------|--------|------|-----------|-----------------|
| `clinic_locations` | `id` (PK) | uuid | — | `supabase/migrations/20261230000000_create_clinic_locations.sql` |
| `events` | `location_id` | uuid | `clinic_locations(id)` ON DELETE SET NULL | `supabase/migrations/20261231100000_scope_calendar_events_to_clinic_location.sql` |
| `events` | `location` | VARCHAR(255) | — (text, legacy) | `database/migrations/create_new_calendar_tables.sql` |
| `presupuestos` | `clinic_location_id` | uuid | `clinic_locations(id)` | `supabase/migrations/20261231000000_add_clinic_location_to_documents.sql` |
| `gift_certificates` | `clinic_location_id` | uuid | `clinic_locations(id)` | `supabase/migrations/20261231000000_add_clinic_location_to_documents.sql` |
| `user_preferences` | `active_location_id` | uuid | `clinic_locations(id)` ON DELETE SET NULL | `supabase/migrations/20261230000001_add_clinical_profile_to_user_preferences.sql` |

### `clinic_locations` full schema
```sql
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
```
RLS enabled; SELECT policy granted to authenticated users; writes go through service-role API.

---

## 2. Tables with DIRECT Doctor Reference Columns

| Table | Column | Type | FK Target | Source Migration |
|-------|--------|------|-----------|-----------------|
| `doctors` | `id` | uuid | — | **Not found** (no CREATE TABLE in repo) |
| `doctors` | `name` | text | — | Not found |
| `doctors` | `specialty` | text | — | Not found |
| `doctors` | `user_id` | text | — (Clerk sub claim) | Not found |
| `doctors` | `is_owner` | boolean | — | `supabase/migrations/20261217000000_doctor_fee_splits.sql` |
| `doctors` | `default_fee_percentage` | numeric(5,2) | — | `supabase/migrations/20261217000000_doctor_fee_splits.sql` |
| `doctors` | `is_active` | boolean | — | Not found |
| `tratamientos` | `doctor_id` | text | — (no FK) | `supabase/migrations/20261228000000_add_doctor_id_to_tratamientos.sql` |
| `tratamientos_completados` | `doctor_id` | ? | — | Index `idx_tratamientos_completados_creado_en_doctor_id` (`supabase/migrations/20261221010000_tratamientos_completados_pagination_indexes.sql`) |
| `tratamientos_realizados` | `doctor_id` | ? | — | Index `idx_tratamientos_realizados_tratamiento_doctor` (`supabase/migrations/20261221010000_tratamientos_completados_pagination_indexes.sql`) |
| `patients` | `doctor` | text | — | Inferred from `proper_timezone_fix.sql` (`p.doctor`) and reports RPC name-match joins |
| `events` | `dentist` | VARCHAR(255) NOT NULL | — | `database/migrations/20260908d_events_add_procedure_dentist.sql` |
| `presupuestos` | `doctor_name` | text NOT NULL | — | `database/migrations/create_presupuestos_table.sql` |
| `presupuestos` | `doctor_id` | text | — | `supabase/migrations/20261229030000_add_doctor_id_to_presupuestos.sql` |
| `laboratorios` | `doctor_id` | text | — | `supabase/migrations/20261229020000_add_doctor_id_to_laboratorios.sql` |
| `laboratorios_ordenes` | `doctor_id` | text | — | `supabase/migrations/20261229040000_add_doctor_id_to_laboratorios_ordenes.sql` |
| `doctor_fee_splits` | `doctor_id` | uuid | `doctors(id)` ON DELETE RESTRICT | `supabase/migrations/20261217000000_doctor_fee_splits.sql` |
| `doctor_fee_splits` | `doctor_name` | text NOT NULL | — | `supabase/migrations/20261217000000_doctor_fee_splits.sql` |
| `estudios_periodontales` | `doctor_id` | uuid | `doctors(id)` ON DELETE SET NULL | `database/migrations/create_estudios_periodontales_tables.sql` |

### Important note on doctor_id type
For `tratamientos`, `laboratorios`, `laboratorios_ordenes`, and `presupuestos`, `doctor_id` is **TEXT** storing the Clerk user id (sub claim, e.g. `user_3JKYlRaGTEGpIq0MT3p1Y0YbdXo`). It is explicitly **not** a foreign key to `users.id`, because `users.id` is not the Clerk sub claim. Clerk ids live in `users.clerk_id` and `doctors.user_id`.

---

## 3. Tables with INDIRECT Location/Doctor Resolution

| Table | How location/doctor is resolved |
|-------|---------------------------------|
| `payments` | Doctor resolved indirectly: `payments` → `tratamientos_completados` → `patients.doctor` (text name match). **No** `doctor_id` or `location_id` column. |
| `tratamientos_completados` | Doctor resolved via `patients.doctor` (text name match) or `vista_tratamientos_realizados_detalles.doctor_name` (view). Has its own `doctor_id` column (type unknown; index exists). No `location_id` column found. |
| `tratamientos_realizados` | Has `doctor_id` column (index exists); otherwise resolves via `tratamientos_completados`. No `location_id` column found. |

---

## 4. Tables NOT containing location or doctor columns (checked, absent)

| Table | Evidence |
|-------|----------|
| `tratamientos_inventario` | `tratamiento_completado_id` FK only; no doctor/location column found |
| `user_preferences` | Has `active_location_id` but no doctor column |
| `odontograms`, `historia_clinica_ortodoncia`, `o_leary`, `timeline_notes`, `patient_follow_up_*`, `chat_*`, `contacts_*` | Reference `paciente_id` only; no doctor/location column found |

---

## 5. Key Architectural Observations

### Doctor identity is split across two representations

1. **Clerk user id (text)** — Stored on `tratamientos.doctor_id`, `laboratorios.doctor_id`, `laboratorios_ordenes.doctor_id`, `presupuestos.doctor_id`. Matches `doctors.user_id` (Clerk sub claim), **not** `users.id` or `users.clerk_id`.

2. **Doctor name (text)** — Stored on `patients.doctor`, `events.dentist`, `presupuestos.doctor_name`, `doctor_fee_splits.doctor_name`. Used for fuzzy name-matching joins in reports (normalizing "Dra." / "Dr." prefixes via `regexp_replace`).

### Location columns are consistent
All location columns are UUID FKs to `clinic_locations` — a clean, consistent pattern. No text-based location name columns on transactional tables (except `events.location` which is legacy text).

### The `events` table is dual-represented
It has both `dentist` (VARCHAR text, NOT NULL) for doctor and `location_id` (uuid FK) for location — added in separate migrations at different times.

### Missing CREATE TABLE statements
The following tables are referenced by foreign keys across many migrations but their base `CREATE TABLE` is **not present** in any `.sql` migration file in the repo:
- `doctors`
- `tratamientos_completados`
- `patients`

These may have been created via Supabase Dashboard or an external seed script outside the repository.

---

## 6. Migration File Index (relevant)

| File | Purpose |
|------|---------|
| `supabase/migrations/20261230000000_create_clinic_locations.sql` | Creates `clinic_locations` table |
| `supabase/migrations/20261230000001_add_clinical_profile_to_user_preferences.sql` | Adds `active_location_id` to `user_preferences` |
| `supabase/migrations/20261231000000_add_clinic_location_to_documents.sql` | Adds `clinic_location_id` to `presupuestos` and `gift_certificates` |
| `supabase/migrations/20261231100000_scope_calendar_events_to_clinic_location.sql` | Adds `location_id` to `events` |
| `supabase/migrations/20261228000000_add_doctor_id_to_tratamientos.sql` | Adds `doctor_id` (text) to `tratamientos` |
| `supabase/migrations/20261228010000_backfill_sully_tratamientos_doctor_id.sql` | Backfills Sully Calix's `doctor_id` on `Odontología General` treatments |
| `supabase/migrations/20261228020000_fix_doctor_id_fk.sql` | Drops incorrect `tratamientos_doctor_id_fkey` FK to `users(id)` |
| `supabase/migrations/20261229020000_add_doctor_id_to_laboratorios.sql` | Adds `doctor_id` (text) to `laboratorios` |
| `supabase/migrations/20261229030000_add_doctor_id_to_presupuestos.sql` | Adds `doctor_id` (text) to `presupuestos` |
| `supabase/migrations/20261229040000_add_doctor_id_to_laboratorios_ordenes.sql` | Adds `doctor_id` (text) to `laboratorios_ordenes` |
| `supabase/migrations/20261221010000_tratamientos_completados_pagination_indexes.sql` | Indexes on `tratamientos_completados.doctor_id`, `tratamientos_realizados.doctor_id`, `patients.doctor` |
| `database/migrations/create_payments_table.sql` | Creates `payments` (no doctor/location column) |
| `database/migrations/create_new_calendar_tables.sql` | Creates `events` with `dentist` VARCHAR and `location` VARCHAR |
| `database/migrations/create_estudios_periodontales_tables.sql` | Creates `estudios_periodontales.doctor_id` uuid FK to `doctors(id)` |
| `database/migrations/create_presupuestos_table.sql` | Creates `presupuestos.doctor_name` text |
| `supabase/migrations/20261221020000_reports_aggregation_rpcs.sql` | Read-only reporting RPCs using `patients.doctor` name matching |
| `supabase/migrations/20261217000000_doctor_fee_splits.sql` | Creates `doctor_fee_splits` table with `doctor_id` uuid FK + `doctor_name` text |

---

## 7. Recommendations (for future work)

1. **Create the missing `doctors`, `tratamientos_completados`, and `patients` CREATE TABLE migrations** — they are referenced by foreign keys but their DDL is absent from the repo.
2. **Consider normalizing `patients.doctor` / `events.dentist` / `presupuestos.doctor_name`** to reference `doctors.id` (uuid) instead of text name matching, which is fragile (requires regex normalization of "Dra." / "Dr." prefixes).
3. **Add `location_id` to `tratamientos`, `tratamientos_completados`, and `tratamientos_realizados`** if per-location treatment gating is desired, following the same UUID FK pattern used by `events`, `presupuestos`, and `gift_certificates`.
4. **Standardize `doctor_id` as uuid FK to `doctors.id`** across all tables where it is currently text (e.g. `tratamientos`, `laboratorios`, `presupuestos`), to match `doctor_fee_splits` and `estudios_periodontales`.

---