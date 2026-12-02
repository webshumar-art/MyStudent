-- ============================================================
-- MIGRATION 0009: CENTRO DE CONTROL, ROLES (SUPERADMIN),
--                 ANALÍTICAS PROPIAS, WEB PUSH, EMAIL,
--                 PREFERENCIAS, AUDITORÍA Y MONITORIZACIÓN
-- ============================================================

-- 1. Ampliar profiles con estados avanzados, verificación y motivos administrativos
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS status_reason text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS suspended_until timestamptz,
  ADD COLUMN IF NOT EXISTS blocked_at timestamptz,
  ADD COLUMN IF NOT EXISTS email_verified boolean NOT NULL DEFAULT false;

-- Normalizar constraints si existieran o añadir checks seguros sin borrar datos
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'profiles_role_valid_chk'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_role_valid_chk
      CHECK (role IN ('STUDENT', 'MODERATOR', 'ADMIN', 'SUPERADMIN'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'profiles_status_valid_chk'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_status_valid_chk
      CHECK (status IN ('ACTIVE', 'SUSPENDED', 'BLOCKED', 'PENDING_VERIFICATION'));
  END IF;
END $$;

-- 2. Funciones jerárquicas de roles en SQL (SECURITY DEFINER con search_path fijo)
CREATE OR REPLACE FUNCTION public.is_superadmin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(public.my_role() = 'SUPERADMIN', false);
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(public.my_role() IN ('SUPERADMIN', 'ADMIN'), false);
$$;

CREATE OR REPLACE FUNCTION public.is_staff()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(public.my_role() IN ('SUPERADMIN', 'ADMIN', 'MODERATOR'), false);
$$;

-- 3. Reforzar trigger anti-escalación de privilegios en profiles
--    Solo postgres/service_role o SUPERADMIN pueden asignar/alterar roles ADMIN/SUPERADMIN.
CREATE OR REPLACE FUNCTION public.guard_profile_sensitive_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF current_user IN ('postgres', 'service_role') OR auth.role() = 'service_role' OR public.is_superadmin() THEN
    RETURN NEW;
  END IF;

  IF public.is_admin() THEN
    IF TG_OP = 'UPDATE' THEN
      IF (NEW.role IN ('ADMIN', 'SUPERADMIN') AND NEW.role IS DISTINCT FROM OLD.role)
         OR (OLD.role IN ('ADMIN', 'SUPERADMIN') AND (NEW.role IS DISTINCT FROM OLD.role OR NEW.status IS DISTINCT FROM OLD.status)) THEN
        RAISE EXCEPTION 'Solo un SUPERADMIN puede gestionar roles o estados de administradores.';
      END IF;
      RETURN NEW;
    END IF;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.role := 'STUDENT';
    NEW.status := 'ACTIVE';
    NEW.status_reason := '';
    NEW.suspended_until := NULL;
    NEW.blocked_at := NULL;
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
    NEW.referred_by_id := NULL;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.role IS DISTINCT FROM OLD.role
       OR NEW.status IS DISTINCT FROM OLD.status
       OR NEW.status_reason IS DISTINCT FROM OLD.status_reason
       OR NEW.suspended_until IS DISTINCT FROM OLD.suspended_until
       OR NEW.blocked_at IS DISTINCT FROM OLD.blocked_at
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
       OR NEW.equipped_decoration_id IS DISTINCT FROM OLD.equipped_decoration_id
       OR NEW.referred_by_id IS DISTINCT FROM OLD.referred_by_id THEN
      RAISE EXCEPTION 'No tienes permisos para modificar campos protegidos del perfil.';
    END IF;
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

-- 4. Mejorar tablas existentes de auditoría, moderación y soporte
ALTER TABLE public.admin_logs
  ADD COLUMN IF NOT EXISTS actor_role text NOT NULL DEFAULT 'ADMIN',
  ADD COLUMN IF NOT EXISTS result text NOT NULL DEFAULT 'SUCCESS',
  ADD COLUMN IF NOT EXISTS context_info jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.moderation_actions
  ADD COLUMN IF NOT EXISTS metadata jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.reports
  ADD COLUMN IF NOT EXISTS priority text NOT NULL DEFAULT 'MEDIUM';

ALTER TABLE public.support_tickets
  ADD COLUMN IF NOT EXISTS priority text NOT NULL DEFAULT 'MEDIUM';

CREATE TABLE IF NOT EXISTS public.support_ticket_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES public.support_tickets(id) ON DELETE CASCADE,
  actor_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  event_type text NOT NULL,
  from_value text,
  to_value text,
  is_internal boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS support_ticket_events_ticket_idx
  ON public.support_ticket_events (ticket_id, created_at ASC);

-- Endurecer RLS de admin_logs para que nadie pueda borrar o editar logs desde el cliente
DROP POLICY IF EXISTS "admin_logs_admin_only" ON public.admin_logs;
DROP POLICY IF EXISTS "admin_logs_admin_select" ON public.admin_logs;
DROP POLICY IF EXISTS "admin_logs_admin_insert" ON public.admin_logs;

CREATE POLICY "admin_logs_admin_select" ON public.admin_logs
FOR SELECT TO authenticated
USING (public.is_admin());

CREATE POLICY "admin_logs_admin_insert" ON public.admin_logs
FOR INSERT TO authenticated
WITH CHECK (public.is_admin() AND actor_id = public.my_profile_id());

-- RLS de support_ticket_events
ALTER TABLE public.support_ticket_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "support_ticket_events_select" ON public.support_ticket_events;
CREATE POLICY "support_ticket_events_select" ON public.support_ticket_events
FOR SELECT TO authenticated
USING (
  public.is_staff()
  OR (
    is_internal = false
    AND EXISTS (
      SELECT 1 FROM public.support_tickets st
      WHERE st.id = ticket_id AND st.user_id = public.my_profile_id()
    )
  )
);

-- 5. Sistema propio de Analíticas (Zero-PII, agregado y validado en servidor)
CREATE TABLE IF NOT EXISTS public.analytics_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_name text NOT NULL,
  module text NOT NULL DEFAULT 'app',
  actor_hash text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  occurred_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS analytics_events_occurred_idx
  ON public.analytics_events (occurred_at DESC);
CREATE INDEX IF NOT EXISTS analytics_events_name_occurred_idx
  ON public.analytics_events (event_name, occurred_at DESC);
CREATE INDEX IF NOT EXISTS analytics_events_module_occurred_idx
  ON public.analytics_events (module, occurred_at DESC);

CREATE TABLE IF NOT EXISTS public.analytics_daily_rollups (
  day_key text PRIMARY KEY,
  dau integer NOT NULL DEFAULT 0,
  new_users integer NOT NULL DEFAULT 0,
  tasks_created integer NOT NULL DEFAULT 0,
  tasks_completed integer NOT NULL DEFAULT 0,
  study_sessions integer NOT NULL DEFAULT 0,
  study_minutes integer NOT NULL DEFAULT 0,
  posts_created integer NOT NULL DEFAULT 0,
  comments_created integer NOT NULL DEFAULT 0,
  invites_used integer NOT NULL DEFAULT 0,
  push_sent integer NOT NULL DEFAULT 0,
  emails_sent integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.analytics_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.analytics_daily_rollups ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "analytics_events_admin_select" ON public.analytics_events;
CREATE POLICY "analytics_events_admin_select" ON public.analytics_events
FOR SELECT TO authenticated
USING (public.is_admin());

DROP POLICY IF EXISTS "analytics_rollups_admin_select" ON public.analytics_daily_rollups;
CREATE POLICY "analytics_rollups_admin_select" ON public.analytics_daily_rollups
FOR SELECT TO authenticated
USING (public.is_admin());

-- 6. Centro de Preferencias de Notificaciones, Web Push real y Correo Electrónico
CREATE TABLE IF NOT EXISTS public.notification_preferences (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  push_enabled boolean NOT NULL DEFAULT false,
  email_enabled boolean NOT NULL DEFAULT true,
  academic_reminders boolean NOT NULL DEFAULT true,
  social_activity boolean NOT NULL DEFAULT true,
  invitations boolean NOT NULL DEFAULT true,
  events boolean NOT NULL DEFAULT true,
  challenges boolean NOT NULL DEFAULT true,
  security_alerts boolean NOT NULL DEFAULT true,
  unsubscribed_optional_emails boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.notification_preferences ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "notification_preferences_own_all" ON public.notification_preferences;
CREATE POLICY "notification_preferences_own_all" ON public.notification_preferences
FOR ALL TO authenticated
USING (user_id = public.my_profile_id() OR public.is_admin())
WITH CHECK (user_id = public.my_profile_id() OR public.is_admin());

ALTER TABLE public.push_subscriptions
  ADD COLUMN IF NOT EXISTS device_label text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS last_success_at timestamptz,
  ADD COLUMN IF NOT EXISTS last_error_at timestamptz,
  ADD COLUMN IF NOT EXISTS failure_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_error_message text NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS public.notification_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  channel text NOT NULL CHECK (channel IN ('PUSH', 'EMAIL', 'IN_APP')),
  category text NOT NULL DEFAULT 'SYSTEM',
  status text NOT NULL CHECK (status IN ('SENT', 'DELIVERED', 'FAILED', 'SKIPPED')),
  provider_message_id text,
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS notification_deliveries_created_idx
  ON public.notification_deliveries (created_at DESC);
CREATE INDEX IF NOT EXISTS notification_deliveries_channel_status_idx
  ON public.notification_deliveries (channel, status, created_at DESC);

ALTER TABLE public.notification_deliveries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "notification_deliveries_own_or_admin" ON public.notification_deliveries;
CREATE POLICY "notification_deliveries_own_or_admin" ON public.notification_deliveries
FOR SELECT TO authenticated
USING (user_id = public.my_profile_id() OR public.is_admin());

CREATE TABLE IF NOT EXISTS public.email_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  recipient_email_masked text NOT NULL,
  template_key text NOT NULL,
  subject text NOT NULL,
  category text NOT NULL DEFAULT 'SYSTEM',
  provider text NOT NULL DEFAULT 'none',
  provider_message_id text,
  status text NOT NULL CHECK (status IN ('QUEUED', 'SENT', 'DELIVERED', 'FAILED', 'SKIPPED_UNCONFIGURED')),
  attempt_count integer NOT NULL DEFAULT 1,
  error_message text,
  payload_meta jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS email_logs_created_idx ON public.email_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS email_logs_status_idx ON public.email_logs (status, created_at DESC);

ALTER TABLE public.email_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "email_logs_admin_select" ON public.email_logs;
CREATE POLICY "email_logs_admin_select" ON public.email_logs
FOR SELECT TO authenticated
USING (public.is_admin());

-- 7. Monitorización de errores e incidencias del sistema
CREATE TABLE IF NOT EXISTS public.system_incidents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source text NOT NULL DEFAULT 'API',
  severity text NOT NULL DEFAULT 'ERROR' CHECK (severity IN ('INFO', 'WARNING', 'ERROR', 'CRITICAL')),
  title text NOT NULL,
  details text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'ACKNOWLEDGED', 'RESOLVED')),
  resolved_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);

CREATE INDEX IF NOT EXISTS system_incidents_status_idx
  ON public.system_incidents (status, created_at DESC);

ALTER TABLE public.system_incidents ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "system_incidents_admin_manage" ON public.system_incidents;
CREATE POLICY "system_incidents_admin_manage" ON public.system_incidents
FOR ALL TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

-- Triggers updated_at para nuevas tablas con updated_at
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'notification_preferences',
    'email_logs',
    'analytics_daily_rollups'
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

-- Nota de seguridad: NO se promueve automáticamente ningún SUPERADMIN.
-- Para asignar el primer SUPERADMIN manualmente desde Supabase SQL Editor:
--   UPDATE public.profiles SET role = 'SUPERADMIN' WHERE email = 'tu-correo@ejemplo.com';
