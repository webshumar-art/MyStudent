-- Migration 0038: MyStudent Advanced Systems & Quiz Arena
-- Systems: MyStudent Quiz Arena, MyStudent Seasons Evolution, Dynamic Missions Evolution,
-- MyStudent Portfolio, and Resource Exchange

-- ==================== 0. PROFILE COSMETIC EXTENSIONS ====================
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS equipped_title text,
  ADD COLUMN IF NOT EXISTS equipped_avatar_id text,
  ADD COLUMN IF NOT EXISTS equipped_accessory_id text;

-- ==================== 1. MYSTUDENT QUIZ ARENA ====================
CREATE TABLE IF NOT EXISTS public.qa_quiz_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  icon text NOT NULL DEFAULT 'BookOpen',
  color text NOT NULL DEFAULT '#2563EB',
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.qa_quizzes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text UNIQUE,
  creator_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  category_id uuid REFERENCES public.qa_quiz_categories(id) ON DELETE SET NULL,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  subject text NOT NULL DEFAULT 'General',
  education_level text NOT NULL DEFAULT 'ALL',
  cover_image_url text,
  is_official boolean NOT NULL DEFAULT false,
  visibility text NOT NULL DEFAULT 'PUBLIC',
  status text NOT NULL DEFAULT 'PUBLISHED',
  tags_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  play_count integer NOT NULL DEFAULT 0,
  favorite_count integer NOT NULL DEFAULT 0,
  avg_rating_x100 integer NOT NULL DEFAULT 0,
  ratings_count integer NOT NULL DEFAULT 0,
  default_time_sec integer NOT NULL DEFAULT 20,
  powerups_enabled boolean NOT NULL DEFAULT true,
  source_resource_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS qa_quizzes_creator_idx ON public.qa_quizzes(creator_id, created_at DESC);
CREATE INDEX IF NOT EXISTS qa_quizzes_status_vis_idx ON public.qa_quizzes(status, visibility, play_count DESC);
CREATE INDEX IF NOT EXISTS qa_quizzes_category_idx ON public.qa_quizzes(category_id);

CREATE TABLE IF NOT EXISTS public.qa_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id uuid NOT NULL REFERENCES public.qa_quizzes(id) ON DELETE CASCADE,
  position integer NOT NULL DEFAULT 0,
  question_type text NOT NULL DEFAULT 'MULTIPLE_CHOICE',
  prompt text NOT NULL,
  explanation text NOT NULL DEFAULT '',
  image_url text,
  options_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  correct_answer_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  reveal_ms integer NOT NULL DEFAULT 3500,
  time_limit_sec integer NOT NULL DEFAULT 20,
  difficulty text NOT NULL DEFAULT 'MEDIUM',
  points_base integer NOT NULL DEFAULT 800,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS qa_questions_quiz_pos_idx ON public.qa_questions(quiz_id, position);

CREATE TABLE IF NOT EXISTS public.qa_quiz_favorites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id uuid NOT NULL REFERENCES public.qa_quizzes(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS qa_quiz_favorites_uidx ON public.qa_quiz_favorites(quiz_id, user_id);

CREATE TABLE IF NOT EXISTS public.qa_quiz_ratings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id uuid NOT NULL REFERENCES public.qa_quizzes(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  rating integer NOT NULL CHECK (rating >= 1 AND rating <= 5),
  comment text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS qa_quiz_ratings_uidx ON public.qa_quiz_ratings(quiz_id, user_id);

CREATE TABLE IF NOT EXISTS public.qa_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key text NOT NULL UNIQUE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  effect_type text NOT NULL,
  multiplier numeric(4,2) NOT NULL DEFAULT 1.00,
  duration_rounds integer NOT NULL DEFAULT 1,
  config_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.qa_rooms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  host_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  quiz_id uuid NOT NULL REFERENCES public.qa_quizzes(id) ON DELETE RESTRICT,
  title text NOT NULL DEFAULT 'Sala Quiz Arena',
  mode text NOT NULL DEFAULT 'QUIZ_CLASSIC',
  visibility text NOT NULL DEFAULT 'PUBLIC',
  status text NOT NULL DEFAULT 'LOBBY',
  max_players integer NOT NULL DEFAULT 12,
  min_players integer NOT NULL DEFAULT 2,
  powerups_enabled boolean NOT NULL DEFAULT true,
  auto_events_enabled boolean NOT NULL DEFAULT true,
  team_mode boolean NOT NULL DEFAULT false,
  config_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  current_match_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz
);
CREATE INDEX IF NOT EXISTS qa_rooms_status_vis_idx ON public.qa_rooms(status, visibility, created_at DESC);

CREATE TABLE IF NOT EXISTS public.qa_room_players (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES public.qa_rooms(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  team_key text NOT NULL DEFAULT 'NONE',
  avatar_id text NOT NULL DEFAULT 'owl',
  avatar_color text NOT NULL DEFAULT '#2563EB',
  is_ready boolean NOT NULL DEFAULT false,
  is_host boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'ACTIVE',
  score integer NOT NULL DEFAULT 0,
  lives integer NOT NULL DEFAULT 3,
  streak integer NOT NULL DEFAULT 0,
  max_streak integer NOT NULL DEFAULT 0,
  correct_count integer NOT NULL DEFAULT 0,
  answered_count integer NOT NULL DEFAULT 0,
  race_progress integer NOT NULL DEFAULT 0,
  shield_active boolean NOT NULL DEFAULT false,
  double_xp_active boolean NOT NULL DEFAULT false,
  powerups_used_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  joined_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS qa_room_players_uidx ON public.qa_room_players(room_id, user_id);
CREATE INDEX IF NOT EXISTS qa_room_players_user_idx ON public.qa_room_players(user_id, status);

CREATE TABLE IF NOT EXISTS public.qa_matches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES public.qa_rooms(id) ON DELETE CASCADE,
  quiz_id uuid NOT NULL REFERENCES public.qa_quizzes(id) ON DELETE RESTRICT,
  mode text NOT NULL,
  status text NOT NULL DEFAULT 'ACTIVE',
  phase text NOT NULL DEFAULT 'COUNTDOWN',
  round_index integer NOT NULL DEFAULT 0,
  total_rounds integer NOT NULL DEFAULT 1,
  active_event_key text,
  phase_started_at timestamptz NOT NULL DEFAULT now(),
  phase_ends_at timestamptz NOT NULL DEFAULT now(),
  teams_score_json jsonb NOT NULL DEFAULT '{"TEAM_A":0,"TEAM_B":0}'::jsonb,
  state_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  started_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz
);
CREATE INDEX IF NOT EXISTS qa_matches_room_idx ON public.qa_matches(room_id, started_at DESC);
CREATE INDEX IF NOT EXISTS qa_matches_status_ends_idx ON public.qa_matches(status, phase_ends_at);

CREATE TABLE IF NOT EXISTS public.qa_match_rounds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id uuid NOT NULL REFERENCES public.qa_matches(id) ON DELETE CASCADE,
  round_index integer NOT NULL,
  question_id uuid NOT NULL REFERENCES public.qa_questions(id) ON DELETE RESTRICT,
  event_key text,
  effective_mode text NOT NULL DEFAULT 'QUIZ_CLASSIC',
  started_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz,
  stats_json jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE UNIQUE INDEX IF NOT EXISTS qa_match_rounds_uidx ON public.qa_match_rounds(match_id, round_index);

CREATE TABLE IF NOT EXISTS public.qa_player_answers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id uuid NOT NULL REFERENCES public.qa_matches(id) ON DELETE CASCADE,
  round_index integer NOT NULL,
  question_id uuid NOT NULL REFERENCES public.qa_questions(id) ON DELETE RESTRICT,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  answer_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_correct boolean NOT NULL DEFAULT false,
  points_awarded integer NOT NULL DEFAULT 0,
  speed_bonus integer NOT NULL DEFAULT 0,
  streak_bonus integer NOT NULL DEFAULT 0,
  event_multiplier numeric(4,2) NOT NULL DEFAULT 1.00,
  response_ms integer NOT NULL DEFAULT 0,
  powerup_used text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS qa_player_answers_uidx ON public.qa_player_answers(match_id, round_index, user_id);

CREATE TABLE IF NOT EXISTS public.qa_powerup_usage (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id uuid NOT NULL REFERENCES public.qa_matches(id) ON DELETE CASCADE,
  round_index integer NOT NULL,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  powerup_key text NOT NULL,
  effect_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS qa_powerup_usage_match_user_idx ON public.qa_powerup_usage(match_id, user_id);

CREATE TABLE IF NOT EXISTS public.qa_chat_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES public.qa_rooms(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  body text NOT NULL,
  is_system boolean NOT NULL DEFAULT false,
  is_deleted boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS qa_chat_messages_room_idx ON public.qa_chat_messages(room_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.qa_match_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id uuid NOT NULL REFERENCES public.qa_matches(id) ON DELETE CASCADE,
  room_id uuid NOT NULL REFERENCES public.qa_rooms(id) ON DELETE CASCADE,
  quiz_id uuid NOT NULL REFERENCES public.qa_quizzes(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  mode text NOT NULL,
  placement integer NOT NULL DEFAULT 1,
  total_players integer NOT NULL DEFAULT 1,
  final_score integer NOT NULL DEFAULT 0,
  correct_count integer NOT NULL DEFAULT 0,
  total_questions integer NOT NULL DEFAULT 1,
  max_streak integer NOT NULL DEFAULT 0,
  xp_awarded integer NOT NULL DEFAULT 0,
  coins_awarded integer NOT NULL DEFAULT 0,
  season_points_awarded integer NOT NULL DEFAULT 0,
  is_winner boolean NOT NULL DEFAULT false,
  team_key text NOT NULL DEFAULT 'NONE',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS qa_match_history_uidx ON public.qa_match_history(match_id, user_id);
CREATE INDEX IF NOT EXISTS qa_match_history_user_idx ON public.qa_match_history(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.qa_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  target_type text NOT NULL,
  target_id uuid NOT NULL,
  reason text NOT NULL,
  details text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'PENDING',
  resolved_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  resolution_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS qa_reports_status_idx ON public.qa_reports(status, created_at DESC);

-- ==================== 2. SEASONS EVOLUTION ====================
ALTER TABLE public.seasons
  ADD COLUMN IF NOT EXISTS slug text,
  ADD COLUMN IF NOT EXISTS theme_key text NOT NULL DEFAULT 'aurora',
  ADD COLUMN IF NOT EXISTS cover_image_url text,
  ADD COLUMN IF NOT EXISTS levels_config jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS is_paused boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS special_events_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

CREATE UNIQUE INDEX IF NOT EXISTS seasons_slug_uidx ON public.seasons(slug) WHERE slug IS NOT NULL;

ALTER TABLE public.season_standings
  ADD COLUMN IF NOT EXISTS season_points integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS season_level integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS quizzes_played integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS missions_completed integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS resources_shared integer NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS public.season_rewards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  season_id uuid NOT NULL REFERENCES public.seasons(id) ON DELETE CASCADE,
  tier_level integer NOT NULL DEFAULT 1,
  required_points integer NOT NULL DEFAULT 100,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  reward_type text NOT NULL,
  reward_slug text NOT NULL,
  coin_amount integer NOT NULL DEFAULT 0,
  xp_amount integer NOT NULL DEFAULT 0,
  preview_data jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_locked boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS season_rewards_uidx ON public.season_rewards(season_id, tier_level, reward_slug);
CREATE INDEX IF NOT EXISTS season_rewards_season_idx ON public.season_rewards(season_id, tier_level);

CREATE TABLE IF NOT EXISTS public.season_reward_claims (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  season_id uuid NOT NULL REFERENCES public.seasons(id) ON DELETE CASCADE,
  reward_id uuid NOT NULL REFERENCES public.season_rewards(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  claimed_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS season_reward_claims_uidx ON public.season_reward_claims(user_id, reward_id);

-- ==================== 3. DYNAMIC MISSIONS EVOLUTION ====================
ALTER TABLE public.missions
  ADD COLUMN IF NOT EXISTS category text NOT NULL DEFAULT 'GENERAL',
  ADD COLUMN IF NOT EXISTS icon text NOT NULL DEFAULT 'Target',
  ADD COLUMN IF NOT EXISTS coin_reward integer NOT NULL DEFAULT 10,
  ADD COLUMN IF NOT EXISTS season_id uuid REFERENCES public.seasons(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS starts_at timestamptz,
  ADD COLUMN IF NOT EXISTS ends_at timestamptz,
  ADD COLUMN IF NOT EXISTS is_template boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS template_key text,
  ADD COLUMN IF NOT EXISTS conditions_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS auto_claim boolean NOT NULL DEFAULT false;

ALTER TABLE public.user_missions
  ADD COLUMN IF NOT EXISTS target_override integer,
  ADD COLUMN IF NOT EXISTS xp_claimed integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS coins_claimed integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

CREATE TABLE IF NOT EXISTS public.mission_reward_claims (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  mission_id uuid NOT NULL REFERENCES public.missions(id) ON DELETE CASCADE,
  period_key text NOT NULL,
  xp_awarded integer NOT NULL DEFAULT 0,
  coins_awarded integer NOT NULL DEFAULT 0,
  claimed_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS mission_reward_claims_uidx ON public.mission_reward_claims(user_id, mission_id, period_key);

-- ==================== 4. MYSTUDENT PORTFOLIO ====================
CREATE TABLE IF NOT EXISTS public.portfolios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  display_alias text NOT NULL DEFAULT '',
  headline text NOT NULL DEFAULT '',
  bio text NOT NULL DEFAULT '',
  academic_interests_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  featured_subjects_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  header_theme text NOT NULL DEFAULT 'cobalt-glass',
  cover_image_url text,
  visibility text NOT NULL DEFAULT 'PRIVATE',
  show_achievements boolean NOT NULL DEFAULT true,
  show_quizzes boolean NOT NULL DEFAULT true,
  show_resources boolean NOT NULL DEFAULT true,
  show_timeline boolean NOT NULL DEFAULT true,
  public_restrictions boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.portfolio_projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  portfolio_id uuid NOT NULL REFERENCES public.portfolios(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text NOT NULL,
  summary text NOT NULL DEFAULT '',
  description text NOT NULL DEFAULT '',
  subject_name text NOT NULL DEFAULT 'General',
  status text NOT NULL DEFAULT 'IN_PROGRESS',
  visibility text NOT NULL DEFAULT 'INHERIT',
  cover_image_url text,
  attachment_urls_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  external_links_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  skills_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  is_featured boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS portfolio_projects_port_idx ON public.portfolio_projects(portfolio_id, sort_order, created_at DESC);

CREATE TABLE IF NOT EXISTS public.portfolio_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  portfolio_id uuid NOT NULL REFERENCES public.portfolios(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  item_type text NOT NULL DEFAULT 'WORK',
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  subject_name text NOT NULL DEFAULT 'General',
  file_url text,
  file_name text,
  ref_id uuid,
  external_url text,
  visibility text NOT NULL DEFAULT 'INHERIT',
  issued_by text NOT NULL DEFAULT '',
  issued_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS portfolio_items_port_idx ON public.portfolio_items(portfolio_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.portfolio_skills (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  portfolio_id uuid NOT NULL REFERENCES public.portfolios(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name text NOT NULL,
  category text NOT NULL DEFAULT 'Académica',
  level text NOT NULL DEFAULT 'COMPETENT',
  evidence_type text NOT NULL,
  evidence_id text NOT NULL,
  evidence_label text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS portfolio_skills_uidx ON public.portfolio_skills(portfolio_id, name);

CREATE TABLE IF NOT EXISTS public.portfolio_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  portfolio_id uuid NOT NULL REFERENCES public.portfolios(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  token text NOT NULL UNIQUE,
  label text NOT NULL DEFAULT 'Enlace compartido',
  is_revoked boolean NOT NULL DEFAULT false,
  view_count integer NOT NULL DEFAULT 0,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS portfolio_links_port_idx ON public.portfolio_links(portfolio_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.portfolio_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  portfolio_id uuid NOT NULL REFERENCES public.portfolios(id) ON DELETE CASCADE,
  reporter_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reason text NOT NULL,
  details text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'PENDING',
  resolved_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  resolution_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ==================== 5. RESOURCE EXCHANGE ====================
CREATE TABLE IF NOT EXISTS public.exchange_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  icon text NOT NULL DEFAULT 'FolderOpen',
  color text NOT NULL DEFAULT '#2563EB',
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.exchange_resources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  category_id uuid REFERENCES public.exchange_categories(id) ON DELETE SET NULL,
  resource_type text NOT NULL DEFAULT 'NOTES',
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  subject_name text NOT NULL DEFAULT 'General',
  education_level text NOT NULL DEFAULT 'ALL',
  course text NOT NULL DEFAULT '',
  tags_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  file_url text,
  file_name text,
  file_mime text,
  file_size_bytes integer NOT NULL DEFAULT 0,
  external_url text,
  quiz_id uuid REFERENCES public.qa_quizzes(id) ON DELETE SET NULL,
  preview_text text NOT NULL DEFAULT '',
  copyright_confirmed boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'PUBLISHED',
  downloads_count integer NOT NULL DEFAULT 0,
  favorites_count integer NOT NULL DEFAULT 0,
  avg_rating_x100 integer NOT NULL DEFAULT 0,
  ratings_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS exchange_resources_status_created_idx ON public.exchange_resources(status, created_at DESC);
CREATE INDEX IF NOT EXISTS exchange_resources_cat_idx ON public.exchange_resources(category_id, downloads_count DESC);
CREATE INDEX IF NOT EXISTS exchange_resources_author_idx ON public.exchange_resources(author_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.exchange_favorites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  resource_id uuid NOT NULL REFERENCES public.exchange_resources(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS exchange_favorites_uidx ON public.exchange_favorites(resource_id, user_id);

CREATE TABLE IF NOT EXISTS public.exchange_ratings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  resource_id uuid NOT NULL REFERENCES public.exchange_resources(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  rating integer NOT NULL CHECK (rating >= 1 AND rating <= 5),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS exchange_ratings_uidx ON public.exchange_ratings(resource_id, user_id);

CREATE TABLE IF NOT EXISTS public.exchange_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  resource_id uuid NOT NULL REFERENCES public.exchange_resources(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  body text NOT NULL,
  is_deleted boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS exchange_comments_res_idx ON public.exchange_comments(resource_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.exchange_collections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  color text NOT NULL DEFAULT '#2563EB',
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS exchange_collections_user_idx ON public.exchange_collections(user_id, created_at);

CREATE TABLE IF NOT EXISTS public.exchange_collection_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  collection_id uuid NOT NULL REFERENCES public.exchange_collections(id) ON DELETE CASCADE,
  resource_id uuid NOT NULL REFERENCES public.exchange_resources(id) ON DELETE CASCADE,
  added_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS exchange_collection_items_uidx ON public.exchange_collection_items(collection_id, resource_id);

CREATE TABLE IF NOT EXISTS public.exchange_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  resource_id uuid NOT NULL REFERENCES public.exchange_resources(id) ON DELETE CASCADE,
  reporter_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reason text NOT NULL,
  details text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'PENDING',
  resolved_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  resolution_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS exchange_reports_status_idx ON public.exchange_reports(status, created_at DESC);

CREATE TABLE IF NOT EXISTS public.exchange_moderation_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  resource_id uuid REFERENCES public.exchange_resources(id) ON DELETE SET NULL,
  moderator_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  action text NOT NULL,
  reason text NOT NULL DEFAULT '',
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ==================== 6. ROW LEVEL SECURITY POLICIES ====================
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'qa_quiz_categories', 'qa_quizzes', 'qa_questions', 'qa_quiz_favorites', 'qa_quiz_ratings',
    'qa_events', 'qa_rooms', 'qa_room_players', 'qa_matches', 'qa_match_rounds', 'qa_player_answers',
    'qa_powerup_usage', 'qa_chat_messages', 'qa_match_history', 'qa_reports',
    'season_rewards', 'season_reward_claims', 'mission_reward_claims',
    'portfolios', 'portfolio_projects', 'portfolio_items', 'portfolio_skills', 'portfolio_links', 'portfolio_reports',
    'exchange_categories', 'exchange_resources', 'exchange_favorites', 'exchange_ratings',
    'exchange_comments', 'exchange_collections', 'exchange_collection_items', 'exchange_reports', 'exchange_moderation_logs'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
  END LOOP;
END $$;

-- Read policies for shared catalogs
DROP POLICY IF EXISTS qa_quiz_categories_read ON public.qa_quiz_categories;
CREATE POLICY qa_quiz_categories_read ON public.qa_quiz_categories FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS qa_events_read ON public.qa_events;
CREATE POLICY qa_events_read ON public.qa_events FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS exchange_categories_read ON public.exchange_categories;
CREATE POLICY exchange_categories_read ON public.exchange_categories FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS season_rewards_read ON public.season_rewards;
CREATE POLICY season_rewards_read ON public.season_rewards FOR SELECT TO authenticated USING (true);

-- Quizzes & questions: public published or owned by creator
DROP POLICY IF EXISTS qa_quizzes_select ON public.qa_quizzes;
CREATE POLICY qa_quizzes_select ON public.qa_quizzes FOR SELECT TO authenticated
  USING (
    creator_id = public.my_profile_id()
    OR (status = 'PUBLISHED' AND visibility = 'PUBLIC')
  );

DROP POLICY IF EXISTS qa_quizzes_owner_write ON public.qa_quizzes;
CREATE POLICY qa_quizzes_owner_write ON public.qa_quizzes FOR ALL TO authenticated
  USING (creator_id = public.my_profile_id())
  WITH CHECK (creator_id = public.my_profile_id());

DROP POLICY IF EXISTS qa_questions_select ON public.qa_questions;
CREATE POLICY qa_questions_select ON public.qa_questions FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.qa_quizzes q
      WHERE q.id = quiz_id AND (q.creator_id = public.my_profile_id() OR (q.status = 'PUBLISHED' AND q.visibility = 'PUBLIC'))
    )
  );

-- Favorites, ratings, claims, collections, reports scoped to owner/reporter
DROP POLICY IF EXISTS qa_quiz_favorites_owner ON public.qa_quiz_favorites;
CREATE POLICY qa_quiz_favorites_owner ON public.qa_quiz_favorites FOR ALL TO authenticated
  USING (user_id = public.my_profile_id()) WITH CHECK (user_id = public.my_profile_id());

DROP POLICY IF EXISTS qa_quiz_ratings_read ON public.qa_quiz_ratings;
CREATE POLICY qa_quiz_ratings_read ON public.qa_quiz_ratings FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS qa_quiz_ratings_write ON public.qa_quiz_ratings;
CREATE POLICY qa_quiz_ratings_write ON public.qa_quiz_ratings FOR ALL TO authenticated
  USING (user_id = public.my_profile_id()) WITH CHECK (user_id = public.my_profile_id());

DROP POLICY IF EXISTS qa_rooms_select ON public.qa_rooms;
CREATE POLICY qa_rooms_select ON public.qa_rooms FOR SELECT TO authenticated
  USING (
    visibility = 'PUBLIC'
    OR host_id = public.my_profile_id()
    OR EXISTS (SELECT 1 FROM public.qa_room_players rp WHERE rp.room_id = id AND rp.user_id = public.my_profile_id())
  );

DROP POLICY IF EXISTS qa_room_players_select ON public.qa_room_players;
CREATE POLICY qa_room_players_select ON public.qa_room_players FOR SELECT TO authenticated
  USING (
    user_id = public.my_profile_id()
    OR EXISTS (SELECT 1 FROM public.qa_room_players rp WHERE rp.room_id = room_id AND rp.user_id = public.my_profile_id())
  );

DROP POLICY IF EXISTS qa_match_history_owner ON public.qa_match_history;
CREATE POLICY qa_match_history_owner ON public.qa_match_history FOR SELECT TO authenticated
  USING (user_id = public.my_profile_id());

DROP POLICY IF EXISTS qa_reports_owner ON public.qa_reports;
CREATE POLICY qa_reports_owner ON public.qa_reports FOR ALL TO authenticated
  USING (reporter_id = public.my_profile_id()) WITH CHECK (reporter_id = public.my_profile_id());

DROP POLICY IF EXISTS season_reward_claims_owner ON public.season_reward_claims;
CREATE POLICY season_reward_claims_owner ON public.season_reward_claims FOR SELECT TO authenticated
  USING (user_id = public.my_profile_id());

DROP POLICY IF EXISTS mission_reward_claims_owner ON public.mission_reward_claims;
CREATE POLICY mission_reward_claims_owner ON public.mission_reward_claims FOR SELECT TO authenticated
  USING (user_id = public.my_profile_id());

-- Portfolio RLS (strict default privacy)
DROP POLICY IF EXISTS portfolios_select ON public.portfolios;
CREATE POLICY portfolios_select ON public.portfolios FOR SELECT TO authenticated
  USING (user_id = public.my_profile_id() OR (visibility = 'PUBLIC' AND public_restrictions = false));
DROP POLICY IF EXISTS portfolios_owner ON public.portfolios;
CREATE POLICY portfolios_owner ON public.portfolios FOR ALL TO authenticated
  USING (user_id = public.my_profile_id()) WITH CHECK (user_id = public.my_profile_id());

DROP POLICY IF EXISTS portfolio_projects_select ON public.portfolio_projects;
CREATE POLICY portfolio_projects_select ON public.portfolio_projects FOR SELECT TO authenticated
  USING (
    user_id = public.my_profile_id()
    OR (
      visibility <> 'PRIVATE'
      AND EXISTS (SELECT 1 FROM public.portfolios p WHERE p.id = portfolio_id AND p.visibility = 'PUBLIC' AND p.public_restrictions = false)
    )
  );
DROP POLICY IF EXISTS portfolio_projects_owner ON public.portfolio_projects;
CREATE POLICY portfolio_projects_owner ON public.portfolio_projects FOR ALL TO authenticated
  USING (user_id = public.my_profile_id()) WITH CHECK (user_id = public.my_profile_id());

DROP POLICY IF EXISTS portfolio_items_select ON public.portfolio_items;
CREATE POLICY portfolio_items_select ON public.portfolio_items FOR SELECT TO authenticated
  USING (
    user_id = public.my_profile_id()
    OR (
      visibility <> 'PRIVATE'
      AND EXISTS (SELECT 1 FROM public.portfolios p WHERE p.id = portfolio_id AND p.visibility = 'PUBLIC' AND p.public_restrictions = false)
    )
  );
DROP POLICY IF EXISTS portfolio_items_owner ON public.portfolio_items;
CREATE POLICY portfolio_items_owner ON public.portfolio_items FOR ALL TO authenticated
  USING (user_id = public.my_profile_id()) WITH CHECK (user_id = public.my_profile_id());

DROP POLICY IF EXISTS portfolio_skills_select ON public.portfolio_skills;
CREATE POLICY portfolio_skills_select ON public.portfolio_skills FOR SELECT TO authenticated
  USING (
    user_id = public.my_profile_id()
    OR EXISTS (SELECT 1 FROM public.portfolios p WHERE p.id = portfolio_id AND p.visibility = 'PUBLIC' AND p.public_restrictions = false)
  );
DROP POLICY IF EXISTS portfolio_skills_owner ON public.portfolio_skills;
CREATE POLICY portfolio_skills_owner ON public.portfolio_skills FOR ALL TO authenticated
  USING (user_id = public.my_profile_id()) WITH CHECK (user_id = public.my_profile_id());

DROP POLICY IF EXISTS portfolio_links_owner ON public.portfolio_links;
CREATE POLICY portfolio_links_owner ON public.portfolio_links FOR ALL TO authenticated
  USING (user_id = public.my_profile_id()) WITH CHECK (user_id = public.my_profile_id());

DROP POLICY IF EXISTS portfolio_reports_owner ON public.portfolio_reports;
CREATE POLICY portfolio_reports_owner ON public.portfolio_reports FOR ALL TO authenticated
  USING (reporter_id = public.my_profile_id()) WITH CHECK (reporter_id = public.my_profile_id());

-- Resource Exchange RLS
DROP POLICY IF EXISTS exchange_resources_select ON public.exchange_resources;
CREATE POLICY exchange_resources_select ON public.exchange_resources FOR SELECT TO authenticated
  USING (author_id = public.my_profile_id() OR status = 'PUBLISHED');
DROP POLICY IF EXISTS exchange_resources_owner ON public.exchange_resources;
CREATE POLICY exchange_resources_owner ON public.exchange_resources FOR ALL TO authenticated
  USING (author_id = public.my_profile_id()) WITH CHECK (author_id = public.my_profile_id());

DROP POLICY IF EXISTS exchange_favorites_owner ON public.exchange_favorites;
CREATE POLICY exchange_favorites_owner ON public.exchange_favorites FOR ALL TO authenticated
  USING (user_id = public.my_profile_id()) WITH CHECK (user_id = public.my_profile_id());

DROP POLICY IF EXISTS exchange_ratings_read ON public.exchange_ratings;
CREATE POLICY exchange_ratings_read ON public.exchange_ratings FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS exchange_ratings_owner ON public.exchange_ratings;
CREATE POLICY exchange_ratings_owner ON public.exchange_ratings FOR ALL TO authenticated
  USING (user_id = public.my_profile_id()) WITH CHECK (user_id = public.my_profile_id());

DROP POLICY IF EXISTS exchange_comments_read ON public.exchange_comments;
CREATE POLICY exchange_comments_read ON public.exchange_comments FOR SELECT TO authenticated USING (is_deleted = false OR author_id = public.my_profile_id());
DROP POLICY IF EXISTS exchange_comments_owner ON public.exchange_comments;
CREATE POLICY exchange_comments_owner ON public.exchange_comments FOR ALL TO authenticated
  USING (author_id = public.my_profile_id()) WITH CHECK (author_id = public.my_profile_id());

DROP POLICY IF EXISTS exchange_collections_owner ON public.exchange_collections;
CREATE POLICY exchange_collections_owner ON public.exchange_collections FOR ALL TO authenticated
  USING (user_id = public.my_profile_id()) WITH CHECK (user_id = public.my_profile_id());

DROP POLICY IF EXISTS exchange_collection_items_owner ON public.exchange_collection_items;
CREATE POLICY exchange_collection_items_owner ON public.exchange_collection_items FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.exchange_collections c WHERE c.id = collection_id AND c.user_id = public.my_profile_id()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.exchange_collections c WHERE c.id = collection_id AND c.user_id = public.my_profile_id()));

DROP POLICY IF EXISTS exchange_reports_owner ON public.exchange_reports;
CREATE POLICY exchange_reports_owner ON public.exchange_reports FOR ALL TO authenticated
  USING (reporter_id = public.my_profile_id()) WITH CHECK (reporter_id = public.my_profile_id());
