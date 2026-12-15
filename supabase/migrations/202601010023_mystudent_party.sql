-- MyStudent Supabase Migration 0023: MyStudent Party (Salas, 6 Minijuegos, Secretos aislados, Chat, Reportes, Avatares 2D y Cosméticos)
-- Idempotente y no destructiva. Mantiene aislamiento estricto de secretos de ronda mediante RLS.

CREATE TABLE IF NOT EXISTS public.party_rooms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL DEFAULT 'Sala MyStudent Party',
  visibility text NOT NULL DEFAULT 'PRIVATE',
  status text NOT NULL DEFAULT 'LOBBY',
  host_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  max_players integer NOT NULL DEFAULT 8,
  min_players integer NOT NULL DEFAULT 2,
  allow_spectators boolean NOT NULL DEFAULT true,
  auto_start boolean NOT NULL DEFAULT false,
  vote_next_game boolean NOT NULL DEFAULT true,
  voice_enabled boolean NOT NULL DEFAULT false,
  selected_games jsonb NOT NULL DEFAULT '["IMPOSTOR","DRAW_GUESS","GUESS_PLAYER","GUESS_COUNTRY","MOST_LIKELY","TRUTH_OR_LIE"]'::jsonb,
  current_game text,
  round_duration_sec integer NOT NULL DEFAULT 75,
  target_score integer NOT NULL DEFAULT 0,
  total_rounds integer NOT NULL DEFAULT 3,
  current_round integer NOT NULL DEFAULT 0,
  phase text NOT NULL DEFAULT 'LOBBY',
  phase_ends_at timestamptz,
  settings_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  match_summary_json jsonb,
  rewards_granted boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS party_rooms_visibility_status_idx
  ON public.party_rooms (visibility, status, updated_at DESC);
CREATE INDEX IF NOT EXISTS party_rooms_host_idx
  ON public.party_rooms (host_id);

CREATE TABLE IF NOT EXISTS public.party_room_players (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES public.party_rooms(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'PLAYER',
  status text NOT NULL DEFAULT 'ACTIVE',
  is_ready boolean NOT NULL DEFAULT false,
  is_connected boolean NOT NULL DEFAULT true,
  score integer NOT NULL DEFAULT 0,
  round_wins integer NOT NULL DEFAULT 0,
  mvp_score integer NOT NULL DEFAULT 0,
  stats_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  muted_by_mod boolean NOT NULL DEFAULT false,
  joined_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS party_room_players_room_user_uidx
  ON public.party_room_players (room_id, user_id);
CREATE INDEX IF NOT EXISTS party_room_players_user_idx
  ON public.party_room_players (user_id, status);

CREATE TABLE IF NOT EXISTS public.party_rounds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES public.party_rooms(id) ON DELETE CASCADE,
  round_number integer NOT NULL,
  game_type text NOT NULL,
  status text NOT NULL DEFAULT 'ACTIVE',
  public_state_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  summary_json jsonb,
  started_at timestamptz NOT NULL DEFAULT now(),
  ends_at timestamptz,
  revealed_at timestamptz
);

CREATE UNIQUE INDEX IF NOT EXISTS party_rounds_room_round_uidx
  ON public.party_rounds (room_id, round_number);
CREATE INDEX IF NOT EXISTS party_rounds_room_status_idx
  ON public.party_rounds (room_id, status);

-- Tabla estrictamente de servidor: almacena palabras secretas, impostores, respuestas y verdades/mentiras.
CREATE TABLE IF NOT EXISTS public.party_round_secrets (
  round_id uuid PRIMARY KEY REFERENCES public.party_rounds(id) ON DELETE CASCADE,
  room_id uuid NOT NULL REFERENCES public.party_rooms(id) ON DELETE CASCADE,
  secret_payload_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.party_round_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  round_id uuid NOT NULL REFERENCES public.party_rounds(id) ON DELETE CASCADE,
  room_id uuid NOT NULL REFERENCES public.party_rooms(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  submission_type text NOT NULL,
  turn_key text NOT NULL DEFAULT 'default',
  payload_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_correct boolean NOT NULL DEFAULT false,
  points_awarded integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS party_round_submissions_unique_turn_uidx
  ON public.party_round_submissions (round_id, user_id, submission_type, turn_key);
CREATE INDEX IF NOT EXISTS party_round_submissions_round_idx
  ON public.party_round_submissions (round_id, submission_type);

CREATE TABLE IF NOT EXISTS public.party_chat_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES public.party_rooms(id) ON DELETE CASCADE,
  sender_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  message_type text NOT NULL DEFAULT 'CHAT',
  content text NOT NULL,
  is_deleted boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS party_chat_messages_room_created_idx
  ON public.party_chat_messages (room_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.party_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid REFERENCES public.party_rooms(id) ON DELETE SET NULL,
  reporter_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  target_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  target_type text NOT NULL,
  prompt_ref text,
  reason text NOT NULL,
  details text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'OPEN',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS party_reports_status_idx
  ON public.party_reports (status, created_at DESC);

CREATE TABLE IF NOT EXISTS public.party_player_profiles (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  avatar_config_json jsonb NOT NULL DEFAULT '{"skinTone":"#F5C6A5","hairStyle":"short_wave","hairColor":"#1E293B","outfit":"hoodie","outfitColor":"#2563EB","accessory":"none","expression":"smile","bgStyle":"ice"}'::jsonb,
  unlocked_cosmetics_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  total_matches integer NOT NULL DEFAULT 0,
  total_wins integer NOT NULL DEFAULT 0,
  total_mvp integer NOT NULL DEFAULT 0,
  total_points integer NOT NULL DEFAULT 0,
  game_stats_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.party_cosmetics_catalog (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  category text NOT NULL,
  item_key text NOT NULL,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  price_coins integer NOT NULL DEFAULT 0,
  unlock_condition text,
  preview_data jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Función helper para RLS en salas Party
CREATE OR REPLACE FUNCTION public.is_party_room_member(p_room_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.party_room_players
    WHERE room_id = p_room_id
      AND user_id = public.my_profile_id()
      AND status IN ('ACTIVE', 'DISCONNECTED')
  );
$$;

-- Activar RLS estricto en todas las tablas de Party
ALTER TABLE public.party_rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.party_room_players ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.party_rounds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.party_round_secrets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.party_round_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.party_chat_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.party_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.party_player_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.party_cosmetics_catalog ENABLE ROW LEVEL SECURITY;

-- Políticas de lectura segura (las mutaciones se ejecutan de forma autoritativa desde el backend)
DROP POLICY IF EXISTS party_rooms_select_policy ON public.party_rooms;
CREATE POLICY party_rooms_select_policy ON public.party_rooms
  FOR SELECT TO authenticated
  USING (
    visibility = 'PUBLIC'
    OR host_id = public.my_profile_id()
    OR public.is_party_room_member(id)
    OR public.is_staff()
  );

DROP POLICY IF EXISTS party_room_players_select_policy ON public.party_room_players;
CREATE POLICY party_room_players_select_policy ON public.party_room_players
  FOR SELECT TO authenticated
  USING (
    user_id = public.my_profile_id()
    OR public.is_party_room_member(room_id)
    OR EXISTS (
      SELECT 1 FROM public.party_rooms r
      WHERE r.id = room_id AND r.visibility = 'PUBLIC'
    )
    OR public.is_staff()
  );

DROP POLICY IF EXISTS party_rounds_select_policy ON public.party_rounds;
CREATE POLICY party_rounds_select_policy ON public.party_rounds
  FOR SELECT TO authenticated
  USING (
    public.is_party_room_member(room_id)
    OR public.is_staff()
  );

-- party_round_secrets: SIN políticas permisivas -> 0 acceso directo desde clientes Supabase (solo backend autoritativo)
DROP POLICY IF EXISTS party_round_secrets_deny_all ON public.party_round_secrets;
CREATE POLICY party_round_secrets_deny_all ON public.party_round_secrets
  FOR ALL TO authenticated, anon
  USING (false)
  WITH CHECK (false);

DROP POLICY IF EXISTS party_round_submissions_select_policy ON public.party_round_submissions;
CREATE POLICY party_round_submissions_select_policy ON public.party_round_submissions
  FOR SELECT TO authenticated
  USING (
    user_id = public.my_profile_id()
    OR public.is_staff()
    OR (
      public.is_party_room_member(room_id)
      AND EXISTS (
        SELECT 1 FROM public.party_rounds pr
        WHERE pr.id = round_id AND pr.status IN ('REVEALED', 'FINISHED')
      )
    )
  );

DROP POLICY IF EXISTS party_chat_messages_select_policy ON public.party_chat_messages;
CREATE POLICY party_chat_messages_select_policy ON public.party_chat_messages
  FOR SELECT TO authenticated
  USING (
    (is_deleted = false AND public.is_party_room_member(room_id))
    OR public.is_staff()
  );

DROP POLICY IF EXISTS party_reports_select_policy ON public.party_reports;
CREATE POLICY party_reports_select_policy ON public.party_reports
  FOR SELECT TO authenticated
  USING (
    reporter_id = public.my_profile_id()
    OR public.is_staff()
  );

DROP POLICY IF EXISTS party_player_profiles_select_policy ON public.party_player_profiles;
CREATE POLICY party_player_profiles_select_policy ON public.party_player_profiles
  FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS party_cosmetics_catalog_select_policy ON public.party_cosmetics_catalog;
CREATE POLICY party_cosmetics_catalog_select_policy ON public.party_cosmetics_catalog
  FOR SELECT TO authenticated
  USING (is_active = true OR public.is_staff());
