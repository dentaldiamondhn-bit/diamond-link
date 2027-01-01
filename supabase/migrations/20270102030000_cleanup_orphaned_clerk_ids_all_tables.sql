-- 20270102030000: Clean up orphaned/invalid Clerk user IDs across all tables
--
-- The "US Usuario" generic avatar comes from clerkIdentityOf() in
-- src/lib/clerkUsers.ts returning FALLBACK_IDENTITY when a Clerk user ID
-- cannot be resolved against the Clerk API.
--
-- This migration nulls out CLEARLY INVALID Clerk user IDs across all tables:
--   * NULL values
--   * Empty / whitespace-only strings
--   * Values that don't match the 'user_<alphanumeric>' Clerk ID format
--
-- IDs matching '^user_[A-Za-z0-9]+$' are LEFT UNTOUCHED for Clerk API
-- verification, since they MAY still be valid users not in the local
-- DEV_TO_PROD map.
--
-- For tables where a Clerk ID is nulled, related FK/location references are
-- also cleared to avoid dangling references.
--
-- Safe to re-run: only touches clearly invalid values.

-- ============================================================================
-- user_preferences: null invalid clerk_user_id + clear active_location_id
-- ============================================================================

UPDATE public.user_preferences
SET active_location_id = NULL,
    updated_at = now()
WHERE clerk_user_id IS NULL
   OR trim(clerk_user_id) = ''
   OR clerk_user_id !~ '^user_[A-Za-z0-9]+$';

UPDATE public.user_preferences
SET clerk_user_id = NULL,
    updated_at = now()
WHERE clerk_user_id IS NULL
   OR trim(clerk_user_id) = ''
   OR clerk_user_id !~ '^user_[A-Za-z0-9]+$';

-- ============================================================================
-- doctors: null invalid user_id
-- ============================================================================

UPDATE public.doctors
SET user_id = NULL,
    updated_at = now()
WHERE user_id IS NULL
   OR trim(user_id) = ''
   OR user_id !~ '^user_[A-Za-z0-9]+$';

-- ============================================================================
-- events: null invalid user_id (no updated_at column)
-- ============================================================================

UPDATE public.events
SET user_id = NULL
WHERE user_id IS NULL
   OR trim(user_id) = ''
   OR user_id !~ '^user_[A-Za-z0-9]+$';

-- ============================================================================
-- event_invitees: null invalid user_id (no updated_at column)
-- ============================================================================

UPDATE public.event_invitees
SET user_id = NULL
WHERE user_id IS NULL
   OR trim(user_id) = ''
   OR user_id !~ '^user_[A-Za-z0-9]+$';

-- ============================================================================
-- tickets: null invalid creator_id
-- ============================================================================

UPDATE public.tickets
SET creator_id = NULL,
    updated_at = now()
WHERE creator_id IS NULL
   OR trim(creator_id) = ''
   OR creator_id !~ '^user_[A-Za-z0-9]+$';

-- ============================================================================
-- ticket_assignees: delete rows with invalid user_id (junction table, no data loss)
-- ============================================================================

DELETE FROM public.ticket_assignees
WHERE user_id IS NULL
   OR trim(user_id) = ''
   OR user_id !~ '^user_[A-Za-z0-9]+$';

-- ============================================================================
-- ticket_activities: null invalid user_id (no updated_at column)
-- ============================================================================

UPDATE public.ticket_activities
SET user_id = NULL
WHERE user_id IS NULL
   OR trim(user_id) = ''
   OR user_id !~ '^user_[A-Za-z0-9]+$';

-- ============================================================================
-- chat_conversations: null invalid created_by
-- ============================================================================

UPDATE public.chat_conversations
SET created_by = NULL,
    updated_at = now()
WHERE created_by IS NULL
   OR trim(created_by) = ''
   OR created_by !~ '^user_[A-Za-z0-9]+$';

-- ============================================================================
-- chat_participants: delete rows with invalid user_id (junction table)
-- ============================================================================

DELETE FROM public.chat_participants
WHERE user_id IS NULL
   OR trim(user_id) = ''
   OR user_id !~ '^user_[A-Za-z0-9]+$';

-- ============================================================================
-- chat_messages: null invalid sender_id
-- ============================================================================

UPDATE public.chat_messages
SET sender_id = NULL,
    updated_at = now()
WHERE sender_id IS NULL
   OR trim(sender_id) = ''
   OR sender_id !~ '^user_[A-Za-z0-9]+$';

-- ============================================================================
-- chat_attachments: null invalid uploaded_by (no updated_at column)
-- ============================================================================

UPDATE public.chat_attachments
SET uploaded_by = NULL
WHERE uploaded_by IS NULL
   OR trim(uploaded_by) = ''
   OR uploaded_by !~ '^user_[A-Za-z0-9]+$';

-- ============================================================================
-- users (vestigial): null invalid clerk_id -- only if column exists
-- ============================================================================

DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'users' AND column_name = 'clerk_id' AND table_schema = 'public'
    ) THEN
        UPDATE public.users
        SET clerk_id = NULL
        WHERE clerk_id IS NULL
           OR trim(clerk_id) = ''
           OR clerk_id !~ '^user_[A-Za-z0-9]+$';
    END IF;
END $$;

-- ============================================================================
-- Verification: confirm no invalid-format Clerk IDs remain (should be 0)
-- ============================================================================

SELECT count(*) AS remaining_invalid_format_ids
FROM (
    SELECT clerk_user_id AS id FROM public.user_preferences WHERE clerk_user_id IS NOT NULL AND trim(clerk_user_id) <> '' AND clerk_user_id !~ '^user_[A-Za-z0-9]+$'
    UNION ALL
    SELECT user_id AS id FROM public.doctors WHERE user_id IS NOT NULL AND trim(user_id) <> '' AND user_id !~ '^user_[A-Za-z0-9]+$'
    UNION ALL
    SELECT user_id AS id FROM public.events WHERE user_id IS NOT NULL AND trim(user_id) <> '' AND user_id !~ '^user_[A-Za-z0-9]+$'
    UNION ALL
    SELECT user_id AS id FROM public.event_invitees WHERE user_id IS NOT NULL AND trim(user_id) <> '' AND user_id !~ '^user_[A-Za-z0-9]+$'
    UNION ALL
    SELECT creator_id AS id FROM public.tickets WHERE creator_id IS NOT NULL AND trim(creator_id) <> '' AND creator_id !~ '^user_[A-Za-z0-9]+$'
    UNION ALL
    SELECT user_id AS id FROM public.ticket_assignees WHERE user_id IS NOT NULL AND trim(user_id) <> '' AND user_id !~ '^user_[A-Za-z0-9]+$'
    UNION ALL
    SELECT user_id AS id FROM public.ticket_activities WHERE user_id IS NOT NULL AND trim(user_id) <> '' AND user_id !~ '^user_[A-Za-z0-9]+$'
    UNION ALL
    SELECT created_by AS id FROM public.chat_conversations WHERE created_by IS NOT NULL AND trim(created_by) <> '' AND created_by !~ '^user_[A-Za-z0-9]+$'
    UNION ALL
    SELECT user_id AS id FROM public.chat_participants WHERE user_id IS NOT NULL AND trim(user_id) <> '' AND user_id !~ '^user_[A-Za-z0-9]+$'
    UNION ALL
    SELECT sender_id AS id FROM public.chat_messages WHERE sender_id IS NOT NULL AND trim(sender_id) <> '' AND sender_id !~ '^user_[A-Za-z0-9]+$'
    UNION ALL
    SELECT uploaded_by AS id FROM public.chat_attachments WHERE uploaded_by IS NOT NULL AND trim(uploaded_by) <> '' AND uploaded_by !~ '^user_[A-Za-z0-9]+$'
) remaining;
