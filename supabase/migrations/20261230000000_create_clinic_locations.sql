-- 20261230000000: Create clinic_locations table for multi-location clinic management
--
-- Supports the /configuracion "Clínica y Sucursales" tab (Administrador only).
-- Each location tracks name, address, phone (country + number kept separate),
-- light/dark logo URLs, dynamic cubicles, business hours, fiscal RTN, and active flag.
-- Idempotent and safe to re-run.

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

-- RLS: authenticated users can view all clinic locations.
-- Writes go through the service-role-backed API route (Administrador only), which
-- bypasses RLS. No authenticated insert/update/delete policies are granted here.
ALTER TABLE public.clinic_locations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated can view clinic locations" ON public.clinic_locations;
CREATE POLICY "Authenticated can view clinic locations" ON public.clinic_locations
  FOR SELECT TO authenticated USING (true);

-- Storage buckets for clinic logos and user signatures (public, so URLs render directly).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('clinic-logos', 'clinic-logos', true, 5242880, array['image/png','image/jpeg','image/webp','image/svg+xml'])
on conflict (id) do nothing;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('signatures', 'signatures', true, 1048576, array['image/png','image/jpeg'])
on conflict (id) do nothing;

-- storage.objects policies so the authenticated browser client can upload to these buckets.
DO $$
DECLARE
  b text;
BEGIN
  FOREACH b IN ARRAY ARRAY['clinic-logos', 'signatures']
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS "Allow authenticated to upload %s" ON storage.objects', b);
    EXECUTE format(
      'CREATE POLICY "Allow authenticated to upload %s" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = %L)',
      b, b
    );
    EXECUTE format('DROP POLICY IF EXISTS "Allow authenticated to read %s" ON storage.objects', b);
    EXECUTE format(
      'CREATE POLICY "Allow authenticated to read %s" ON storage.objects FOR SELECT TO authenticated USING (bucket_id = %L)',
      b, b
    );

    -- Anon upload policies so the storage service (anon client) can accept
    -- clinic-logo and signature uploads from browser clients, mirroring the
    -- signatures / patient-documents buckets.
    EXECUTE format('DROP POLICY IF EXISTS "Allow anon to upload %s" ON storage.objects', b);
    EXECUTE format(
      'CREATE POLICY "Allow anon to upload %s" ON storage.objects FOR INSERT TO anon WITH CHECK (bucket_id = %L)',
      b, b
    );
    EXECUTE format('DROP POLICY IF EXISTS "Allow anon to read %s" ON storage.objects', b);
    EXECUTE format(
      'CREATE POLICY "Allow anon to read %s" ON storage.objects FOR SELECT TO anon USING (bucket_id = %L)',
      b, b
    );
  END LOOP;
END $$;
