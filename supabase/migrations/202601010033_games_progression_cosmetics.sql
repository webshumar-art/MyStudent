-- MyStudent 3.0 Migration 0033: Games 2.0 Progression, Loadouts, Cosmetics & Match History
-- Additive migration integrated with existing profiles, store_items, xp_transactions, and coin_transactions.

ALTER TABLE public.store_items DROP CONSTRAINT IF EXISTS store_items_category_check;
ALTER TABLE public.store_items
  ADD CONSTRAINT store_items_category_check
  CHECK (category IN ('FRAME', 'BADGE', 'THEME', 'DECORATION', 'GAME_COSMETIC'));

CREATE TABLE IF NOT EXISTS public.game_player_loadouts (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  primary_color text NOT NULL DEFAULT '#ED6B56',
  secondary_color text NOT NULL DEFAULT '#3E6FAC',
  hair_color text NOT NULL DEFAULT '#49352E',
  skin_color text NOT NULL DEFAULT '#F4BD8F',
  hat_slug text,
  accessory_slug text,
  trail_slug text,
  celebration_slug text,
  preferred_map_id text NOT NULL DEFAULT 'ciudad',
  low_spec_lobby boolean NOT NULL DEFAULT false,
  sound_enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.game_stats (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  matches_played integer NOT NULL DEFAULT 0,
  matches_won integer NOT NULL DEFAULT 0,
  seeker_wins integer NOT NULL DEFAULT 0,
  hider_wins integer NOT NULL DEFAULT 0,
  prop_hunt_wins integer NOT NULL DEFAULT 0,
  captures_count integer NOT NULL DEFAULT 0,
  total_score integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.game_match_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id text NOT NULL,
  match_key text NOT NULL UNIQUE,
  mode text NOT NULL,
  map_id text NOT NULL,
  winner_team text NOT NULL,
  duration_seconds integer NOT NULL DEFAULT 0,
  results_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS game_match_history_created_idx
  ON public.game_match_history (created_at DESC);

ALTER TABLE public.game_player_loadouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.game_stats ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.game_match_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS game_player_loadouts_read_auth ON public.game_player_loadouts;
CREATE POLICY game_player_loadouts_read_auth
  ON public.game_player_loadouts
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS game_player_loadouts_own_write ON public.game_player_loadouts;
CREATE POLICY game_player_loadouts_own_write
  ON public.game_player_loadouts
  FOR ALL
  TO authenticated
  USING (user_id = public.my_profile_id() OR user_id = auth.uid())
  WITH CHECK (user_id = public.my_profile_id() OR user_id = auth.uid());

DROP POLICY IF EXISTS game_stats_read_auth ON public.game_stats;
CREATE POLICY game_stats_read_auth
  ON public.game_stats
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS game_stats_own_write ON public.game_stats;
CREATE POLICY game_stats_own_write
  ON public.game_stats
  FOR ALL
  TO authenticated
  USING (user_id = public.my_profile_id() OR user_id = auth.uid())
  WITH CHECK (user_id = public.my_profile_id() OR user_id = auth.uid());

DROP POLICY IF EXISTS game_match_history_read_auth ON public.game_match_history;
CREATE POLICY game_match_history_read_auth
  ON public.game_match_history
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM jsonb_array_elements(results_json) AS elem
      WHERE elem->>'profileId' = public.my_profile_id()::text
         OR elem->>'profileId' = auth.uid()::text
    )
  );

DROP TRIGGER IF EXISTS trg_game_player_loadouts_updated_at ON public.game_player_loadouts;
CREATE TRIGGER trg_game_player_loadouts_updated_at
  BEFORE UPDATE ON public.game_player_loadouts
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_game_stats_updated_at ON public.game_stats;
CREATE TRIGGER trg_game_stats_updated_at
  BEFORE UPDATE ON public.game_stats
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();
