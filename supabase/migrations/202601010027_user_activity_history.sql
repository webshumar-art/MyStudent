-- MyStudent Migration 0027: Historial de actividad y ubicaciones de usuarios (retención máxima 30 días)
-- Idempotente, no destructiva y 100% compatible con ejecuciones individuales o encadenadas en Supabase.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS public.user_activity_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  event_type text NOT NULL DEFAULT 'NAVIGATION',
  route text NOT NULL DEFAULT 'dashboard',
  sub_tab text NOT NULL DEFAULT '',
  activity text NOT NULL DEFAULT '',
  room_context text NOT NULL DEFAULT '',
  metadata_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS user_activity_logs_user_created_idx
  ON public.user_activity_logs (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS user_activity_logs_created_idx
  ON public.user_activity_logs (created_at DESC);

ALTER TABLE public.user_activity_logs ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'user_activity_logs'
      AND policyname = 'Users can view their own activity logs'
  ) THEN
    CREATE POLICY "Users can view their own activity logs"
      ON public.user_activity_logs
      FOR SELECT
      TO authenticated
      USING (user_id = auth.uid());
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'user_activity_logs'
      AND policyname = 'Staff can view all user activity logs'
  ) THEN
    CREATE POLICY "Staff can view all user activity logs"
      ON public.user_activity_logs
      FOR SELECT
      TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.profiles
          WHERE profiles.id = auth.uid()
            AND profiles.role IN ('MODERATOR', 'ADMIN', 'SUPERADMIN')
        )
      );
  END IF;
END $$;
