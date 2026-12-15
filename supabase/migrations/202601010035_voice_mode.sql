-- Migration 0035: MyStudent Voice Mode (Sessions, Messages, Usage, Preferences, Provider Logs & System Config)

CREATE TABLE IF NOT EXISTS public.voice_system_config (
  id text PRIMARY KEY DEFAULT 'default',
  enabled boolean NOT NULL DEFAULT true,
  default_provider text NOT NULL DEFAULT 'auto',
  allowed_providers_json jsonb NOT NULL DEFAULT '["openai_realtime","gemini_live","stt_tts_fallback"]'::jsonb,
  max_session_minutes integer NOT NULL DEFAULT 30,
  credit_cost_per_turn integer NOT NULL DEFAULT 1,
  credit_cost_per_minute integer NOT NULL DEFAULT 1,
  allow_study_room_shared boolean NOT NULL DEFAULT true,
  save_transcripts_by_default boolean NOT NULL DEFAULT true,
  retention_days integer NOT NULL DEFAULT 30,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.voice_system_config (id)
VALUES ('default')
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.voice_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  room_id uuid REFERENCES public.study_rooms(id) ON DELETE SET NULL,
  scope text NOT NULL DEFAULT 'PERSONAL',
  provider_key text NOT NULL DEFAULT 'gemini_live',
  model_key text NOT NULL DEFAULT 'gemini-4-live',
  mode text NOT NULL DEFAULT 'VAD',
  language text NOT NULL DEFAULT 'es',
  voice_name text NOT NULL DEFAULT 'Zephyr',
  status text NOT NULL DEFAULT 'ACTIVE',
  context_route text NOT NULL DEFAULT '',
  context_subject_id uuid REFERENCES public.subjects(id) ON DELETE SET NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz,
  duration_seconds integer NOT NULL DEFAULT 0,
  turns_count integer NOT NULL DEFAULT 0,
  credits_charged integer NOT NULL DEFAULT 0,
  metadata_json jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS voice_sessions_user_started_idx
  ON public.voice_sessions(user_id, started_at DESC);
CREATE INDEX IF NOT EXISTS voice_sessions_room_started_idx
  ON public.voice_sessions(room_id, started_at DESC);

CREATE TABLE IF NOT EXISTS public.voice_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.voice_sessions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'user',
  transcript text NOT NULL DEFAULT '',
  intent text NOT NULL DEFAULT 'TUTOR',
  action_name text NOT NULL DEFAULT '',
  action_status text NOT NULL DEFAULT '',
  tokens_in integer NOT NULL DEFAULT 0,
  tokens_out integer NOT NULL DEFAULT 0,
  interrupted boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS voice_messages_session_created_idx
  ON public.voice_messages(session_id, created_at ASC);

CREATE TABLE IF NOT EXISTS public.voice_usage (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.voice_sessions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  room_id uuid REFERENCES public.study_rooms(id) ON DELETE SET NULL,
  provider_key text NOT NULL,
  model_key text NOT NULL DEFAULT '',
  input_audio_seconds double precision NOT NULL DEFAULT 0,
  output_audio_seconds double precision NOT NULL DEFAULT 0,
  input_tokens integer NOT NULL DEFAULT 0,
  output_tokens integer NOT NULL DEFAULT 0,
  estimated_cost_usd double precision NOT NULL DEFAULT 0,
  credits_charged integer NOT NULL DEFAULT 0,
  fallback_used boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS voice_usage_user_created_idx
  ON public.voice_usage(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS voice_usage_provider_created_idx
  ON public.voice_usage(provider_key, created_at DESC);

CREATE TABLE IF NOT EXISTS public.voice_preferences (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT true,
  preferred_provider text NOT NULL DEFAULT 'auto',
  preferred_voice text NOT NULL DEFAULT 'Zephyr',
  speech_rate double precision NOT NULL DEFAULT 1.0,
  vad_sensitivity double precision NOT NULL DEFAULT 0.55,
  input_mode text NOT NULL DEFAULT 'VAD',
  auto_play_audio boolean NOT NULL DEFAULT true,
  save_transcripts boolean NOT NULL DEFAULT true,
  noise_suppression boolean NOT NULL DEFAULT true,
  language_override text NOT NULL DEFAULT 'auto',
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.voice_provider_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid REFERENCES public.voice_sessions(id) ON DELETE SET NULL,
  user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  provider_key text NOT NULL,
  event_type text NOT NULL,
  latency_ms integer NOT NULL DEFAULT 0,
  error_code text NOT NULL DEFAULT '',
  error_message text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS voice_provider_logs_created_idx
  ON public.voice_provider_logs(created_at DESC);

-- Register voice_turn operation in ai_operation_config
INSERT INTO public.ai_operation_config (
  operation_key,
  display_name,
  description,
  enabled,
  credit_cost,
  recommended_model_key,
  fallback_model_key,
  max_input_tokens,
  max_output_tokens,
  rate_limit_per_min
)
VALUES (
  'voice_turn',
  'MyStudent Voice Mode (Turno de voz)',
  'Conversación por voz en tiempo real y fallback STT/TTS contextual',
  true,
  1,
  'gemini-4-hydrogen',
  'openai/gpt-oss-20b',
  12000,
  2048,
  25
)
ON CONFLICT (operation_key) DO NOTHING;

-- Enable strict Row Level Security on all Voice Mode tables
ALTER TABLE public.voice_system_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.voice_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.voice_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.voice_usage ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.voice_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.voice_provider_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS voice_system_config_read_policy ON public.voice_system_config;
CREATE POLICY voice_system_config_read_policy ON public.voice_system_config
  FOR SELECT TO authenticated
  USING (public.my_profile_id() IS NOT NULL OR auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS voice_system_config_admin_write_policy ON public.voice_system_config;
CREATE POLICY voice_system_config_admin_write_policy ON public.voice_system_config
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS voice_sessions_owner_or_room_policy ON public.voice_sessions;
CREATE POLICY voice_sessions_owner_or_room_policy ON public.voice_sessions
  FOR ALL TO authenticated
  USING (
    user_id = public.my_profile_id()
    OR user_id = auth.uid()
    OR (
      scope = 'STUDY_ROOM'
      AND room_id IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM public.study_room_members srm
        WHERE srm.room_id = voice_sessions.room_id
          AND (srm.user_id = public.my_profile_id() OR srm.user_id = auth.uid())
          AND srm.status = 'ACTIVE'
      )
    )
  )
  WITH CHECK (user_id = public.my_profile_id() OR user_id = auth.uid());

DROP POLICY IF EXISTS voice_messages_owner_or_room_policy ON public.voice_messages;
CREATE POLICY voice_messages_owner_or_room_policy ON public.voice_messages
  FOR ALL TO authenticated
  USING (
    user_id = public.my_profile_id()
    OR user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.voice_sessions vs
      JOIN public.study_room_members srm ON srm.room_id = vs.room_id
      WHERE vs.id = voice_messages.session_id
        AND vs.scope = 'STUDY_ROOM'
        AND (srm.user_id = public.my_profile_id() OR srm.user_id = auth.uid())
        AND srm.status = 'ACTIVE'
    )
  )
  WITH CHECK (user_id = public.my_profile_id() OR user_id = auth.uid());

DROP POLICY IF EXISTS voice_usage_owner_policy ON public.voice_usage;
CREATE POLICY voice_usage_owner_policy ON public.voice_usage
  FOR SELECT TO authenticated
  USING (user_id = public.my_profile_id() OR user_id = auth.uid() OR public.is_staff());

DROP POLICY IF EXISTS voice_usage_insert_policy ON public.voice_usage;
CREATE POLICY voice_usage_insert_policy ON public.voice_usage
  FOR INSERT TO authenticated
  WITH CHECK (user_id = public.my_profile_id() OR user_id = auth.uid());

DROP POLICY IF EXISTS voice_preferences_owner_policy ON public.voice_preferences;
CREATE POLICY voice_preferences_owner_policy ON public.voice_preferences
  FOR ALL TO authenticated
  USING (user_id = public.my_profile_id() OR user_id = auth.uid())
  WITH CHECK (user_id = public.my_profile_id() OR user_id = auth.uid());

DROP POLICY IF EXISTS voice_provider_logs_staff_policy ON public.voice_provider_logs;
CREATE POLICY voice_provider_logs_staff_policy ON public.voice_provider_logs
  FOR SELECT TO authenticated
  USING (public.is_staff());
