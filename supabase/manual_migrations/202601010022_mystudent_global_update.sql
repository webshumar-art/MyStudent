-- MyStudent Migration 0022: Actualización Global de MyStudent
-- Audio persistente de estudio, listas curadas, preferencias de sonido/voz,
-- y extensión de preferencias y entregas de notificaciones (horas silenciosas, deduplicación).
-- Estrictamente idempotente y no destructiva. Ejecutar manualmente en Supabase SQL Editor.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ==================== 1. EXTENSIONES EN NOTIFICACIONES ====================

ALTER TABLE IF EXISTS public.notification_preferences
  ADD COLUMN IF NOT EXISTS room_activity boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS quiet_hours_start text,
  ADD COLUMN IF NOT EXISTS quiet_hours_end text,
  ADD COLUMN IF NOT EXISTS timezone text NOT NULL DEFAULT 'Europe/Madrid';

ALTER TABLE IF EXISTS public.notification_deliveries
  ADD COLUMN IF NOT EXISTS dedup_key text,
  ADD COLUMN IF NOT EXISTS retry_count integer NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS notification_deliveries_dedup_idx
  ON public.notification_deliveries (user_id, dedup_key, created_at DESC)
  WHERE dedup_key IS NOT NULL;

-- ==================== 2. BIBLIOTECA GLOBAL DE AUDIO ====================

CREATE TABLE IF NOT EXISTS public.audio_tracks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  title text NOT NULL,
  artist text NOT NULL DEFAULT 'MyStudent Sound Lab',
  category text NOT NULL DEFAULT 'Lo-fi',
  source_url text NOT NULL,
  cover_url text,
  license_type text NOT NULL DEFAULT 'ORIGINAL_PLATFORM',
  license_note text NOT NULL DEFAULT 'Composición original libre de derechos de MyStudent',
  duration_seconds integer NOT NULL DEFAULT 16,
  bpm integer,
  energy_level integer NOT NULL DEFAULT 2,
  recommended_mode text NOT NULL DEFAULT 'study',
  is_active boolean NOT NULL DEFAULT true,
  is_featured boolean NOT NULL DEFAULT false,
  display_order integer NOT NULL DEFAULT 0,
  play_count integer NOT NULL DEFAULT 0,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS audio_tracks_category_active_idx
  ON public.audio_tracks (category, is_active, display_order);

CREATE TABLE IF NOT EXISTS public.audio_playlists (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  category text NOT NULL DEFAULT 'Concentración',
  accent_color text NOT NULL DEFAULT '#2563EB',
  is_official boolean NOT NULL DEFAULT true,
  is_active boolean NOT NULL DEFAULT true,
  display_order integer NOT NULL DEFAULT 0,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.audio_playlist_tracks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  playlist_id uuid NOT NULL REFERENCES public.audio_playlists(id) ON DELETE CASCADE,
  track_id uuid NOT NULL REFERENCES public.audio_tracks(id) ON DELETE CASCADE,
  position integer NOT NULL DEFAULT 0,
  added_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS audio_playlist_tracks_unique_idx
  ON public.audio_playlist_tracks (playlist_id, track_id);
CREATE INDEX IF NOT EXISTS audio_playlist_tracks_order_idx
  ON public.audio_playlist_tracks (playlist_id, position);

CREATE TABLE IF NOT EXISTS public.user_audio_preferences (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  music_volume integer NOT NULL DEFAULT 45,
  sfx_enabled boolean NOT NULL DEFAULT true,
  sfx_volume integer NOT NULL DEFAULT 40,
  auto_sync_pomodoro boolean NOT NULL DEFAULT false,
  voice_coexistence_mode text NOT NULL DEFAULT 'DUCK',
  shuffle_enabled boolean NOT NULL DEFAULT false,
  repeat_mode text NOT NULL DEFAULT 'ALL',
  last_track_slug text,
  last_playlist_slug text,
  ambient_mix_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT user_audio_pref_voice_chk CHECK (voice_coexistence_mode IN ('DUCK', 'PAUSE', 'INDEPENDENT')),
  CONSTRAINT user_audio_pref_repeat_chk CHECK (repeat_mode IN ('OFF', 'ONE', 'ALL'))
);

-- ==================== 3. ROW LEVEL SECURITY (RLS) ====================

ALTER TABLE public.audio_tracks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audio_playlists ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audio_playlist_tracks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_audio_preferences ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "audio_tracks_read_active" ON public.audio_tracks;
CREATE POLICY "audio_tracks_read_active" ON public.audio_tracks
  FOR SELECT
  USING (
    is_active = true
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND upper(p.role) IN ('ADMIN', 'SUPERADMIN')
    )
  );

DROP POLICY IF EXISTS "audio_tracks_admin_write" ON public.audio_tracks;
CREATE POLICY "audio_tracks_admin_write" ON public.audio_tracks
  FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND upper(p.role) IN ('ADMIN', 'SUPERADMIN')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND upper(p.role) IN ('ADMIN', 'SUPERADMIN')
    )
  );

DROP POLICY IF EXISTS "audio_playlists_read_active" ON public.audio_playlists;
CREATE POLICY "audio_playlists_read_active" ON public.audio_playlists
  FOR SELECT
  USING (
    is_active = true
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND upper(p.role) IN ('ADMIN', 'SUPERADMIN')
    )
  );

DROP POLICY IF EXISTS "audio_playlists_admin_write" ON public.audio_playlists;
CREATE POLICY "audio_playlists_admin_write" ON public.audio_playlists
  FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND upper(p.role) IN ('ADMIN', 'SUPERADMIN')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND upper(p.role) IN ('ADMIN', 'SUPERADMIN')
    )
  );

DROP POLICY IF EXISTS "audio_playlist_tracks_read" ON public.audio_playlist_tracks;
CREATE POLICY "audio_playlist_tracks_read" ON public.audio_playlist_tracks
  FOR SELECT
  USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "audio_playlist_tracks_admin_write" ON public.audio_playlist_tracks;
CREATE POLICY "audio_playlist_tracks_admin_write" ON public.audio_playlist_tracks
  FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND upper(p.role) IN ('ADMIN', 'SUPERADMIN')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND upper(p.role) IN ('ADMIN', 'SUPERADMIN')
    )
  );

DROP POLICY IF EXISTS "user_audio_preferences_self" ON public.user_audio_preferences;
CREATE POLICY "user_audio_preferences_self" ON public.user_audio_preferences
  FOR ALL
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());
