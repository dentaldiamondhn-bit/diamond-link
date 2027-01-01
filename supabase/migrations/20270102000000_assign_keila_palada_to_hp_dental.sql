-- 20270102000000: Assign Dra. Keila Palada to HP Dental clinic location
--
-- Doctor-to-clinic-location assignment is indirect: it lives in
-- user_preferences.active_location_id (FK -> clinic_locations.id), keyed by
-- clerk_user_id. The doctors table stores user_id (Clerk sub claim text).
--
-- Dra. Keila Palada's production Clerk user id:
--   user_3JKYmKEXDaGaoi0JVqpfUuXsXzD
-- (see src/lib/calendarDevBridge.ts and src/lib/clerkUsers.ts DEV_TO_PROD map)
--
-- This migration resolves HP Dental's clinic_locations.id by name and upserts
-- user_preferences so Keila Palada's active_location_id points at HP Dental.
-- Idempotent and safe to re-run: if HP Dental does not exist yet, the subquery
-- returns NULL and the row is left untouched (no data corruption).

DO $$
DECLARE
    v_hp_dental_id uuid;
BEGIN
    -- Resolve HP Dental's clinic_locations id by name.
    SELECT id INTO v_hp_dental_id
    FROM public.clinic_locations
    WHERE name = 'HP Dental'
    LIMIT 1;

    IF v_hp_dental_id IS NOT NULL THEN
        INSERT INTO public.user_preferences (clerk_user_id, active_location_id, updated_at)
        VALUES ('user_3JKYmKEXDaGaoi0JVqpfUuXsXzD', v_hp_dental_id, now())
        ON CONFLICT (clerk_user_id) DO UPDATE
        SET active_location_id = EXCLUDED.active_location_id,
            updated_at = now();
    END IF;
END $$;

-- Verify: show Keila Palada's assignment
SELECT
    up.clerk_user_id,
    up.active_location_id,
    cl.name AS location_name
FROM public.user_preferences up
LEFT JOIN public.clinic_locations cl ON cl.id = up.active_location_id
WHERE up.clerk_user_id = 'user_3JKYmKEXDaGaoi0JVqpfUuXsXzD';
