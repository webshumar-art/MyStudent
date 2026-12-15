-- MyStudent Supabase Migration 0006: FASE B — Comunidad (Publicaciones, Comentarios, Reacciones, Apuntes Compartidos, Encuestas, Eventos)

-- 1. Visibilidad explícita en apuntes (por defecto PRIVATE; nunca público accidentalmente)
ALTER TABLE public.notes
  ADD COLUMN IF NOT EXISTS visibility text NOT NULL DEFAULT 'PRIVATE'
  CHECK (visibility IN ('PRIVATE', 'SHARED'));

-- 2. Apuntes compartidos con amigos, grupos o clases
CREATE TABLE IF NOT EXISTS public.note_shares (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  note_id uuid NOT NULL REFERENCES public.notes(id) ON DELETE CASCADE,
  owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  share_target_type text NOT NULL CHECK (share_target_type IN ('USER', 'GROUP', 'CLASS')),
  target_id uuid NOT NULL,
  permission text NOT NULL DEFAULT 'READ_ONLY' CHECK (permission IN ('READ_ONLY', 'DOWNLOAD')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS note_shares_unique_target_idx
  ON public.note_shares (note_id, share_target_type, target_id);
CREATE INDEX IF NOT EXISTS note_shares_target_idx
  ON public.note_shares (share_target_type, target_id);

-- 3. Publicaciones del muro de actividad
CREATE TABLE IF NOT EXISTS public.posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  scope_type text NOT NULL CHECK (scope_type IN ('GLOBAL', 'FRIENDS', 'PRIVATE', 'GROUP', 'CLASS')),
  group_id uuid REFERENCES public.study_groups(id) ON DELETE CASCADE,
  class_id uuid REFERENCES public.classes(id) ON DELETE CASCADE,
  content text NOT NULL,
  image_url text,
  attachment_url text,
  attachment_name text,
  is_pinned boolean NOT NULL DEFAULT false,
  is_deleted boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT posts_scope_integrity_chk CHECK (
    (scope_type = 'GROUP' AND group_id IS NOT NULL AND class_id IS NULL)
    OR (scope_type = 'CLASS' AND class_id IS NOT NULL AND group_id IS NULL)
    OR (scope_type IN ('GLOBAL', 'FRIENDS', 'PRIVATE') AND group_id IS NULL AND class_id IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS posts_scope_created_idx
  ON public.posts (scope_type, created_at DESC);
CREATE INDEX IF NOT EXISTS posts_author_created_idx
  ON public.posts (author_id, created_at DESC);
CREATE INDEX IF NOT EXISTS posts_group_created_idx
  ON public.posts (group_id, created_at DESC) WHERE group_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS posts_class_created_idx
  ON public.posts (class_id, created_at DESC) WHERE class_id IS NOT NULL;

-- 4. Comentarios y respuestas en publicaciones
CREATE TABLE IF NOT EXISTS public.post_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  parent_comment_id uuid REFERENCES public.post_comments(id) ON DELETE CASCADE,
  content text NOT NULL,
  is_edited boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS post_comments_post_created_idx
  ON public.post_comments (post_id, created_at ASC);

-- 5. Reacciones únicas por usuario y publicación
CREATE TABLE IF NOT EXISTS public.post_reactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reaction_type text NOT NULL CHECK (reaction_type IN ('LIKE', 'LOVE', 'INTERESTING', 'USEFUL')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS post_reactions_user_post_unique_idx
  ON public.post_reactions (post_id, user_id);

-- 6. Encuestas en grupos y clases
CREATE TABLE IF NOT EXISTS public.polls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  scope_type text NOT NULL CHECK (scope_type IN ('GROUP', 'CLASS')),
  group_id uuid REFERENCES public.study_groups(id) ON DELETE CASCADE,
  class_id uuid REFERENCES public.classes(id) ON DELETE CASCADE,
  question text NOT NULL,
  is_anonymous boolean NOT NULL DEFAULT false,
  allow_multiple boolean NOT NULL DEFAULT false,
  closes_at timestamptz,
  is_closed boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT polls_scope_integrity_chk CHECK (
    (scope_type = 'GROUP' AND group_id IS NOT NULL AND class_id IS NULL)
    OR (scope_type = 'CLASS' AND class_id IS NOT NULL AND group_id IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS polls_group_created_idx ON public.polls (group_id, created_at DESC) WHERE group_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS polls_class_created_idx ON public.polls (class_id, created_at DESC) WHERE class_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.poll_options (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  poll_id uuid NOT NULL REFERENCES public.polls(id) ON DELETE CASCADE,
  label text NOT NULL,
  position integer NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS poll_options_poll_pos_idx ON public.poll_options (poll_id, position);

CREATE TABLE IF NOT EXISTS public.poll_votes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  poll_id uuid NOT NULL REFERENCES public.polls(id) ON DELETE CASCADE,
  option_id uuid NOT NULL REFERENCES public.poll_options(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS poll_votes_unique_option_idx
  ON public.poll_votes (poll_id, user_id, option_id);
CREATE INDEX IF NOT EXISTS poll_votes_poll_idx ON public.poll_votes (poll_id);

-- Trigger de integridad para votos únicos cuando allow_multiple = false y encuesta abierta
CREATE OR REPLACE FUNCTION public.enforce_poll_vote_rules()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_poll RECORD;
  v_option_poll uuid;
BEGIN
  SELECT id, is_closed, closes_at, allow_multiple INTO v_poll
  FROM public.polls WHERE id = NEW.poll_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Encuesta no encontrada.';
  END IF;

  IF v_poll.is_closed OR (v_poll.closes_at IS NOT NULL AND v_poll.closes_at <= now()) THEN
    RAISE EXCEPTION 'Esta encuesta ya está cerrada.';
  END IF;

  SELECT poll_id INTO v_option_poll FROM public.poll_options WHERE id = NEW.option_id;
  IF v_option_poll IS DISTINCT FROM NEW.poll_id THEN
    RAISE EXCEPTION 'La opción seleccionada no pertenece a la encuesta.';
  END IF;

  IF v_poll.allow_multiple = false AND EXISTS (
    SELECT 1 FROM public.poll_votes
    WHERE poll_id = NEW.poll_id AND user_id = NEW.user_id
  ) THEN
    RAISE EXCEPTION 'Esta encuesta solo permite un voto por usuario.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_poll_vote_rules ON public.poll_votes;
CREATE TRIGGER trg_enforce_poll_vote_rules
BEFORE INSERT ON public.poll_votes
FOR EACH ROW EXECUTE FUNCTION public.enforce_poll_vote_rules();

-- 7. Eventos y actividades entre estudiantes
CREATE TABLE IF NOT EXISTS public.community_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  creator_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  scope_type text NOT NULL CHECK (scope_type IN ('FRIENDS', 'GROUP', 'CLASS')),
  group_id uuid REFERENCES public.study_groups(id) ON DELETE CASCADE,
  class_id uuid REFERENCES public.classes(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  starts_at timestamptz NOT NULL,
  ends_at timestamptz,
  location text NOT NULL DEFAULT '',
  image_url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT community_events_scope_chk CHECK (
    (scope_type = 'GROUP' AND group_id IS NOT NULL AND class_id IS NULL)
    OR (scope_type = 'CLASS' AND class_id IS NOT NULL AND group_id IS NULL)
    OR (scope_type = 'FRIENDS' AND group_id IS NULL AND class_id IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS community_events_starts_idx ON public.community_events (starts_at ASC);

CREATE TABLE IF NOT EXISTS public.community_event_participants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.community_events(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'GOING' CHECK (status IN ('GOING', 'MAYBE', 'NOT_GOING')),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS community_event_participants_unique_idx
  ON public.community_event_participants (event_id, user_id);

-- 8. Funciones auxiliares RLS para Comunidad y Apuntes compartidos
CREATE OR REPLACE FUNCTION public.is_accepted_friend(p_user_a uuid, p_user_b uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.friendships
    WHERE status = 'ACCEPTED'
      AND (
        (requester_id = p_user_a AND addressee_id = p_user_b)
        OR (requester_id = p_user_b AND addressee_id = p_user_a)
      )
  ) AND NOT public.are_blocked(p_user_a, p_user_b);
$$;

CREATE OR REPLACE FUNCTION public.can_view_post(p_post_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.posts p
    WHERE p.id = p_post_id
      AND p.is_deleted = false
      AND (
        p.author_id = public.my_profile_id()
        OR (
          NOT public.are_blocked(p.author_id, public.my_profile_id())
          AND (
            p.scope_type = 'GLOBAL'
            OR (p.scope_type = 'FRIENDS' AND public.is_accepted_friend(p.author_id, public.my_profile_id()))
            OR (p.scope_type = 'GROUP' AND public.is_group_member(p.group_id))
            OR (p.scope_type = 'CLASS' AND public.is_class_member(p.class_id))
          )
        )
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.can_view_note(p_note_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.notes n
    WHERE n.id = p_note_id
      AND (
        n.user_id = public.my_profile_id()
        OR (
          n.visibility = 'SHARED'
          AND NOT public.are_blocked(n.user_id, public.my_profile_id())
          AND EXISTS (
            SELECT 1 FROM public.note_shares ns
            WHERE ns.note_id = n.id
              AND (
                (ns.share_target_type = 'USER' AND ns.target_id = public.my_profile_id())
                OR (ns.share_target_type = 'GROUP' AND public.is_group_member(ns.target_id))
                OR (ns.share_target_type = 'CLASS' AND public.is_class_member(ns.target_id))
              )
          )
        )
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.can_access_poll(p_poll_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.polls p
    WHERE p.id = p_poll_id
      AND (
        (p.scope_type = 'GROUP' AND public.is_group_member(p.group_id))
        OR (p.scope_type = 'CLASS' AND public.is_class_member(p.class_id))
        OR public.is_admin()
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.can_access_event(p_event_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.community_events ev
    WHERE ev.id = p_event_id
      AND (
        ev.creator_id = public.my_profile_id()
        OR (
          NOT public.are_blocked(ev.creator_id, public.my_profile_id())
          AND (
            (ev.scope_type = 'FRIENDS' AND public.is_accepted_friend(ev.creator_id, public.my_profile_id()))
            OR (ev.scope_type = 'GROUP' AND public.is_group_member(ev.group_id))
            OR (ev.scope_type = 'CLASS' AND public.is_class_member(ev.class_id))
          )
        )
      )
  );
$$;

-- 9. Activar RLS y políticas estrictas
ALTER TABLE public.note_shares ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.post_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.post_reactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.polls ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.poll_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.poll_votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_event_participants ENABLE ROW LEVEL SECURITY;

-- Notes: actualizar SELECT para incluir apuntes compartidos explícitamente, manteniendo escritura solo para el propietario
DROP POLICY IF EXISTS "notes_own_all" ON public.notes;
DROP POLICY IF EXISTS "notes_select_own_or_shared" ON public.notes;
CREATE POLICY "notes_select_own_or_shared" ON public.notes
FOR SELECT TO authenticated
USING (public.can_view_note(id));

DROP POLICY IF EXISTS "notes_insert_own" ON public.notes;
CREATE POLICY "notes_insert_own" ON public.notes
FOR INSERT TO authenticated
WITH CHECK (user_id = public.my_profile_id());

DROP POLICY IF EXISTS "notes_update_own" ON public.notes;
CREATE POLICY "notes_update_own" ON public.notes
FOR UPDATE TO authenticated
USING (user_id = public.my_profile_id())
WITH CHECK (user_id = public.my_profile_id());

DROP POLICY IF EXISTS "notes_delete_own" ON public.notes;
CREATE POLICY "notes_delete_own" ON public.notes
FOR DELETE TO authenticated
USING (user_id = public.my_profile_id());

-- Note Shares
DROP POLICY IF EXISTS "note_shares_owner_manage" ON public.note_shares;
CREATE POLICY "note_shares_owner_manage" ON public.note_shares
FOR ALL TO authenticated
USING (
  owner_id = public.my_profile_id()
  OR (share_target_type = 'USER' AND target_id = public.my_profile_id())
  OR (share_target_type = 'GROUP' AND public.is_group_member(target_id))
  OR (share_target_type = 'CLASS' AND public.is_class_member(target_id))
)
WITH CHECK (
  owner_id = public.my_profile_id()
  AND EXISTS (
    SELECT 1 FROM public.notes n WHERE n.id = note_id AND n.user_id = public.my_profile_id()
  )
);

-- Posts
DROP POLICY IF EXISTS "posts_select_visible" ON public.posts;
CREATE POLICY "posts_select_visible" ON public.posts
FOR SELECT TO authenticated
USING (public.can_view_post(id) OR public.is_staff());

DROP POLICY IF EXISTS "posts_insert_own" ON public.posts;
CREATE POLICY "posts_insert_own" ON public.posts
FOR INSERT TO authenticated
WITH CHECK (
  author_id = public.my_profile_id()
  AND (
    scope_type IN ('GLOBAL', 'FRIENDS', 'PRIVATE')
    OR (scope_type = 'GROUP' AND public.is_group_member(group_id))
    OR (scope_type = 'CLASS' AND public.is_class_member(class_id))
  )
);

DROP POLICY IF EXISTS "posts_update_own_or_staff" ON public.posts;
CREATE POLICY "posts_update_own_or_staff" ON public.posts
FOR UPDATE TO authenticated
USING (author_id = public.my_profile_id() OR public.is_staff())
WITH CHECK (author_id = public.my_profile_id() OR public.is_staff());

DROP POLICY IF EXISTS "posts_delete_own_or_staff" ON public.posts;
CREATE POLICY "posts_delete_own_or_staff" ON public.posts
FOR DELETE TO authenticated
USING (author_id = public.my_profile_id() OR public.is_staff());

-- Post Comments
DROP POLICY IF EXISTS "post_comments_select_visible" ON public.post_comments;
CREATE POLICY "post_comments_select_visible" ON public.post_comments
FOR SELECT TO authenticated
USING (public.can_view_post(post_id) OR public.is_staff());

DROP POLICY IF EXISTS "post_comments_insert_visible" ON public.post_comments;
CREATE POLICY "post_comments_insert_visible" ON public.post_comments
FOR INSERT TO authenticated
WITH CHECK (author_id = public.my_profile_id() AND public.can_view_post(post_id));

DROP POLICY IF EXISTS "post_comments_update_own" ON public.post_comments;
CREATE POLICY "post_comments_update_own" ON public.post_comments
FOR UPDATE TO authenticated
USING (author_id = public.my_profile_id())
WITH CHECK (author_id = public.my_profile_id());

DROP POLICY IF EXISTS "post_comments_delete_own_or_staff" ON public.post_comments;
CREATE POLICY "post_comments_delete_own_or_staff" ON public.post_comments
FOR DELETE TO authenticated
USING (author_id = public.my_profile_id() OR public.is_staff());

-- Post Reactions
DROP POLICY IF EXISTS "post_reactions_select_visible" ON public.post_reactions;
CREATE POLICY "post_reactions_select_visible" ON public.post_reactions
FOR SELECT TO authenticated
USING (public.can_view_post(post_id));

DROP POLICY IF EXISTS "post_reactions_manage_own" ON public.post_reactions;
CREATE POLICY "post_reactions_manage_own" ON public.post_reactions
FOR ALL TO authenticated
USING (user_id = public.my_profile_id())
WITH CHECK (user_id = public.my_profile_id() AND public.can_view_post(post_id));

-- Polls & Options
DROP POLICY IF EXISTS "polls_select_member" ON public.polls;
CREATE POLICY "polls_select_member" ON public.polls
FOR SELECT TO authenticated
USING (public.can_access_poll(id));

DROP POLICY IF EXISTS "polls_insert_member" ON public.polls;
CREATE POLICY "polls_insert_member" ON public.polls
FOR INSERT TO authenticated
WITH CHECK (
  author_id = public.my_profile_id()
  AND (
    (scope_type = 'GROUP' AND public.is_group_member(group_id))
    OR (scope_type = 'CLASS' AND public.is_class_member(class_id))
  )
);

DROP POLICY IF EXISTS "polls_update_author_or_admin" ON public.polls;
CREATE POLICY "polls_update_author_or_admin" ON public.polls
FOR UPDATE TO authenticated
USING (
  author_id = public.my_profile_id()
  OR (scope_type = 'GROUP' AND public.is_group_admin(group_id))
  OR (scope_type = 'CLASS' AND public.is_class_admin(class_id))
  OR public.is_admin()
)
WITH CHECK (
  author_id = public.my_profile_id()
  OR (scope_type = 'GROUP' AND public.is_group_admin(group_id))
  OR (scope_type = 'CLASS' AND public.is_class_admin(class_id))
  OR public.is_admin()
);

DROP POLICY IF EXISTS "polls_delete_author_or_admin" ON public.polls;
CREATE POLICY "polls_delete_author_or_admin" ON public.polls
FOR DELETE TO authenticated
USING (
  author_id = public.my_profile_id()
  OR (scope_type = 'GROUP' AND public.is_group_admin(group_id))
  OR (scope_type = 'CLASS' AND public.is_class_admin(class_id))
  OR public.is_admin()
);

DROP POLICY IF EXISTS "poll_options_select_member" ON public.poll_options;
CREATE POLICY "poll_options_select_member" ON public.poll_options
FOR SELECT TO authenticated
USING (public.can_access_poll(poll_id));

DROP POLICY IF EXISTS "poll_options_insert_author" ON public.poll_options;
CREATE POLICY "poll_options_insert_author" ON public.poll_options
FOR INSERT TO authenticated
WITH CHECK (
  EXISTS (SELECT 1 FROM public.polls p WHERE p.id = poll_id AND p.author_id = public.my_profile_id())
);

-- Poll Votes (protege privacidad de votantes cuando is_anonymous = true)
DROP POLICY IF EXISTS "poll_votes_select_privacy_safe" ON public.poll_votes;
CREATE POLICY "poll_votes_select_privacy_safe" ON public.poll_votes
FOR SELECT TO authenticated
USING (
  user_id = public.my_profile_id()
  OR (
    public.can_access_poll(poll_id)
    AND EXISTS (SELECT 1 FROM public.polls p WHERE p.id = poll_id AND p.is_anonymous = false)
  )
);

DROP POLICY IF EXISTS "poll_votes_insert_own" ON public.poll_votes;
CREATE POLICY "poll_votes_insert_own" ON public.poll_votes
FOR INSERT TO authenticated
WITH CHECK (user_id = public.my_profile_id() AND public.can_access_poll(poll_id));

DROP POLICY IF EXISTS "poll_votes_delete_own" ON public.poll_votes;
CREATE POLICY "poll_votes_delete_own" ON public.poll_votes
FOR DELETE TO authenticated
USING (user_id = public.my_profile_id());

-- Community Events & Participants
DROP POLICY IF EXISTS "community_events_select_visible" ON public.community_events;
CREATE POLICY "community_events_select_visible" ON public.community_events
FOR SELECT TO authenticated
USING (public.can_access_event(id) OR public.is_staff());

DROP POLICY IF EXISTS "community_events_insert_member" ON public.community_events;
CREATE POLICY "community_events_insert_member" ON public.community_events
FOR INSERT TO authenticated
WITH CHECK (
  creator_id = public.my_profile_id()
  AND (
    scope_type = 'FRIENDS'
    OR (scope_type = 'GROUP' AND public.is_group_member(group_id))
    OR (scope_type = 'CLASS' AND public.is_class_member(class_id))
  )
);

DROP POLICY IF EXISTS "community_events_update_creator" ON public.community_events;
CREATE POLICY "community_events_update_creator" ON public.community_events
FOR UPDATE TO authenticated
USING (creator_id = public.my_profile_id() OR public.is_admin())
WITH CHECK (creator_id = public.my_profile_id() OR public.is_admin());

DROP POLICY IF EXISTS "community_events_delete_creator" ON public.community_events;
CREATE POLICY "community_events_delete_creator" ON public.community_events
FOR DELETE TO authenticated
USING (creator_id = public.my_profile_id() OR public.is_staff());

DROP POLICY IF EXISTS "community_event_participants_select" ON public.community_event_participants;
CREATE POLICY "community_event_participants_select" ON public.community_event_participants
FOR SELECT TO authenticated
USING (public.can_access_event(event_id));

DROP POLICY IF EXISTS "community_event_participants_manage_own" ON public.community_event_participants;
CREATE POLICY "community_event_participants_manage_own" ON public.community_event_participants
FOR ALL TO authenticated
USING (user_id = public.my_profile_id())
WITH CHECK (user_id = public.my_profile_id() AND public.can_access_event(event_id));

-- 10. Triggers updated_at
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'posts',
    'post_comments',
    'post_reactions',
    'polls',
    'community_events',
    'community_event_participants'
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
