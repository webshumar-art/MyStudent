-- MyStudent Supabase Migration 0024: Administración de MyStudent Party (Configuración Global, Minijuegos, Sanciones, Reglas de Recompensas, Reportes extendidos y Auditoría Inmutable)
-- Idempotente y no destructiva. Mantiene los datos existentes y refuerza RLS estricto.

ALTER TABLE public.party_reports
  ADD COLUMN IF NOT EXISTS resolution_note text,
  ADD COLUMN IF NOT EXISTS resolved_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS resolved_at timestamptz;

CREATE TABLE IF NOT EXISTS public.party_global_config (
  id text PRIMARY KEY DEFAULT 'default',
  maintenance_mode boolean NOT NULL DEFAULT false,
  maintenance_message text NOT NULL DEFAULT 'MyStudent Party está en mantenimiento temporal. Volveremos en unos minutos.',
  public_rooms_enabled boolean NOT NULL DEFAULT true,
  private_rooms_enabled boolean NOT NULL DEFAULT true,
  matchmaking_enabled boolean NOT NULL DEFAULT true,
  matchmaking_cooldown_sec integer NOT NULL DEFAULT 3,
  max_players_per_room integer NOT NULL DEFAULT 8,
  default_round_duration_sec integer NOT NULL DEFAULT 75,
  max_round_duration_sec integer NOT NULL DEFAULT 180,
  max_total_rounds integer NOT NULL DEFAULT 12,
  chat_enabled boolean NOT NULL DEFAULT true,
  voice_enabled boolean NOT NULL DEFAULT true,
  strict_safety_filter boolean NOT NULL DEFAULT true,
  quick_switch_enabled boolean NOT NULL DEFAULT true,
  experimental_features_json jsonb NOT NULL DEFAULT '{"allowQuickSwitchAutoMute":true,"showSeasonalBadges":true}'::jsonb,
  economy_config_json jsonb NOT NULL DEFAULT '{"baseXp":25,"winnerXpBonus":35,"mvpXpBonus":15,"baseCoins":6,"rank1Coins":14,"rank2Coins":9,"rank3Coins":6,"otherCoins":3,"mvpCoinsBonus":4,"globalXpMultiplier":100,"globalCoinsMultiplier":100}'::jsonb,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.party_global_config (id)
VALUES ('default')
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.party_game_configs (
  game_type text PRIMARY KEY,
  is_enabled boolean NOT NULL DEFAULT true,
  matchmaking_enabled boolean NOT NULL DEFAULT true,
  public_enabled boolean NOT NULL DEFAULT true,
  private_enabled boolean NOT NULL DEFAULT true,
  min_players integer NOT NULL DEFAULT 2,
  min_duration_sec integer NOT NULL DEFAULT 30,
  max_duration_sec integer NOT NULL DEFAULT 180,
  default_duration_sec integer NOT NULL DEFAULT 75,
  xp_multiplier integer NOT NULL DEFAULT 100,
  coins_multiplier integer NOT NULL DEFAULT 100,
  extra_config_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.party_game_configs (game_type, min_players, default_duration_sec, extra_config_json)
VALUES
  ('IMPOSTOR', 3, 75, '{"clueTurnSec":25,"impostorGuessSec":15,"allowTwoImpostorsAt":6}'::jsonb),
  ('DRAW_GUESS', 2, 75, '{"maxStrokes":220}'::jsonb),
  ('GUESS_PLAYER', 2, 75, '{"maxClues":5,"maxAttempts":3}'::jsonb),
  ('GUESS_COUNTRY', 2, 75, '{"maxClues":5,"maxAttempts":3}'::jsonb),
  ('MOST_LIKELY', 3, 45, '{"allowMajoritySkip":true}'::jsonb),
  ('TRUTH_OR_LIE', 2, 60, '{"presenterSetupSec":28,"votingSec":30}'::jsonb)
ON CONFLICT (game_type) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.party_player_sanctions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  sanction_type text NOT NULL,
  reason text NOT NULL,
  details text NOT NULL DEFAULT '',
  issued_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  starts_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  is_active boolean NOT NULL DEFAULT true,
  revoked_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  revoked_at timestamptz,
  revoke_reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS party_player_sanctions_user_active_idx
  ON public.party_player_sanctions (user_id, is_active, created_at DESC);
CREATE INDEX IF NOT EXISTS party_player_sanctions_type_idx
  ON public.party_player_sanctions (sanction_type, is_active);

CREATE TABLE IF NOT EXISTS public.party_rewards_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  rule_type text NOT NULL DEFAULT 'ACHIEVEMENT',
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  xp_reward integer NOT NULL DEFAULT 30,
  coins_reward integer NOT NULL DEFAULT 10,
  target_metric text NOT NULL DEFAULT 'MATCHES',
  target_value integer NOT NULL DEFAULT 1,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.party_rewards_rules (slug, rule_type, title, description, xp_reward, coins_reward, target_metric, target_value)
VALUES
  ('party-first-match', 'ACHIEVEMENT', 'Primera Noche Party', 'Completa tu primera partida multijugador en MyStudent Party.', 40, 12, 'MATCHES', 1),
  ('party-first-win', 'ACHIEVEMENT', 'Campeón de la Sala', 'Consigue tu primera victoria en el podio de MyStudent Party.', 75, 25, 'WINS', 1),
  ('party-mvp-collector', 'MISSION', 'Estrella MVP', 'Logra al menos 3 menciones MVP en partidas oficiales.', 120, 40, 'MVPS', 3)
ON CONFLICT (slug) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.party_system_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category text NOT NULL,
  severity text NOT NULL DEFAULT 'INFO',
  game_type text,
  room_id uuid REFERENCES public.party_rooms(id) ON DELETE SET NULL,
  actor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  target_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  message text NOT NULL,
  metadata_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS party_system_events_created_idx
  ON public.party_system_events (created_at DESC);
CREATE INDEX IF NOT EXISTS party_system_events_cat_sev_idx
  ON public.party_system_events (category, severity, created_at DESC);
CREATE INDEX IF NOT EXISTS party_system_events_game_idx
  ON public.party_system_events (game_type, created_at DESC);

-- Activar RLS estricto en todas las nuevas tablas de Party Admin
ALTER TABLE public.party_global_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.party_game_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.party_player_sanctions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.party_rewards_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.party_system_events ENABLE ROW LEVEL SECURITY;

-- Lectura segura de configuración no sensible para clientes autenticados (sin escritura desde cliente)
DROP POLICY IF EXISTS party_global_config_select_policy ON public.party_global_config;
CREATE POLICY party_global_config_select_policy ON public.party_global_config
  FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS party_game_configs_select_policy ON public.party_game_configs;
CREATE POLICY party_game_configs_select_policy ON public.party_game_configs
  FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS party_rewards_rules_select_policy ON public.party_rewards_rules;
CREATE POLICY party_rewards_rules_select_policy ON public.party_rewards_rules
  FOR SELECT TO authenticated
  USING (is_active = true OR public.is_staff());

-- Sanciones: solo el propio jugador o staff pueden consultarlas
DROP POLICY IF EXISTS party_player_sanctions_select_policy ON public.party_player_sanctions;
CREATE POLICY party_player_sanctions_select_policy ON public.party_player_sanctions
  FOR SELECT TO authenticated
  USING (user_id = public.my_profile_id() OR public.is_staff());

-- Registros y auditoría inmutable: solo lectura por staff; cero escrituras o borrados desde cliente
DROP POLICY IF EXISTS party_system_events_select_policy ON public.party_system_events;
CREATE POLICY party_system_events_select_policy ON public.party_system_events
  FOR SELECT TO authenticated
  USING (public.is_staff());
