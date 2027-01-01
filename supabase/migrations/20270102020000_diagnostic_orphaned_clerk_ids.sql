-- 20270102020000: Diagnostic - Find orphaned Clerk user IDs across ALL tables
--
-- The "US Usuario" generic avatar comes from clerkIdentityOf() in
-- src/lib/clerkUsers.ts returning FALLBACK_IDENTITY { name: 'Usuario',
-- profileImageUrl: null } when a Clerk user ID is not found in the Clerk API
-- response.
--
-- This diagnostic lists every Clerk user ID stored across the database so you
-- can cross-reference against the Clerk dashboard. IDs that match the
-- DEV_TO_PROD map (src/lib/clerkUsers.ts:26-41) should resolve in production
-- Clerk. IDs NOT in that map are candidates for orphan cleanup.
--
-- Tables checked:
--   user_preferences.clerk_user_id   -> shown in ClinicaSucursales assigned-users
--   doctors.user_id                  -> shown in reports/doctor lists
--   events.user_id                   -> invitee availability (falls back to 'Invitado')
--   event_invitees.user_id           -> same
--   tickets.creator_id               -> ticket service (no 'Usuario' fallback)
--   ticket_assignees.user_id         -> same
--   ticket_activities.user_id        -> same
--   chat_conversations.created_by    -> chat UI (direct Clerk API)
--   chat_participants.user_id        -> chat UI (direct Clerk API)
--   chat_messages.sender_id          -> chat UI (direct Clerk API)
--   chat_attachments.uploaded_by     -> chat UI (direct Clerk API)
--   users.clerk_id                   -> vestigial users table
--
-- Safe to run: read-only diagnostic only.

-- ============================================================================
-- PART 1: user_preferences.clerk_user_id (primary source of 'US Usuario')
-- ============================================================================

SELECT
    'user_preferences' AS table_name,
    clerk_user_id AS clerk_id,
    active_location_id,
    cl.name AS location_name,
    CASE
        WHEN clerk_user_id IS NULL THEN 'NULL'
        WHEN trim(clerk_user_id) = '' THEN 'EMPTY'
        WHEN clerk_user_id !~ '^user_[A-Za-z0-9]+$' THEN 'INVALID_FORMAT'
        ELSE 'VALID_FORMAT'
    END AS status
FROM public.user_preferences up
LEFT JOIN public.clinic_locations cl ON cl.id = up.active_location_id
ORDER BY clerk_user_id;

-- Count invalid-format IDs in user_preferences (should be 0)
SELECT count(*) AS invalid_format_count
FROM public.user_preferences
WHERE clerk_user_id IS NOT NULL
  AND trim(clerk_user_id) <> ''
  AND clerk_user_id !~ '^user_[A-Za-z0-9]+$';

-- ============================================================================
-- PART 2: doctors.user_id
-- ============================================================================

SELECT
    'doctors' AS table_name,
    user_id AS clerk_id,
    name AS doctor_name,
    user_email,
    is_active,
    CASE
        WHEN user_id IS NULL THEN 'NULL'
        WHEN trim(user_id) = '' THEN 'EMPTY'
        WHEN user_id !~ '^user_[A-Za-z0-9]+$' THEN 'INVALID_FORMAT'
        ELSE 'VALID_FORMAT'
    END AS status
FROM public.doctors
ORDER BY name;

-- Count invalid-format IDs in doctors (should be 0)
SELECT count(*) AS invalid_format_count
FROM public.doctors
WHERE user_id IS NOT NULL
  AND trim(user_id) <> ''
  AND user_id !~ '^user_[A-Za-z0-9]+$';

-- ============================================================================
-- PART 3: events.user_id (invitee availability - falls back to 'Invitado')
-- ============================================================================

SELECT
    'events' AS table_name,
    user_id AS clerk_id,
    title,
    date,
    dentist,
    status
FROM public.events
WHERE user_id IS NOT NULL
ORDER BY date DESC, created_at DESC
LIMIT 50;

-- Count distinct user_ids in events
SELECT count(DISTINCT user_id) AS distinct_clerk_ids
FROM public.events
WHERE user_id IS NOT NULL;

-- ============================================================================
-- PART 4: event_invitees.user_id (invitee availability)
-- ============================================================================

SELECT
    'event_invitees' AS table_name,
    user_id AS clerk_id,
    event_id,
    status,
    invited_at
FROM public.event_invitees
ORDER BY invited_at DESC
LIMIT 50;

-- Count distinct user_ids in event_invitees
SELECT count(DISTINCT user_id) AS distinct_clerk_ids
FROM public.event_invitees;

-- ============================================================================
-- PART 5: tickets.creator_id / ticket_assignees.user_id / ticket_activities.user_id
-- ============================================================================

-- Distinct creator_ids from tickets
SELECT
    'tickets.creator_id' AS source,
    creator_id AS clerk_id,
    count(*) AS ticket_count
FROM public.tickets
WHERE creator_id IS NOT NULL
GROUP BY creator_id
ORDER BY ticket_count DESC;

-- Distinct assignee user_ids from ticket_assignees
SELECT
    'ticket_assignees.user_id' AS source,
    ta.user_id AS clerk_id,
    count(*) AS assignment_count
FROM public.ticket_assignees ta
WHERE ta.user_id IS NOT NULL
GROUP BY ta.user_id
ORDER BY assignment_count DESC;

-- Distinct activity user_ids from ticket_activities
SELECT
    'ticket_activities.user_id' AS source,
    ta.user_id AS clerk_id,
    count(*) AS activity_count
FROM public.ticket_activities ta
WHERE ta.user_id IS NOT NULL
GROUP BY ta.user_id
ORDER BY activity_count DESC;

-- ============================================================================
-- PART 6: Chat tables (created_by, user_id, sender_id, uploaded_by)
-- ============================================================================

-- Distinct created_by from chat_conversations
SELECT
    'chat_conversations.created_by' AS source,
    created_by AS clerk_id,
    count(*) AS conversation_count
FROM public.chat_conversations
WHERE created_by IS NOT NULL
GROUP BY created_by
ORDER BY conversation_count DESC;

-- Distinct user_id from chat_participants
SELECT
    'chat_participants.user_id' AS source,
    user_id AS clerk_id,
    count(*) AS participation_count
FROM public.chat_participants
WHERE user_id IS NOT NULL
GROUP BY user_id
ORDER BY participation_count DESC;

-- Distinct sender_id from chat_messages
SELECT
    'chat_messages.sender_id' AS source,
    sender_id AS clerk_id,
    count(*) AS message_count
FROM public.chat_messages
WHERE sender_id IS NOT NULL
GROUP BY sender_id
ORDER BY message_count DESC;

-- Distinct uploaded_by from chat_attachments
SELECT
    'chat_attachments.uploaded_by' AS source,
    uploaded_by AS clerk_id,
    count(*) AS attachment_count
FROM public.chat_attachments
WHERE uploaded_by IS NOT NULL
GROUP BY uploaded_by
ORDER BY attachment_count DESC;

-- ============================================================================
-- PART 7: users.clerk_id (vestigial table) -- only if column exists
-- ============================================================================

DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'users' AND column_name = 'clerk_id' AND table_schema = 'public'
    ) THEN
        RAISE NOTICE 'users.clerk_id column exists; querying values';
    ELSE
        RAISE NOTICE 'users.clerk_id column does not exist; skipping PART 7';
    END IF;
END $$;

-- Manual query (run separately if column exists):
-- SELECT 'users.clerk_id' AS source, clerk_id, id AS users_table_id
-- FROM public.users WHERE clerk_id IS NOT NULL;

-- ============================================================================
-- PART 8: Consolidated list of ALL Clerk IDs for cross-referencing
-- ============================================================================

SELECT DISTINCT clerk_id, source FROM (
    SELECT clerk_user_id AS clerk_id, 'user_preferences' AS source FROM public.user_preferences WHERE clerk_user_id IS NOT NULL
    UNION
    SELECT user_id AS clerk_id, 'doctors' AS source FROM public.doctors WHERE user_id IS NOT NULL
    UNION
    SELECT user_id AS clerk_id, 'events' AS source FROM public.events WHERE user_id IS NOT NULL
    UNION
    SELECT user_id AS clerk_id, 'event_invitees' AS source FROM public.event_invitees WHERE user_id IS NOT NULL
    UNION
    SELECT creator_id AS clerk_id, 'tickets' AS source FROM public.tickets WHERE creator_id IS NOT NULL
    UNION
    SELECT user_id AS clerk_id, 'ticket_assignees' AS source FROM public.ticket_assignees WHERE user_id IS NOT NULL
    UNION
    SELECT user_id AS clerk_id, 'ticket_activities' AS source FROM public.ticket_activities WHERE user_id IS NOT NULL
    UNION
    SELECT created_by AS clerk_id, 'chat_conversations' AS source FROM public.chat_conversations WHERE created_by IS NOT NULL
    UNION
    SELECT user_id AS clerk_id, 'chat_participants' AS source FROM public.chat_participants WHERE user_id IS NOT NULL
    UNION
    SELECT sender_id AS clerk_id, 'chat_messages' AS source FROM public.chat_messages WHERE sender_id IS NOT NULL
    UNION
    SELECT uploaded_by AS clerk_id, 'chat_attachments' AS source FROM public.chat_attachments WHERE uploaded_by IS NOT NULL
) all_ids
ORDER BY clerk_id, source;

-- Count of invalid-format IDs across ALL tables (should be 0)
SELECT count(*) AS total_invalid_format_ids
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
) invalid_ids;
