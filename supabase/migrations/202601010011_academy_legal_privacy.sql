-- ============================================================
-- MIGRATION 0011: MYSTUDENT ACADEMY, LEGAL & COMPLIANCE,
--                 PRIVACY, GUARDIAN AUTHORIZATIONS, COOKIES,
--                 COEXISTENCE POLICIES, MINOR SAFETY & APPEALS
-- ============================================================

-- 1. Ampliar profiles con campos de privacidad, edad y protección de menores (sin romper usuarios actuales)
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS birth_date date,
  ADD COLUMN IF NOT EXISTS age_tier text NOT NULL DEFAULT 'UNDECLARED',
  ADD COLUMN IF NOT EXISTS school_name text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS privacy_settings jsonb NOT NULL DEFAULT '{"showBioPublicly":true,"showCoursePublicly":false,"showSchoolPublicly":false,"allowFriendRequestsFrom":"ANYONE","allowDirectMessagesFrom":"FRIENDS_ONLY","highPrivacyMode":false}'::jsonb,
  ADD COLUMN IF NOT EXISTS under14_access_locked boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS account_deletion_requested_at timestamptz,
  ADD COLUMN IF NOT EXISTS account_deletion_scheduled_for timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'profiles_age_tier_valid_chk'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_age_tier_valid_chk
      CHECK (age_tier IN ('UNDER_14', 'TEEN_14_17', 'ADULT', 'UNDECLARED'));
  END IF;
END $$;

-- 2. Ampliar permisos explícitos de moderadores para edición opcional en Academia (false por defecto)
ALTER TABLE public.recruitment_reviewer_permissions
  ADD COLUMN IF NOT EXISTS can_edit_academy boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.can_edit_academy()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    public.is_admin()
    OR (
      public.my_role() = 'MODERATOR'
      AND EXISTS (
        SELECT 1
        FROM public.recruitment_reviewer_permissions rrp
        WHERE rrp.user_id = public.my_profile_id()
          AND rrp.can_edit_academy = true
      )
    ),
    false
  );
$$;

-- ==================== PARTE 1: MYSTUDENT ACADEMY ====================

CREATE TABLE IF NOT EXISTS public.academy_modules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  module_number integer NOT NULL,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  category text NOT NULL DEFAULT 'GENERAL',
  target_audience text NOT NULL DEFAULT 'ALL' CHECK (target_audience IN ('ALL', 'MODERATOR', 'ADMIN')),
  estimated_minutes integer NOT NULL DEFAULT 20,
  is_published boolean NOT NULL DEFAULT true,
  linked_feature_keys jsonb NOT NULL DEFAULT '[]'::jsonb,
  sync_status text NOT NULL DEFAULT 'UP_TO_DATE' CHECK (sync_status IN ('UP_TO_DATE', 'NEEDS_REVIEW')),
  sync_note text NOT NULL DEFAULT '',
  display_order integer NOT NULL DEFAULT 0,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.academy_lessons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  module_id uuid NOT NULL REFERENCES public.academy_modules(id) ON DELETE CASCADE,
  slug text NOT NULL UNIQUE,
  title text NOT NULL,
  summary text NOT NULL DEFAULT '',
  content_markdown text NOT NULL DEFAULT '',
  examples jsonb NOT NULL DEFAULT '[]'::jsonb,
  diagram_spec jsonb NOT NULL DEFAULT '{}'::jsonb,
  glossary jsonb NOT NULL DEFAULT '[]'::jsonb,
  review_questions jsonb NOT NULL DEFAULT '[]'::jsonb,
  linked_feature_key text NOT NULL DEFAULT '',
  version_number integer NOT NULL DEFAULT 1,
  is_published boolean NOT NULL DEFAULT true,
  needs_review boolean NOT NULL DEFAULT false,
  review_note text NOT NULL DEFAULT '',
  estimated_minutes integer NOT NULL DEFAULT 8,
  display_order integer NOT NULL DEFAULT 0,
  last_reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  last_reviewed_at timestamptz,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS academy_lessons_module_order_idx
  ON public.academy_lessons (module_id, display_order);

CREATE TABLE IF NOT EXISTS public.academy_lesson_revisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lesson_id uuid NOT NULL REFERENCES public.academy_lessons(id) ON DELETE CASCADE,
  version_number integer NOT NULL,
  title text NOT NULL,
  summary text NOT NULL DEFAULT '',
  content_markdown text NOT NULL DEFAULT '',
  change_summary text NOT NULL DEFAULT '',
  published boolean NOT NULL DEFAULT true,
  edited_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS academy_lesson_revisions_lesson_idx
  ON public.academy_lesson_revisions (lesson_id, version_number DESC);

-- Banco de práctica independiente (NUNCA reutiliza recruitment_questions)
CREATE TABLE IF NOT EXISTS public.academy_practice_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text UNIQUE,
  module_id uuid NOT NULL REFERENCES public.academy_modules(id) ON DELETE CASCADE,
  question_type text NOT NULL CHECK (
    question_type IN ('SINGLE_CHOICE', 'MULTIPLE_CHOICE', 'TRUE_FALSE', 'CASE_STUDY')
  ),
  prompt text NOT NULL,
  scenario_context text NOT NULL DEFAULT '',
  options jsonb NOT NULL DEFAULT '[]'::jsonb,
  correct_option_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  explanation text NOT NULL DEFAULT '',
  display_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS academy_practice_questions_mod_idx
  ON public.academy_practice_questions (module_id, is_active, display_order);

-- Seguimiento estrictamente privado de aprendizaje por usuario
CREATE TABLE IF NOT EXISTS public.academy_progress (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  module_id uuid NOT NULL REFERENCES public.academy_modules(id) ON DELETE CASCADE,
  lesson_id uuid NOT NULL REFERENCES public.academy_lessons(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'STARTED' CHECK (status IN ('STARTED', 'COMPLETED')),
  time_spent_seconds integer NOT NULL DEFAULT 0,
  last_accessed_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, lesson_id)
);

CREATE INDEX IF NOT EXISTS academy_progress_user_mod_idx
  ON public.academy_progress (user_id, module_id, status);

CREATE TABLE IF NOT EXISTS public.academy_practice_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  module_id uuid NOT NULL REFERENCES public.academy_modules(id) ON DELETE CASCADE,
  score integer NOT NULL DEFAULT 0,
  max_score integer NOT NULL DEFAULT 0,
  percentage double precision NOT NULL DEFAULT 0,
  answers_summary jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS academy_practice_attempts_user_mod_idx
  ON public.academy_practice_attempts (user_id, module_id, created_at DESC);

-- ==================== PARTE 2: MYSTUDENT LEGAL & COMPLIANCE ====================

-- Campos de configuración legal pendientes de completar (NO inventar NIF, domicilio, responsables ni plazos)
CREATE TABLE IF NOT EXISTS public.legal_compliance_placeholders (
  id text PRIMARY KEY DEFAULT 'default',
  controller_identity text NOT NULL DEFAULT '',
  tax_id_nif text NOT NULL DEFAULT '',
  legal_address text NOT NULL DEFAULT '',
  fiscal_address text NOT NULL DEFAULT '',
  legal_contact_email text NOT NULL DEFAULT '',
  dpo_contact text NOT NULL DEFAULT '',
  legal_representatives text NOT NULL DEFAULT '',
  contracted_processors text NOT NULL DEFAULT '',
  data_locations_transfers text NOT NULL DEFAULT '',
  retention_schedules text NOT NULL DEFAULT '',
  legal_bases_matrix text NOT NULL DEFAULT '',
  minor_under14_procedure_validated boolean NOT NULL DEFAULT false,
  under14_registration_enabled boolean NOT NULL DEFAULT false,
  last_legal_review_note text NOT NULL DEFAULT '',
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.legal_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  title text NOT NULL,
  category text NOT NULL DEFAULT 'LEGAL',
  audience text NOT NULL DEFAULT 'ALL' CHECK (audience IN ('ALL', 'MINORS', 'STAFF')),
  summary text NOT NULL DEFAULT '',
  normative_refs jsonb NOT NULL DEFAULT '[]'::jsonb,
  translation_locales jsonb NOT NULL DEFAULT '{"es": true, "en": false}'::jsonb,
  display_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.legal_document_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id uuid NOT NULL REFERENCES public.legal_documents(id) ON DELETE CASCADE,
  version_label text NOT NULL,
  status text NOT NULL DEFAULT 'DRAFT' CHECK (
    status IN (
      'DRAFT',
      'PENDING_REVIEW',
      'APPROVED_FOR_PUBLICATION',
      'PUBLISHED',
      'SUPERSEDED',
      'ARCHIVED'
    )
  ),
  content_markdown text NOT NULL DEFAULT '',
  sections_index jsonb NOT NULL DEFAULT '[]'::jsonb,
  change_summary text NOT NULL DEFAULT '',
  pending_legal_fields jsonb NOT NULL DEFAULT '[]'::jsonb,
  is_complete_for_final boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  approved_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  approved_at timestamptz,
  published_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  published_at timestamptz,
  effective_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (document_id, version_label)
);

CREATE INDEX IF NOT EXISTS legal_doc_versions_doc_status_idx
  ON public.legal_document_versions (document_id, status, created_at DESC);

-- ==================== PARTE 3: PRIVACIDAD, CONSENTIMIENTOS Y AUTORIZACIONES ====================

CREATE TABLE IF NOT EXISTS public.user_acceptances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  document_id uuid NOT NULL REFERENCES public.legal_documents(id) ON DELETE CASCADE,
  version_id uuid NOT NULL REFERENCES public.legal_document_versions(id) ON DELETE RESTRICT,
  document_slug text NOT NULL,
  version_label text NOT NULL,
  acceptance_type text NOT NULL DEFAULT 'TERMS' CHECK (
    acceptance_type IN ('TERMS', 'PRIVACY', 'COOKIES', 'STAFF_NDA', 'STAFF_CODE', 'MINOR_POLICY', 'OTHER')
  ),
  accepted boolean NOT NULL DEFAULT true,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  accepted_at timestamptz NOT NULL DEFAULT now(),
  withdrawn_at timestamptz
);

CREATE INDEX IF NOT EXISTS user_acceptances_user_doc_idx
  ON public.user_acceptances (user_id, document_slug, accepted_at DESC);

-- Guardia SQL: prohibir modificar silenciosamente contenido/versión ya publicada o aceptada por usuarios
CREATE OR REPLACE FUNCTION public.guard_legal_version_immutability()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  has_acceptances boolean;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM public.user_acceptances WHERE version_id = OLD.id
  ) INTO has_acceptances;

  IF (OLD.status IN ('PUBLISHED', 'SUPERSEDED', 'ARCHIVED') OR has_acceptances) THEN
    IF NEW.content_markdown IS DISTINCT FROM OLD.content_markdown
       OR NEW.version_label IS DISTINCT FROM OLD.version_label
       OR NEW.sections_index IS DISTINCT FROM OLD.sections_index THEN
      RAISE EXCEPTION 'No se puede modificar silenciosamente una versión legal publicada o ya aceptada; crea una nueva versión.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_legal_version_immutability ON public.legal_document_versions;
CREATE TRIGGER trg_guard_legal_version_immutability
BEFORE UPDATE ON public.legal_document_versions
FOR EACH ROW
EXECUTE FUNCTION public.guard_legal_version_immutability();

-- Autorizaciones parentales para menores de 14 años (cuando se habilite el procedimiento validado)
CREATE TABLE IF NOT EXISTS public.guardian_authorizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  minor_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  guardian_full_name text NOT NULL,
  guardian_email text NOT NULL,
  relationship text NOT NULL DEFAULT 'MADRE_PADRE_TUTOR',
  verification_method text NOT NULL DEFAULT 'EMAIL_CODE_AND_ADMIN_REVIEW',
  verification_code text NOT NULL DEFAULT '',
  verification_status text NOT NULL DEFAULT 'PENDING' CHECK (
    verification_status IN ('PENDING', 'VERIFIED', 'REJECTED', 'WITHDRAWN')
  ),
  consent_scope jsonb NOT NULL DEFAULT '{"account":true,"academic":true,"community":false}'::jsonb,
  policy_version_id uuid REFERENCES public.legal_document_versions(id) ON DELETE SET NULL,
  guardian_confirmed_at timestamptz,
  verified_by_admin_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  verified_at timestamptz,
  withdrawn_at timestamptz,
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS guardian_authorizations_minor_idx
  ON public.guardian_authorizations (minor_user_id, verification_status, created_at DESC);

-- Guardia SQL: impedir que un navegador o el propio menor apruebe su autorización parental
CREATE OR REPLACE FUNCTION public.guard_guardian_authorization_verification()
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
    NEW.verification_status := 'PENDING';
    NEW.verified_by_admin_id := NULL;
    NEW.verified_at := NULL;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.verification_status IS DISTINCT FROM OLD.verification_status AND NEW.verification_status = 'VERIFIED' THEN
      RAISE EXCEPTION 'La verificación de autorización parental requiere validación administrativa en servidor.';
    END IF;
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_guardian_auth ON public.guardian_authorizations;
CREATE TRIGGER trg_guard_guardian_auth
BEFORE INSERT OR UPDATE ON public.guardian_authorizations
FOR EACH ROW
EXECUTE FUNCTION public.guard_guardian_authorization_verification();

-- Solicitudes de derechos de privacidad (ARCO+ y portabilidad/exportación vía soporte)
CREATE TABLE IF NOT EXISTS public.privacy_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  request_type text NOT NULL CHECK (
    request_type IN (
      'ACCESS',
      'RECTIFICATION',
      'ERASURE',
      'RESTRICTION',
      'OBJECTION',
      'PORTABILITY',
      'CONSENT_WITHDRAWAL',
      'COMPLAINT'
    )
  ),
  status text NOT NULL DEFAULT 'SUBMITTED' CHECK (
    status IN ('SUBMITTED', 'IDENTITY_CHECK', 'IN_PROGRESS', 'COMPLETED', 'REJECTED')
  ),
  description text NOT NULL DEFAULT '',
  identity_verified boolean NOT NULL DEFAULT false,
  identity_verification_note text NOT NULL DEFAULT '',
  support_ticket_id uuid REFERENCES public.support_tickets(id) ON DELETE SET NULL,
  resolution_note text NOT NULL DEFAULT '',
  handled_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS privacy_requests_user_idx
  ON public.privacy_requests (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS privacy_requests_status_idx
  ON public.privacy_requests (status, created_at DESC);

-- Proceso estructurado de eliminación / desactivación de cuentas
CREATE TABLE IF NOT EXISTS public.account_deletion_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'REQUESTED' CHECK (
    status IN ('REQUESTED', 'GRACE_PERIOD', 'COMPLETED', 'CANCELLED')
  ),
  reason text NOT NULL DEFAULT '',
  confirmation_phrase text NOT NULL DEFAULT '',
  requested_at timestamptz NOT NULL DEFAULT now(),
  scheduled_purge_at timestamptz,
  completed_at timestamptz,
  legal_retention_note text NOT NULL DEFAULT 'Los registros estrictamente necesarios por obligación legal, seguridad o auditoría se conservan bloqueados de forma limitada conforme a la política de conservación aplicable.',
  processed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS account_deletion_requests_user_idx
  ON public.account_deletion_requests (user_id, status);

-- Consentimientos de cookies y seguimiento opcional
CREATE TABLE IF NOT EXISTS public.cookie_consents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  client_consent_id text NOT NULL,
  necessary boolean NOT NULL DEFAULT true,
  analytics boolean NOT NULL DEFAULT false,
  preferences boolean NOT NULL DEFAULT false,
  policy_version text NOT NULL DEFAULT '0.1-borrador',
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (client_consent_id)
);

CREATE INDEX IF NOT EXISTS cookie_consents_user_idx
  ON public.cookie_consents (user_id, updated_at DESC);

-- ==================== PARTE 4 & 5: NORMAS, SANCIONES GRADUADAS Y RECLAMACIONES ====================

CREATE TABLE IF NOT EXISTS public.moderation_policies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  title text NOT NULL,
  topic text NOT NULL DEFAULT 'CONVIVENCIA',
  rule_summary text NOT NULL DEFAULT '',
  detailed_rules text NOT NULL DEFAULT '',
  sanction_scale jsonb NOT NULL DEFAULT '[]'::jsonb,
  minor_protection_note text NOT NULL DEFAULT '',
  display_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.moderation_appeals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  moderation_action_id uuid REFERENCES public.moderation_actions(id) ON DELETE SET NULL,
  report_id uuid REFERENCES public.reports(id) ON DELETE SET NULL,
  reason text NOT NULL,
  evidence_note text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'PENDING' CHECK (
    status IN ('PENDING', 'UNDER_REVIEW', 'UPHELD', 'OVERTURNED')
  ),
  reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  resolution_note text NOT NULL DEFAULT '',
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS moderation_appeals_user_idx
  ON public.moderation_appeals (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS moderation_appeals_status_idx
  ON public.moderation_appeals (status, created_at DESC);

-- ==================== TRIGGERS updated_at ====================

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'academy_modules',
    'academy_lessons',
    'academy_practice_questions',
    'academy_progress',
    'legal_compliance_placeholders',
    'legal_documents',
    'legal_document_versions',
    'guardian_authorizations',
    'privacy_requests',
    'account_deletion_requests',
    'moderation_policies',
    'moderation_appeals'
  ] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I;', t, t);
    EXECUTE format(
      'CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();',
      t, t
    );
  END LOOP;
END $$;

-- ==================== RLS EN TODAS LAS TABLAS NUEVAS ====================

ALTER TABLE public.academy_modules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academy_lessons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academy_lesson_revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academy_practice_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academy_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academy_practice_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.legal_compliance_placeholders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.legal_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.legal_document_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_acceptances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.guardian_authorizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.privacy_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.account_deletion_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cookie_consents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.moderation_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.moderation_appeals ENABLE ROW LEVEL SECURITY;

-- Academia: módulos y lecciones visibles si publicados o si usuario puede editar; escritura solo ADMIN o MODERATOR con permiso explícito
DROP POLICY IF EXISTS "academy_modules_read" ON public.academy_modules;
CREATE POLICY "academy_modules_read" ON public.academy_modules
FOR SELECT TO authenticated
USING (is_published = true OR public.can_edit_academy());

DROP POLICY IF EXISTS "academy_modules_write" ON public.academy_modules;
CREATE POLICY "academy_modules_write" ON public.academy_modules
FOR ALL TO authenticated
USING (public.can_edit_academy())
WITH CHECK (public.can_edit_academy());

DROP POLICY IF EXISTS "academy_lessons_read" ON public.academy_lessons;
CREATE POLICY "academy_lessons_read" ON public.academy_lessons
FOR SELECT TO authenticated
USING (is_published = true OR public.can_edit_academy());

DROP POLICY IF EXISTS "academy_lessons_write" ON public.academy_lessons;
CREATE POLICY "academy_lessons_write" ON public.academy_lessons
FOR ALL TO authenticated
USING (public.can_edit_academy())
WITH CHECK (public.can_edit_academy());

DROP POLICY IF EXISTS "academy_revisions_read_write" ON public.academy_lesson_revisions;
CREATE POLICY "academy_revisions_read_write" ON public.academy_lesson_revisions
FOR ALL TO authenticated
USING (public.can_edit_academy())
WITH CHECK (public.can_edit_academy());

DROP POLICY IF EXISTS "academy_practice_read" ON public.academy_practice_questions;
CREATE POLICY "academy_practice_read" ON public.academy_practice_questions
FOR SELECT TO authenticated
USING (is_active = true OR public.can_edit_academy());

DROP POLICY IF EXISTS "academy_practice_write" ON public.academy_practice_questions;
CREATE POLICY "academy_practice_write" ON public.academy_practice_questions
FOR ALL TO authenticated
USING (public.can_edit_academy())
WITH CHECK (public.can_edit_academy());

-- Progreso de academia: estrictamente privado por usuario (otros estudiantes NUNCA lo ven)
DROP POLICY IF EXISTS "academy_progress_own" ON public.academy_progress;
CREATE POLICY "academy_progress_own" ON public.academy_progress
FOR ALL TO authenticated
USING (user_id = public.my_profile_id() OR public.is_admin())
WITH CHECK (user_id = public.my_profile_id());

DROP POLICY IF EXISTS "academy_practice_attempts_own_or_admin" ON public.academy_practice_attempts;
CREATE POLICY "academy_practice_attempts_own_or_admin" ON public.academy_practice_attempts
FOR SELECT TO authenticated
USING (user_id = public.my_profile_id() OR public.is_admin());

DROP POLICY IF EXISTS "academy_practice_attempts_insert_own" ON public.academy_practice_attempts;
CREATE POLICY "academy_practice_attempts_insert_own" ON public.academy_practice_attempts
FOR INSERT TO authenticated
WITH CHECK (user_id = public.my_profile_id());

-- Legal y cumplimiento: documentos visibles para usuarios/público vía API; edición solo ADMIN/SUPERADMIN
DROP POLICY IF EXISTS "legal_placeholders_read" ON public.legal_compliance_placeholders;
CREATE POLICY "legal_placeholders_read" ON public.legal_compliance_placeholders
FOR SELECT TO authenticated
USING (true);

DROP POLICY IF EXISTS "legal_placeholders_admin_write" ON public.legal_compliance_placeholders;
CREATE POLICY "legal_placeholders_admin_write" ON public.legal_compliance_placeholders
FOR ALL TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "legal_documents_read" ON public.legal_documents;
CREATE POLICY "legal_documents_read" ON public.legal_documents
FOR SELECT TO authenticated
USING (true);

DROP POLICY IF EXISTS "legal_documents_admin_write" ON public.legal_documents;
CREATE POLICY "legal_documents_admin_write" ON public.legal_documents
FOR ALL TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "legal_versions_read" ON public.legal_document_versions;
CREATE POLICY "legal_versions_read" ON public.legal_document_versions
FOR SELECT TO authenticated
USING (true);

DROP POLICY IF EXISTS "legal_versions_admin_write" ON public.legal_document_versions;
CREATE POLICY "legal_versions_admin_write" ON public.legal_document_versions
FOR ALL TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

-- Aceptaciones, autorizaciones parentales, derechos y eliminación: propio usuario o ADMIN/SUPERADMIN
DROP POLICY IF EXISTS "user_acceptances_own_or_admin" ON public.user_acceptances;
CREATE POLICY "user_acceptances_own_or_admin" ON public.user_acceptances
FOR SELECT TO authenticated
USING (user_id = public.my_profile_id() OR public.is_admin());

DROP POLICY IF EXISTS "user_acceptances_insert_own" ON public.user_acceptances;
CREATE POLICY "user_acceptances_insert_own" ON public.user_acceptances
FOR INSERT TO authenticated
WITH CHECK (user_id = public.my_profile_id());

DROP POLICY IF EXISTS "guardian_authorizations_own_or_admin" ON public.guardian_authorizations;
CREATE POLICY "guardian_authorizations_own_or_admin" ON public.guardian_authorizations
FOR SELECT TO authenticated
USING (minor_user_id = public.my_profile_id() OR public.is_admin());

DROP POLICY IF EXISTS "guardian_authorizations_insert_own" ON public.guardian_authorizations;
CREATE POLICY "guardian_authorizations_insert_own" ON public.guardian_authorizations
FOR INSERT TO authenticated
WITH CHECK (minor_user_id = public.my_profile_id());

DROP POLICY IF EXISTS "guardian_authorizations_admin_update" ON public.guardian_authorizations;
CREATE POLICY "guardian_authorizations_admin_update" ON public.guardian_authorizations
FOR UPDATE TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "privacy_requests_own_or_admin" ON public.privacy_requests;
CREATE POLICY "privacy_requests_own_or_admin" ON public.privacy_requests
FOR SELECT TO authenticated
USING (user_id = public.my_profile_id() OR public.is_admin());

DROP POLICY IF EXISTS "privacy_requests_insert_own" ON public.privacy_requests;
CREATE POLICY "privacy_requests_insert_own" ON public.privacy_requests
FOR INSERT TO authenticated
WITH CHECK (user_id = public.my_profile_id());

DROP POLICY IF EXISTS "privacy_requests_admin_update" ON public.privacy_requests;
CREATE POLICY "privacy_requests_admin_update" ON public.privacy_requests
FOR UPDATE TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "account_deletion_own_or_admin" ON public.account_deletion_requests;
CREATE POLICY "account_deletion_own_or_admin" ON public.account_deletion_requests
FOR ALL TO authenticated
USING (user_id = public.my_profile_id() OR public.is_admin())
WITH CHECK (user_id = public.my_profile_id() OR public.is_admin());

DROP POLICY IF EXISTS "cookie_consents_own_or_admin" ON public.cookie_consents;
CREATE POLICY "cookie_consents_own_or_admin" ON public.cookie_consents
FOR ALL TO authenticated
USING (user_id = public.my_profile_id() OR public.is_admin())
WITH CHECK (user_id = public.my_profile_id() OR public.is_admin());

-- Normas de convivencia y reclamaciones
DROP POLICY IF EXISTS "moderation_policies_read" ON public.moderation_policies;
CREATE POLICY "moderation_policies_read" ON public.moderation_policies
FOR SELECT TO authenticated
USING (is_active = true OR public.is_admin());

DROP POLICY IF EXISTS "moderation_policies_admin_write" ON public.moderation_policies;
CREATE POLICY "moderation_policies_admin_write" ON public.moderation_policies
FOR ALL TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "moderation_appeals_own_or_staff" ON public.moderation_appeals;
CREATE POLICY "moderation_appeals_own_or_staff" ON public.moderation_appeals
FOR SELECT TO authenticated
USING (user_id = public.my_profile_id() OR public.is_staff());

DROP POLICY IF EXISTS "moderation_appeals_insert_own" ON public.moderation_appeals;
CREATE POLICY "moderation_appeals_insert_own" ON public.moderation_appeals
FOR INSERT TO authenticated
WITH CHECK (user_id = public.my_profile_id());

DROP POLICY IF EXISTS "moderation_appeals_staff_update" ON public.moderation_appeals;
CREATE POLICY "moderation_appeals_staff_update" ON public.moderation_appeals
FOR UPDATE TO authenticated
USING (public.is_staff())
WITH CHECK (public.is_staff());

-- Fila inicial de configuración legal pendiente (sin datos ficticios ni confirmación legal prematura)
INSERT INTO public.legal_compliance_placeholders (id)
VALUES ('default')
ON CONFLICT (id) DO NOTHING;
