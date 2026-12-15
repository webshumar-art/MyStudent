-- MyStudent Migration 0029: MyStudent AI Connect
-- Idempotent, non-destructive extension for external integrations, media analysis, Spotify playlists, and Google Workspace mappings.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. User Connections (encrypted per-user tokens & OAuth metadata)
CREATE TABLE IF NOT EXISTS public.user_connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  provider text NOT NULL, -- youtube | canva | spotify | google_drive | google_docs | google_classroom
  status text NOT NULL DEFAULT 'NOT_CONNECTED', -- CONNECTED | NOT_CONNECTED | EXPIRED | ERROR | REVOKED
  external_account_id text NOT NULL DEFAULT '',
  external_account_name text NOT NULL DEFAULT '',
  scopes_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  access_token_enc text NOT NULL DEFAULT '',
  refresh_token_enc text NOT NULL DEFAULT '',
  token_expires_at timestamptz,
  metadata_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  last_error text NOT NULL DEFAULT '',
  last_sync_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS user_connections_user_provider_idx
  ON public.user_connections (user_id, provider);
CREATE INDEX IF NOT EXISTS user_connections_status_idx
  ON public.user_connections (provider, status);

-- 2. Imported Media (YouTube, uploaded videos, Canva designs, web links, Google Drive/Docs/Classroom)
CREATE TABLE IF NOT EXISTS public.imported_media (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  subject_id uuid REFERENCES public.subjects(id) ON DELETE SET NULL,
  source_type text NOT NULL, -- upload_video | youtube | canva | web | google_drive | google_docs | google_classroom
  external_id text,
  source_url text NOT NULL DEFAULT '',
  title text NOT NULL DEFAULT '',
  thumbnail_url text NOT NULL DEFAULT '',
  mime_type text NOT NULL DEFAULT '',
  duration_seconds integer,
  raw_metadata_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  extracted_text text NOT NULL DEFAULT '',
  transcript_source text NOT NULL DEFAULT 'none', -- official | user | gemini | document | none
  linked_document_id uuid REFERENCES public.ai_documents(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'READY', -- PROCESSING | READY | METADATA_ONLY | FAILED
  error_message text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS imported_media_user_source_ext_idx
  ON public.imported_media (user_id, source_type, external_id)
  WHERE external_id IS NOT NULL AND external_id <> '';
CREATE INDEX IF NOT EXISTS imported_media_user_created_idx
  ON public.imported_media (user_id, created_at DESC);

-- 3. Media Analysis Jobs (async status tracking for video & large imports)
CREATE TABLE IF NOT EXISTS public.media_analysis_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  imported_media_id uuid NOT NULL REFERENCES public.imported_media(id) ON DELETE CASCADE,
  operation_type text NOT NULL DEFAULT 'transcribe_and_analyze',
  status text NOT NULL DEFAULT 'QUEUED', -- QUEUED | PROCESSING | COMPLETED | FAILED
  progress_pct integer NOT NULL DEFAULT 0,
  error_message text NOT NULL DEFAULT '',
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS media_analysis_jobs_user_status_idx
  ON public.media_analysis_jobs (user_id, status, created_at DESC);

-- 4. Media Analysis Results (educational transformations & saved target references)
CREATE TABLE IF NOT EXISTS public.media_analysis_results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  imported_media_id uuid NOT NULL REFERENCES public.imported_media(id) ON DELETE CASCADE,
  job_id uuid REFERENCES public.media_analysis_jobs(id) ON DELETE SET NULL,
  transformation_type text NOT NULL DEFAULT 'summary', -- summary | notes | outline | flashcards | exercises | exam | quiz | glossary | explanation | study_plan
  title text NOT NULL DEFAULT '',
  markdown_content text NOT NULL DEFAULT '',
  structured_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  saved_note_id uuid REFERENCES public.notes(id) ON DELETE SET NULL,
  saved_material_id uuid REFERENCES public.ai_generated_materials(id) ON DELETE SET NULL,
  saved_assessment_id uuid REFERENCES public.ai_assessments(id) ON DELETE SET NULL,
  saved_plan_id uuid REFERENCES public.ai_study_plans(id) ON DELETE SET NULL,
  model_used text NOT NULL DEFAULT '',
  credits_charged integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS media_analysis_results_user_media_idx
  ON public.media_analysis_results (user_id, imported_media_id, created_at DESC);

-- 5. Imported Playlists (Spotify "Mis listas" metadata, no copyrighted DRM audio downloads)
CREATE TABLE IF NOT EXISTS public.imported_playlists (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  provider text NOT NULL DEFAULT 'spotify',
  external_playlist_id text NOT NULL,
  name text NOT NULL DEFAULT '',
  description text NOT NULL DEFAULT '',
  cover_url text NOT NULL DEFAULT '',
  external_url text NOT NULL DEFAULT '',
  owner_name text NOT NULL DEFAULT '',
  is_collaborative boolean NOT NULL DEFAULT false,
  is_public boolean NOT NULL DEFAULT true,
  track_count integer NOT NULL DEFAULT 0,
  category text NOT NULL DEFAULT 'estudio',
  snapshot_id text NOT NULL DEFAULT '',
  raw_metadata_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  last_synced_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS imported_playlists_user_provider_ext_idx
  ON public.imported_playlists (user_id, provider, external_playlist_id);
CREATE INDEX IF NOT EXISTS imported_playlists_user_synced_idx
  ON public.imported_playlists (user_id, last_synced_at DESC);

-- 6. Imported Playlist Tracks
CREATE TABLE IF NOT EXISTS public.imported_playlist_tracks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  playlist_id uuid NOT NULL REFERENCES public.imported_playlists(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  external_track_id text NOT NULL DEFAULT '',
  title text NOT NULL DEFAULT '',
  artists_text text NOT NULL DEFAULT '',
  album_name text NOT NULL DEFAULT '',
  album_cover_url text NOT NULL DEFAULT '',
  duration_ms integer NOT NULL DEFAULT 0,
  external_url text NOT NULL DEFAULT '',
  track_number integer NOT NULL DEFAULT 0,
  position integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS imported_playlist_tracks_playlist_pos_idx
  ON public.imported_playlist_tracks (playlist_id, position, external_track_id);
CREATE INDEX IF NOT EXISTS imported_playlist_tracks_user_playlist_idx
  ON public.imported_playlist_tracks (user_id, playlist_id, position);

-- 7. External Course Mappings (Google Classroom -> MyStudent Subjects)
CREATE TABLE IF NOT EXISTS public.external_course_mappings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  provider text NOT NULL DEFAULT 'google_classroom',
  external_course_id text NOT NULL,
  external_course_name text NOT NULL DEFAULT '',
  section text NOT NULL DEFAULT '',
  room text NOT NULL DEFAULT '',
  subject_id uuid REFERENCES public.subjects(id) ON DELETE SET NULL,
  sync_enabled boolean NOT NULL DEFAULT true,
  last_synced_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS external_course_mappings_user_provider_course_idx
  ON public.external_course_mappings (user_id, provider, external_course_id);

-- 8. External Coursework Mappings (prevent duplicate task/note/document imports)
CREATE TABLE IF NOT EXISTS public.external_coursework_mappings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  course_mapping_id uuid NOT NULL REFERENCES public.external_course_mappings(id) ON DELETE CASCADE,
  provider text NOT NULL DEFAULT 'google_classroom',
  item_type text NOT NULL DEFAULT 'coursework', -- coursework | material | announcement
  external_item_id text NOT NULL,
  title text NOT NULL DEFAULT '',
  due_at timestamptz,
  state text NOT NULL DEFAULT '',
  alternate_link text NOT NULL DEFAULT '',
  linked_task_id uuid REFERENCES public.tasks(id) ON DELETE SET NULL,
  linked_note_id uuid REFERENCES public.notes(id) ON DELETE SET NULL,
  linked_reminder_id uuid REFERENCES public.reminders(id) ON DELETE SET NULL,
  linked_document_id uuid REFERENCES public.ai_documents(id) ON DELETE SET NULL,
  raw_metadata_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  synced_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS external_coursework_user_item_idx
  ON public.external_coursework_mappings (user_id, provider, item_type, external_item_id);

-- 9. Integration Sync Logs (sanitized observability without PII or token leakage)
CREATE TABLE IF NOT EXISTS public.integration_sync_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  provider text NOT NULL,
  action text NOT NULL,
  status text NOT NULL DEFAULT 'SUCCESS', -- SUCCESS | ERROR | REVOKED
  details text NOT NULL DEFAULT '',
  duration_ms integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS integration_sync_logs_provider_created_idx
  ON public.integration_sync_logs (provider, status, created_at DESC);
CREATE INDEX IF NOT EXISTS integration_sync_logs_user_created_idx
  ON public.integration_sync_logs (user_id, created_at DESC);

-- RLS Policies (Strict user ownership)
ALTER TABLE public.user_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.imported_media ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.media_analysis_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.media_analysis_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.imported_playlists ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.imported_playlist_tracks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.external_course_mappings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.external_coursework_mappings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.integration_sync_logs ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'user_connections',
    'imported_media',
    'media_analysis_jobs',
    'media_analysis_results',
    'imported_playlists',
    'imported_playlist_tracks',
    'external_course_mappings',
    'external_coursework_mappings'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I;', tbl || '_own_all', tbl);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (user_id = public.my_profile_id() OR user_id = auth.uid()) WITH CHECK (user_id = public.my_profile_id() OR user_id = auth.uid());',
      tbl || '_own_all',
      tbl
    );
  END LOOP;
END $$;

DROP POLICY IF EXISTS "integration_sync_logs_own_or_staff" ON public.integration_sync_logs;
CREATE POLICY "integration_sync_logs_own_or_staff" ON public.integration_sync_logs
FOR SELECT TO authenticated
USING (
  user_id = public.my_profile_id()
  OR user_id = auth.uid()
  OR EXISTS (
    SELECT 1 FROM public.profiles
    WHERE profiles.id = public.my_profile_id()
      AND profiles.role IN ('ADMIN', 'SUPERADMIN', 'MODERATOR')
  )
);

-- updated_at triggers where columns exist
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'user_connections',
    'imported_media',
    'imported_playlists',
    'external_course_mappings'
  ]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();',
      tbl,
      tbl
    );
  END LOOP;
END $$;
