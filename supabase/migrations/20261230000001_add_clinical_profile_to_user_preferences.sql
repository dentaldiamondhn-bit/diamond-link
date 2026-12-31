-- Migration: Add clinical profile fields to user_preferences
-- Adds: active_location_id (FK to clinic_locations), professional_title, license_number, signature_url

ALTER TABLE user_preferences
ADD COLUMN IF NOT EXISTS active_location_id uuid REFERENCES public.clinic_locations(id) ON DELETE SET NULL;

ALTER TABLE user_preferences
ADD COLUMN IF NOT EXISTS professional_title text;

ALTER TABLE user_preferences
ADD COLUMN IF NOT EXISTS license_number text;

ALTER TABLE user_preferences
ADD COLUMN IF NOT EXISTS signature_url text;

-- Index for the FK
CREATE INDEX IF NOT EXISTS idx_user_preferences_active_location_id ON user_preferences(active_location_id);

COMMENT ON COLUMN user_preferences.active_location_id IS 'References the active clinic location for this user (FK to clinic_locations)';
COMMENT ON COLUMN user_preferences.professional_title IS 'User professional title (e.g., Dra. Sully Calix)';
COMMENT ON COLUMN user_preferences.license_number IS 'Professional license number (e.g., CCDH-12345)';
COMMENT ON COLUMN user_preferences.signature_url IS 'Public URL to uploaded signature image';