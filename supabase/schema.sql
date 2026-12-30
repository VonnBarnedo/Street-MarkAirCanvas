-- ============================================================================
-- Street-Mark AirCanvas — Supabase Database, Storage & RLS Setup
-- Run this entire script inside the Supabase SQL Editor after creating your project.
-- Matches Section 5 (Supabase Backend Requirements) of the Implementation Plan.
-- ============================================================================

-- 1. Enable UUID extension (already enabled on most Supabase projects)
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 2. Administrator whitelist table (links to Supabase Auth users)
CREATE TABLE IF NOT EXISTS public.admin_users (
  user_id    UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name  TEXT NOT NULL DEFAULT 'Administrator',
  email      TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Helper function to check whether the current authenticated user is an admin
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.admin_users
    WHERE user_id = auth.uid()
  );
$$;

-- 3. Sequence for human-friendly report codes (e.g., SM-2026-001)
CREATE SEQUENCE IF NOT EXISTS public.inspection_code_seq START 1;

-- 4. Inspections table (Section 5.1)
CREATE TABLE IF NOT EXISTS public.inspections (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_code      TEXT NOT NULL UNIQUE DEFAULT (
                     'SM-' || EXTRACT(YEAR FROM now())::TEXT || '-' ||
                     LPAD(nextval('public.inspection_code_seq')::TEXT, 4, '0')
                   ),
  inspector_id     UUID NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  inspector_name   TEXT NOT NULL DEFAULT 'Field Inspector',
  hazard_category  TEXT NOT NULL,
  severity         TEXT NOT NULL CHECK (severity IN ('High', 'Medium', 'Low')),
  location_summary TEXT NOT NULL DEFAULT 'Location not specified',
  description      TEXT NOT NULL DEFAULT '',
  image_path       TEXT NOT NULL,
  latitude         DOUBLE PRECISION NULL CHECK (latitude IS NULL OR (latitude >= -90 AND latitude <= 90)),
  longitude        DOUBLE PRECISION NULL CHECK (longitude IS NULL OR (longitude >= -180 AND longitude <= 180)),
  status           TEXT NOT NULL DEFAULT 'Pending'
                   CHECK (status IN ('Pending', 'Under Review', 'Resolved', 'Rejected')),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_inspections_created_at ON public.inspections (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_inspections_status ON public.inspections (status);
CREATE INDEX IF NOT EXISTS idx_inspections_severity ON public.inspections (severity);

-- 5. Enable Row Level Security (RLS)
ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inspections ENABLE ROW LEVEL SECURITY;

-- 6. RLS Policies for admin_users
-- Authenticated users may only read their own admin record (used to verify admin role at sign-in)
DROP POLICY IF EXISTS "Users can check own admin record" ON public.admin_users;
CREATE POLICY "Users can check own admin record"
  ON public.admin_users
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

-- 7. RLS Policies for inspections
-- Inspectors (anonymous or authenticated) may INSERT a new Pending report with a valid image_path
DROP POLICY IF EXISTS "Inspectors can submit pending reports" ON public.inspections;
CREATE POLICY "Inspectors can submit pending reports"
  ON public.inspections
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    status = 'Pending'
    AND image_path LIKE 'reports/%.png'
    AND length(trim(hazard_category)) > 0
  );

-- Only authorized Administrators may read inspection reports
DROP POLICY IF EXISTS "Admins can view all inspections" ON public.inspections;
CREATE POLICY "Admins can view all inspections"
  ON public.inspections
  FOR SELECT
  TO authenticated
  USING (public.is_admin());

-- Only authorized Administrators may update report statuses
DROP POLICY IF EXISTS "Admins can update inspections" ON public.inspections;
CREATE POLICY "Admins can update inspections"
  ON public.inspections
  FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- Only authorized Administrators may delete reports (if ever needed)
DROP POLICY IF EXISTS "Admins can delete inspections" ON public.inspections;
CREATE POLICY "Admins can delete inspections"
  ON public.inspections
  FOR DELETE
  TO authenticated
  USING (public.is_admin());

-- 8. Private Storage Bucket for annotated PNG images (Section 5.2)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'inspection-images',
  'inspection-images',
  false,
  10485760, -- 10 MB max per image
  ARRAY['image/png', 'image/jpeg']
)
ON CONFLICT (id) DO UPDATE
SET public = false,
    file_size_limit = 10485760,
    allowed_mime_types = ARRAY['image/png', 'image/jpeg'];

-- 9. Storage RLS Policies on storage.objects
-- Inspectors can upload PNGs ONLY into the 'reports/' prefix of 'inspection-images'
DROP POLICY IF EXISTS "Inspectors can upload inspection images" ON storage.objects;
CREATE POLICY "Inspectors can upload inspection images"
  ON storage.objects
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    bucket_id = 'inspection-images'
    AND (storage.foldername(name))[1] = 'reports'
  );

-- Only authorized Administrators can view/download or generate signed URLs for inspection images
DROP POLICY IF EXISTS "Admins can read inspection images" ON storage.objects;
CREATE POLICY "Admins can read inspection images"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'inspection-images'
    AND public.is_admin()
  );

-- Only authorized Administrators can delete inspection images
DROP POLICY IF EXISTS "Admins can delete inspection images" ON storage.objects;
CREATE POLICY "Admins can delete inspection images"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'inspection-images'
    AND public.is_admin()
  );

-- ============================================================================
-- FINAL STEP (Run manually after creating an admin user in Supabase Auth):
-- 1. Go to Supabase Dashboard -> Authentication -> Users -> Add user
--    Create e.g. admin@municipality.gov.ph with a strong password.
-- 2. Copy that user's UUID and run:
--
--    INSERT INTO public.admin_users (user_id, full_name, email)
--    VALUES ('PASTE-USER-UUID-HERE', 'Municipal Admin', 'admin@municipality.gov.ph');
-- ============================================================================
