-- ============================================================
-- MIGRATION 0036: MYSTUDENT FAMILY
-- Sistema completo de cuentas familiares, vinculación segura,
-- permisos granulares, publicaciones programadas de notas y
-- auditoría de accesos con protección de menores (RGPD/LOPDGDD)
-- ============================================================

-- 1. Ampliar roles válidos en public.profiles (STUDENT | PARENT | LEGAL_GUARDIAN | MODERATOR | ADMIN | SUPERADMIN)
ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_role_valid_chk;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_role_valid_chk
  CHECK (role IN ('STUDENT', 'PARENT', 'LEGAL_GUARDIAN', 'MODERATOR', 'ADMIN', 'SUPERADMIN'));

-- Actualizar guard_profile_sensitive_columns para permitir elegir rol inicial no privilegiado
-- (STUDENT / PARENT / LEGAL_GUARDIAN) exclusivamente desde servidor (service_role/postgres),
-- manteniendo el bloqueo absoluto de escalación desde clientes authenticated/anon.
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
         OR (OLD.role = 'SUPERADMIN' AND NEW.role IS DISTINCT FROM OLD.role) THEN
        RAISE EXCEPTION 'Solo SUPERADMIN puede asignar o alterar roles de administración.';
      END IF;
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.role NOT IN ('STUDENT', 'PARENT', 'LEGAL_GUARDIAN') THEN
      NEW.role := 'STUDENT';
    END IF;
    NEW.status := 'ACTIVE';
    NEW.xp := 0;
    NEW.level := 1;
    NEW.rank_title := 'Aprendiz';
    NEW.streak_days := 0;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.role IS DISTINCT FROM OLD.role
       OR NEW.status IS DISTINCT FROM OLD.status
       OR NEW.xp IS DISTINCT FROM OLD.xp
       OR NEW.level IS DISTINCT FROM OLD.level
       OR NEW.rank_title IS DISTINCT FROM OLD.rank_title THEN
      RAISE EXCEPTION 'No tienes permisos para modificar campos protegidos del perfil.';
    END IF;
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

-- 2. Invitaciones seguras estudiante -> familiar (código o enlace de un solo uso, hasheadas)
CREATE TABLE IF NOT EXISTS public.family_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  invite_kind text NOT NULL DEFAULT 'CODE' CHECK (invite_kind IN ('LINK', 'CODE')),
  token_hash text NOT NULL UNIQUE,
  invitation_code_hash text UNIQUE,
  code_encrypted text NOT NULL DEFAULT '',
  code_hint text NOT NULL DEFAULT '',
  relationship_hint text NOT NULL DEFAULT '',
  max_attempts integer NOT NULL DEFAULT 5 CHECK (max_attempts > 0 AND max_attempts <= 20),
  attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  locked_until timestamptz,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  used_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS family_invitations_student_idx
  ON public.family_invitations (student_id, created_at DESC);

CREATE INDEX IF NOT EXISTS family_invitations_expires_idx
  ON public.family_invitations (expires_at);

-- 3. Vínculos estudiante <-> familiar/tutor
CREATE TABLE IF NOT EXISTS public.family_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  family_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  relationship_type text NOT NULL DEFAULT 'PARENT'
    CHECK (relationship_type IN ('MOTHER', 'FATHER', 'LEGAL_GUARDIAN', 'TUTOR', 'OTHER')),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'rejected', 'revoked', 'expired')),
  requested_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  invitation_id uuid REFERENCES public.family_invitations(id) ON DELETE SET NULL,
  minor_consent_acknowledged boolean NOT NULL DEFAULT false,
  consent_legal_basis text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  accepted_at timestamptz,
  rejected_at timestamptz,
  revoked_at timestamptz,
  expires_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT family_links_distinct_users_chk CHECK (student_id <> family_user_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS family_links_active_pair_uidx
  ON public.family_links (student_id, family_user_id)
  WHERE status IN ('pending', 'accepted');

CREATE INDEX IF NOT EXISTS family_links_student_status_idx
  ON public.family_links (student_id, status);

CREATE INDEX IF NOT EXISTS family_links_family_status_idx
  ON public.family_links (family_user_id, status);

-- 4. Permisos granulares independientes por vínculo
CREATE TABLE IF NOT EXISTS public.family_permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  family_link_id uuid NOT NULL REFERENCES public.family_links(id) ON DELETE CASCADE,
  permission_key text NOT NULL
    CHECK (permission_key IN ('grades', 'exams', 'subjects', 'topics', 'progress', 'tasks', 'calendar')),
  enabled boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (family_link_id, permission_key)
);

CREATE INDEX IF NOT EXISTS family_permissions_link_idx
  ON public.family_permissions (family_link_id, permission_key);

-- 5. Grupos de publicación de notas (individual o lote por trimestre/asignatura/selección)
CREATE TABLE IF NOT EXISTS public.family_publication_groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  scope_filter_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  publication_type text NOT NULL DEFAULT 'MANUAL'
    CHECK (publication_type IN ('IMMEDIATE', 'SCHEDULED', 'MANUAL')),
  scheduled_at timestamptz,
  timezone text NOT NULL DEFAULT 'Europe/Madrid',
  published_at timestamptz,
  status text NOT NULL DEFAULT 'PRIVATE'
    CHECK (status IN ('PRIVATE', 'SCHEDULED', 'PUBLISHED', 'CANCELLED')),
  notified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS family_pub_groups_student_status_idx
  ON public.family_publication_groups (student_id, status, scheduled_at);

-- 6. Estado de publicación individual por calificación (reutiliza public.grades)
CREATE TABLE IF NOT EXISTS public.grade_publications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  grade_id uuid NOT NULL UNIQUE REFERENCES public.grades(id) ON DELETE CASCADE,
  group_id uuid REFERENCES public.family_publication_groups(id) ON DELETE SET NULL,
  publication_type text NOT NULL DEFAULT 'MANUAL'
    CHECK (publication_type IN ('IMMEDIATE', 'SCHEDULED', 'MANUAL')),
  scheduled_at timestamptz,
  timezone text NOT NULL DEFAULT 'Europe/Madrid',
  published_at timestamptz,
  status text NOT NULL DEFAULT 'PRIVATE'
    CHECK (status IN ('PRIVATE', 'SCHEDULED', 'PUBLISHED', 'CANCELLED')),
  notified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS grade_publications_student_status_idx
  ON public.grade_publications (student_id, status, scheduled_at);

CREATE INDEX IF NOT EXISTS grade_publications_due_idx
  ON public.grade_publications (status, scheduled_at)
  WHERE status = 'SCHEDULED';

CREATE TABLE IF NOT EXISTS public.family_publication_group_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES public.family_publication_groups(id) ON DELETE CASCADE,
  grade_id uuid NOT NULL REFERENCES public.grades(id) ON DELETE CASCADE,
  UNIQUE (group_id, grade_id)
);

CREATE INDEX IF NOT EXISTS family_pub_group_items_grade_idx
  ON public.family_publication_group_items (grade_id);

-- 7. Registro de auditoría append-only de accesos familiares
CREATE TABLE IF NOT EXISTS public.family_access_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  family_link_id uuid NOT NULL REFERENCES public.family_links(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  family_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  action text NOT NULL,
  resource_type text NOT NULL DEFAULT 'PORTAL',
  resource_id text,
  metadata_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS family_access_logs_student_created_idx
  ON public.family_access_logs (student_id, created_at DESC);

CREATE INDEX IF NOT EXISTS family_access_logs_link_created_idx
  ON public.family_access_logs (family_link_id, created_at DESC);

-- 8. Preferencias de notificación de MyStudent Family
CREATE TABLE IF NOT EXISTS public.family_notification_preferences (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  link_requests boolean NOT NULL DEFAULT true,
  link_updates boolean NOT NULL DEFAULT true,
  grade_published boolean NOT NULL DEFAULT true,
  term_summary_published boolean NOT NULL DEFAULT true,
  scheduled_upcoming boolean NOT NULL DEFAULT true,
  access_alerts boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 9. Funciones auxiliares SECURITY DEFINER (search_path fijo)
CREATE OR REPLACE FUNCTION public.is_accepted_family_of(p_student_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.family_links fl
    WHERE fl.student_id = p_student_id
      AND fl.family_user_id = public.my_profile_id()
      AND fl.status = 'accepted'
  );
$$;

CREATE OR REPLACE FUNCTION public.family_has_permission(p_student_id uuid, p_perm text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.family_links fl
    JOIN public.family_permissions fp ON fp.family_link_id = fl.id
    WHERE fl.student_id = p_student_id
      AND fl.family_user_id = public.my_profile_id()
      AND fl.status = 'accepted'
      AND fp.permission_key = p_perm
      AND fp.enabled = true
  );
$$;

-- 10. Habilitar RLS en todas las tablas de MyStudent Family
ALTER TABLE public.family_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.family_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.family_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.family_publication_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grade_publications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.family_publication_group_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.family_access_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.family_notification_preferences ENABLE ROW LEVEL SECURITY;

-- Invitaciones: solo el estudiante creador (y admin) puede ver sus invitaciones;
-- las escrituras/canjes se realizan únicamente desde servidor para validar hashes y rate limits.
DROP POLICY IF EXISTS "family_invitations_student_select" ON public.family_invitations;
CREATE POLICY "family_invitations_student_select" ON public.family_invitations
FOR SELECT TO authenticated
USING (student_id = public.my_profile_id() OR public.is_admin());

-- Vínculos: estudiante y familiar implicado pueden leer sus vínculos; cambios pasan por API server.
DROP POLICY IF EXISTS "family_links_parties_select" ON public.family_links;
CREATE POLICY "family_links_parties_select" ON public.family_links
FOR SELECT TO authenticated
USING (
  student_id = public.my_profile_id()
  OR family_user_id = public.my_profile_id()
  OR public.is_admin()
);

-- Permisos: lectura por estudiante o familiar vinculado; modificación únicamente por estudiante (via API).
DROP POLICY IF EXISTS "family_permissions_parties_select" ON public.family_permissions;
CREATE POLICY "family_permissions_parties_select" ON public.family_permissions
FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.family_links fl
    WHERE fl.id = family_link_id
      AND (fl.student_id = public.my_profile_id() OR fl.family_user_id = public.my_profile_id())
  )
  OR public.is_admin()
);

-- Grupos de publicación: el estudiante gestiona los suyos; el familiar solo ve metadatos públicos
-- si están PUBLISHED con published_at <= now(), o solo título/fecha programada si SCHEDULED y tiene permisos.
DROP POLICY IF EXISTS "family_pub_groups_student_all" ON public.family_publication_groups;
CREATE POLICY "family_pub_groups_student_all" ON public.family_publication_groups
FOR ALL TO authenticated
USING (student_id = public.my_profile_id())
WITH CHECK (student_id = public.my_profile_id());

DROP POLICY IF EXISTS "family_pub_groups_family_select" ON public.family_publication_groups;
CREATE POLICY "family_pub_groups_family_select" ON public.family_publication_groups
FOR SELECT TO authenticated
USING (
  public.family_has_permission(student_id, 'grades')
  AND status = 'PUBLISHED'
  AND published_at IS NOT NULL
  AND published_at <= now()
);

-- Publicaciones individuales de calificaciones
DROP POLICY IF EXISTS "grade_publications_student_all" ON public.grade_publications;
CREATE POLICY "grade_publications_student_all" ON public.grade_publications
FOR ALL TO authenticated
USING (student_id = public.my_profile_id())
WITH CHECK (student_id = public.my_profile_id());

DROP POLICY IF EXISTS "grade_publications_family_select" ON public.grade_publications;
CREATE POLICY "grade_publications_family_select" ON public.grade_publications
FOR SELECT TO authenticated
USING (
  public.family_has_permission(student_id, 'grades')
  AND status = 'PUBLISHED'
  AND published_at IS NOT NULL
  AND published_at <= now()
);

-- Items de grupos de publicación
DROP POLICY IF EXISTS "family_pub_group_items_student_all" ON public.family_publication_group_items;
CREATE POLICY "family_pub_group_items_student_all" ON public.family_publication_group_items
FOR ALL TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.family_publication_groups g
    WHERE g.id = group_id AND g.student_id = public.my_profile_id()
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.family_publication_groups g
    WHERE g.id = group_id AND g.student_id = public.my_profile_id()
  )
);

-- Logs de acceso: append-only (solo lectura para estudiante afectado o admin; sin UPDATE/DELETE cliente)
DROP POLICY IF EXISTS "family_access_logs_student_select" ON public.family_access_logs;
CREATE POLICY "family_access_logs_student_select" ON public.family_access_logs
FOR SELECT TO authenticated
USING (student_id = public.my_profile_id() OR public.is_admin());

-- Preferencias de notificación familiar
DROP POLICY IF EXISTS "family_notif_prefs_own_all" ON public.family_notification_preferences;
CREATE POLICY "family_notif_prefs_own_all" ON public.family_notification_preferences
FOR ALL TO authenticated
USING (user_id = public.my_profile_id())
WITH CHECK (user_id = public.my_profile_id());

-- 11. Políticas RLS de lectura segura para familiares en tablas académicas existentes
--     Strict defense-in-depth: aunque alguien consulte Supabase directamente,
--     solo podrá leer datos si existe vínculo 'accepted' + permiso específico + publicación vigente en UTC.
DROP POLICY IF EXISTS "grades_family_published_select" ON public.grades;
CREATE POLICY "grades_family_published_select" ON public.grades
FOR SELECT TO authenticated
USING (
  public.family_has_permission(user_id, 'grades')
  AND EXISTS (
    SELECT 1 FROM public.grade_publications gp
    WHERE gp.grade_id = public.grades.id
      AND gp.status = 'PUBLISHED'
      AND gp.published_at IS NOT NULL
      AND gp.published_at <= now()
  )
);

DROP POLICY IF EXISTS "subjects_family_select" ON public.subjects;
CREATE POLICY "subjects_family_select" ON public.subjects
FOR SELECT TO authenticated
USING (
  public.family_has_permission(user_id, 'subjects')
  OR public.family_has_permission(user_id, 'topics')
  OR public.family_has_permission(user_id, 'grades')
  OR public.family_has_permission(user_id, 'progress')
);

DROP POLICY IF EXISTS "exams_family_select" ON public.exams;
CREATE POLICY "exams_family_select" ON public.exams
FOR SELECT TO authenticated
USING (
  public.family_has_permission(user_id, 'exams')
  OR public.family_has_permission(user_id, 'calendar')
);

DROP POLICY IF EXISTS "tasks_family_select" ON public.tasks;
CREATE POLICY "tasks_family_select" ON public.tasks
FOR SELECT TO authenticated
USING (
  public.family_has_permission(user_id, 'tasks')
);

DROP POLICY IF EXISTS "calendar_events_family_select" ON public.calendar_events;
CREATE POLICY "calendar_events_family_select" ON public.calendar_events
FOR SELECT TO authenticated
USING (
  public.family_has_permission(user_id, 'calendar')
);

DROP POLICY IF EXISTS "notes_family_topics_select" ON public.notes;
CREATE POLICY "notes_family_topics_select" ON public.notes
FOR SELECT TO authenticated
USING (
  public.family_has_permission(user_id, 'topics')
);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'grading_categories') THEN
    EXECUTE 'DROP POLICY IF EXISTS "grading_categories_family_select" ON public.grading_categories';
    EXECUTE 'CREATE POLICY "grading_categories_family_select" ON public.grading_categories FOR SELECT TO authenticated USING (public.family_has_permission(user_id, ''grades'') OR public.family_has_permission(user_id, ''progress''))';
  END IF;
END $$;
