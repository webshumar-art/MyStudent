-- ============================================================================
-- MIGRACIÓN MANUAL INDEPENDIENTE 0015 (NO SE EJECUTA AUTOMÁTICAMENTE)
-- MYSTUDENT ACADEMY (ZONA DE ESTUDIO ESTUDIANTIL) + FORMACIÓN EN RECLUTAMIENTO
-- 100% segura, idempotente y no destructiva: no elimina tablas ni datos previos.
-- ============================================================================

-- ==================== 1. JERARQUÍA ACADÉMICA DE MYSTUDENT ACADEMY ====================

CREATE TABLE IF NOT EXISTS public.academy_subjects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  icon_name text NOT NULL DEFAULT 'BookOpen',
  accent_color text NOT NULL DEFAULT '#2563EB',
  display_order integer NOT NULL DEFAULT 0,
  is_published boolean NOT NULL DEFAULT true,
  is_archived boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.academy_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_id uuid NOT NULL REFERENCES public.academy_subjects(id) ON DELETE CASCADE,
  slug text NOT NULL UNIQUE,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  display_order integer NOT NULL DEFAULT 0,
  is_published boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS academy_categories_subject_order_idx
  ON public.academy_categories (subject_id, display_order);

-- Ampliación no destructiva de academy_modules (conserva todos los módulos existentes como STAFF_LEGACY)
ALTER TABLE public.academy_modules
  ADD COLUMN IF NOT EXISTS subject_id uuid REFERENCES public.academy_subjects(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS category_id uuid REFERENCES public.academy_categories(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS audience_scope text NOT NULL DEFAULT 'STAFF_LEGACY',
  ADD COLUMN IF NOT EXISTS difficulty text NOT NULL DEFAULT 'INTERMEDIATE',
  ADD COLUMN IF NOT EXISTS cover_image_url text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS diagram_type text NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS key_facts jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS solved_examples jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS resources jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS is_archived boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS popularity_count integer NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'academy_modules_audience_scope_chk'
  ) THEN
    ALTER TABLE public.academy_modules
      ADD CONSTRAINT academy_modules_audience_scope_chk
      CHECK (audience_scope IN ('STUDENT', 'STAFF_LEGACY'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'academy_modules_difficulty_chk'
  ) THEN
    ALTER TABLE public.academy_modules
      ADD CONSTRAINT academy_modules_difficulty_chk
      CHECK (difficulty IN ('BASIC', 'INTERMEDIATE', 'ADVANCED'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS academy_modules_student_scope_idx
  ON public.academy_modules (audience_scope, subject_id, category_id, is_published, is_archived, display_order);

-- Ampliación no destructiva de academy_practice_questions para modos Práctica / Test / Pregunta rápida
ALTER TABLE public.academy_practice_questions
  ADD COLUMN IF NOT EXISTS difficulty text NOT NULL DEFAULT 'INTERMEDIATE',
  ADD COLUMN IF NOT EXISTS question_mode text NOT NULL DEFAULT 'TEST',
  ADD COLUMN IF NOT EXISTS step_by_step_solution text NOT NULL DEFAULT '';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'academy_practice_difficulty_chk'
  ) THEN
    ALTER TABLE public.academy_practice_questions
      ADD CONSTRAINT academy_practice_difficulty_chk
      CHECK (difficulty IN ('BASIC', 'INTERMEDIATE', 'ADVANCED'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'academy_practice_mode_chk'
  ) THEN
    ALTER TABLE public.academy_practice_questions
      ADD CONSTRAINT academy_practice_mode_chk
      CHECK (question_mode IN ('TEST', 'QUICK', 'PRACTICE'));
  END IF;
END $$;

-- Flashcards por tema/módulo
CREATE TABLE IF NOT EXISTS public.academy_flashcards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  module_id uuid NOT NULL REFERENCES public.academy_modules(id) ON DELETE CASCADE,
  slug text UNIQUE,
  front_text text NOT NULL,
  back_text text NOT NULL,
  hint text NOT NULL DEFAULT '',
  category_tag text NOT NULL DEFAULT '',
  difficulty text NOT NULL DEFAULT 'BASIC' CHECK (difficulty IN ('BASIC', 'INTERMEDIATE', 'ADVANCED')),
  image_url text NOT NULL DEFAULT '',
  display_order integer NOT NULL DEFAULT 0,
  is_published boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS academy_flashcards_module_idx
  ON public.academy_flashcards (module_id, is_published, display_order);

-- Progreso privado de flashcards / modo memorizar por usuario
CREATE TABLE IF NOT EXISTS public.academy_user_flashcard_progress (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  flashcard_id uuid NOT NULL REFERENCES public.academy_flashcards(id) ON DELETE CASCADE,
  module_id uuid NOT NULL REFERENCES public.academy_modules(id) ON DELETE CASCADE,
  mastery_status text NOT NULL DEFAULT 'NEW' CHECK (mastery_status IN ('NEW', 'LEARNING', 'KNOWN')),
  correct_streak integer NOT NULL DEFAULT 0,
  wrong_count integer NOT NULL DEFAULT 0,
  last_reviewed_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, flashcard_id)
);

CREATE INDEX IF NOT EXISTS academy_user_flashcard_prog_user_mod_idx
  ON public.academy_user_flashcard_progress (user_id, module_id, mastery_status);

-- Favoritos privados de temas por estudiante
CREATE TABLE IF NOT EXISTS public.academy_user_favorites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  module_id uuid NOT NULL REFERENCES public.academy_modules(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, module_id)
);

CREATE INDEX IF NOT EXISTS academy_user_favorites_user_idx
  ON public.academy_user_favorites (user_id, created_at DESC);

-- Registro privado de errores para "Repaso de errores"
CREATE TABLE IF NOT EXISTS public.academy_user_wrong_answers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  module_id uuid NOT NULL REFERENCES public.academy_modules(id) ON DELETE CASCADE,
  question_id uuid NOT NULL REFERENCES public.academy_practice_questions(id) ON DELETE CASCADE,
  last_selected_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  wrong_count integer NOT NULL DEFAULT 1,
  resolved_at timestamptz,
  last_wrong_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, question_id)
);

CREATE INDEX IF NOT EXISTS academy_user_wrong_answers_user_idx
  ON public.academy_user_wrong_answers (user_id, resolved_at, last_wrong_at DESC);

-- ==================== 2. FORMACIÓN OFICIAL DE STAFF EN POSTULACIONES ====================

CREATE TABLE IF NOT EXISTS public.recruitment_training_modules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  module_number integer NOT NULL,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  target_role text NOT NULL CHECK (target_role IN ('MODERATOR', 'ADMIN')),
  category text NOT NULL DEFAULT 'FORMACIÓN',
  estimated_minutes integer NOT NULL DEFAULT 15,
  display_order integer NOT NULL DEFAULT 0,
  is_published boolean NOT NULL DEFAULT true,
  content_markdown text NOT NULL DEFAULT '',
  key_points jsonb NOT NULL DEFAULT '[]'::jsonb,
  practical_cases jsonb NOT NULL DEFAULT '[]'::jsonb,
  checkpoints jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS recruitment_training_modules_role_idx
  ON public.recruitment_training_modules (target_role, is_published, display_order);

CREATE TABLE IF NOT EXISTS public.recruitment_training_progress (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  module_id uuid NOT NULL REFERENCES public.recruitment_training_modules(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'STARTED' CHECK (status IN ('STARTED', 'COMPLETED')),
  time_spent_seconds integer NOT NULL DEFAULT 0,
  completed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, module_id)
);

CREATE INDEX IF NOT EXISTS recruitment_training_progress_user_idx
  ON public.recruitment_training_progress (user_id, status);

-- ==================== 3. TRIGGERS updated_at ====================

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'academy_subjects',
    'academy_categories',
    'academy_flashcards',
    'academy_user_flashcard_progress',
    'academy_user_wrong_answers',
    'recruitment_training_modules',
    'recruitment_training_progress'
  ] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I;', t, t);
    EXECUTE format(
      'CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();',
      t, t
    );
  END LOOP;
END $$;

-- ==================== 4. SEGURIDAD RLS EN SUPABASE ====================

ALTER TABLE public.academy_subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academy_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academy_flashcards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academy_user_flashcard_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academy_user_favorites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academy_user_wrong_answers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recruitment_training_modules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recruitment_training_progress ENABLE ROW LEVEL SECURITY;

-- Asignaturas, categorías y flashcards: lectura de contenido publicado o edición autorizada
DROP POLICY IF EXISTS "academy_subjects_read" ON public.academy_subjects;
CREATE POLICY "academy_subjects_read" ON public.academy_subjects
FOR SELECT TO authenticated
USING ((is_published = true AND is_archived = false) OR public.can_edit_academy());

DROP POLICY IF EXISTS "academy_subjects_write" ON public.academy_subjects;
CREATE POLICY "academy_subjects_write" ON public.academy_subjects
FOR ALL TO authenticated
USING (public.can_edit_academy())
WITH CHECK (public.can_edit_academy());

DROP POLICY IF EXISTS "academy_categories_read" ON public.academy_categories;
CREATE POLICY "academy_categories_read" ON public.academy_categories
FOR SELECT TO authenticated
USING (is_published = true OR public.can_edit_academy());

DROP POLICY IF EXISTS "academy_categories_write" ON public.academy_categories;
CREATE POLICY "academy_categories_write" ON public.academy_categories
FOR ALL TO authenticated
USING (public.can_edit_academy())
WITH CHECK (public.can_edit_academy());

DROP POLICY IF EXISTS "academy_flashcards_read" ON public.academy_flashcards;
CREATE POLICY "academy_flashcards_read" ON public.academy_flashcards
FOR SELECT TO authenticated
USING (is_published = true OR public.can_edit_academy());

DROP POLICY IF EXISTS "academy_flashcards_write" ON public.academy_flashcards;
CREATE POLICY "academy_flashcards_write" ON public.academy_flashcards
FOR ALL TO authenticated
USING (public.can_edit_academy())
WITH CHECK (public.can_edit_academy());

-- Progreso de flashcards, favoritos y errores: estrictamente privado por usuario
DROP POLICY IF EXISTS "academy_flashcard_progress_own" ON public.academy_user_flashcard_progress;
CREATE POLICY "academy_flashcard_progress_own" ON public.academy_user_flashcard_progress
FOR ALL TO authenticated
USING (user_id = public.my_profile_id() OR public.is_admin())
WITH CHECK (user_id = public.my_profile_id());

DROP POLICY IF EXISTS "academy_favorites_own" ON public.academy_user_favorites;
CREATE POLICY "academy_favorites_own" ON public.academy_user_favorites
FOR ALL TO authenticated
USING (user_id = public.my_profile_id() OR public.is_admin())
WITH CHECK (user_id = public.my_profile_id());

DROP POLICY IF EXISTS "academy_wrong_answers_own" ON public.academy_user_wrong_answers;
CREATE POLICY "academy_wrong_answers_own" ON public.academy_user_wrong_answers
FOR ALL TO authenticated
USING (user_id = public.my_profile_id() OR public.is_admin())
WITH CHECK (user_id = public.my_profile_id());

-- Formación oficial de reclutamiento: moderador visible para autenticados; admin restringido a rol/candidatura ADMIN o staff admin
DROP POLICY IF EXISTS "recruitment_training_modules_read" ON public.recruitment_training_modules;
CREATE POLICY "recruitment_training_modules_read" ON public.recruitment_training_modules
FOR SELECT TO authenticated
USING (
  public.is_admin()
  OR (
    is_published = true
    AND (
      target_role = 'MODERATOR'
      OR (
        target_role = 'ADMIN'
        AND EXISTS (
          SELECT 1
          FROM public.recruitment_applications ra
          WHERE ra.user_id = public.my_profile_id()
            AND ra.target_role = 'ADMIN'
            AND ra.status <> 'WITHDRAWN'
        )
      )
    )
  )
);

DROP POLICY IF EXISTS "recruitment_training_modules_admin_write" ON public.recruitment_training_modules;
CREATE POLICY "recruitment_training_modules_admin_write" ON public.recruitment_training_modules
FOR ALL TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "recruitment_training_progress_own_or_reviewer" ON public.recruitment_training_progress;
CREATE POLICY "recruitment_training_progress_own_or_reviewer" ON public.recruitment_training_progress
FOR SELECT TO authenticated
USING (
  user_id = public.my_profile_id()
  OR public.is_admin()
  OR (
    public.my_role() = 'MODERATOR'
    AND EXISTS (
      SELECT 1
      FROM public.recruitment_reviewer_permissions rrp
      WHERE rrp.user_id = public.my_profile_id()
        AND rrp.can_view_applications = true
    )
  )
);

DROP POLICY IF EXISTS "recruitment_training_progress_write_own" ON public.recruitment_training_progress;
CREATE POLICY "recruitment_training_progress_write_own" ON public.recruitment_training_progress
FOR INSERT TO authenticated
WITH CHECK (user_id = public.my_profile_id());

DROP POLICY IF EXISTS "recruitment_training_progress_update_own" ON public.recruitment_training_progress;
CREATE POLICY "recruitment_training_progress_update_own" ON public.recruitment_training_progress
FOR UPDATE TO authenticated
USING (user_id = public.my_profile_id())
WITH CHECK (user_id = public.my_profile_id());

-- ==================== 5. EXTENSIÓN DE ESTADOS DE AUTORIZACIÓN PARENTAL ====================

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'guardian_authorizations_verification_status_check'
  ) THEN
    ALTER TABLE public.guardian_authorizations
      DROP CONSTRAINT guardian_authorizations_verification_status_check;
  END IF;

  ALTER TABLE public.guardian_authorizations
    ADD CONSTRAINT guardian_authorizations_verification_status_check
    CHECK (verification_status IN ('PENDING', 'VERIFIED', 'REJECTED', 'WITHDRAWN', 'INFO_REQUIRED'));
END $$;
