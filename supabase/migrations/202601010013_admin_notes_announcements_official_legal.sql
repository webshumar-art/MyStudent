-- Migration: 202601010013_admin_notes_announcements_official_legal.sql
-- Description: Admin internal notes, admin announcements & recipients, guardian authorization enhancements, and official legal documents publishing.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Admin User Notes
CREATE TABLE IF NOT EXISTS public.admin_user_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  content text NOT NULL,
  category text NOT NULL DEFAULT 'GENERAL',
  visibility text NOT NULL DEFAULT 'STAFF_ONLY',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS admin_user_notes_user_idx ON public.admin_user_notes(user_id, created_at);
CREATE INDEX IF NOT EXISTS admin_user_notes_category_idx ON public.admin_user_notes(category);

-- 2. Admin Announcements
CREATE TABLE IF NOT EXISTS public.admin_announcements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  title text NOT NULL,
  message text NOT NULL,
  category text NOT NULL DEFAULT 'SYSTEM',
  priority text NOT NULL DEFAULT 'NORMAL',
  target_type text NOT NULL DEFAULT 'ALL',
  target_criteria jsonb NOT NULL DEFAULT '{}'::jsonb,
  sent_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS admin_announcements_sent_idx ON public.admin_announcements(sent_at);
CREATE INDEX IF NOT EXISTS admin_announcements_priority_idx ON public.admin_announcements(priority);

-- 3. Admin Announcement Recipients
CREATE TABLE IF NOT EXISTS public.admin_announcement_recipients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  announcement_id uuid NOT NULL REFERENCES public.admin_announcements(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'DELIVERED',
  read_at timestamptz,
  dismissed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS admin_announcement_user_idx ON public.admin_announcement_recipients(announcement_id, user_id);
CREATE INDEX IF NOT EXISTS admin_announcement_recipients_user_idx ON public.admin_announcement_recipients(user_id, status);

-- 4. Guardian Authorizations Enhancements
ALTER TABLE public.guardian_authorizations ADD COLUMN IF NOT EXISTS guardian_id_number text NOT NULL DEFAULT '';
ALTER TABLE public.guardian_authorizations ADD COLUMN IF NOT EXISTS document_url text;
ALTER TABLE public.guardian_authorizations ADD COLUMN IF NOT EXISTS admin_review_notes text NOT NULL DEFAULT '';

-- 5. Promote legal document draft versions to official PUBLISHED 1.0 versions
UPDATE public.legal_document_versions
SET
  status = 'PUBLISHED',
  version_label = '1.0',
  change_summary = 'Versión oficial 1.0 aprobada y en vigor para MyStudent.',
  is_complete_for_final = true,
  content_markdown = regexp_replace(content_markdown, '^> \*\*BORRADOR PENDIENTE DE REVISIÓN LEGAL\*\* — [^\n]*\n\n', '')
WHERE status = 'DRAFT' AND (version_label = '0.1-borrador' OR version_label = '0.1');

-- 6. Row Level Security (RLS)
ALTER TABLE public.admin_user_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_announcement_recipients ENABLE ROW LEVEL SECURITY;

-- Policies for admin_user_notes: strictly staff only, regular users cannot read or write
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'admin_user_notes' AND policyname = 'Staff can manage user notes'
  ) THEN
    CREATE POLICY "Staff can manage user notes" ON public.admin_user_notes
      FOR ALL
      TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id = auth.uid() AND p.role IN ('MODERATOR', 'ADMIN', 'SUPERADMIN')
        )
      );
  END IF;
END $$;

-- Policies for admin_announcements
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'admin_announcements' AND policyname = 'Everyone can view announcements sent to them'
  ) THEN
    CREATE POLICY "Everyone can view announcements sent to them" ON public.admin_announcements
      FOR SELECT
      TO authenticated
      USING (
        target_type = 'ALL'
        OR EXISTS (
          SELECT 1 FROM public.admin_announcement_recipients r
          WHERE r.announcement_id = admin_announcements.id AND r.user_id = auth.uid()
        )
        OR EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id = auth.uid() AND p.role IN ('ADMIN', 'SUPERADMIN')
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'admin_announcements' AND policyname = 'Admins can manage announcements'
  ) THEN
    CREATE POLICY "Admins can manage announcements" ON public.admin_announcements
      FOR ALL
      TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id = auth.uid() AND p.role IN ('ADMIN', 'SUPERADMIN')
        )
      );
  END IF;
END $$;

-- Policies for admin_announcement_recipients
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'admin_announcement_recipients' AND policyname = 'Users can view and update their own announcement receipts'
  ) THEN
    CREATE POLICY "Users can view and update their own announcement receipts" ON public.admin_announcement_recipients
      FOR ALL
      TO authenticated
      USING (user_id = auth.uid())
      WITH CHECK (user_id = auth.uid());
  END IF;
END $$;
