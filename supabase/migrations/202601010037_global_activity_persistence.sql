-- Migration 0037: Global Activity Persistence System

CREATE TABLE IF NOT EXISTS public.user_active_activities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  activity_key text NOT NULL,
  kind text NOT NULL,
  resource_id text NOT NULL DEFAULT '',
  title text NOT NULL DEFAULT '',
  subtitle text NOT NULL DEFAULT '',
  route text NOT NULL DEFAULT 'dashboard',
  sub_tab text,
  status text NOT NULL DEFAULT 'ACTIVE',
  session_id text NOT NULL DEFAULT '',
  active_tab_id text NOT NULL DEFAULT '',
  state_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  started_at timestamptz NOT NULL DEFAULT now(),
  last_heartbeat_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS user_active_activities_user_key_uidx
  ON public.user_active_activities(user_id, activity_key);

CREATE INDEX IF NOT EXISTS user_active_activities_user_status_idx
  ON public.user_active_activities(user_id, status, updated_at DESC);

CREATE INDEX IF NOT EXISTS user_active_activities_expires_idx
  ON public.user_active_activities(expires_at);

ALTER TABLE public.user_active_activities ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS user_active_activities_owner_policy ON public.user_active_activities;
CREATE POLICY user_active_activities_owner_policy ON public.user_active_activities
  FOR ALL TO authenticated
  USING (user_id = public.my_profile_id() OR user_id = auth.uid())
  WITH CHECK (user_id = public.my_profile_id() OR user_id = auth.uid());
