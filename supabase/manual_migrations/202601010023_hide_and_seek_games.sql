-- MyStudent Migration 0023.1: Hide & Seek / Prop Hunt match history
-- Persists completed match summaries and authenticated participants only.
-- Live rooms, invitations, positions, chat and voice remain ephemeral and are NOT stored here.
-- Idempotent and non-destructive. Execute manually in Supabase SQL Editor after review.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ==================== 1. COMPLETED MATCHES ====================

CREATE TABLE IF NOT EXISTS public.hide_seek_matches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_mode text NOT NULL,
  map_id text NOT NULL,
  protocol_version text NOT NULL,
  winner_team text NOT NULL,
  started_at timestamptz NOT NULL,
  ended_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT hide_seek_matches_mode_chk
    CHECK (game_mode IN ('HIDE_AND_SEEK', 'PROP_HUNT')),
  CONSTRAINT hide_seek_matches_map_id_chk
    CHECK (map_id ~ '^[a-z0-9][a-z0-9_-]{0,63}$'),
  CONSTRAINT hide_seek_matches_protocol_chk
    CHECK (length(protocol_version) BETWEEN 1 AND 64),
  CONSTRAINT hide_seek_matches_winner_chk
    CHECK (winner_team IN ('SEEKERS', 'HIDERS', 'DRAW')),
  CONSTRAINT hide_seek_matches_time_chk
    CHECK (ended_at >= started_at)
);

CREATE INDEX IF NOT EXISTS hide_seek_matches_ended_at_idx
  ON public.hide_seek_matches (ended_at DESC);

-- ==================== 2. AUTHENTICATED MATCH PARTICIPANTS ====================

CREATE TABLE IF NOT EXISTS public.hide_seek_match_players (
  match_id uuid NOT NULL
    REFERENCES public.hide_seek_matches(id) ON DELETE CASCADE,
  profile_id uuid NOT NULL
    REFERENCES public.profiles(id) ON DELETE CASCADE,
  seat_number smallint NOT NULL,
  role text NOT NULL,
  score integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT hide_seek_match_players_pk PRIMARY KEY (match_id, profile_id),
  CONSTRAINT hide_seek_match_players_seat_chk
    CHECK (seat_number BETWEEN 1 AND 8),
  CONSTRAINT hide_seek_match_players_role_chk
    CHECK (role IN ('SEEKER', 'HIDER')),
  CONSTRAINT hide_seek_match_players_score_chk
    CHECK (score >= 0),
  CONSTRAINT hide_seek_match_players_seat_unique
    UNIQUE (match_id, seat_number)
);

CREATE INDEX IF NOT EXISTS hide_seek_match_players_profile_idx
  ON public.hide_seek_match_players (profile_id, match_id);

-- ==================== 3. SERVER-ONLY ACCESS ====================

-- Deliberately enable RLS without authenticated/anon policies. Match outcomes must be
-- written by the trusted game server after server-side validation; clients must not be
-- able to forge results or read other students' match records directly through PostgREST.
ALTER TABLE public.hide_seek_matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hide_seek_match_players ENABLE ROW LEVEL SECURITY;

COMMENT ON TABLE public.hide_seek_matches IS
  'Completed Hide & Seek / Prop Hunt match summaries. Live room state is not persisted.';
COMMENT ON TABLE public.hide_seek_match_players IS
  'Authenticated profile participation and final score for completed Hide & Seek matches.';
