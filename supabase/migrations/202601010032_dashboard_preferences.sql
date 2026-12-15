-- MyStudent 3.0 Migration 0032: User Dashboard Layout Preferences & Templates
-- Additive, reversible schema with strict owner-only RLS policies.

CREATE TABLE IF NOT EXISTS public.user_dashboard_preferences (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  template_id text NOT NULL DEFAULT 'default',
  columns_desktop integer NOT NULL DEFAULT 3 CHECK (columns_desktop BETWEEN 2 AND 4),
  widgets_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.user_dashboard_preferences ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS user_dashboard_preferences_own_all ON public.user_dashboard_preferences;
CREATE POLICY user_dashboard_preferences_own_all
  ON public.user_dashboard_preferences
  FOR ALL
  TO authenticated
  USING (user_id = public.my_profile_id() OR user_id = auth.uid())
  WITH CHECK (user_id = public.my_profile_id() OR user_id = auth.uid());

DROP TRIGGER IF EXISTS trg_user_dashboard_preferences_updated_at ON public.user_dashboard_preferences;
CREATE TRIGGER trg_user_dashboard_preferences_updated_at
  BEFORE UPDATE ON public.user_dashboard_preferences
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();
