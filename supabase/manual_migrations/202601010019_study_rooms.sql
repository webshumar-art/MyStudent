-- MyStudent Migration 0019: MyStudent Study Rooms
-- Collaborative study rooms, persistent whiteboard, group chat, shared AI context,
-- shared materials, challenges, synchronized Pomodoro timer, shared tasks, invitations & strict RLS.
-- Strictly idempotent and non-destructive. Execute manually in Supabase SQL Editor.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ==================== 1. TABLES ====================

CREATE TABLE IF NOT EXISTS public.study_rooms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  creator_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  subject_id uuid REFERENCES public.subjects(id) ON DELETE SET NULL,
  subject_label text NOT NULL DEFAULT 'General',
  topic text NOT NULL DEFAULT '',
  language text NOT NULL DEFAULT 'es',
  education_level text NOT NULL DEFAULT '',
  tags_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  visibility text NOT NULL DEFAULT 'PUBLIC',
  status text NOT NULL DEFAULT 'ACTIVE',
  lock_new_joins boolean NOT NULL DEFAULT false,
  max_participants integer NOT NULL DEFAULT 12,
  allow_voice boolean NOT NULL DEFAULT true,
  allow_challenges boolean NOT NULL DEFAULT true,
  allow_participant_materials boolean NOT NULL DEFAULT true,
  allow_participant_tasks boolean NOT NULL DEFAULT true,
  whiteboard_edit_mode text NOT NULL DEFAULT 'ALL',
  shared_ai_conversation_id uuid REFERENCES public.ai_conversations(id) ON DELETE SET NULL,
  moderation_note text NOT NULL DEFAULT '',
  disabled_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  disabled_at timestamptz,
  last_activity_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT study_rooms_visibility_chk CHECK (visibility IN ('PUBLIC', 'PRIVATE')),
  CONSTRAINT study_rooms_status_chk CHECK (status IN ('ACTIVE', 'PAUSED', 'DISABLED')),
  CONSTRAINT study_rooms_wb_mode_chk CHECK (whiteboard_edit_mode IN ('ALL', 'SELECTED', 'HOSTS_ONLY')),
  CONSTRAINT study_rooms_max_part_chk CHECK (max_participants >= 2 AND max_participants <= 50)
);

CREATE INDEX IF NOT EXISTS study_rooms_visibility_status_idx
  ON public.study_rooms (visibility, status, last_activity_at DESC);
CREATE INDEX IF NOT EXISTS study_rooms_creator_idx
  ON public.study_rooms (creator_id);

CREATE TABLE IF NOT EXISTS public.study_room_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES public.study_rooms(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'MEMBER',
  status text NOT NULL DEFAULT 'ACTIVE',
  can_edit_whiteboard boolean NOT NULL DEFAULT true,
  voice_muted_by_mod boolean NOT NULL DEFAULT false,
  banned_reason text NOT NULL DEFAULT '',
  kicked_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  joined_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT study_room_members_role_chk CHECK (role IN ('OWNER', 'MODERATOR', 'MEMBER')),
  CONSTRAINT study_room_members_status_chk CHECK (status IN ('ACTIVE', 'LEFT', 'KICKED', 'BANNED'))
);

CREATE UNIQUE INDEX IF NOT EXISTS study_room_members_unique_idx
  ON public.study_room_members (room_id, user_id);
CREATE INDEX IF NOT EXISTS study_room_members_user_status_idx
  ON public.study_room_members (user_id, status);
CREATE INDEX IF NOT EXISTS study_room_members_room_status_idx
  ON public.study_room_members (room_id, status);

CREATE TABLE IF NOT EXISTS public.study_room_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES public.study_rooms(id) ON DELETE CASCADE,
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  invited_user_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  invite_code text NOT NULL UNIQUE,
  token text NOT NULL UNIQUE,
  max_uses integer,
  use_count integer NOT NULL DEFAULT 0,
  expires_at timestamptz,
  is_revoked boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS study_room_invitations_room_idx
  ON public.study_room_invitations (room_id, is_revoked);
CREATE INDEX IF NOT EXISTS study_room_invitations_invited_idx
  ON public.study_room_invitations (invited_user_id, is_revoked);

CREATE TABLE IF NOT EXISTS public.study_room_materials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES public.study_rooms(id) ON DELETE CASCADE,
  uploaded_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  source_type text NOT NULL DEFAULT 'UPLOAD',
  linked_note_id uuid REFERENCES public.notes(id) ON DELETE SET NULL,
  uploaded_file_id uuid REFERENCES public.uploaded_files(id) ON DELETE SET NULL,
  storage_path text,
  title text NOT NULL,
  file_name text NOT NULL,
  mime_type text NOT NULL,
  size_bytes integer NOT NULL DEFAULT 0,
  allow_download boolean NOT NULL DEFAULT true,
  extracted_text text NOT NULL DEFAULT '',
  processing_status text NOT NULL DEFAULT 'READY',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT study_room_materials_source_chk CHECK (source_type IN ('UPLOAD', 'NOTE_SHARE', 'WHITEBOARD_EXPORT')),
  CONSTRAINT study_room_materials_status_chk CHECK (processing_status IN ('READY', 'ERROR'))
);

CREATE INDEX IF NOT EXISTS study_room_materials_room_created_idx
  ON public.study_room_materials (room_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.study_room_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES public.study_rooms(id) ON DELETE CASCADE,
  sender_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  sender_type text NOT NULL DEFAULT 'USER',
  message_type text NOT NULL DEFAULT 'CHAT',
  content text NOT NULL,
  reply_to_id uuid,
  reactions_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_pinned boolean NOT NULL DEFAULT false,
  material_id uuid REFERENCES public.study_room_materials(id) ON DELETE SET NULL,
  attachment_url text,
  attachment_name text,
  is_deleted boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT study_room_messages_sender_chk CHECK (sender_type IN ('USER', 'SYSTEM')),
  CONSTRAINT study_room_messages_type_chk CHECK (message_type IN ('CHAT', 'SYSTEM', 'FILE', 'LINK'))
);

CREATE INDEX IF NOT EXISTS study_room_messages_room_created_idx
  ON public.study_room_messages (room_id, created_at DESC);
CREATE INDEX IF NOT EXISTS study_room_messages_room_pinned_idx
  ON public.study_room_messages (room_id, is_pinned);

CREATE TABLE IF NOT EXISTS public.study_room_whiteboard_states (
  room_id uuid PRIMARY KEY REFERENCES public.study_rooms(id) ON DELETE CASCADE,
  version integer NOT NULL DEFAULT 1,
  elements_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  ai_blocks_json jsonb,
  viewport_json jsonb NOT NULL DEFAULT '{"x":0,"y":0,"zoom":1}'::jsonb,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.study_room_whiteboard_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES public.study_rooms(id) ON DELETE CASCADE,
  version integer NOT NULL DEFAULT 1,
  label text NOT NULL DEFAULT 'Versión guardada',
  elements_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  ai_blocks_json jsonb,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS study_room_wb_snapshots_room_created_idx
  ON public.study_room_whiteboard_snapshots (room_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.study_room_challenges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES public.study_rooms(id) ON DELETE CASCADE,
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  mode text NOT NULL DEFAULT 'COLLABORATIVE',
  created_by_ai boolean NOT NULL DEFAULT false,
  title text NOT NULL,
  prompt text NOT NULL DEFAULT '',
  subject_topic text NOT NULL DEFAULT '',
  questions_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  team_assignments_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'ACTIVE',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT study_room_challenges_mode_chk CHECK (mode IN ('COLLABORATIVE', 'INDIVIDUAL', 'TEAM')),
  CONSTRAINT study_room_challenges_status_chk CHECK (status IN ('ACTIVE', 'COMPLETED', 'ARCHIVED'))
);

CREATE INDEX IF NOT EXISTS study_room_challenges_room_status_idx
  ON public.study_room_challenges (room_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS public.study_room_challenge_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  challenge_id uuid NOT NULL REFERENCES public.study_room_challenges(id) ON DELETE CASCADE,
  room_id uuid NOT NULL REFERENCES public.study_rooms(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  team_name text,
  answers_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  score_percent integer,
  ai_feedback_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  ai_summary text NOT NULL DEFAULT '',
  xp_awarded boolean NOT NULL DEFAULT false,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS study_room_challenge_attempts_unique_idx
  ON public.study_room_challenge_attempts (challenge_id, user_id);
CREATE INDEX IF NOT EXISTS study_room_challenge_attempts_room_idx
  ON public.study_room_challenge_attempts (room_id, submitted_at DESC);

CREATE TABLE IF NOT EXISTS public.study_room_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES public.study_rooms(id) ON DELETE CASCADE,
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  assigned_to uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  linked_material_id uuid REFERENCES public.study_room_materials(id) ON DELETE SET NULL,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  priority text NOT NULL DEFAULT 'MEDIUM',
  status text NOT NULL DEFAULT 'PENDING',
  due_at timestamptz,
  created_by_ai boolean NOT NULL DEFAULT false,
  completed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT study_room_tasks_priority_chk CHECK (priority IN ('LOW', 'MEDIUM', 'HIGH')),
  CONSTRAINT study_room_tasks_status_chk CHECK (status IN ('PENDING', 'IN_PROGRESS', 'COMPLETED'))
);

CREATE INDEX IF NOT EXISTS study_room_tasks_room_status_idx
  ON public.study_room_tasks (room_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS public.study_room_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES public.study_rooms(id) ON DELETE CASCADE,
  phase text NOT NULL DEFAULT 'FOCUS',
  focus_minutes integer NOT NULL DEFAULT 25,
  break_minutes integer NOT NULL DEFAULT 5,
  duration_seconds integer NOT NULL DEFAULT 1500,
  status text NOT NULL DEFAULT 'IDLE',
  started_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  started_at timestamptz,
  last_resumed_at timestamptz,
  paused_at timestamptz,
  ended_at timestamptz,
  accumulated_seconds integer NOT NULL DEFAULT 0,
  completed_summary_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT study_room_sessions_phase_chk CHECK (phase IN ('FOCUS', 'BREAK')),
  CONSTRAINT study_room_sessions_status_chk CHECK (status IN ('IDLE', 'RUNNING', 'PAUSED', 'COMPLETED'))
);

CREATE INDEX IF NOT EXISTS study_room_sessions_room_idx
  ON public.study_room_sessions (room_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS public.study_room_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES public.study_rooms(id) ON DELETE CASCADE,
  actor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  target_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  event_type text NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS study_room_events_room_created_idx
  ON public.study_room_events (room_id, created_at DESC);

-- ==================== 2. HELPER FUNCTIONS (SECURITY DEFINER) ====================

CREATE OR REPLACE FUNCTION public.is_study_room_member(p_room_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.study_room_members
    WHERE room_id = p_room_id
      AND user_id = public.my_profile_id()
      AND status = 'ACTIVE'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_study_room_moderator(p_room_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.study_room_members
    WHERE room_id = p_room_id
      AND user_id = public.my_profile_id()
      AND status = 'ACTIVE'
      AND role IN ('OWNER', 'MODERATOR')
  );
$$;

CREATE OR REPLACE FUNCTION public.is_study_room_banned(p_room_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.study_room_members
    WHERE room_id = p_room_id
      AND user_id = public.my_profile_id()
      AND status IN ('KICKED', 'BANNED')
  );
$$;

CREATE OR REPLACE FUNCTION public.can_edit_study_room_whiteboard(p_room_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.study_rooms r
    JOIN public.study_room_members m ON m.room_id = r.id
    WHERE r.id = p_room_id
      AND r.status <> 'DISABLED'
      AND m.user_id = public.my_profile_id()
      AND m.status = 'ACTIVE'
      AND (
        m.role IN ('OWNER', 'MODERATOR')
        OR r.whiteboard_edit_mode = 'ALL'
        OR (r.whiteboard_edit_mode = 'SELECTED' AND m.can_edit_whiteboard = true)
      )
  );
$$;

-- ==================== 3. ROW LEVEL SECURITY POLICIES ====================

ALTER TABLE public.study_rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_room_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_room_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_room_materials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_room_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_room_whiteboard_states ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_room_whiteboard_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_room_challenges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_room_challenge_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_room_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_room_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_room_events ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  -- study_rooms
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'study_rooms' AND policyname = 'study_rooms_select') THEN
    CREATE POLICY study_rooms_select ON public.study_rooms FOR SELECT TO authenticated
    USING (
      (visibility = 'PUBLIC' AND status <> 'DISABLED' AND NOT public.is_study_room_banned(id))
      OR public.is_study_room_member(id)
      OR creator_id = public.my_profile_id()
      OR public.is_staff()
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'study_rooms' AND policyname = 'study_rooms_insert') THEN
    CREATE POLICY study_rooms_insert ON public.study_rooms FOR INSERT TO authenticated
    WITH CHECK (creator_id = public.my_profile_id());
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'study_rooms' AND policyname = 'study_rooms_update') THEN
    CREATE POLICY study_rooms_update ON public.study_rooms FOR UPDATE TO authenticated
    USING (public.is_study_room_moderator(id) OR public.is_staff())
    WITH CHECK (public.is_study_room_moderator(id) OR public.is_staff());
  END IF;

  -- study_room_members
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'study_room_members' AND policyname = 'study_room_members_select') THEN
    CREATE POLICY study_room_members_select ON public.study_room_members FOR SELECT TO authenticated
    USING (public.is_study_room_member(room_id) OR user_id = public.my_profile_id() OR public.is_staff());
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'study_room_members' AND policyname = 'study_room_members_manage') THEN
    CREATE POLICY study_room_members_manage ON public.study_room_members FOR ALL TO authenticated
    USING (public.is_study_room_moderator(room_id) OR user_id = public.my_profile_id() OR public.is_staff())
    WITH CHECK (public.is_study_room_moderator(room_id) OR user_id = public.my_profile_id() OR public.is_staff());
  END IF;

  -- study_room_invitations
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'study_room_invitations' AND policyname = 'study_room_invitations_select') THEN
    CREATE POLICY study_room_invitations_select ON public.study_room_invitations FOR SELECT TO authenticated
    USING (public.is_study_room_moderator(room_id) OR invited_user_id = public.my_profile_id() OR public.is_staff());
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'study_room_invitations' AND policyname = 'study_room_invitations_manage') THEN
    CREATE POLICY study_room_invitations_manage ON public.study_room_invitations FOR ALL TO authenticated
    USING (public.is_study_room_moderator(room_id) OR public.is_staff())
    WITH CHECK (public.is_study_room_moderator(room_id) OR public.is_staff());
  END IF;

  -- study_room_materials
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'study_room_materials' AND policyname = 'study_room_materials_select') THEN
    CREATE POLICY study_room_materials_select ON public.study_room_materials FOR SELECT TO authenticated
    USING (public.is_study_room_member(room_id) OR public.is_staff());
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'study_room_materials' AND policyname = 'study_room_materials_insert') THEN
    CREATE POLICY study_room_materials_insert ON public.study_room_materials FOR INSERT TO authenticated
    WITH CHECK (public.is_study_room_member(room_id) AND uploaded_by = public.my_profile_id());
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'study_room_materials' AND policyname = 'study_room_materials_delete') THEN
    CREATE POLICY study_room_materials_delete ON public.study_room_materials FOR DELETE TO authenticated
    USING (uploaded_by = public.my_profile_id() OR public.is_study_room_moderator(room_id) OR public.is_staff());
  END IF;

  -- study_room_messages
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'study_room_messages' AND policyname = 'study_room_messages_select') THEN
    CREATE POLICY study_room_messages_select ON public.study_room_messages FOR SELECT TO authenticated
    USING (public.is_study_room_member(room_id) OR public.is_staff());
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'study_room_messages' AND policyname = 'study_room_messages_insert') THEN
    CREATE POLICY study_room_messages_insert ON public.study_room_messages FOR INSERT TO authenticated
    WITH CHECK (public.is_study_room_member(room_id) AND sender_id = public.my_profile_id());
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'study_room_messages' AND policyname = 'study_room_messages_update') THEN
    CREATE POLICY study_room_messages_update ON public.study_room_messages FOR UPDATE TO authenticated
    USING (public.is_study_room_member(room_id) OR public.is_staff());
  END IF;

  -- study_room_whiteboard_states & snapshots
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'study_room_whiteboard_states' AND policyname = 'study_room_wb_select') THEN
    CREATE POLICY study_room_wb_select ON public.study_room_whiteboard_states FOR SELECT TO authenticated
    USING (public.is_study_room_member(room_id) OR public.is_staff());
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'study_room_whiteboard_states' AND policyname = 'study_room_wb_update') THEN
    CREATE POLICY study_room_wb_update ON public.study_room_whiteboard_states FOR ALL TO authenticated
    USING (public.can_edit_study_room_whiteboard(room_id) OR public.is_staff())
    WITH CHECK (public.can_edit_study_room_whiteboard(room_id) OR public.is_staff());
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'study_room_whiteboard_snapshots' AND policyname = 'study_room_wb_snap_select') THEN
    CREATE POLICY study_room_wb_snap_select ON public.study_room_whiteboard_snapshots FOR SELECT TO authenticated
    USING (public.is_study_room_member(room_id) OR public.is_staff());
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'study_room_whiteboard_snapshots' AND policyname = 'study_room_wb_snap_insert') THEN
    CREATE POLICY study_room_wb_snap_insert ON public.study_room_whiteboard_snapshots FOR INSERT TO authenticated
    WITH CHECK (public.can_edit_study_room_whiteboard(room_id));
  END IF;

  -- study_room_challenges & attempts
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'study_room_challenges' AND policyname = 'study_room_challenges_select') THEN
    CREATE POLICY study_room_challenges_select ON public.study_room_challenges FOR SELECT TO authenticated
    USING (public.is_study_room_member(room_id) OR public.is_staff());
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'study_room_challenges' AND policyname = 'study_room_challenges_manage') THEN
    CREATE POLICY study_room_challenges_manage ON public.study_room_challenges FOR ALL TO authenticated
    USING (public.is_study_room_member(room_id) OR public.is_staff())
    WITH CHECK (public.is_study_room_member(room_id) OR public.is_staff());
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'study_room_challenge_attempts' AND policyname = 'study_room_attempts_select') THEN
    CREATE POLICY study_room_attempts_select ON public.study_room_challenge_attempts FOR SELECT TO authenticated
    USING (user_id = public.my_profile_id() OR public.is_study_room_moderator(room_id) OR public.is_staff());
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'study_room_challenge_attempts' AND policyname = 'study_room_attempts_upsert') THEN
    CREATE POLICY study_room_attempts_upsert ON public.study_room_challenge_attempts FOR ALL TO authenticated
    USING (public.is_study_room_member(room_id) AND user_id = public.my_profile_id())
    WITH CHECK (public.is_study_room_member(room_id) AND user_id = public.my_profile_id());
  END IF;

  -- study_room_tasks
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'study_room_tasks' AND policyname = 'study_room_tasks_access') THEN
    CREATE POLICY study_room_tasks_access ON public.study_room_tasks FOR ALL TO authenticated
    USING (public.is_study_room_member(room_id) OR public.is_staff())
    WITH CHECK (public.is_study_room_member(room_id) OR public.is_staff());
  END IF;

  -- study_room_sessions
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'study_room_sessions' AND policyname = 'study_room_sessions_access') THEN
    CREATE POLICY study_room_sessions_access ON public.study_room_sessions FOR ALL TO authenticated
    USING (public.is_study_room_member(room_id) OR public.is_staff())
    WITH CHECK (public.is_study_room_member(room_id) OR public.is_staff());
  END IF;

  -- study_room_events
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'study_room_events' AND policyname = 'study_room_events_select') THEN
    CREATE POLICY study_room_events_select ON public.study_room_events FOR SELECT TO authenticated
    USING (public.is_study_room_moderator(room_id) OR public.is_staff());
  END IF;
END $$;

-- ==================== 4. PRIVATE STORAGE BUCKET FOR STUDY ROOM MATERIALS ====================

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'storage' AND table_name = 'buckets'
  ) THEN
    INSERT INTO storage.buckets (id, name, public, file_size_limit)
    VALUES ('mystudent-room-materials', 'mystudent-room-materials', false, 10485760)
    ON CONFLICT (id) DO NOTHING;
  END IF;
EXCEPTION WHEN insufficient_privilege THEN
  NULL;
END $$;
