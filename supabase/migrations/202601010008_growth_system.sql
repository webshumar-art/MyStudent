-- ============================================================
-- MIGRATION 0008: GROWTH SYSTEM, ONBOARDING, INVITACIONES,
--                 REFERIDOS, COMPARTICIÓN SEGURA Y MÉTRICAS
-- ============================================================

-- 1. Evolución de perfiles: progreso de onboarding y atribución de referido
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS onboarding_step integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS referred_by_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL;

UPDATE public.profiles
SET onboarding_step = 6
WHERE onboarding_completed = true AND onboarding_step < 6;

-- 2. Ampliar group_invitations con caducidad y límite de usos (igual que class_invitations)
ALTER TABLE public.group_invitations
  ADD COLUMN IF NOT EXISTS expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS max_uses integer,
  ADD COLUMN IF NOT EXISTS use_count integer NOT NULL DEFAULT 0;

-- 3. Actualizar protección de columnas sensibles en profiles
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
    NEW.referred_by_id := NULL;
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
       OR NEW.equipped_decoration_id IS DISTINCT FROM OLD.equipped_decoration_id
       OR NEW.referred_by_id IS DISTINCT FROM OLD.referred_by_id THEN
      RAISE EXCEPTION 'No tienes permisos para modificar campos protegidos del perfil.';
    END IF;
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

-- 4. Invitaciones unificadas (enlaces personales, códigos, amigos, clases y grupos)
CREATE TABLE IF NOT EXISTS public.invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  creator_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  invite_type text NOT NULL CHECK (invite_type IN ('REFERRAL', 'FRIEND', 'CLASS', 'GROUP')),
  target_id uuid,
  code text NOT NULL UNIQUE,
  token text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'REVOKED', 'EXPIRED', 'EXHAUSTED')),
  max_uses integer CHECK (max_uses IS NULL OR max_uses > 0),
  use_count integer NOT NULL DEFAULT 0 CHECK (use_count >= 0),
  expires_at timestamptz,
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS invitations_creator_idx ON public.invitations (creator_id, created_at DESC);
CREATE INDEX IF NOT EXISTS invitations_type_target_idx ON public.invitations (invite_type, target_id);

-- 5. Atribución de referidos (sin autorreferidos ni exposición de PII)
CREATE TABLE IF NOT EXISTS public.referrals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  referrer_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  referred_user_id uuid NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  invitation_id uuid REFERENCES public.invitations(id) ON DELETE SET NULL,
  source_type text NOT NULL DEFAULT 'REFERRAL' CHECK (source_type IN ('REFERRAL', 'FRIEND', 'CLASS', 'GROUP')),
  onboarding_completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT referrals_no_self_chk CHECK (referrer_id <> referred_user_id)
);

CREATE INDEX IF NOT EXISTS referrals_referrer_idx ON public.referrals (referrer_id, created_at DESC);

-- 6. Enlaces seguros para compartir contenido con permisos explícitos
CREATE TABLE IF NOT EXISTS public.shared_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  creator_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  resource_type text NOT NULL CHECK (resource_type IN ('NOTE', 'CLASS', 'GROUP', 'EVENT', 'INVITATION')),
  resource_id uuid NOT NULL,
  token text NOT NULL UNIQUE,
  access_mode text NOT NULL DEFAULT 'AUTHORIZED_ONLY' CHECK (access_mode IN ('AUTHORIZED_ONLY', 'INVITE_JOIN')),
  permission text NOT NULL DEFAULT 'READ_ONLY' CHECK (permission IN ('READ_ONLY', 'DOWNLOAD')),
  is_revoked boolean NOT NULL DEFAULT false,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS shared_links_creator_idx ON public.shared_links (creator_id, created_at DESC);
CREATE INDEX IF NOT EXISTS shared_links_resource_idx ON public.shared_links (resource_type, resource_id);

-- 7. Mensajes de contacto y soporte desde la Landing Page pública
CREATE TABLE IF NOT EXISTS public.public_contact_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  email text NOT NULL,
  topic text NOT NULL DEFAULT 'GENERAL',
  message text NOT NULL,
  status text NOT NULL DEFAULT 'NEW' CHECK (status IN ('NEW', 'IN_REVIEW', 'RESOLVED')),
  resolved_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS public_contact_messages_status_idx
  ON public.public_contact_messages (status, created_at DESC);

-- 8. Row Level Security estricta en nuevas tablas
ALTER TABLE public.invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referrals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shared_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.public_contact_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "invitations_creator_manage" ON public.invitations;
CREATE POLICY "invitations_creator_manage" ON public.invitations
FOR ALL TO authenticated
USING (creator_id = public.my_profile_id() OR public.is_admin())
WITH CHECK (creator_id = public.my_profile_id() OR public.is_admin());

DROP POLICY IF EXISTS "referrals_admin_only_read" ON public.referrals;
CREATE POLICY "referrals_admin_only_read" ON public.referrals
FOR SELECT TO authenticated
USING (public.is_admin());

DROP POLICY IF EXISTS "shared_links_creator_manage" ON public.shared_links;
CREATE POLICY "shared_links_creator_manage" ON public.shared_links
FOR ALL TO authenticated
USING (creator_id = public.my_profile_id() OR public.is_admin())
WITH CHECK (creator_id = public.my_profile_id() OR public.is_admin());

DROP POLICY IF EXISTS "public_contact_staff_manage" ON public.public_contact_messages;
CREATE POLICY "public_contact_staff_manage" ON public.public_contact_messages
FOR ALL TO authenticated
USING (public.is_staff())
WITH CHECK (public.is_staff());

DROP TRIGGER IF EXISTS trg_invitations_updated_at ON public.invitations;
CREATE TRIGGER trg_invitations_updated_at
BEFORE UPDATE ON public.invitations
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
