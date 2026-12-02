-- ============================================================
-- MIGRATION 0010: MYSTUDENT STAFF RECRUITMENT
--                 Sistema privado de postulaciones, banco privado
--                 de preguntas, exámenes integrados, evaluación mixta,
--                 revisión administrativa y asignación segura de roles.
-- ============================================================

-- 1. Permisos específicos de revisión para moderadores autorizados
CREATE TABLE IF NOT EXISTS public.recruitment_reviewer_permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  can_view_applications boolean NOT NULL DEFAULT true,
  can_grade_attempts boolean NOT NULL DEFAULT false,
  granted_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Función auxiliar: solo ADMIN/SUPERADMIN o MODERATOR con permiso explícito
CREATE OR REPLACE FUNCTION public.can_view_recruitment()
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
          AND rrp.can_view_applications = true
      )
    ),
    false
  );
$$;

-- 2. Configuración global del sistema de selección
CREATE TABLE IF NOT EXISTS public.staff_recruitment_settings (
  id text PRIMARY KEY DEFAULT 'default',
  recruitment_enabled boolean NOT NULL DEFAULT true,
  moderator_applications_enabled boolean NOT NULL DEFAULT true,
  admin_applications_enabled boolean NOT NULL DEFAULT true,
  min_account_age_days_moderator integer NOT NULL DEFAULT 7,
  min_account_age_days_admin integer NOT NULL DEFAULT 30,
  min_level_moderator integer NOT NULL DEFAULT 2,
  min_level_admin integer NOT NULL DEFAULT 4,
  require_onboarding_completed boolean NOT NULL DEFAULT true,
  require_email_verified boolean NOT NULL DEFAULT false,
  cooldown_days_after_rejection integer NOT NULL DEFAULT 14,
  extra_requirements_note text NOT NULL DEFAULT '',
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 3. Categorías del temario
CREATE TABLE IF NOT EXISTS public.recruitment_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  role_scope text NOT NULL DEFAULT 'BOTH' CHECK (role_scope IN ('BOTH', 'MODERATOR', 'ADMIN')),
  display_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 4. Banco privado de preguntas (SOLO ADMIN/SUPERADMIN vía RLS)
CREATE TABLE IF NOT EXISTS public.recruitment_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text UNIQUE,
  category_id uuid NOT NULL REFERENCES public.recruitment_categories(id) ON DELETE RESTRICT,
  role_scope text NOT NULL DEFAULT 'BOTH' CHECK (role_scope IN ('BOTH', 'MODERATOR', 'ADMIN')),
  question_type text NOT NULL CHECK (
    question_type IN (
      'SINGLE_CHOICE',
      'MULTIPLE_CHOICE',
      'TRUE_FALSE',
      'OPEN_TEXT',
      'CASE_STUDY',
      'SIMULATED_SCENARIO'
    )
  ),
  difficulty text NOT NULL DEFAULT 'INTERMEDIATE' CHECK (difficulty IN ('BASIC', 'INTERMEDIATE', 'ADVANCED')),
  prompt text NOT NULL,
  scenario_context text NOT NULL DEFAULT '',
  options jsonb NOT NULL DEFAULT '[]'::jsonb,
  correct_option_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  evaluation_rubric text NOT NULL DEFAULT '',
  explanation text NOT NULL DEFAULT '',
  points integer NOT NULL DEFAULT 10 CHECK (points > 0 AND points <= 100),
  is_mandatory boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS recruitment_questions_cat_active_idx
  ON public.recruitment_questions (category_id, is_active, role_scope);

-- 5. Configuración de exámenes
CREATE TABLE IF NOT EXISTS public.recruitment_exams (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text UNIQUE,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  target_role text NOT NULL CHECK (target_role IN ('MODERATOR', 'ADMIN')),
  is_active boolean NOT NULL DEFAULT true,
  question_count integer NOT NULL DEFAULT 15 CHECK (question_count >= 1 AND question_count <= 100),
  duration_minutes integer NOT NULL DEFAULT 40 CHECK (duration_minutes >= 5 AND duration_minutes <= 240),
  passing_score_percent integer NOT NULL DEFAULT 75 CHECK (passing_score_percent >= 10 AND passing_score_percent <= 100),
  max_attempts integer NOT NULL DEFAULT 2 CHECK (max_attempts >= 1 AND max_attempts <= 10),
  difficulty_mix jsonb NOT NULL DEFAULT '{"BASIC":30,"INTERMEDIATE":45,"ADVANCED":25}'::jsonb,
  required_category_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  mandatory_question_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  randomize_questions boolean NOT NULL DEFAULT true,
  randomize_options boolean NOT NULL DEFAULT true,
  require_manual_review boolean NOT NULL DEFAULT true,
  instructions text NOT NULL DEFAULT '',
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 6. Candidaturas (solo datos del candidato + resolución pública; observaciones internas aparte)
CREATE TABLE IF NOT EXISTS public.recruitment_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  applicant_username text NOT NULL DEFAULT '',
  target_role text NOT NULL CHECK (target_role IN ('MODERATOR', 'ADMIN')),
  status text NOT NULL DEFAULT 'DRAFT' CHECK (
    status IN (
      'DRAFT',
      'SUBMITTED',
      'EXAM_PENDING',
      'EXAM_IN_PROGRESS',
      'UNDER_REVIEW',
      'INTERVIEW_REQUESTED',
      'APPROVED',
      'REJECTED',
      'WITHDRAWN'
    )
  ),
  motivation text NOT NULL DEFAULT '',
  prior_experience text NOT NULL DEFAULT '',
  availability text NOT NULL DEFAULT '',
  platform_knowledge text NOT NULL DEFAULT '',
  handled_situations text NOT NULL DEFAULT '',
  readiness_reasons text NOT NULL DEFAULT '',
  eligibility_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  submitted_at timestamptz,
  reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  public_resolution_note text NOT NULL DEFAULT '',
  assigned_role_at timestamptz,
  assigned_role_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS recruitment_applications_user_idx
  ON public.recruitment_applications (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS recruitment_applications_status_idx
  ON public.recruitment_applications (status, target_role, created_at DESC);

-- Evitar candidaturas pendientes duplicadas por usuario
CREATE UNIQUE INDEX IF NOT EXISTS recruitment_applications_one_active_per_user_idx
  ON public.recruitment_applications (user_id)
  WHERE status IN ('SUBMITTED', 'EXAM_PENDING', 'EXAM_IN_PROGRESS', 'UNDER_REVIEW', 'INTERVIEW_REQUESTED');

-- 7. Intentos de examen (snapshot SIN claves ni rúbricas)
CREATE TABLE IF NOT EXISTS public.recruitment_exam_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES public.recruitment_applications(id) ON DELETE CASCADE,
  exam_id uuid NOT NULL REFERENCES public.recruitment_exams(id) ON DELETE RESTRICT,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  target_role text NOT NULL CHECK (target_role IN ('MODERATOR', 'ADMIN')),
  attempt_number integer NOT NULL DEFAULT 1,
  status text NOT NULL DEFAULT 'IN_PROGRESS' CHECK (
    status IN ('IN_PROGRESS', 'SUBMITTED', 'AUTO_EXPIRED', 'GRADED')
  ),
  started_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  submitted_at timestamptz,
  time_spent_seconds integer NOT NULL DEFAULT 0,
  question_snapshot jsonb NOT NULL DEFAULT '[]'::jsonb,
  objective_score double precision NOT NULL DEFAULT 0,
  objective_max_score double precision NOT NULL DEFAULT 0,
  manual_score double precision NOT NULL DEFAULT 0,
  manual_max_score double precision NOT NULL DEFAULT 0,
  total_score double precision NOT NULL DEFAULT 0,
  max_score double precision NOT NULL DEFAULT 0,
  percentage double precision NOT NULL DEFAULT 0,
  evaluation_status text NOT NULL DEFAULT 'NOT_STARTED' CHECK (
    evaluation_status IN ('NOT_STARTED', 'PENDING_MANUAL_REVIEW', 'PARTIALLY_GRADED', 'COMPLETED')
  ),
  passed_threshold boolean NOT NULL DEFAULT false,
  category_breakdown jsonb NOT NULL DEFAULT '[]'::jsonb,
  results_published_to_candidate boolean NOT NULL DEFAULT true,
  graded_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  graded_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS recruitment_attempts_app_idx
  ON public.recruitment_exam_attempts (application_id, attempt_number DESC);
CREATE INDEX IF NOT EXISTS recruitment_attempts_user_status_idx
  ON public.recruitment_exam_attempts (user_id, status);

-- 8. Respuestas individuales por intento
CREATE TABLE IF NOT EXISTS public.recruitment_attempt_answers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id uuid NOT NULL REFERENCES public.recruitment_exam_attempts(id) ON DELETE CASCADE,
  question_id uuid NOT NULL REFERENCES public.recruitment_questions(id) ON DELETE RESTRICT,
  question_order integer NOT NULL DEFAULT 0,
  selected_option_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  text_answer text NOT NULL DEFAULT '',
  is_flagged boolean NOT NULL DEFAULT false,
  is_correct boolean,
  points_earned double precision NOT NULL DEFAULT 0,
  max_points double precision NOT NULL DEFAULT 0,
  grading_status text NOT NULL DEFAULT 'PENDING' CHECK (
    grading_status IN ('PENDING', 'AUTO_GRADED', 'MANUALLY_GRADED')
  ),
  reviewer_feedback text NOT NULL DEFAULT '',
  graded_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  graded_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS recruitment_attempt_answers_unique_idx
  ON public.recruitment_attempt_answers (attempt_id, question_id);

-- 9. Decisiones, observaciones internas e historial auditable (estrictamente privado)
CREATE TABLE IF NOT EXISTS public.recruitment_decisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES public.recruitment_applications(id) ON DELETE CASCADE,
  actor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_role text NOT NULL DEFAULT 'ADMIN',
  decision_type text NOT NULL CHECK (
    decision_type IN (
      'APPLICATION_SUBMITTED',
      'EXAM_STARTED',
      'EXAM_SUBMITTED',
      'EXAM_GRADED',
      'INTERNAL_NOTE',
      'INTERVIEW_REQUESTED',
      'HOLD_PENDING',
      'APPROVED',
      'REJECTED',
      'ROLE_ASSIGNED',
      'WITHDRAWN'
    )
  ),
  previous_status text,
  new_status text,
  internal_observation text NOT NULL DEFAULT '',
  candidate_message text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS recruitment_decisions_app_idx
  ON public.recruitment_decisions (application_id, created_at DESC);

-- ============================================================
-- ROW LEVEL SECURITY (RLS) EN TODAS LAS TABLAS PRIVADAS
-- ============================================================

ALTER TABLE public.recruitment_reviewer_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_recruitment_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recruitment_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recruitment_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recruitment_exams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recruitment_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recruitment_exam_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recruitment_attempt_answers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recruitment_decisions ENABLE ROW LEVEL SECURITY;

-- Permisos de revisores: ADMIN gestiona todo, moderador solo consulta si tiene fila propia
DROP POLICY IF EXISTS "recruitment_reviewer_perms_select" ON public.recruitment_reviewer_permissions;
CREATE POLICY "recruitment_reviewer_perms_select" ON public.recruitment_reviewer_permissions
FOR SELECT TO authenticated
USING (public.is_admin() OR user_id = public.my_profile_id());

DROP POLICY IF EXISTS "recruitment_reviewer_perms_admin_write" ON public.recruitment_reviewer_permissions;
CREATE POLICY "recruitment_reviewer_perms_admin_write" ON public.recruitment_reviewer_permissions
FOR ALL TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

-- Configuración: solo ADMIN/SUPERADMIN directamente (candidatos consumen /api/recruitment/portal)
DROP POLICY IF EXISTS "staff_recruitment_settings_admin" ON public.staff_recruitment_settings;
CREATE POLICY "staff_recruitment_settings_admin" ON public.staff_recruitment_settings
FOR ALL TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

-- Categorías y banco privado de preguntas: SOLO ADMIN/SUPERADMIN
DROP POLICY IF EXISTS "recruitment_categories_admin" ON public.recruitment_categories;
CREATE POLICY "recruitment_categories_admin" ON public.recruitment_categories
FOR ALL TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "recruitment_questions_admin" ON public.recruitment_questions;
CREATE POLICY "recruitment_questions_admin" ON public.recruitment_questions
FOR ALL TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "recruitment_exams_admin" ON public.recruitment_exams;
CREATE POLICY "recruitment_exams_admin" ON public.recruitment_exams
FOR ALL TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

-- Candidaturas: candidato ve solo las suyas; staff autorizado ve todas
DROP POLICY IF EXISTS "recruitment_applications_select" ON public.recruitment_applications;
CREATE POLICY "recruitment_applications_select" ON public.recruitment_applications
FOR SELECT TO authenticated
USING (user_id = public.my_profile_id() OR public.can_view_recruitment());

DROP POLICY IF EXISTS "recruitment_applications_admin_update" ON public.recruitment_applications;
CREATE POLICY "recruitment_applications_admin_update" ON public.recruitment_applications
FOR UPDATE TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

-- Intentos y respuestas: candidato solo SELECT propios; staff autorizado SELECT; solo servidor escribe
DROP POLICY IF EXISTS "recruitment_exam_attempts_select" ON public.recruitment_exam_attempts;
CREATE POLICY "recruitment_exam_attempts_select" ON public.recruitment_exam_attempts
FOR SELECT TO authenticated
USING (user_id = public.my_profile_id() OR public.can_view_recruitment());

DROP POLICY IF EXISTS "recruitment_attempt_answers_select" ON public.recruitment_attempt_answers;
CREATE POLICY "recruitment_attempt_answers_select" ON public.recruitment_attempt_answers
FOR SELECT TO authenticated
USING (
  public.can_view_recruitment()
  OR EXISTS (
    SELECT 1 FROM public.recruitment_exam_attempts a
    WHERE a.id = attempt_id AND a.user_id = public.my_profile_id()
  )
);

-- Decisiones e historial interno: SOLO staff autorizado
DROP POLICY IF EXISTS "recruitment_decisions_staff_only" ON public.recruitment_decisions;
CREATE POLICY "recruitment_decisions_staff_only" ON public.recruitment_decisions
FOR SELECT TO authenticated
USING (public.can_view_recruitment());

DROP POLICY IF EXISTS "recruitment_decisions_admin_insert" ON public.recruitment_decisions;
CREATE POLICY "recruitment_decisions_admin_insert" ON public.recruitment_decisions
FOR INSERT TO authenticated
WITH CHECK (public.is_admin());

-- Triggers updated_at
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'staff_recruitment_settings',
    'recruitment_categories',
    'recruitment_questions',
    'recruitment_exams',
    'recruitment_applications',
    'recruitment_exam_attempts',
    'recruitment_attempt_answers'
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

-- ============================================================
-- CONFIGURACIÓN INICIAL, 24 CATEGORÍAS DEL TEMARIO REAL,
-- BANCO PRIVADO DE PREGUNTAS Y EXÁMENES CONFIGURABLES BASE
-- (Solo catálogo estructural; cero usuarios o candidatos ficticios)
-- ============================================================

INSERT INTO public.staff_recruitment_settings (
  id,
  recruitment_enabled,
  moderator_applications_enabled,
  admin_applications_enabled,
  min_account_age_days_moderator,
  min_account_age_days_admin,
  min_level_moderator,
  min_level_admin,
  require_onboarding_completed,
  require_email_verified,
  cooldown_days_after_rejection,
  extra_requirements_note
) VALUES (
  'default',
  true,
  true,
  true,
  0,
  0,
  1,
  1,
  true,
  false,
  14,
  'Se valorará el conocimiento real de MyStudent, el criterio ético ante reportes y la capacidad de redacción.'
) ON CONFLICT (id) DO NOTHING;

INSERT INTO public.recruitment_categories (slug, name, description, role_scope, display_order) VALUES
  ('plataforma-general', '1. Funcionamiento general de MyStudent', 'Arquitectura SPA, navegación principal, modos claro/oscuro e idiomas.', 'BOTH', 1),
  ('usuarios-perfiles', '2. Usuarios, perfiles y cuentas', 'Onboarding de 6 pasos, perfiles, estados de cuenta y exportación JSON.', 'BOTH', 2),
  ('roles-permisos', '3. Roles y permisos', 'Jerarquía STUDENT, MODERATOR, ADMIN, SUPERADMIN y prevención de escalación.', 'ADMIN', 3),
  ('centro-de-control', '4. Centro de Control', 'Secciones del Centro de Control y alcance por rol.', 'ADMIN', 4),
  ('seguridad-privacidad', '5. Seguridad y privacidad', 'Aislamiento por usuario, apuntes privados, DMs y protección de datos.', 'BOTH', 5),
  ('supabase-proteccion', '6. Supabase y protección de datos', 'Autenticación JWT, políticas RLS, almacenamiento y confidencialidad funcional.', 'ADMIN', 6),
  ('clases-grupos', '7. Clases y grupos', 'Diferencias entre clases académicas y grupos de estudio, roles internos.', 'BOTH', 7),
  ('invitaciones-codigos', '8. Invitaciones y códigos', 'Enlaces y códigos de invitación, revocación, caducidad, límites y enlaces compartidos.', 'BOTH', 8),
  ('tareas-examenes', '9. Tareas y exámenes académicos', 'Asignaturas, tareas con prioridad, exámenes, calificaciones y sesiones de estudio.', 'BOTH', 9),
  ('calendarios-horarios', '10. Calendarios y horarios', 'Horario semanal L-V/S-D, eventos de calendario personal y eventos comunitarios.', 'BOTH', 10),
  ('apuntes-archivos', '11. Apuntes y archivos', 'Apuntes PRIVATE vs SHARED, permisos READ_ONLY/DOWNLOAD y adjuntos validados.', 'BOTH', 11),
  ('sistema-social', '12. Sistema social', 'Solicitudes de amistad, bloqueos entre usuarios y espacios de comunidad.', 'BOTH', 12),
  ('publicaciones-comentarios', '13. Publicaciones y comentarios', 'Alcances GLOBAL/FRIENDS/PRIVATE/GROUP/CLASS, reacciones, comentarios y encuestas.', 'MODERATOR', 13),
  ('mensajes-privacidad', '14. Mensajes privados y privacidad', 'Conversaciones directas y de grupo, bloqueos y respeto de la privacidad.', 'MODERATOR', 14),
  ('notificaciones', '15. Notificaciones', 'Notificaciones in-app, centro de preferencias, Web Push VAPID y correo.', 'ADMIN', 15),
  ('gamificacion', '16. Gamificación', 'Niveles, rachas por actividad válida, logros, misiones y Estudio 3D.', 'BOTH', 16),
  ('xp-monedas-recompensas', '17. XP, monedas y recompensas', 'Transacciones idempotentes de XP, Study Coins y tienda cosmética.', 'BOTH', 17),
  ('retos-temporadas', '18. Retos y temporadas', 'Retos entre amigos y temporadas competitivas con clasificación.', 'ADMIN', 18),
  ('soporte-tickets', '19. Soporte y tickets', 'Gestión de tickets, notas internas vs respuestas al usuario y consultas públicas.', 'ADMIN', 19),
  ('moderacion-reportes', '20. Moderación y reportes', 'Flujo de reportes, prioridades, sanciones proporcionadas y prevención del acoso.', 'MODERATOR', 20),
  ('analiticas', '21. Analíticas', 'Métricas Zero-PII, rangos temporales, exportación CSV y analíticas de Vercel.', 'ADMIN', 21),
  ('normas-convivencia', '22. Normas de convivencia', 'Respeto, trato justo, prevención del acoso y protección de estudiantes.', 'MODERATOR', 22),
  ('gestion-incidencias', '23. Gestión de incidencias', 'Registro y resolución de incidencias técnicas y modo mantenimiento.', 'ADMIN', 23),
  ('procedimientos-internos', '24. Procedimientos internos', 'Trazabilidad en admin_logs, confidencialidad y revisión humana de decisiones.', 'BOTH', 24)
ON CONFLICT (slug) DO NOTHING;

-- Preguntas reales adaptadas al funcionamiento verificado de MyStudent
WITH cats AS (
  SELECT slug, id FROM public.recruitment_categories
)
INSERT INTO public.recruitment_questions (
  slug, category_id, role_scope, question_type, difficulty, prompt, scenario_context,
  options, correct_option_ids, evaluation_rubric, explanation, points, is_mandatory, is_active
)
SELECT
  v.slug, c.id, v.role_scope, v.question_type, v.difficulty, v.prompt, v.scenario_context,
  v.options::jsonb, v.correct_option_ids::jsonb, v.evaluation_rubric, v.explanation,
  v.points, v.is_mandatory, true
FROM (
  VALUES
    (
      'q-plat-01', 'plataforma-general', 'BOTH', 'SINGLE_CHOICE', 'BASIC',
      '¿Qué módulos forman parte del bloque principal de organización académica y tiempo de estudio en MyStudent?',
      '',
      '[{"id":"a","text":"Académico, Horario semanal, Estudio (temporizador), Recordatorios y Clases"},{"id":"b","text":"Únicamente un calendario sin tareas ni estudio"},{"id":"c","text":"Solo mensajería privada y tienda de pago"},{"id":"d","text":"Un editor de código externo sin base de datos"}]',
      '["a"]',
      '',
      'MyStudent integra Académico (asignaturas, tareas, exámenes, apuntes, notas), Horario semanal, Estudio, Recordatorios y Clases.',
      10, true
    ),
    (
      'q-plat-02', 'plataforma-general', 'BOTH', 'TRUE_FALSE', 'BASIC',
      'MyStudent es una plataforma educativa gratuita sin planes de pago ni suscripciones premium.',
      '',
      '[{"id":"t","text":"Verdadero"},{"id":"f","text":"Falso"}]',
      '["t"]',
      '',
      'La tienda cosmética usa Study Coins ganados mediante actividad académica, nunca dinero real ni suscripciones.',
      5, false
    ),
    (
      'q-user-01', 'usuarios-perfiles', 'BOTH', 'SINGLE_CHOICE', 'BASIC',
      '¿Qué ocurre cuando un usuario tiene el estado SUSPENDED con fecha de finalización (suspended_until) ya vencida y vuelve a autenticarse?',
      '',
      '[{"id":"a","text":"El backend reactiva automáticamente la cuenta a ACTIVE y limpia el motivo de suspensión"},{"id":"b","text":"La cuenta se elimina permanentemente de Supabase"},{"id":"c","text":"El usuario pasa a ser MODERATOR automáticamente"},{"id":"d","text":"No puede reactivarse nunca ni siquiera tras cumplir la fecha"}]',
      '["a"]',
      '',
      'El middleware de autenticación comprueba suspended_until y reactiva a ACTIVE cuando la fecha ha expirado.',
      10, false
    ),
    (
      'q-user-02', 'usuarios-perfiles', 'BOTH', 'MULTIPLE_CHOICE', 'INTERMEDIATE',
      '¿Qué elementos pueden configurar o realizar los propios estudiantes desde Perfil y datos en MyStudent?',
      '',
      '[{"id":"a","text":"Exportar sus propios datos personales y actividad en formato JSON"},{"id":"b","text":"Configurar preferencias de notificaciones Push y correo"},{"id":"c","text":"Cambiar su propio rol a ADMIN o SUPERADMIN"},{"id":"d","text":"Actualizar nivel educativo, curso, nombre visible y biografía"}]',
      '["a","b","d"]',
      '',
      'El rol está protegido por el backend y trigger SQL; el usuario sí gestiona perfil, preferencias de notificación y exportación JSON.',
      10, false
    ),
    (
      'q-role-01', 'roles-permisos', 'ADMIN', 'SINGLE_CHOICE', 'INTERMEDIATE',
      'Según la jerarquía real de MyStudent, ¿quién puede asignar o modificar el rol de un usuario hacia ADMIN o SUPERADMIN?',
      '',
      '[{"id":"a","text":"Exclusivamente un SUPERADMIN autorizado (o SQL directo como postgres/service_role)"},{"id":"b","text":"Cualquier ADMIN sobre su propia cuenta"},{"id":"c","text":"Un MODERATOR desde la pestaña de Moderación"},{"id":"d","text":"El sistema de exámenes automáticamente al sacar más de un 80%"}]',
      '["a"]',
      '',
      'Tanto admin.ts como guard_profile_sensitive_columns() restringen la gestión de ADMIN/SUPERADMIN al SUPERADMIN.',
      15, true
    ),
    (
      'q-role-02', 'roles-permisos', 'ADMIN', 'TRUE_FALSE', 'BASIC',
      'Un administrador tiene permitido cambiar su propio rol desde el Centro de Control para probar permisos de SUPERADMIN.',
      '',
      '[{"id":"t","text":"Verdadero"},{"id":"f","text":"Falso"}]',
      '["f"]',
      '',
      'PATCH /api/admin/users/:id/role bloquea explícitamente que cualquier usuario modifique su propio rol.',
      10, false
    ),
    (
      'q-ctrl-01', 'centro-de-control', 'ADMIN', 'MULTIPLE_CHOICE', 'INTERMEDIATE',
      '¿Qué secciones del Centro de Control están restringidas únicamente a ADMIN/SUPERADMIN y ocultas para un MODERATOR estándar?',
      '',
      '[{"id":"a","text":"Analíticas y Configuración global"},{"id":"b","text":"Seguridad y auditoría, Estado del sistema y Backups"},{"id":"c","text":"Centro operativo de notificaciones y correo"},{"id":"d","text":"Moderación de reportes y soporte básico"}]',
      '["a","b","c"]',
      '',
      'Los moderadores acceden a Resumen, Usuarios, Roles (consulta), Moderación y Soporte, no a Analíticas, Seguridad, Sistema, Backups, Notificaciones ni Configuración global.',
      15, false
    ),
    (
      'q-sec-01', 'seguridad-privacidad', 'BOTH', 'SINGLE_CHOICE', 'INTERMEDIATE',
      '¿Qué visibilidad tienen por defecto los apuntes marcados como PRIVATE en MyStudent?',
      '',
      '[{"id":"a","text":"Estrictamente privados para su propietario; ni administradores ni moderadores pueden ver sus archivos privados"},{"id":"b","text":"Públicos para toda la comunidad global"},{"id":"c","text":"Visibles automáticamente para todos los miembros de todas las clases"},{"id":"d","text":"Indexados en las estadísticas públicas de otros usuarios"}]',
      '["a"]',
      '',
      'El endpoint de almacenamiento y notas restringe estrictamente los apuntes privados y sus adjuntos al propietario.',
      10, true
    ),
    (
      'q-sec-02', 'seguridad-privacidad', 'ADMIN', 'SINGLE_CHOICE', 'ADVANCED',
      '¿Cómo protege el sistema de analíticas internas de MyStudent la identidad de los estudiantes en analytics_events?',
      '',
      '[{"id":"a","text":"Usa actor_hash irreversible generado en servidor con salt y nunca expone PII"},{"id":"b","text":"Almacena correos y contraseñas en texto plano junto al evento"},{"id":"c","text":"Publica los nombres completos en la exportación CSV"},{"id":"d","text":"Permite a cualquier estudiante consultar la tabla analytics_events"}]',
      '["a"]',
      '',
      'Las analíticas son Zero-PII: usan hashes irreversibles en backend y políticas RLS exclusivas para ADMIN/SUPERADMIN.',
      15, false
    ),
    (
      'q-sup-01', 'supabase-proteccion', 'ADMIN', 'MULTIPLE_CHOICE', 'ADVANCED',
      '¿Qué mecanismos de protección funcional se aplican entre el servidor de MyStudent y Supabase?',
      '',
      '[{"id":"a","text":"Verificación del token JWT de Supabase en backend antes de ejecutar rutas protegidas"},{"id":"b","text":"Políticas RLS activas en tablas privadas y trigger guard_profile_sensitive_columns"},{"id":"c","text":"Exposición de SUPABASE_DB_URL y VAPID_PRIVATE_KEY al navegador en /api/config"},{"id":"d","text":"Validación en backend de XP, monedas, roles y entregas de exámenes"}]',
      '["a","b","d"]',
      '',
      'Nunca se exponen claves privadas ni la URI de PostgreSQL al frontend; toda lógica sensible se valida en servidor y RLS.',
      15, false
    ),
    (
      'q-cls-01', 'clases-grupos', 'BOTH', 'SINGLE_CHOICE', 'BASIC',
      '¿Cuál es la diferencia funcional entre una Clase y un Grupo de estudio en MyStudent?',
      '',
      '[{"id":"a","text":"Las Clases organizan materias/cursos académicos con miembros y publicaciones de clase; los Grupos de estudio pertenecen al espacio social e incluyen conversación grupal integrada"},{"id":"b","text":"Son exactamente la misma tabla sin diferencias"},{"id":"c","text":"Solo los administradores pueden crear grupos de estudio"},{"id":"d","text":"Los grupos no admiten encuestas ni invitaciones"}]',
      '["a"]',
      '',
      'Classes y StudyGroups están separados en arquitectura y permiten compartir apuntes, crear encuestas e invitar por código.',
      10, false
    ),
    (
      'q-inv-01', 'invitaciones-codigos', 'BOTH', 'MULTIPLE_CHOICE', 'INTERMEDIATE',
      '¿Qué controles ofrecen las invitaciones y enlaces compartidos (shared_links) en MyStudent?',
      '',
      '[{"id":"a","text":"Revocación inmediata por su creador"},{"id":"b","text":"Fecha de caducidad opcional y límite máximo de usos en invitaciones"},{"id":"c","text":"Permisos READ_ONLY o DOWNLOAD al compartir apuntes"},{"id":"d","text":"Autorreferidos permitidos para sumar puntos infinitos con la propia cuenta"}]',
      '["a","b","c"]',
      '',
      'Las invitaciones permiten caducidad, maxUses y revocación, bloqueando autorreferidos; los enlaces de apuntes distinguen READ_ONLY y DOWNLOAD.',
      10, false
    ),
    (
      'q-acad-01', 'tareas-examenes', 'BOTH', 'TRUE_FALSE', 'BASIC',
      'Completar una misma tarea varias veces cambiando su estado permite obtener XP infinito de forma repetida.',
      '',
      '[{"id":"t","text":"Verdadero"},{"id":"f","text":"Falso"}]',
      '["f"]',
      '',
      'El campo xpAwarded y el libro idempotente xp_transactions impiden acreditar XP duplicado por la misma tarea.',
      10, false
    ),
    (
      'q-cal-01', 'calendarios-horarios', 'BOTH', 'SINGLE_CHOICE', 'BASIC',
      'En el módulo Horario semanal, ¿qué días puede configurar el estudiante?',
      '',
      '[{"id":"a","text":"De lunes a viernes por defecto, ampliable a sábado y domingo mediante schedule_show_weekends"},{"id":"b","text":"Solo sábados y domingos"},{"id":"c","text":"Únicamente lunes, miércoles y viernes"},{"id":"d","text":"El horario es fijo por centro y el alumno no puede editar franjas"}]',
      '["a"]',
      '',
      'Cada usuario gestiona sus franjas horarias de lunes a viernes y puede activar fines de semana.',
      10, false
    ),
    (
      'q-not-01', 'apuntes-archivos', 'BOTH', 'SINGLE_CHOICE', 'INTERMEDIATE',
      'Si un estudiante comparte un apunte mediante noteShares con permiso READ_ONLY hacia un grupo, ¿qué puede hacer otro miembro del grupo?',
      '',
      '[{"id":"a","text":"Leer el contenido del apunte compartido sin descarga directa del archivo adjunto"},{"id":"b","text":"Editar o eliminar el apunte original del autor"},{"id":"c","text":"Convertirse en administrador de la plataforma"},{"id":"d","text":"Ver también los apuntes PRIVATE no compartidos del autor"}]',
      '["a"]',
      '',
      'READ_ONLY permite lectura controlada por el autor sin modificar el recurso ni descargar si no se concede DOWNLOAD.',
      10, false
    ),
    (
      'q-soc-01', 'sistema-social', 'BOTH', 'TRUE_FALSE', 'BASIC',
      'Si un usuario bloquea a otro mediante user_blocks, se impide la interacción directa entre ambos en el sistema social y mensajería.',
      '',
      '[{"id":"t","text":"Verdadero"},{"id":"f","text":"Falso"}]',
      '["t"]',
      '',
      'Los bloqueos entre usuarios protegen la seguridad y bienestar del estudiante en comunidad y mensajes.',
      5, false
    ),
    (
      'q-pub-01', 'publicaciones-comentarios', 'MODERATOR', 'SINGLE_CHOICE', 'INTERMEDIATE',
      '¿Qué niveles de visibilidad/alcance existen al publicar en el muro de comunidad de MyStudent?',
      '',
      '[{"id":"a","text":"GLOBAL, FRIENDS, PRIVATE, GROUP y CLASS"},{"id":"b","text":"Solo GLOBAL y PUBLIC_WEB"},{"id":"c","text":"Únicamente mensajes de voz"},{"id":"d","text":"Solo publicaciones anónimas sin autor"}]',
      '["a"]',
      '',
      'posts.scope_type soporta GLOBAL, FRIENDS, PRIVATE, GROUP y CLASS.',
      10, false
    ),
    (
      'q-msg-01', 'mensajes-privacidad', 'MODERATOR', 'SINGLE_CHOICE', 'INTERMEDIATE',
      'Ante un reporte por acoso en mensajes privados, ¿cuál es el principio correcto de actuación en MyStudent?',
      '',
      '[{"id":"a","text":"Evaluar estrictamente el reporte registrado y las evidencias asociadas, protegiendo al afectado sin curiosear conversaciones ajenas no reportadas"},{"id":"b","text":"Publicar capturas de la conversación en el muro GLOBAL para advertir a otros"},{"id":"c","text":"Leer todas las conversaciones privadas de la plataforma preventivamente cada día"},{"id":"d","text":"Ignorar reportes de mensajes privados porque no son publicaciones públicas"}]',
      '["a"]',
      '',
      'La moderación actúa sobre reportes concretos respetando la privacidad de DMs y aplicando sanciones proporcionales.',
      15, true
    ),
    (
      'q-ntf-01', 'notificaciones', 'ADMIN', 'MULTIPLE_CHOICE', 'INTERMEDIATE',
      '¿Qué ocurre en MyStudent cuando un usuario desactiva las notificaciones opcionales o Web Push en su panel de Preferencias?',
      '',
      '[{"id":"a","text":"El servidor respeta notification_preferences antes de enviar Push o correos opcionales"},{"id":"b","text":"Los avisos críticos de seguridad siguen teniendo su categoría específica configurada"},{"id":"c","text":"El navegador sigue recibiendo Web Push aunque push_enabled sea false"},{"id":"d","text":"Si no hay claves VAPID o RESEND_API_KEY, el servidor registra el estado sin simular entregas falsas"}]',
      '["a","b","d"]',
      '',
      'Tanto push.ts como email.ts consultan notification_preferences y registran estado real (incluyendo SKIPPED_UNCONFIGURED si faltan credenciales).',
      15, false
    ),
    (
      'q-gam-01', 'gamificacion', 'BOTH', 'SINGLE_CHOICE', 'BASIC',
      '¿Cómo se mantiene la racha diaria (streak_days) en MyStudent?',
      '',
      '[{"id":"a","text":"Mediante actividad académica real registrada en user_activity_days (completar tareas, estudiar, crear apuntes o eventos)"},{"id":"b","text":"Únicamente iniciando sesión y cerrándola en 5 segundos"},{"id":"c","text":"Comprando días de racha con dinero real"},{"id":"d","text":"Enviando mensajes repetidos en el chat global"}]',
      '["a"]',
      '',
      'La racha real se calcula a partir de acciones académicas válidas diarias en user_activity_days.',
      10, false
    ),
    (
      'q-xp-01', 'xp-monedas-recompensas', 'BOTH', 'TRUE_FALSE', 'BASIC',
      'Los artículos de la tienda de MyStudent (marcos, insignias, temas y decoraciones 3D) se adquieren con Study Coins ganados en la plataforma y no otorgan ventajas injustas ni permisos administrativos.',
      '',
      '[{"id":"t","text":"Verdadero"},{"id":"f","text":"Falso"}]',
      '["t"]',
      '',
      'La tienda es exclusivamente cosmética y gratuita.',
      5, false
    ),
    (
      'q-ret-01', 'retos-temporadas', 'ADMIN', 'SINGLE_CHOICE', 'INTERMEDIATE',
      'En el módulo de Configuración global del Centro de Control, ¿quién finaliza oficialmente una temporada competitiva y distribuye sus recompensas?',
      '',
      '[{"id":"a","text":"Un administrador autorizado mediante el flujo administrativo de finalización de temporada (finalizeSeasonById)"},{"id":"b","text":"Cualquier estudiante desde su dashboard"},{"id":"c","text":"Los moderadores al resolver un reporte"},{"id":"d","text":"No existen temporadas competitivas en MyStudent"}]',
      '["a"]',
      '',
      'Las temporadas se crean y finalizan desde el Centro de Control registrando la acción en auditoría.',
      10, false
    ),
    (
      'q-sop-01', 'soporte-tickets', 'ADMIN', 'SINGLE_CHOICE', 'INTERMEDIATE',
      'Al responder un ticket de soporte en el Centro de Control, ¿qué diferencia hay entre una respuesta normal y marcar "Nota interna"?',
      '',
      '[{"id":"a","text":"La nota interna solo es visible para el staff autorizado y queda excluida del hilo visible al estudiante"},{"id":"b","text":"La nota interna envía un correo masivo a todos los usuarios"},{"id":"c","text":"La nota interna borra el historial de eventos support_ticket_events"},{"id":"d","text":"No existe diferencia alguna"}]',
      '["a"]',
      '',
      'support_messages.is_internal_note y support_ticket_events.is_internal separan estrictamente las anotaciones del equipo de las respuestas al usuario.',
      15, false
    ),
    (
      'q-mod-01', 'moderacion-reportes', 'MODERATOR', 'MULTIPLE_CHOICE', 'INTERMEDIATE',
      '¿Qué acciones reales puede ejecutar un moderador/administrador al gestionar reportes en la pestaña Moderación?',
      '',
      '[{"id":"a","text":"Resolver o desestimar el reporte dejando una nota de resolución"},{"id":"b","text":"Eliminar una publicación o comentario reportado si incumple normas"},{"id":"c","text":"Suspender temporalmente o bloquear una cuenta de estudiante con motivo justificado"},{"id":"d","text":"Leer los apuntes PRIVATE de cualquier usuario aunque no estén reportados"}]',
      '["a","b","c"]',
      '',
      'Las herramientas reales de moderación permiten resolver/desestimar reportes, retirar contenido reportado y aplicar sanciones con justificación.',
      15, true
    ),
    (
      'q-ana-01', 'analiticas', 'ADMIN', 'SINGLE_CHOICE', 'INTERMEDIATE',
      '¿Qué 6 dominios cubre el panel de Analíticas del Centro de Control y qué exportación ofrece?',
      '',
      '[{"id":"a","text":"Crecimiento/onboarding, Actividad DAU/WAU/MAU, Uso académico, Social/comunidad, Gamificación y Notificaciones, con exportación CSV"},{"id":"b","text":"Únicamente número de visitas de la página de inicio sin exportación"},{"id":"c","text":"Facturación, pagos con tarjeta y suscripciones"},{"id":"d","text":"Listado de contraseñas cifradas de los usuarios"}]',
      '["a"]',
      '',
      'AnalyticsView cubre esos 6 dominios agregados Zero-PII con exportación CSV auditable.',
      15, false
    ),
    (
      'q-conv-01', 'normas-convivencia', 'MODERATOR', 'TRUE_FALSE', 'BASIC',
      'Ante un conflicto entre dos estudiantes en un grupo de estudio, un moderador debe escuchar la información del reporte, actuar con imparcialidad, registrar el motivo real de cualquier medida y evitar represalias personales.',
      '',
      '[{"id":"t","text":"Verdadero"},{"id":"f","text":"Falso"}]',
      '["t"]',
      '',
      'La imparcialidad, proporcionalidad y trazabilidad son principios obligatorios del equipo de moderación.',
      10, false
    ),
    (
      'q-inc-01', 'gestion-incidencias', 'ADMIN', 'SINGLE_CHOICE', 'ADVANCED',
      'Cuando ocurre un error grave no controlado en la API o un fallo de servicio, ¿cómo lo gestiona MyStudent en el Centro de Control?',
      '',
      '[{"id":"a","text":"Lo persiste sanitizado (sin tokens ni credenciales) en system_incidents y permite al ADMIN pasar de OPEN a ACKNOWLEDGED y RESOLVED"},{"id":"b","text":"Muestra la cadena de conexión de PostgreSQL en el banner público de mantenimiento"},{"id":"c","text":"Reinicia todas las contraseñas de los usuarios automáticamente"},{"id":"d","text":"Oculta el estado de base de datos, Push y Resend para que nadie lo vea"}]',
      '["a"]',
      '',
      'recordSystemIncident sanitiza secretos y registra incidencias reales para su gestión desde Estado del sistema.',
      15, false
    ),
    (
      'q-proc-01', 'procedimientos-internos', 'BOTH', 'TRUE_FALSE', 'BASIC',
      'Aprobar el examen de Selección de Personal concede automáticamente el rol de MODERATOR o ADMIN al candidato sin necesidad de revisión.',
      '',
      '[{"id":"t","text":"Verdadero"},{"id":"f","text":"Falso"}]',
      '["f"]',
      '',
      'La nota orienta la revisión, pero la aprobación de candidatura y la asignación posterior del rol siempre requieren intervención manual de un ADMIN/SUPERADMIN autorizado y registro en auditoría.',
      10, true
    ),
    -- Preguntas de DESARROLLO (OPEN_TEXT), CASOS PRÁCTICOS (CASE_STUDY) y SITUACIONES SIMULADAS (SIMULATED_SCENARIO)
    (
      'q-open-mod-01', 'normas-convivencia', 'BOTH', 'OPEN_TEXT', 'INTERMEDIATE',
      'Explica con tus palabras cómo equilibra MyStudent la colaboración entre estudiantes (clases, grupos, apuntes compartidos) con la privacidad individual, y qué límites nunca debe cruzar un miembro del staff.',
      'Piensa en apuntes PRIVATE vs SHARED, mensajes privados y acceso del equipo a datos personales.',
      '[]',
      '[]',
      'Debe mencionar: (1) respeto a apuntes privados y DMs no reportados, (2) uso de herramientas de moderación solo ante reportes o incidencias reales, (3) confidencialidad de datos del alumno y no abuso de privilegios.',
      'Pregunta evaluada manualmente mediante rúbrica de criterio y conocimiento real de privacidad en MyStudent.',
      20, true
    ),
    (
      'q-case-mod-01', 'moderacion-reportes', 'MODERATOR', 'CASE_STUDY', 'ADVANCED',
      'Caso práctico: Recibes dos reportes en menos de 10 minutos sobre una misma publicación en alcance GLOBAL donde un usuario difunde burlas hacia un compañero de clase, incluyendo una captura sin permiso. El autor alega que "era solo una broma entre amigos". ¿Qué pasos exactos seguirías en el Centro de Control y cómo lo justificarías?',
      'Escenario de acoso y exposición no consentida en comunidad GLOBAL. El reporte está en estado PENDING con prioridad HIGH.',
      '[]',
      '[]',
      'Criterios esperados: priorizar y revisar contexto completo, proteger a la víctima retirando la publicación (DELETE_POST), valorar suspensión temporal proporcionada con motivo claro (statusReason y suspendedUntil) y notificación/advertencia formal, documentando todo en la resolución del reporte y sin sesgo personal.',
      'Caso práctico de moderación y prevención de acoso.',
      25, true
    ),
    (
      'q-sim-mod-01', 'mensajes-privacidad', 'MODERATOR', 'SIMULATED_SCENARIO', 'ADVANCED',
      'Situación simulada: Un estudiante abre un ticket de soporte asegurando que otro miembro de su grupo de estudio le está presionando por mensajes directos para que le pase exámenes resueltos y amenaza con excluirlo del grupo si no acepta. El acusado niega todo. ¿Cómo investigas y actúas correctamente sin vulnerar la privacidad ni dejar desprotegida a la víctima?',
      'Implica coordinación entre Soporte, Moderación, bloqueos de usuario (user_blocks) y gestión de grupos.',
      '[]',
      '[]',
      'Criterios esperados: revisar reporte/ticket con notas internas, orientar al estudiante sobre bloqueo inmediato si procede, revisar únicamente evidencias reportadas con objetividad, evitar acusar públicamente en el grupo, aplicar medida proporcionada si se confirma coacción o derivar a ADMIN si requiere revisión adicional.',
      'Simulación realista de conflicto en grupo y mensajería.',
      25, false
    ),
    (
      'q-open-adm-01', 'roles-permisos', 'ADMIN', 'OPEN_TEXT', 'ADVANCED',
      'Describe la diferencia de responsabilidades entre MODERATOR, ADMIN y SUPERADMIN dentro de MyStudent y explica por qué el sistema prohíbe la auto-asignación de roles y exige trazabilidad en admin_logs.',
      '',
      '[]',
      '[]',
      'Criterios esperados: distinguir moderación de contenido/reportes/soporte (MODERATOR) frente a gobierno operativo, analíticas, notificaciones, configuración y gestión de usuarios (ADMIN) y control exclusivo de roles administrativos (SUPERADMIN); justificar principio de mínimo privilegio, prevención de escalación y auditoría inmutable.',
      'Evaluación profunda de arquitectura de permisos.',
      25, true
    ),
    (
      'q-case-adm-01', 'gestion-incidencias', 'ADMIN', 'CASE_STUDY', 'ADVANCED',
      'Caso práctico de administración: En la pestaña Estado del sistema detectas múltiples incidencias ERROR en la API de correo (email_logs en FAILED) coincidiendo con un pico de registros por invitaciones de clase. Además, varios alumnos están abriendo tickets preguntando si la plataforma está caída. ¿Qué protocolo ordenado aplicarías desde el Centro de Control?',
      'Incidente operativo real que afecta a entregas de correo y comunicación con estudiantes.',
      '[]',
      '[]',
      'Criterios esperados: verificar diagnóstico en Estado del sistema (BD, Supabase Auth, estado real de Resend), marcar incidencias como ACKNOWLEDGED mientras se diagnostica, revisar si hay que activar aviso o mantenimiento solo si afecta al servicio principal, usar reintentos o soporte coordinado sin inventar mensajes falsos, responder tickets con claridad y cerrar incidencias cuando se restablezca.',
      'Caso práctico integral de operación y soporte administrativo.',
      30, true
    ),
    (
      'q-sim-adm-01', 'seguridad-privacidad', 'ADMIN', 'SIMULATED_SCENARIO', 'ADVANCED',
      'Situación simulada: Un moderador con experiencia te pide por mensaje privado que le des acceso a las cuentas de dos usuarios sospechosos o que exportes los datos de toda la base de datos en JSON para analizarlos en su ordenador personal. ¿Cómo respondes y qué política de MyStudent aplicas?',
      'Escenario de protección de datos, backups y mínimo privilegio.',
      '[]',
      '[]',
      'Criterios esperados: denegar rotundamente el envío de datos personales o backups completos fuera del entorno autorizado; recordar que los backups y analíticas Zero-PII son exclusivos de ADMIN/SUPERADMIN, que la exportación JSON es un derecho personal de cada usuario y que toda acción excepcional debe quedar justificada y auditada.',
      'Simulación de seguridad y cumplimiento interno.',
      25, false
    )
) AS v(
  slug, cat_slug, role_scope, question_type, difficulty, prompt, scenario_context,
  options, correct_option_ids, evaluation_rubric, explanation, points, is_mandatory
)
JOIN cats c ON c.slug = v.cat_slug
ON CONFLICT (slug) DO NOTHING;

-- Crear dos exámenes oficiales base diferenciados (MODERATOR y ADMIN más completo)
WITH req_mod_cats AS (
  SELECT COALESCE(jsonb_agg(id::text ORDER BY display_order), '[]'::jsonb) AS ids
  FROM public.recruitment_categories
  WHERE slug IN (
    'plataforma-general',
    'usuarios-perfiles',
    'seguridad-privacidad',
    'clases-grupos',
    'publicaciones-comentarios',
    'mensajes-privacidad',
    'moderacion-reportes',
    'normas-convivencia',
    'procedimientos-internos'
  )
),
req_adm_cats AS (
  SELECT COALESCE(jsonb_agg(id::text ORDER BY display_order), '[]'::jsonb) AS ids
  FROM public.recruitment_categories
  WHERE slug IN (
    'plataforma-general',
    'roles-permisos',
    'centro-de-control',
    'seguridad-privacidad',
    'supabase-proteccion',
    'notificaciones',
    'soporte-tickets',
    'moderacion-reportes',
    'analiticas',
    'gestion-incidencias',
    'procedimientos-internos'
  )
)
INSERT INTO public.recruitment_exams (
  slug, title, description, target_role, is_active,
  question_count, duration_minutes, passing_score_percent, max_attempts,
  difficulty_mix, required_category_ids, mandatory_question_ids,
  randomize_questions, randomize_options, require_manual_review, instructions
)
SELECT
  'official-moderator-exam',
  'Evaluación Oficial para Moderador de MyStudent',
  'Evalúa conocimientos de la plataforma, convivencia, moderación de reportes, privacidad de estudiantes y resolución de casos reales.',
  'MODERATOR',
  true,
  12,
  35,
  70,
  2,
  '{"BASIC":30,"INTERMEDIATE":45,"ADVANCED":25}'::jsonb,
  req_mod_cats.ids,
  '[]'::jsonb,
  true,
  true,
  true,
  'Lee cada situación con detenimiento. Las preguntas tipo test se corrigen automáticamente al entregar y los casos prácticos o de desarrollo serán revisados por el equipo de administración.'
FROM req_mod_cats
ON CONFLICT (slug) DO NOTHING;

WITH req_adm_cats AS (
  SELECT COALESCE(jsonb_agg(id::text ORDER BY display_order), '[]'::jsonb) AS ids
  FROM public.recruitment_categories
  WHERE slug IN (
    'plataforma-general',
    'roles-permisos',
    'centro-de-control',
    'seguridad-privacidad',
    'supabase-proteccion',
    'notificaciones',
    'soporte-tickets',
    'moderacion-reportes',
    'analiticas',
    'gestion-incidencias',
    'procedimientos-internos'
  )
)
INSERT INTO public.recruitment_exams (
  slug, title, description, target_role, is_active,
  question_count, duration_minutes, passing_score_percent, max_attempts,
  difficulty_mix, required_category_ids, mandatory_question_ids,
  randomize_questions, randomize_options, require_manual_review, instructions
)
SELECT
  'official-admin-exam',
  'Evaluación Integral para Administrador de MyStudent',
  'Examen avanzado que cubre todo el temario de moderación más arquitectura de roles, Centro de Control, Supabase y privacidad, analíticas, notificaciones, soporte e incidencias.',
  'ADMIN',
  true,
  18,
  55,
  75,
  2,
  '{"BASIC":20,"INTERMEDIATE":40,"ADVANCED":40}'::jsonb,
  req_adm_cats.ids,
  '[]'::jsonb,
  true,
  true,
  true,
  'Evaluación avanzada para futuros administradores. Incluye preguntas de selección múltiple, desarrollo y escenarios críticos de operación. La nota orienta la decisión final, pero la selección y asignación de rol siempre requieren aprobación humana.'
FROM req_adm_cats
ON CONFLICT (slug) DO NOTHING;
