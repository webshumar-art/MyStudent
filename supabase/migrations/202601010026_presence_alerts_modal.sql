-- MyStudent Migration 0026: Presencia en vivo de usuarios y Alertas Modales Dirigidas
-- Idempotente, no destructiva y 100% autónoma.
-- Compatible tanto con ejecuciones individuales en el editor SQL de Supabase como con migraciones encadenadas.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Tabla de perfiles y columnas de presencia en vivo
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name text NOT NULL DEFAULT '',
  email text NOT NULL DEFAULT '',
  role text NOT NULL DEFAULT 'STUDENT',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS last_seen_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS last_route text NOT NULL DEFAULT 'dashboard',
  ADD COLUMN IF NOT EXISTS last_sub_tab text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS current_activity text NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS profiles_last_seen_idx
  ON public.profiles (last_seen_at DESC);

-- 2. Tablas base de anuncios del administrador (por si se ejecuta de forma independiente)
CREATE TABLE IF NOT EXISTS public.admin_announcements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  title text NOT NULL DEFAULT '',
  message text NOT NULL DEFAULT '',
  category text NOT NULL DEFAULT 'SYSTEM',
  priority text NOT NULL DEFAULT 'NORMAL',
  target_type text NOT NULL DEFAULT 'ALL',
  target_criteria jsonb NOT NULL DEFAULT '{}'::jsonb,
  display_mode text NOT NULL DEFAULT 'MODAL',
  requires_ack boolean NOT NULL DEFAULT false,
  cta_label text NOT NULL DEFAULT '',
  cta_path text NOT NULL DEFAULT '',
  sent_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.admin_announcements
  ADD COLUMN IF NOT EXISTS display_mode text NOT NULL DEFAULT 'MODAL',
  ADD COLUMN IF NOT EXISTS requires_ack boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS cta_label text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS cta_path text NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS admin_announcements_sent_idx
  ON public.admin_announcements (sent_at);
CREATE INDEX IF NOT EXISTS admin_announcements_priority_idx
  ON public.admin_announcements (priority);

CREATE TABLE IF NOT EXISTS public.admin_announcement_recipients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  announcement_id uuid NOT NULL REFERENCES public.admin_announcements(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'DELIVERED',
  read_at timestamptz,
  dismissed_at timestamptz,
  acknowledged_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.admin_announcement_recipients
  ADD COLUMN IF NOT EXISTS acknowledged_at timestamptz;

CREATE UNIQUE INDEX IF NOT EXISTS admin_announcement_user_idx
  ON public.admin_announcement_recipients (announcement_id, user_id);
CREATE INDEX IF NOT EXISTS admin_announcement_recipients_user_idx
  ON public.admin_announcement_recipients (user_id, status);

-- 3. Row Level Security seguro e idempotente
ALTER TABLE public.admin_announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_announcement_recipients ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'admin_announcements'
      AND policyname = 'Everyone can view announcements sent to them'
  ) THEN
    CREATE POLICY "Everyone can view announcements sent to them" ON public.admin_announcements
      FOR SELECT
      TO authenticated
      USING (
        target_type = 'ALL'
        OR author_id = auth.uid()
        OR EXISTS (
          SELECT 1 FROM public.admin_announcement_recipients r
          WHERE r.announcement_id = admin_announcements.id AND r.user_id = auth.uid()
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'admin_announcements'
      AND policyname = 'Admins can manage announcements'
  ) THEN
    CREATE POLICY "Admins can manage announcements" ON public.admin_announcements
      FOR ALL
      TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.profiles
          WHERE profiles.id = auth.uid() AND profiles.role IN ('ADMIN', 'SUPERADMIN')
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'admin_announcement_recipients'
      AND policyname = 'Users can view their own announcement recipients'
  ) THEN
    CREATE POLICY "Users can view their own announcement recipients" ON public.admin_announcement_recipients
      FOR SELECT
      TO authenticated
      USING (user_id = auth.uid());
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'admin_announcement_recipients'
      AND policyname = 'Users can update their own announcement receipt'
  ) THEN
    CREATE POLICY "Users can update their own announcement receipt" ON public.admin_announcement_recipients
      FOR UPDATE
      TO authenticated
      USING (user_id = auth.uid())
      WITH CHECK (user_id = auth.uid());
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'admin_announcement_recipients'
      AND policyname = 'Admins can manage announcement recipients'
  ) THEN
    CREATE POLICY "Admins can manage announcement recipients" ON public.admin_announcement_recipients
      FOR ALL
      TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.profiles
          WHERE profiles.id = auth.uid() AND profiles.role IN ('ADMIN', 'SUPERADMIN')
        )
      );
  END IF;
END $$;
