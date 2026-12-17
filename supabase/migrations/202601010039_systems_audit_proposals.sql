-- ==================== MYSTUDENT AUDIT, PROPOSALS & LIFECYCLE EVOLUTION (0039) ====================

-- 1. Quiz Arena moderation, language & archival support
ALTER TABLE public.qa_quizzes
  ADD COLUMN IF NOT EXISTS language text NOT NULL DEFAULT 'es',
  ADD COLUMN IF NOT EXISTS moderation_reason text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS moderated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS moderated_at timestamptz,
  ADD COLUMN IF NOT EXISTS archived_at timestamptz;

CREATE INDEX IF NOT EXISTS qa_quizzes_lang_status_idx
  ON public.qa_quizzes (language, status, visibility);

CREATE TABLE IF NOT EXISTS public.qa_quiz_moderation_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id uuid REFERENCES public.qa_quizzes(id) ON DELETE SET NULL,
  moderator_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  action text NOT NULL,
  reason text NOT NULL DEFAULT '',
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS qa_quiz_mod_logs_quiz_idx
  ON public.qa_quiz_moderation_logs (quiz_id, created_at DESC);

ALTER TABLE public.qa_quiz_moderation_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS qa_quiz_mod_logs_staff ON public.qa_quiz_moderation_logs;
CREATE POLICY qa_quiz_mod_logs_staff ON public.qa_quiz_moderation_logs FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = public.my_profile_id() AND p.role IN ('SUPERADMIN', 'ADMIN', 'MODERATOR')
    )
    OR EXISTS (
      SELECT 1 FROM public.qa_quizzes q
      WHERE q.id = quiz_id AND q.creator_id = public.my_profile_id()
    )
  );

-- 2. Seasons enrichment (banners, colors, collective goals, linked quizzes, auto lifecycle, proposal link)
ALTER TABLE public.seasons
  ADD COLUMN IF NOT EXISTS banner_url text,
  ADD COLUMN IF NOT EXISTS icon_key text NOT NULL DEFAULT 'Trophy',
  ADD COLUMN IF NOT EXISTS color_accent text NOT NULL DEFAULT '#2563EB',
  ADD COLUMN IF NOT EXISTS collective_goal_target integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS collective_goal_progress integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS linked_quiz_ids_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS auto_activate boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS auto_finalize boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS archived_at timestamptz,
  ADD COLUMN IF NOT EXISTS proposal_id uuid;

CREATE INDEX IF NOT EXISTS seasons_status_dates_idx
  ON public.seasons (status, starts_at, ends_at);

-- 3. Missions season points support
ALTER TABLE public.missions
  ADD COLUMN IF NOT EXISTS season_points_reward integer NOT NULL DEFAULT 0;

-- 4. Resource Exchange featured/official/archival support
ALTER TABLE public.exchange_resources
  ADD COLUMN IF NOT EXISTS is_featured boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_official boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS archived_at timestamptz;

CREATE INDEX IF NOT EXISTS exchange_resources_featured_idx
  ON public.exchange_resources (status, is_featured, is_official, created_at DESC);

-- 5. User Season Proposals ("Solicitudes y propuestas de temporadas")
CREATE TABLE IF NOT EXISTS public.season_proposals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  theme_key text NOT NULL DEFAULT 'aurora',
  general_idea text NOT NULL DEFAULT '',
  suggested_activities text NOT NULL DEFAULT '',
  suggested_missions_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  suggested_quiz_ideas text NOT NULL DEFAULT '',
  suggested_events_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  suggested_rewards_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  reference_image_url text,
  rationale text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'PENDING',
  admin_internal_notes text NOT NULL DEFAULT '',
  admin_public_comment text NOT NULL DEFAULT '',
  rejection_reason text NOT NULL DEFAULT '',
  reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  converted_season_id uuid REFERENCES public.seasons(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS season_proposals_author_idx
  ON public.season_proposals (author_id, created_at DESC);

CREATE INDEX IF NOT EXISTS season_proposals_status_idx
  ON public.season_proposals (status, created_at DESC);

ALTER TABLE public.season_proposals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS season_proposals_select ON public.season_proposals;
CREATE POLICY season_proposals_select ON public.season_proposals FOR SELECT TO authenticated
  USING (
    author_id = public.my_profile_id()
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = public.my_profile_id() AND p.role IN ('SUPERADMIN', 'ADMIN', 'MODERATOR')
    )
  );

DROP POLICY IF EXISTS season_proposals_insert_own ON public.season_proposals;
CREATE POLICY season_proposals_insert_own ON public.season_proposals FOR INSERT TO authenticated
  WITH CHECK (
    author_id = public.my_profile_id()
    AND status = 'PENDING'
  );

DROP POLICY IF EXISTS season_proposals_update_own ON public.season_proposals;
CREATE POLICY season_proposals_update_own ON public.season_proposals FOR UPDATE TO authenticated
  USING (
    (author_id = public.my_profile_id() AND status IN ('PENDING', 'NEEDS_CHANGES'))
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = public.my_profile_id() AND p.role IN ('SUPERADMIN', 'ADMIN', 'MODERATOR')
    )
  )
  WITH CHECK (
    (author_id = public.my_profile_id() AND status IN ('PENDING', 'NEEDS_CHANGES'))
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = public.my_profile_id() AND p.role IN ('SUPERADMIN', 'ADMIN', 'MODERATOR')
    )
  );

DROP POLICY IF EXISTS season_proposals_delete_own ON public.season_proposals;
CREATE POLICY season_proposals_delete_own ON public.season_proposals FOR DELETE TO authenticated
  USING (
    (author_id = public.my_profile_id() AND status IN ('PENDING', 'NEEDS_CHANGES'))
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = public.my_profile_id() AND p.role IN ('SUPERADMIN', 'ADMIN')
    )
  );
