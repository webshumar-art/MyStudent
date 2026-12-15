-- MyStudent Supabase Migration 0002: Funciones de seguridad y Políticas RLS completas (31 tablas)
-- Garantiza aislamiento estricto de datos privados por usuario autenticado y control de roles en servidor.

-- 1. Funciones auxiliares de autorización (SECURITY DEFINER con search_path fijo)
CREATE OR REPLACE FUNCTION public.my_profile_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT id
  FROM public.profiles
  WHERE uid = auth.uid()::text
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.my_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role
  FROM public.profiles
  WHERE uid = auth.uid()::text
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_staff()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(public.my_role() IN ('ADMIN', 'MODERATOR'), false);
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(public.my_role() = 'ADMIN', false);
$$;

CREATE OR REPLACE FUNCTION public.is_class_member(p_class_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.class_members
    WHERE class_id = p_class_id AND user_id = public.my_profile_id()
  );
$$;

CREATE OR REPLACE FUNCTION public.is_class_admin(p_class_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.class_members
    WHERE class_id = p_class_id
      AND user_id = public.my_profile_id()
      AND role IN ('OWNER', 'ADMIN')
  );
$$;

CREATE OR REPLACE FUNCTION public.is_group_member(p_group_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.group_members
    WHERE group_id = p_group_id AND user_id = public.my_profile_id()
  );
$$;

CREATE OR REPLACE FUNCTION public.is_group_admin(p_group_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.group_members
    WHERE group_id = p_group_id
      AND user_id = public.my_profile_id()
      AND role IN ('OWNER', 'ADMIN')
  );
$$;

CREATE OR REPLACE FUNCTION public.is_conversation_member(p_conv_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.conversation_members
    WHERE conversation_id = p_conv_id AND user_id = public.my_profile_id()
  );
$$;

CREATE OR REPLACE FUNCTION public.are_blocked(p_user_a uuid, p_user_b uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_blocks
    WHERE (blocker_id = p_user_a AND blocked_id = p_user_b)
       OR (blocker_id = p_user_b AND blocked_id = p_user_a)
  );
$$;

-- 2. Protección anti-escalación de rol, estado y XP en profiles
CREATE OR REPLACE FUNCTION public.guard_profile_sensitive_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Permitir cambios cuando actúa el servidor / service_role / postgres o un ADMIN verificado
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

DROP TRIGGER IF EXISTS trg_guard_profile_sensitive_columns ON public.profiles;
CREATE TRIGGER trg_guard_profile_sensitive_columns
BEFORE INSERT OR UPDATE ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION public.guard_profile_sensitive_columns();

-- 3. Activar RLS en todas las tablas
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.calendar_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grades ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.class_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.class_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.friendships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversation_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.achievements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_achievements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.missions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_missions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.xp_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.moderation_actions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.uploaded_files ENABLE ROW LEVEL SECURITY;

-- ==================== PROFILES ====================
DROP POLICY IF EXISTS "profiles_select_own_or_active" ON public.profiles;
CREATE POLICY "profiles_select_own_or_active" ON public.profiles
FOR SELECT TO authenticated
USING (
  uid = auth.uid()::text
  OR (onboarding_completed = true AND status = 'ACTIVE')
  OR public.is_staff()
);

DROP POLICY IF EXISTS "profiles_insert_own" ON public.profiles;
CREATE POLICY "profiles_insert_own" ON public.profiles
FOR INSERT TO authenticated
WITH CHECK (uid = auth.uid()::text);

DROP POLICY IF EXISTS "profiles_update_own_or_admin" ON public.profiles;
CREATE POLICY "profiles_update_own_or_admin" ON public.profiles
FOR UPDATE TO authenticated
USING (uid = auth.uid()::text OR public.is_admin())
WITH CHECK (uid = auth.uid()::text OR public.is_admin());

-- ==================== MÓDULO ACADÉMICO PRIVADO ====================
-- Subjects
DROP POLICY IF EXISTS "subjects_own_all" ON public.subjects;
CREATE POLICY "subjects_own_all" ON public.subjects
FOR ALL TO authenticated
USING (user_id = public.my_profile_id())
WITH CHECK (user_id = public.my_profile_id());

-- Tasks
DROP POLICY IF EXISTS "tasks_own_all" ON public.tasks;
CREATE POLICY "tasks_own_all" ON public.tasks
FOR ALL TO authenticated
USING (user_id = public.my_profile_id())
WITH CHECK (user_id = public.my_profile_id());

-- Exams
DROP POLICY IF EXISTS "exams_own_all" ON public.exams;
CREATE POLICY "exams_own_all" ON public.exams
FOR ALL TO authenticated
USING (user_id = public.my_profile_id())
WITH CHECK (user_id = public.my_profile_id());

-- Calendar Events
DROP POLICY IF EXISTS "calendar_events_own_all" ON public.calendar_events;
CREATE POLICY "calendar_events_own_all" ON public.calendar_events
FOR ALL TO authenticated
USING (user_id = public.my_profile_id())
WITH CHECK (user_id = public.my_profile_id());

-- Notes
DROP POLICY IF EXISTS "notes_own_all" ON public.notes;
CREATE POLICY "notes_own_all" ON public.notes
FOR ALL TO authenticated
USING (user_id = public.my_profile_id())
WITH CHECK (user_id = public.my_profile_id());

-- Grades
DROP POLICY IF EXISTS "grades_own_all" ON public.grades;
CREATE POLICY "grades_own_all" ON public.grades
FOR ALL TO authenticated
USING (user_id = public.my_profile_id())
WITH CHECK (user_id = public.my_profile_id());

-- ==================== CLASES Y GRUPOS ====================
-- Classes
DROP POLICY IF EXISTS "classes_select_member_or_admin" ON public.classes;
CREATE POLICY "classes_select_member_or_admin" ON public.classes
FOR SELECT TO authenticated
USING (public.is_class_member(id) OR owner_id = public.my_profile_id() OR public.is_admin());

DROP POLICY IF EXISTS "classes_insert_authenticated" ON public.classes;
CREATE POLICY "classes_insert_authenticated" ON public.classes
FOR INSERT TO authenticated
WITH CHECK (owner_id = public.my_profile_id());

DROP POLICY IF EXISTS "classes_update_owner_or_admin" ON public.classes;
CREATE POLICY "classes_update_owner_or_admin" ON public.classes
FOR UPDATE TO authenticated
USING (owner_id = public.my_profile_id() OR public.is_class_admin(id) OR public.is_admin())
WITH CHECK (owner_id = public.my_profile_id() OR public.is_class_admin(id) OR public.is_admin());

DROP POLICY IF EXISTS "classes_delete_owner_or_admin" ON public.classes;
CREATE POLICY "classes_delete_owner_or_admin" ON public.classes
FOR DELETE TO authenticated
USING (owner_id = public.my_profile_id() OR public.is_admin());

-- Class Members
DROP POLICY IF EXISTS "class_members_select_member" ON public.class_members;
CREATE POLICY "class_members_select_member" ON public.class_members
FOR SELECT TO authenticated
USING (public.is_class_member(class_id) OR public.is_admin());

DROP POLICY IF EXISTS "class_members_delete_self_or_admin" ON public.class_members;
CREATE POLICY "class_members_delete_self_or_admin" ON public.class_members
FOR DELETE TO authenticated
USING (user_id = public.my_profile_id() OR public.is_class_admin(class_id) OR public.is_admin());

-- Class Invitations
DROP POLICY IF EXISTS "class_invitations_manage_admin" ON public.class_invitations;
CREATE POLICY "class_invitations_manage_admin" ON public.class_invitations
FOR ALL TO authenticated
USING (public.is_class_admin(class_id) OR public.is_admin())
WITH CHECK (public.is_class_admin(class_id) OR public.is_admin());

-- Study Groups
DROP POLICY IF EXISTS "study_groups_select_member_or_admin" ON public.study_groups;
CREATE POLICY "study_groups_select_member_or_admin" ON public.study_groups
FOR SELECT TO authenticated
USING (public.is_group_member(id) OR owner_id = public.my_profile_id() OR public.is_admin());

DROP POLICY IF EXISTS "study_groups_insert_owner" ON public.study_groups;
CREATE POLICY "study_groups_insert_owner" ON public.study_groups
FOR INSERT TO authenticated
WITH CHECK (owner_id = public.my_profile_id());

DROP POLICY IF EXISTS "study_groups_update_admin" ON public.study_groups;
CREATE POLICY "study_groups_update_admin" ON public.study_groups
FOR UPDATE TO authenticated
USING (owner_id = public.my_profile_id() OR public.is_group_admin(id) OR public.is_admin())
WITH CHECK (owner_id = public.my_profile_id() OR public.is_group_admin(id) OR public.is_admin());

DROP POLICY IF EXISTS "study_groups_delete_owner_or_admin" ON public.study_groups;
CREATE POLICY "study_groups_delete_owner_or_admin" ON public.study_groups
FOR DELETE TO authenticated
USING (owner_id = public.my_profile_id() OR public.is_admin());

-- Group Members
DROP POLICY IF EXISTS "group_members_select_member" ON public.group_members;
CREATE POLICY "group_members_select_member" ON public.group_members
FOR SELECT TO authenticated
USING (public.is_group_member(group_id) OR public.is_admin());

DROP POLICY IF EXISTS "group_members_delete_self_or_admin" ON public.group_members;
CREATE POLICY "group_members_delete_self_or_admin" ON public.group_members
FOR DELETE TO authenticated
USING (user_id = public.my_profile_id() OR public.is_group_admin(group_id) OR public.is_admin());

-- Group Invitations
DROP POLICY IF EXISTS "group_invitations_manage_admin" ON public.group_invitations;
CREATE POLICY "group_invitations_manage_admin" ON public.group_invitations
FOR ALL TO authenticated
USING (public.is_group_admin(group_id) OR invited_user_id = public.my_profile_id() OR public.is_admin())
WITH CHECK (public.is_group_admin(group_id) OR public.is_admin());

-- ==================== SOCIAL Y MENSAJERÍA ====================
-- Friendships
DROP POLICY IF EXISTS "friendships_own_parties" ON public.friendships;
CREATE POLICY "friendships_own_parties" ON public.friendships
FOR ALL TO authenticated
USING (requester_id = public.my_profile_id() OR addressee_id = public.my_profile_id())
WITH CHECK (
  (requester_id = public.my_profile_id() OR addressee_id = public.my_profile_id())
  AND NOT public.are_blocked(requester_id, addressee_id)
);

-- User Blocks
DROP POLICY IF EXISTS "user_blocks_own" ON public.user_blocks;
CREATE POLICY "user_blocks_own" ON public.user_blocks
FOR ALL TO authenticated
USING (blocker_id = public.my_profile_id())
WITH CHECK (blocker_id = public.my_profile_id());

-- Conversations
DROP POLICY IF EXISTS "conversations_select_member" ON public.conversations;
CREATE POLICY "conversations_select_member" ON public.conversations
FOR SELECT TO authenticated
USING (public.is_conversation_member(id));

-- Conversation Members
DROP POLICY IF EXISTS "conversation_members_select_member" ON public.conversation_members;
CREATE POLICY "conversation_members_select_member" ON public.conversation_members
FOR SELECT TO authenticated
USING (public.is_conversation_member(conversation_id));

DROP POLICY IF EXISTS "conversation_members_update_own_read" ON public.conversation_members;
CREATE POLICY "conversation_members_update_own_read" ON public.conversation_members
FOR UPDATE TO authenticated
USING (user_id = public.my_profile_id())
WITH CHECK (user_id = public.my_profile_id());

-- Messages
DROP POLICY IF EXISTS "messages_select_member" ON public.messages;
CREATE POLICY "messages_select_member" ON public.messages
FOR SELECT TO authenticated
USING (public.is_conversation_member(conversation_id));

DROP POLICY IF EXISTS "messages_insert_member" ON public.messages;
CREATE POLICY "messages_insert_member" ON public.messages
FOR INSERT TO authenticated
WITH CHECK (
  sender_id = public.my_profile_id()
  AND public.is_conversation_member(conversation_id)
);

-- ==================== GAMIFICACIÓN (SOLO LECTURA PARA USUARIOS) ====================
DROP POLICY IF EXISTS "achievements_public_read" ON public.achievements;
CREATE POLICY "achievements_public_read" ON public.achievements
FOR SELECT TO authenticated
USING (true);

DROP POLICY IF EXISTS "user_achievements_read_own_or_public" ON public.user_achievements;
CREATE POLICY "user_achievements_read_own_or_public" ON public.user_achievements
FOR SELECT TO authenticated
USING (true);

DROP POLICY IF EXISTS "missions_public_read" ON public.missions;
CREATE POLICY "missions_public_read" ON public.missions
FOR SELECT TO authenticated
USING (is_active = true OR public.is_admin());

DROP POLICY IF EXISTS "user_missions_own_read" ON public.user_missions;
CREATE POLICY "user_missions_own_read" ON public.user_missions
FOR SELECT TO authenticated
USING (user_id = public.my_profile_id());

DROP POLICY IF EXISTS "xp_transactions_own_read" ON public.xp_transactions;
CREATE POLICY "xp_transactions_own_read" ON public.xp_transactions
FOR SELECT TO authenticated
USING (user_id = public.my_profile_id() OR public.is_admin());

-- ==================== NOTIFICACIONES, MODERACIÓN Y SOPORTE ====================
-- Notifications
DROP POLICY IF EXISTS "notifications_own_manage" ON public.notifications;
CREATE POLICY "notifications_own_manage" ON public.notifications
FOR SELECT TO authenticated
USING (user_id = public.my_profile_id());

DROP POLICY IF EXISTS "notifications_own_update" ON public.notifications;
CREATE POLICY "notifications_own_update" ON public.notifications
FOR UPDATE TO authenticated
USING (user_id = public.my_profile_id())
WITH CHECK (user_id = public.my_profile_id());

DROP POLICY IF EXISTS "notifications_own_delete" ON public.notifications;
CREATE POLICY "notifications_own_delete" ON public.notifications
FOR DELETE TO authenticated
USING (user_id = public.my_profile_id());

-- Reports
DROP POLICY IF EXISTS "reports_insert_own" ON public.reports;
CREATE POLICY "reports_insert_own" ON public.reports
FOR INSERT TO authenticated
WITH CHECK (reporter_id = public.my_profile_id());

DROP POLICY IF EXISTS "reports_select_own_or_staff" ON public.reports;
CREATE POLICY "reports_select_own_or_staff" ON public.reports
FOR SELECT TO authenticated
USING (reporter_id = public.my_profile_id() OR public.is_staff());

DROP POLICY IF EXISTS "reports_update_staff" ON public.reports;
CREATE POLICY "reports_update_staff" ON public.reports
FOR UPDATE TO authenticated
USING (public.is_staff())
WITH CHECK (public.is_staff());

-- Moderation Actions
DROP POLICY IF EXISTS "moderation_actions_staff_only" ON public.moderation_actions;
CREATE POLICY "moderation_actions_staff_only" ON public.moderation_actions
FOR ALL TO authenticated
USING (public.is_staff())
WITH CHECK (public.is_staff());

-- Support Tickets
DROP POLICY IF EXISTS "support_tickets_own_or_staff" ON public.support_tickets;
CREATE POLICY "support_tickets_own_or_staff" ON public.support_tickets
FOR SELECT TO authenticated
USING (user_id = public.my_profile_id() OR public.is_staff());

DROP POLICY IF EXISTS "support_tickets_insert_own" ON public.support_tickets;
CREATE POLICY "support_tickets_insert_own" ON public.support_tickets
FOR INSERT TO authenticated
WITH CHECK (user_id = public.my_profile_id());

DROP POLICY IF EXISTS "support_tickets_update_staff" ON public.support_tickets;
CREATE POLICY "support_tickets_update_staff" ON public.support_tickets
FOR UPDATE TO authenticated
USING (public.is_staff())
WITH CHECK (public.is_staff());

-- Support Messages (oculta notas internas a estudiantes)
DROP POLICY IF EXISTS "support_messages_select_own_non_internal_or_staff" ON public.support_messages;
CREATE POLICY "support_messages_select_own_non_internal_or_staff" ON public.support_messages
FOR SELECT TO authenticated
USING (
  public.is_staff()
  OR (
    is_internal_note = false
    AND EXISTS (
      SELECT 1 FROM public.support_tickets st
      WHERE st.id = ticket_id AND st.user_id = public.my_profile_id()
    )
  )
);

DROP POLICY IF EXISTS "support_messages_insert_own_or_staff" ON public.support_messages;
CREATE POLICY "support_messages_insert_own_or_staff" ON public.support_messages
FOR INSERT TO authenticated
WITH CHECK (
  sender_id = public.my_profile_id()
  AND (
    public.is_staff()
    OR (
      is_internal_note = false
      AND EXISTS (
        SELECT 1 FROM public.support_tickets st
        WHERE st.id = ticket_id AND st.user_id = public.my_profile_id()
      )
    )
  )
);

-- Admin Logs & Platform Settings
DROP POLICY IF EXISTS "admin_logs_admin_only" ON public.admin_logs;
CREATE POLICY "admin_logs_admin_only" ON public.admin_logs
FOR ALL TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "platform_settings_read_all_write_admin" ON public.platform_settings;
CREATE POLICY "platform_settings_read_all_write_admin" ON public.platform_settings
FOR SELECT TO authenticated
USING (true);

DROP POLICY IF EXISTS "platform_settings_admin_write" ON public.platform_settings;
CREATE POLICY "platform_settings_admin_write" ON public.platform_settings
FOR ALL TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

-- Uploaded Files
DROP POLICY IF EXISTS "uploaded_files_own_or_admin" ON public.uploaded_files;
CREATE POLICY "uploaded_files_own_or_admin" ON public.uploaded_files
FOR ALL TO authenticated
USING (owner_id = public.my_profile_id() OR public.is_admin())
WITH CHECK (owner_id = public.my_profile_id() OR public.is_admin());
