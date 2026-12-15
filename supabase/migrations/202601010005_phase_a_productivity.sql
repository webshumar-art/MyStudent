-- MyStudent Supabase Migration 0005: FASE A — Productividad (Horario, Seguimiento de Estudio, Recordatorios)

-- 1. Preferencia de fines de semana en horario semanal dentro de profiles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS schedule_show_weekends boolean NOT NULL DEFAULT false;

-- 2. Horarios semanales de clase (independientes de deberes y exámenes, preparados para sincronización externa futura)
CREATE TABLE IF NOT EXISTS public.class_schedule_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  subject_id uuid REFERENCES public.subjects(id) ON DELETE SET NULL,
  subject_name text NOT NULL,
  day_of_week integer NOT NULL CHECK (day_of_week BETWEEN 1 AND 7),
  start_time text NOT NULL CHECK (start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  end_time text NOT NULL CHECK (end_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' AND end_time > start_time),
  classroom text NOT NULL DEFAULT '',
  teacher text NOT NULL DEFAULT '',
  color text NOT NULL DEFAULT '#2563EB',
  notes text NOT NULL DEFAULT '',
  external_provider text,
  external_calendar_id text,
  external_event_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS class_schedule_user_day_idx
  ON public.class_schedule_entries (user_id, day_of_week, start_time);

-- 3. Sesiones de estudio con persistencia en servidor (evita duplicados y dos sesiones abiertas simultáneas)
CREATE TABLE IF NOT EXISTS public.study_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  subject_id uuid REFERENCES public.subjects(id) ON DELETE SET NULL,
  description text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'PAUSED', 'COMPLETED')),
  started_at timestamptz NOT NULL DEFAULT now(),
  last_resumed_at timestamptz,
  paused_at timestamptz,
  ended_at timestamptz,
  accumulated_seconds integer NOT NULL DEFAULT 0 CHECK (accumulated_seconds >= 0),
  duration_seconds integer NOT NULL DEFAULT 0 CHECK (duration_seconds >= 0),
  xp_awarded boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS study_sessions_user_started_idx
  ON public.study_sessions (user_id, started_at DESC);

CREATE INDEX IF NOT EXISTS study_sessions_user_status_idx
  ON public.study_sessions (user_id, status);

CREATE UNIQUE INDEX IF NOT EXISTS study_sessions_one_open_per_user_idx
  ON public.study_sessions (user_id)
  WHERE status IN ('ACTIVE', 'PAUSED');

-- 4. Recordatorios inteligentes (deberes, exámenes, eventos, estudio, objetivos)
CREATE TABLE IF NOT EXISTS public.reminders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reminder_type text NOT NULL CHECK (reminder_type IN ('TASK', 'EXAM', 'EVENT', 'STUDY', 'GOAL')),
  target_id uuid,
  subject_id uuid REFERENCES public.subjects(id) ON DELETE SET NULL,
  title text NOT NULL,
  message text NOT NULL DEFAULT '',
  target_at timestamptz,
  offset_minutes integer NOT NULL DEFAULT 0 CHECK (offset_minutes >= 0),
  frequency text NOT NULL DEFAULT 'ONCE' CHECK (frequency IN ('ONCE', 'DAILY', 'WEEKLY')),
  next_trigger_at timestamptz,
  last_triggered_at timestamptz,
  is_active boolean NOT NULL DEFAULT true,
  push_prepared boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS reminders_user_active_idx
  ON public.reminders (user_id, is_active, next_trigger_at);

CREATE INDEX IF NOT EXISTS reminders_target_idx
  ON public.reminders (user_id, reminder_type, target_id);

-- 5. Estructura preparada para futuras suscripciones Web Push (sin envío en segundo plano todavía)
CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  endpoint text NOT NULL,
  p256dh text NOT NULL DEFAULT '',
  auth_secret text NOT NULL DEFAULT '',
  user_agent text NOT NULL DEFAULT '',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS push_subscriptions_user_endpoint_idx
  ON public.push_subscriptions (user_id, endpoint);

-- 6. RLS estricto para todas las nuevas tablas de FASE A
ALTER TABLE public.class_schedule_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reminders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "class_schedule_entries_own_all" ON public.class_schedule_entries;
CREATE POLICY "class_schedule_entries_own_all" ON public.class_schedule_entries
FOR ALL TO authenticated
USING (user_id = public.my_profile_id())
WITH CHECK (user_id = public.my_profile_id());

DROP POLICY IF EXISTS "study_sessions_own_all" ON public.study_sessions;
CREATE POLICY "study_sessions_own_all" ON public.study_sessions
FOR ALL TO authenticated
USING (user_id = public.my_profile_id())
WITH CHECK (user_id = public.my_profile_id());

DROP POLICY IF EXISTS "reminders_own_all" ON public.reminders;
CREATE POLICY "reminders_own_all" ON public.reminders
FOR ALL TO authenticated
USING (user_id = public.my_profile_id())
WITH CHECK (user_id = public.my_profile_id());

DROP POLICY IF EXISTS "push_subscriptions_own_all" ON public.push_subscriptions;
CREATE POLICY "push_subscriptions_own_all" ON public.push_subscriptions
FOR ALL TO authenticated
USING (user_id = public.my_profile_id())
WITH CHECK (user_id = public.my_profile_id());

-- 7. Triggers updated_at para las nuevas tablas
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'class_schedule_entries',
    'study_sessions',
    'reminders',
    'push_subscriptions'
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

-- 8. Catálogo estructural de logros y misiones de estudio (idempotente)
INSERT INTO public.achievements (slug, name, description, icon, condition_type, condition_target, xp_reward)
VALUES
  ('first-study-session', 'Primera sesión enfocada', 'Completa tu primera sesión de estudio cronometrada.', 'Clock', 'STUDY_MINUTES', 1, 35),
  ('study-dedicated-120', 'Constancia de estudio', 'Acumula 2 horas reales de estudio registradas.', 'Flame', 'STUDY_MINUTES', 120, 100)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.missions (slug, title, description, frequency, action_type, target_count, xp_reward, is_active)
VALUES
  ('daily-study-session', 'Sesión de enfoque diaria', 'Completa al menos 1 sesión de estudio registrada hoy.', 'DAILY', 'STUDY_SESSION', 1, 35, true)
ON CONFLICT (slug) DO NOTHING;
