-- MyStudent Supabase Migration 0007: FASE C - Gamificación avanzada
-- Rachas verificadas, Study Coins, Tienda cosmética, Inventario, Retos entre amigos y Temporadas competitivas.

-- 1. Ampliar profiles con rachas históricas, saldo de monedas y cosméticos equipados
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS best_streak_days integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_activity_date text,
  ADD COLUMN IF NOT EXISTS study_coins integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS equipped_frame_id text,
  ADD COLUMN IF NOT EXISTS equipped_badge_id text,
  ADD COLUMN IF NOT EXISTS equipped_theme_id text,
  ADD COLUMN IF NOT EXISTS equipped_decoration_id text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'profiles_study_coins_nonneg_chk'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_study_coins_nonneg_chk CHECK (study_coins >= 0);
  END IF;
END $$;

-- Reforzar trigger de columnas protegidas para impedir alteración directa de monedas, rachas y equipamiento
CREATE OR REPLACE FUNCTION public.guard_profile_sensitive_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF current_user IN ('postgres', 'service_role') OR auth.role() = 'service_role' OR public.is_admin() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.role := 'STUDENT';
    NEW.status := 'ACTIVE';
    NEW.xp := 0;
    NEW.level := 1;
    NEW.rank_title := 'Aprendiz';
    NEW.streak_days := 0;
    NEW.best_streak_days := 0;
    NEW.last_activity_date := NULL;
    NEW.study_coins := 0;
    NEW.equipped_frame_id := NULL;
    NEW.equipped_badge_id := NULL;
    NEW.equipped_theme_id := NULL;
    NEW.equipped_decoration_id := NULL;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.role IS DISTINCT FROM OLD.role
       OR NEW.status IS DISTINCT FROM OLD.status
       OR NEW.xp IS DISTINCT FROM OLD.xp
       OR NEW.level IS DISTINCT FROM OLD.level
       OR NEW.rank_title IS DISTINCT FROM OLD.rank_title
       OR NEW.streak_days IS DISTINCT FROM OLD.streak_days
       OR NEW.best_streak_days IS DISTINCT FROM OLD.best_streak_days
       OR NEW.last_activity_date IS DISTINCT FROM OLD.last_activity_date
       OR NEW.study_coins IS DISTINCT FROM OLD.study_coins
       OR NEW.equipped_frame_id IS DISTINCT FROM OLD.equipped_frame_id
       OR NEW.equipped_badge_id IS DISTINCT FROM OLD.equipped_badge_id
       OR NEW.equipped_theme_id IS DISTINCT FROM OLD.equipped_theme_id
       OR NEW.equipped_decoration_id IS DISTINCT FROM OLD.equipped_decoration_id THEN
      RAISE EXCEPTION 'No tienes permisos para modificar campos protegidos del perfil.';
    END IF;
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

-- 2. Días de actividad verificada para cálculo real de rachas
CREATE TABLE IF NOT EXISTS public.user_activity_days (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  activity_date text NOT NULL,
  tasks_completed integer NOT NULL DEFAULT 0,
  study_minutes integer NOT NULL DEFAULT 0,
  notes_created integer NOT NULL DEFAULT 0,
  events_created integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS user_activity_days_user_date_idx
  ON public.user_activity_days (user_id, activity_date);

-- 3. Libro contable inmutable e idempotente de Study Coins
CREATE TABLE IF NOT EXISTS public.coin_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  amount integer NOT NULL,
  tx_type text NOT NULL CHECK (tx_type IN ('EARN', 'SPEND', 'ADMIN_ADJUST', 'SEASON_REWARD')),
  source_type text NOT NULL,
  source_id text NOT NULL,
  description text NOT NULL,
  balance_after integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS coin_transactions_idempotent_idx
  ON public.coin_transactions (user_id, source_type, source_id);
CREATE INDEX IF NOT EXISTS coin_transactions_user_created_idx
  ON public.coin_transactions (user_id, created_at DESC);

-- 4. Catálogo de tienda cosmética (100% cosméticos académicos, sin compras reales)
CREATE TABLE IF NOT EXISTS public.store_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  description text NOT NULL,
  category text NOT NULL CHECK (category IN ('FRAME', 'BADGE', 'THEME', 'DECORATION')),
  price_coins integer NOT NULL CHECK (price_coins > 0),
  preview_data jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.store_items (slug, name, description, category, price_coins, preview_data)
VALUES
  ('frame-cobalt', 'Marco Cobalto', 'Borde azul eléctrico brillante alrededor de tu avatar.', 'FRAME', 40, '{"ringClass":"ring-2 ring-blue-500 ring-offset-2 dark:ring-offset-slate-900","accent":"#2563EB"}'::jsonb),
  ('frame-emerald', 'Marco Esmeralda', 'Aura verde enfocada para estudiantes constantes.', 'FRAME', 65, '{"ringClass":"ring-2 ring-emerald-500 ring-offset-2 dark:ring-offset-slate-900","accent":"#10B981"}'::jsonb),
  ('frame-gold', 'Marco Dorado', 'Distintivo dorado de excelencia académica.', 'FRAME', 120, '{"ringClass":"ring-2 ring-amber-400 ring-offset-2 dark:ring-offset-slate-900","accent":"#F59E0B"}'::jsonb),
  ('frame-aurora', 'Marco Aurora', 'Marco violeta luminoso de alto prestigio.', 'FRAME', 180, '{"ringClass":"ring-2 ring-violet-500 ring-offset-2 dark:ring-offset-slate-900","accent":"#8B5CF6"}'::jsonb),
  ('badge-scholar', 'Insignia Erudito', 'Emblema clásico junto a tu perfil en rankings y comunidad.', 'BADGE', 50, '{"icon":"GraduationCap","color":"#2563EB","label":"Erudito"}'::jsonb),
  ('badge-flame', 'Insignia Imparable', 'Distintivo para quienes mantienen rachas activas.', 'BADGE', 80, '{"icon":"Flame","color":"#F59E0B","label":"Imparable"}'::jsonb),
  ('badge-focus', 'Insignia Enfoque Total', 'Medalla de estudio profundo y disciplina.', 'BADGE', 110, '{"icon":"Sparkles","color":"#10B981","label":"Enfoque"}'::jsonb),
  ('theme-ocean', 'Tema Océano Sereno', 'Paleta de tarjeta de perfil con acentos azul profundo.', 'THEME', 90, '{"gradient":"from-blue-600/15 to-cyan-500/10","border":"#3B82F6"}'::jsonb),
  ('theme-forest', 'Tema Bosque Calma', 'Paleta verde natural para tu tarjeta académica.', 'THEME', 90, '{"gradient":"from-emerald-600/15 to-teal-500/10","border":"#10B981"}'::jsonb),
  ('theme-sunset', 'Tema Atardecer', 'Paleta cálida ámbar y coral para tu perfil.', 'THEME', 130, '{"gradient":"from-amber-500/15 to-rose-500/10","border":"#F59E0B"}'::jsonb),
  ('deco-bonsai', 'Bonsái Zen 3D', 'Decoración serena para tu santuario de estudio 3D.', 'DECORATION', 100, '{"objectType":"bonsai","color":"#10B981"}'::jsonb),
  ('deco-crystal', 'Cristal de Enfoque 3D', 'Prisma luminoso decorativo en tu espacio 3D.', 'DECORATION', 150, '{"objectType":"crystal","color":"#6366F1"}'::jsonb)
ON CONFLICT (slug) DO NOTHING;

-- 5. Inventario de artículos cosméticos adquiridos
CREATE TABLE IF NOT EXISTS public.user_inventory (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  item_id uuid NOT NULL REFERENCES public.store_items(id) ON DELETE CASCADE,
  purchased_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS user_inventory_unique_idx
  ON public.user_inventory (user_id, item_id);

-- Función transaccional segura de compra con bloqueo de fila
CREATE OR REPLACE FUNCTION public.purchase_store_item(p_user_id uuid, p_item_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_coins integer;
  v_price integer;
  v_slug text;
  v_name text;
  v_active boolean;
  v_new_balance integer;
BEGIN
  SELECT study_coins INTO v_coins
  FROM public.profiles
  WHERE id = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Perfil no encontrado';
  END IF;

  SELECT price_coins, slug, name, is_active
  INTO v_price, v_slug, v_name, v_active
  FROM public.store_items
  WHERE id = p_item_id;

  IF NOT FOUND OR v_active = false THEN
    RAISE EXCEPTION 'Artículo no disponible en la tienda';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.user_inventory WHERE user_id = p_user_id AND item_id = p_item_id
  ) THEN
    RAISE EXCEPTION 'Ya posees este artículo en tu inventario';
  END IF;

  IF v_coins < v_price THEN
    RAISE EXCEPTION 'No tienes suficientes Study Coins';
  END IF;

  v_new_balance := v_coins - v_price;

  UPDATE public.profiles
  SET study_coins = v_new_balance, updated_at = now()
  WHERE id = p_user_id;

  INSERT INTO public.user_inventory (user_id, item_id)
  VALUES (p_user_id, p_item_id);

  INSERT INTO public.coin_transactions (
    user_id, amount, tx_type, source_type, source_id, description, balance_after
  )
  VALUES (
    p_user_id, -v_price, 'SPEND', 'STORE_PURCHASE', p_item_id::text,
    'Compra cosmética: ' || v_name, v_new_balance
  );

  RETURN jsonb_build_object(
    'ok', true,
    'newBalance', v_new_balance,
    'itemSlug', v_slug,
    'itemName', v_name
  );
END;
$$;

-- 6. Retos entre amigos con cálculo real en servidor
CREATE TABLE IF NOT EXISTS public.challenges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  creator_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  metric_type text NOT NULL CHECK (metric_type IN ('STUDY_MINUTES', 'TASKS_COMPLETED', 'ACTIVE_DAYS')),
  target_value integer NOT NULL CHECK (target_value > 0),
  reward_xp integer NOT NULL DEFAULT 60 CHECK (reward_xp >= 0),
  reward_coins integer NOT NULL DEFAULT 25 CHECK (reward_coins >= 0),
  starts_at timestamptz NOT NULL DEFAULT now(),
  ends_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'COMPLETED', 'CANCELLED')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.challenge_participants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  challenge_id uuid NOT NULL REFERENCES public.challenges(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  invite_status text NOT NULL DEFAULT 'ACCEPTED' CHECK (invite_status IN ('ACCEPTED', 'INVITED', 'DECLINED')),
  progress_value integer NOT NULL DEFAULT 0,
  completed_at timestamptz,
  reward_claimed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS challenge_participants_unique_idx
  ON public.challenge_participants (challenge_id, user_id);
CREATE INDEX IF NOT EXISTS challenge_participants_user_idx
  ON public.challenge_participants (user_id, invite_status);

-- 7. Temporadas y competiciones globales
CREATE TABLE IF NOT EXISTS public.seasons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'UPCOMING' CHECK (status IN ('UPCOMING', 'ACTIVE', 'ENDED')),
  rewards_config jsonb NOT NULL DEFAULT '{"top1":{"xp":400,"coins":200},"top2":{"xp":250,"coins":120},"top3":{"xp":150,"coins":75},"participant":{"xp":40,"coins":20}}'::jsonb,
  finalized_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.season_standings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  season_id uuid NOT NULL REFERENCES public.seasons(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  xp_earned integer NOT NULL DEFAULT 0,
  study_minutes integer NOT NULL DEFAULT 0,
  tasks_completed integer NOT NULL DEFAULT 0,
  challenges_completed integer NOT NULL DEFAULT 0,
  rank_position integer,
  reward_coins integer NOT NULL DEFAULT 0,
  reward_xp integer NOT NULL DEFAULT 0,
  rewarded_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS season_standings_unique_idx
  ON public.season_standings (season_id, user_id);
CREATE INDEX IF NOT EXISTS season_standings_season_xp_idx
  ON public.season_standings (season_id, xp_earned DESC);

-- 8. RLS estricto para Fase C
ALTER TABLE public.user_activity_days ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coin_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_inventory ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.challenges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.challenge_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.seasons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.season_standings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_activity_days_own_read" ON public.user_activity_days;
CREATE POLICY "user_activity_days_own_read" ON public.user_activity_days
FOR SELECT TO authenticated
USING (user_id = public.my_profile_id() OR public.is_admin());

DROP POLICY IF EXISTS "coin_transactions_own_read" ON public.coin_transactions;
CREATE POLICY "coin_transactions_own_read" ON public.coin_transactions
FOR SELECT TO authenticated
USING (user_id = public.my_profile_id() OR public.is_admin());

DROP POLICY IF EXISTS "store_items_read_all" ON public.store_items;
CREATE POLICY "store_items_read_all" ON public.store_items
FOR SELECT TO authenticated
USING (is_active = true OR public.is_admin());

DROP POLICY IF EXISTS "user_inventory_own_read" ON public.user_inventory;
CREATE POLICY "user_inventory_own_read" ON public.user_inventory
FOR SELECT TO authenticated
USING (user_id = public.my_profile_id() OR public.is_admin());

CREATE OR REPLACE FUNCTION public.is_challenge_participant(p_challenge_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.challenge_participants
    WHERE challenge_id = p_challenge_id AND user_id = public.my_profile_id()
  );
$$;

DROP POLICY IF EXISTS "challenges_select_participant" ON public.challenges;
CREATE POLICY "challenges_select_participant" ON public.challenges
FOR SELECT TO authenticated
USING (
  creator_id = public.my_profile_id()
  OR public.is_challenge_participant(id)
  OR public.is_admin()
);

DROP POLICY IF EXISTS "challenge_participants_select_member" ON public.challenge_participants;
CREATE POLICY "challenge_participants_select_member" ON public.challenge_participants
FOR SELECT TO authenticated
USING (
  user_id = public.my_profile_id()
  OR public.is_challenge_participant(challenge_id)
  OR public.is_admin()
);

DROP POLICY IF EXISTS "seasons_read_all" ON public.seasons;
CREATE POLICY "seasons_read_all" ON public.seasons
FOR SELECT TO authenticated
USING (true);

DROP POLICY IF EXISTS "seasons_admin_write" ON public.seasons;
CREATE POLICY "seasons_admin_write" ON public.seasons
FOR ALL TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "season_standings_read_all" ON public.season_standings;
CREATE POLICY "season_standings_read_all" ON public.season_standings
FOR SELECT TO authenticated
USING (true);

-- Triggers updated_at
DROP TRIGGER IF EXISTS trg_user_activity_days_updated_at ON public.user_activity_days;
CREATE TRIGGER trg_user_activity_days_updated_at
BEFORE UPDATE ON public.user_activity_days
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_challenge_participants_updated_at ON public.challenge_participants;
CREATE TRIGGER trg_challenge_participants_updated_at
BEFORE UPDATE ON public.challenge_participants
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_season_standings_updated_at ON public.season_standings;
CREATE TRIGGER trg_season_standings_updated_at
BEFORE UPDATE ON public.season_standings
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
