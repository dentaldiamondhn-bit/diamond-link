-- 20270102010000: Clean up orphaned clerk_user_id / doctors.user_id values
--
-- Problem: The "US Usuario" generic avatar appears whenever a clerk_user_id
-- (user_preferences) or user_id (doctors) cannot be resolved against the Clerk
-- API. getClerkUserIdentities() (src/lib/clerkUsers.ts) falls back to
-- FALLBACK_IDENTITY { name: 'Usuario', profileImageUrl: null } for any ID that
-- Clerk doesn't return, causing orphaned/stale IDs to display as generic
-- "Usuario" with no avatar across the UI (ClinicaSucursales assigned-users
-- list, reports, chat, etc.).
--
-- This migration performs a two-part cleanup:
--
-- PART 1 (diagnostic): List all clerk_user_id values in user_preferences and
-- all user_id values in doctors for manual review against the Clerk dashboard.
-- IDs matching the 'user_' pattern MAY still be valid Clerk users not present
-- in the local DEV_TO_PROD map -- those require Clerk API verification.
--
-- PART 2 (cleanup): Null out clearly invalid values:
--   * user_preferences.clerk_user_id that is NULL, empty, or whitespace-only
--   * doctors.user_id that is NULL, empty, or whitespace-only
--   * Also clear active_location_id on user_preferences rows whose
--     clerk_user_id is being nulled (avoids dangling FK references).
--
-- Safe to re-run: only touches clearly invalid values; 'user_'-prefixed IDs
-- are left untouched for Clerk API verification.

-- ============================================================================
-- PART 1: Diagnostic -- list all clerk IDs for manual Clerk-dashboard review
-- ============================================================================

-- All clerk_user_id values in user_preferences (with their active location)
SELECT
    up.clerk_user_id,
    up.active_location_id,
    cl.name AS location_name,
    up.created_at
FROM public.user_preferences up
LEFT JOIN public.clinic_locations cl ON cl.id = up.active_location_id
ORDER BY up.clerk_user_id;

-- All user_id values in doctors (with doctor name and active flag)
SELECT
    d.id AS doctor_id,
    d.name AS doctor_name,
    d.user_id,
    d.user_email,
    d.is_active
FROM public.doctors d
ORDER BY d.name;

-- ============================================================================
-- PART 2: Cleanup -- null out clearly invalid clerk_user_id / user_id values
-- ============================================================================

-- Clear active_location_id on user_preferences rows whose clerk_user_id is
-- being nulled, to avoid dangling FK references.
UPDATE public.user_preferences
SET active_location_id = NULL,
    updated_at = now()
WHERE clerk_user_id IS NULL
   OR trim(clerk_user_id) = ''
   OR clerk_user_id !~ '^user_[A-Za-z0-9]+$';

-- Null out clearly invalid clerk_user_id values in user_preferences.
UPDATE public.user_preferences
SET clerk_user_id = NULL,
    updated_at = now()
WHERE clerk_user_id IS NULL
   OR trim(clerk_user_id) = ''
   OR clerk_user_id !~ '^user_[A-Za-z0-9]+$';

-- Null out clearly invalid user_id values in doctors.
UPDATE public.doctors
SET user_id = NULL,
    updated_at = now()
WHERE user_id IS NULL
   OR trim(user_id) = ''
   OR user_id !~ '^user_[A-Za-z0-9]+$';

-- ============================================================================
-- PART 3: Post-cleanup verification -- confirm no clearly-invalid IDs remain
-- ============================================================================

-- Any remaining clerk_user_id values not matching 'user_' pattern (should be 0)
SELECT count(*) AS invalid_clerk_user_ids_remaining
FROM public.user_preferences
WHERE clerk_user_id IS NOT NULL
  AND trim(clerk_user_id) <> ''
  AND clerk_user_id !~ '^user_[A-Za-z0-9]+$';

-- Any remaining doctors.user_id values not matching 'user_' pattern (should be 0)
SELECT count(*) AS invalid_doctor_user_ids_remaining
FROM public.doctors
WHERE user_id IS NOT NULL
  AND trim(user_id) <> ''
  AND user_id !~ '^user_[A-Za-z0-9]+$';

-- Summary: all clerk_user_id values still present (for Clerk API cross-check)
SELECT clerk_user_id
FROM public.user_preferences
WHERE clerk_user_id IS NOT NULL
ORDER BY clerk_user_id;

-- Summary: all doctors.user_id values still present (for Clerk API cross-check)
SELECT d.name, d.user_id
FROM public.doctors d
WHERE d.user_id IS NOT NULL
ORDER BY d.name;
