-- MyStudent Migration 0030: MyStudent Creator Program
-- Additive, idempotent migration integrating Creator ranks, applications, invitations,
-- privacy-safe promotion attribution, creator events, featured posts, communications, and audit logs.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Creator Invitations (Admin-managed invites for existing or external creators)
CREATE TABLE IF NOT EXISTS public.creator_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL,
  token text NOT NULL,
  invite_target_type text NOT NULL DEFAULT 'EXISTING_USER', -- EXISTING_USER | EXTERNAL
  invited_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  invited_email text NOT NULL DEFAULT '',
  invited_name text NOT NULL DEFAULT '',
  initial_rank text NOT NULL DEFAULT 'CREATOR', -- CREATOR | CREATOR_PLUS | CREATOR_PARTNER
  status text NOT NULL DEFAULT 'PENDING', -- PENDING | ACCEPTED | REVOKED | EXPIRED
  note text NOT NULL DEFAULT '',
  internal_notes text NOT NULL DEFAULT '',
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  accepted_by_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  accepted_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS creator_invitations_code_idx
  ON public.creator_invitations (upper(code));
CREATE UNIQUE INDEX IF NOT EXISTS creator_invitations_token_idx
  ON public.creator_invitations (token);
CREATE INDEX IF NOT EXISTS creator_invitations_status_idx
  ON public.creator_invitations (status, created_at DESC);

-- 2. Creator Applications (Public/authenticated requests + invite-linked reviews)
CREATE TABLE IF NOT EXISTS public.creator_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  invitation_id uuid REFERENCES public.creator_invitations(id) ON DELETE SET NULL,
  creator_name text NOT NULL,
  applicant_username text NOT NULL DEFAULT '',
  contact_email text NOT NULL DEFAULT '',
  social_links_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  content_topic text NOT NULL DEFAULT '',
  bio text NOT NULL DEFAULT '',
  approx_audience text NOT NULL DEFAULT '',
  collaboration_proposal text NOT NULL DEFAULT '',
  terms_accepted boolean NOT NULL DEFAULT false,
  terms_version text NOT NULL DEFAULT 'v1.0',
  status text NOT NULL DEFAULT 'PENDING', -- PENDING | IN_REVIEW | APPROVED | REJECTED | WITHDRAWN | SUSPENDED
  reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  internal_notes text NOT NULL DEFAULT '',
  public_feedback text NOT NULL DEFAULT '',
  submitted_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS creator_applications_user_idx
  ON public.creator_applications (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS creator_applications_status_idx
  ON public.creator_applications (status, submitted_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS creator_applications_one_active_per_user_idx
  ON public.creator_applications (user_id)
  WHERE status IN ('PENDING', 'IN_REVIEW');

-- 3. Creator Memberships (Active/Suspended/Ended creator profiles + centralized rank)
CREATE TABLE IF NOT EXISTS public.creator_memberships (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  rank text NOT NULL DEFAULT 'CREATOR', -- CREATOR | CREATOR_PLUS | CREATOR_PARTNER
  status text NOT NULL DEFAULT 'ACTIVE', -- ACTIVE | SUSPENDED | ENDED
  promo_code text NOT NULL,
  share_token text NOT NULL,
  terms_accepted_at timestamptz NOT NULL DEFAULT now(),
  terms_version text NOT NULL DEFAULT 'v1.0',
  accepted_terms_summary text NOT NULL DEFAULT '',
  joined_at timestamptz NOT NULL DEFAULT now(),
  suspended_at timestamptz,
  ended_at timestamptz,
  suspension_reason text NOT NULL DEFAULT '',
  internal_notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS creator_memberships_promo_code_idx
  ON public.creator_memberships (upper(promo_code));
CREATE UNIQUE INDEX IF NOT EXISTS creator_memberships_share_token_idx
  ON public.creator_memberships (share_token);
CREATE INDEX IF NOT EXISTS creator_memberships_status_rank_idx
  ON public.creator_memberships (status, rank, joined_at DESC);

-- 4. Creator Rank & Status History
CREATE TABLE IF NOT EXISTS public.creator_rank_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  creator_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  previous_rank text,
  new_rank text NOT NULL,
  previous_status text,
  new_status text NOT NULL,
  changed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  reason text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS creator_rank_history_creator_idx
  ON public.creator_rank_history (creator_user_id, created_at DESC);

-- 5. Privacy-Safe Promo Visits (Daily salted SHA-256 fingerprint, zero PII/IP stored)
CREATE TABLE IF NOT EXISTS public.creator_promo_visits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  creator_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  promo_code text NOT NULL,
  visitor_fingerprint_hash text NOT NULL,
  visit_date text NOT NULL, -- YYYY-MM-DD
  hit_count integer NOT NULL DEFAULT 1,
  source_path text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS creator_promo_visits_daily_unique_idx
  ON public.creator_promo_visits (creator_user_id, visitor_fingerprint_hash, visit_date);
CREATE INDEX IF NOT EXISTS creator_promo_visits_creator_date_idx
  ON public.creator_promo_visits (creator_user_id, visit_date DESC);

-- 6. Attributed Creator Signups (1 user max once, self-attribution blocked server-side)
CREATE TABLE IF NOT EXISTS public.creator_referrals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  creator_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  referred_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  promo_code text NOT NULL,
  onboarding_completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS creator_referrals_referred_unique_idx
  ON public.creator_referrals (referred_user_id);
CREATE INDEX IF NOT EXISTS creator_referrals_creator_created_idx
  ON public.creator_referrals (creator_user_id, created_at DESC);

-- 7. Creator Events (Proposals & Admin-approved events linked to community_events)
CREATE TABLE IF NOT EXISTS public.creator_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  creator_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  linked_community_event_id uuid REFERENCES public.community_events(id) ON DELETE SET NULL,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  event_type text NOT NULL DEFAULT 'STUDY_LIVE', -- STUDY_LIVE | WORKSHOP | CHALLENGE | MEETUP | SPECIAL
  category text NOT NULL DEFAULT 'Comunidad',
  location text NOT NULL DEFAULT 'Online en MyStudent',
  starts_at timestamptz NOT NULL,
  ends_at timestamptz,
  max_participants integer,
  status text NOT NULL DEFAULT 'PENDING_APPROVAL', -- PENDING_APPROVAL | APPROVED | REJECTED | CANCELLED
  review_note text NOT NULL DEFAULT '',
  approved_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS creator_events_creator_status_idx
  ON public.creator_events (creator_user_id, status, starts_at DESC);
CREATE INDEX IF NOT EXISTS creator_events_status_starts_idx
  ON public.creator_events (status, starts_at ASC);

-- 8. Creator Featured Posts (Nominations of own GLOBAL posts reviewed by Admin)
CREATE TABLE IF NOT EXISTS public.creator_featured_posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  creator_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  post_id uuid NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  pitch_note text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'PENDING', -- PENDING | APPROVED | REJECTED | WITHDRAWN | REMOVED
  priority_boost integer NOT NULL DEFAULT 1,
  featured_until timestamptz,
  reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  review_note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS creator_featured_posts_one_active_idx
  ON public.creator_featured_posts (post_id)
  WHERE status IN ('PENDING', 'APPROVED');
CREATE INDEX IF NOT EXISTS creator_featured_posts_status_idx
  ON public.creator_featured_posts (status, priority_boost DESC, created_at DESC);

-- 9. Creator Communications (Segmented team announcements & notices)
CREATE TABLE IF NOT EXISTS public.creator_communications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  target_audience text NOT NULL DEFAULT 'ALL', -- ALL | CREATOR | CREATOR_PLUS | CREATOR_PARTNER | SELECTED
  target_user_ids_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  sender_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  subject text NOT NULL,
  body text NOT NULL,
  comm_type text NOT NULL DEFAULT 'ANNOUNCEMENT', -- ANNOUNCEMENT | TEAM_MESSAGE | COLLAB_NOTICE | PROGRAM_NEWS
  link_path text NOT NULL DEFAULT '/creator',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS creator_communications_created_idx
  ON public.creator_communications (created_at DESC);

-- 10. Creator Suggestions / Team Contact Messages
CREATE TABLE IF NOT EXISTS public.creator_suggestions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  creator_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  subject text NOT NULL,
  message text NOT NULL,
  status text NOT NULL DEFAULT 'OPEN', -- OPEN | REPLIED | CLOSED
  admin_reply text NOT NULL DEFAULT '',
  replied_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  replied_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS creator_suggestions_creator_idx
  ON public.creator_suggestions (creator_user_id, created_at DESC);

-- 11. Creator Program Audit Logs
CREATE TABLE IF NOT EXISTS public.creator_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_role text NOT NULL DEFAULT 'ADMIN',
  action_type text NOT NULL,
  target_creator_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  entity_type text NOT NULL DEFAULT 'CREATOR',
  entity_id text,
  summary text NOT NULL DEFAULT '',
  changes_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS creator_audit_logs_created_idx
  ON public.creator_audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS creator_audit_logs_target_idx
  ON public.creator_audit_logs (target_creator_id, created_at DESC);

-- Enable Row Level Security (strict ownership & admin guards)
ALTER TABLE public.creator_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.creator_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.creator_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.creator_rank_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.creator_promo_visits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.creator_referrals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.creator_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.creator_featured_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.creator_communications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.creator_suggestions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.creator_audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "creator_invitations_admin_only" ON public.creator_invitations;
CREATE POLICY "creator_invitations_admin_only" ON public.creator_invitations
FOR ALL TO authenticated
USING (public.is_admin() OR invited_user_id = public.my_profile_id())
WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "creator_applications_own_or_admin" ON public.creator_applications;
CREATE POLICY "creator_applications_own_or_admin" ON public.creator_applications
FOR SELECT TO authenticated
USING (user_id = public.my_profile_id() OR public.is_admin());

DROP POLICY IF EXISTS "creator_applications_insert_own" ON public.creator_applications;
CREATE POLICY "creator_applications_insert_own" ON public.creator_applications
FOR INSERT TO authenticated
WITH CHECK (user_id = public.my_profile_id());

DROP POLICY IF EXISTS "creator_applications_admin_manage" ON public.creator_applications;
CREATE POLICY "creator_applications_admin_manage" ON public.creator_applications
FOR ALL TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "creator_memberships_read_active_or_admin" ON public.creator_memberships;
CREATE POLICY "creator_memberships_read_active_or_admin" ON public.creator_memberships
FOR SELECT TO authenticated
USING (status = 'ACTIVE' OR user_id = public.my_profile_id() OR public.is_admin());

DROP POLICY IF EXISTS "creator_memberships_admin_write" ON public.creator_memberships;
CREATE POLICY "creator_memberships_admin_write" ON public.creator_memberships
FOR ALL TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "creator_rank_history_own_or_admin" ON public.creator_rank_history;
CREATE POLICY "creator_rank_history_own_or_admin" ON public.creator_rank_history
FOR SELECT TO authenticated
USING (creator_user_id = public.my_profile_id() OR public.is_admin());

DROP POLICY IF EXISTS "creator_promo_visits_own_or_admin" ON public.creator_promo_visits;
CREATE POLICY "creator_promo_visits_own_or_admin" ON public.creator_promo_visits
FOR SELECT TO authenticated
USING (creator_user_id = public.my_profile_id() OR public.is_admin());

DROP POLICY IF EXISTS "creator_referrals_own_creator_or_admin" ON public.creator_referrals;
CREATE POLICY "creator_referrals_own_creator_or_admin" ON public.creator_referrals
FOR SELECT TO authenticated
USING (creator_user_id = public.my_profile_id() OR public.is_admin());

DROP POLICY IF EXISTS "creator_events_read_approved_own_or_admin" ON public.creator_events;
CREATE POLICY "creator_events_read_approved_own_or_admin" ON public.creator_events
FOR SELECT TO authenticated
USING (status = 'APPROVED' OR creator_user_id = public.my_profile_id() OR public.is_admin());

DROP POLICY IF EXISTS "creator_featured_posts_read_approved_own_or_admin" ON public.creator_featured_posts;
CREATE POLICY "creator_featured_posts_read_approved_own_or_admin" ON public.creator_featured_posts
FOR SELECT TO authenticated
USING (status = 'APPROVED' OR creator_user_id = public.my_profile_id() OR public.is_admin());

DROP POLICY IF EXISTS "creator_communications_admin_or_target" ON public.creator_communications;
CREATE POLICY "creator_communications_admin_or_target" ON public.creator_communications
FOR SELECT TO authenticated
USING (
  public.is_admin()
  OR EXISTS (
    SELECT 1 FROM public.creator_memberships cm
    WHERE cm.user_id = public.my_profile_id()
      AND cm.status = 'ACTIVE'
  )
);

DROP POLICY IF EXISTS "creator_suggestions_own_or_admin" ON public.creator_suggestions;
CREATE POLICY "creator_suggestions_own_or_admin" ON public.creator_suggestions
FOR ALL TO authenticated
USING (creator_user_id = public.my_profile_id() OR public.is_admin())
WITH CHECK (creator_user_id = public.my_profile_id() OR public.is_admin());

DROP POLICY IF EXISTS "creator_audit_logs_admin_only" ON public.creator_audit_logs;
CREATE POLICY "creator_audit_logs_admin_only" ON public.creator_audit_logs
FOR ALL TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

-- updated_at triggers
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'creator_invitations',
    'creator_applications',
    'creator_memberships',
    'creator_promo_visits',
    'creator_events',
    'creator_featured_posts',
    'creator_suggestions'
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
