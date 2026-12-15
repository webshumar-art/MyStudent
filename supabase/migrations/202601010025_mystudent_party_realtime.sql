-- MyStudent Supabase Migration 0025: MyStudent Party Global Realtime, state_version y Triggers
-- Idempotente y no destructiva. Mantiene aislamiento estricto de secretos (party_round_secrets y party_round_submissions NO se publican).

-- 1. Columna state_version monótona en party_rooms para evitar condiciones de carrera y refetch innecesarios
ALTER TABLE public.party_rooms
  ADD COLUMN IF NOT EXISTS state_version bigint NOT NULL DEFAULT 1;

-- 2. Índice parcial para el ticker autoritativo del reloj de partida en salas activas
CREATE INDEX IF NOT EXISTS party_rooms_active_phase_ends_idx
  ON public.party_rooms (phase_ends_at)
  WHERE status IN ('IN_GAME', 'ROUND_RESULTS') AND phase_ends_at IS NOT NULL;

-- 3. Función y trigger BEFORE UPDATE en party_rooms para incrementar state_version y updated_at atómicamente
CREATE OR REPLACE FUNCTION public.bump_party_room_version()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.state_version := COALESCE(OLD.state_version, 1) + 1;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_party_rooms_version ON public.party_rooms;
CREATE TRIGGER trg_party_rooms_version
  BEFORE UPDATE ON public.party_rooms
  FOR EACH ROW
  EXECUTE FUNCTION public.bump_party_room_version();

-- 4. Triggers updated_at en tablas de configuración/perfil Party que tienen updated_at
DO $$
DECLARE
  tbl text;
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'set_updated_at'
  ) THEN
    FOREACH tbl IN ARRAY ARRAY[
      'party_global_config',
      'party_game_configs',
      'party_player_profiles',
      'party_rewards_rules'
    ]
    LOOP
      IF EXISTS (
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = tbl
      ) THEN
        EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I;', tbl, tbl);
        EXECUTE format(
          'CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();',
          tbl,
          tbl
        );
      END IF;
    END LOOP;
  END IF;
END $$;

-- 5. REPLICA IDENTITY FULL y publicación Supabase Realtime para las tablas seguras de MyStudent Party
-- NOTA DE SEGURIDAD: party_round_secrets y party_round_submissions quedan explícitamente EXCLUIDAS
-- para no filtrar nunca palabras secretas, pistas de impostor ni votos ocultos antes de la revelación.
DO $$
DECLARE
  rtbl text;
BEGIN
  FOREACH rtbl IN ARRAY ARRAY[
    'party_rooms',
    'party_room_players',
    'party_rounds',
    'party_chat_messages',
    'party_global_config',
    'party_game_configs',
    'party_player_sanctions',
    'party_reports',
    'party_system_events',
    'party_player_profiles',
    'party_rewards_rules',
    'party_cosmetics_catalog'
  ]
  LOOP
    IF EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = rtbl
    ) THEN
      BEGIN
        EXECUTE format('ALTER TABLE public.%I REPLICA IDENTITY FULL;', rtbl);
      EXCEPTION WHEN insufficient_privilege THEN NULL;
      END;

      IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
        BEGIN
          EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I;', rtbl);
        EXCEPTION
          WHEN duplicate_object THEN NULL;
          WHEN insufficient_privilege THEN NULL;
        END;
      END IF;
    END IF;
  END LOOP;
END $$;
