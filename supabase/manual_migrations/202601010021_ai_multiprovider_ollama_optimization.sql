-- 202601010021_ai_multiprovider_ollama_optimization.sql
-- Non-destructive, idempotent manual migration for:
-- 1. 9-Provider AI Configuration (`ai_provider_config.config_json` for server-side Ollama/endpoint metadata)
-- 2. Idempotent seeding of all 9 AI providers, health rows, and baseline models
-- 3. Performance indexes across hot Academic, AI, and Study Rooms queries
-- 4. Strict server-only RLS guardrails on sensitive provider configuration & health tables
-- Execute manually in Supabase SQL Editor.

-- 1. Extend ai_provider_config with server-side config_json (stores sanitized/server-only Ollama endpoint & optional token)
ALTER TABLE public.ai_provider_config
  ADD COLUMN IF NOT EXISTS config_json jsonb NOT NULL DEFAULT '{}'::jsonb;

-- 2. Idempotent seed of all 9 AI providers
INSERT INTO public.ai_provider_config (provider_key, display_name, enabled, priority, privacy_notice)
VALUES
  ('gemini', 'Google Gemini', true, 1, 'Solo se envía el contexto estrictamente necesario para la consulta.'),
  ('openai', 'OpenAI', true, 2, 'Proveedor secundario/fallback activado cuando OPENAI_API_KEY está configurada.'),
  ('groq', 'Groq', true, 3, 'Inferencia ultrarrápida OpenAI-compatible mediante GROQ_API_KEY.'),
  ('cerebras', 'Cerebras', true, 4, 'Inferencia de alta velocidad mediante CEREBRAS_API_KEY.'),
  ('anthropic', 'Anthropic Claude', true, 5, 'Modelos Claude nativos mediante ANTHROPIC_API_KEY.'),
  ('mistral', 'Mistral AI', true, 6, 'Modelos europeos Mistral mediante MISTRAL_API_KEY.'),
  ('cloudflare', 'Cloudflare Workers AI', true, 7, 'Inferencia edge mediante CLOUDFLARE_API_TOKEN y CLOUDFLARE_ACCOUNT_ID.'),
  ('openrouter', 'OpenRouter', true, 8, 'Enrutador unificado multimodelo mediante OPENROUTER_API_KEY.'),
  ('ollama', 'Ollama (Local / Remoto)', true, 9, 'Servidor propio o local Ollama sin envío a terceros comerciales.')
ON CONFLICT (provider_key) DO NOTHING;

-- 3. Idempotent seed of initial circuit breaker health rows for all 9 providers
INSERT INTO public.ai_provider_health (provider_key, circuit_state)
VALUES
  ('gemini', 'CLOSED'),
  ('openai', 'CLOSED'),
  ('groq', 'CLOSED'),
  ('cerebras', 'CLOSED'),
  ('anthropic', 'CLOSED'),
  ('mistral', 'CLOSED'),
  ('cloudflare', 'CLOSED'),
  ('openrouter', 'CLOSED'),
  ('ollama', 'CLOSED')
ON CONFLICT (provider_key) DO NOTHING;

-- 4. Idempotent seed of baseline models ($0 unverified/local until manually verified in Admin)
INSERT INTO public.ai_model_config (
  model_key, provider_key, display_name, tier, supports_vision, supports_pdf,
  supports_thinking, input_cost_per_1m_usd, output_cost_per_1m_usd,
  max_input_tokens, max_output_tokens, is_default, enabled, notes
)
VALUES
  ('llama-3.3-70b-versatile', 'groq', 'Llama 3.3 70B Versatile (Groq)', 'STANDARD', false, false, false, 0, 0, 128000, 8192, false, true, 'Tarifa pendiente de calibración manual en Admin (Groq)'),
  ('llama-3.1-8b-instant', 'groq', 'Llama 3.1 8B Instant (Groq)', 'ECONOMY', false, false, false, 0, 0, 128000, 8192, false, true, 'Tarifa pendiente de calibración manual en Admin (Groq)'),
  ('llama-3.3-70b', 'cerebras', 'Llama 3.3 70B (Cerebras)', 'STANDARD', false, false, false, 0, 0, 128000, 8192, false, true, 'Tarifa pendiente de calibración manual en Admin (Cerebras)'),
  ('claude-3-5-haiku-latest', 'anthropic', 'Claude 3.5 Haiku', 'ECONOMY', true, false, false, 0, 0, 200000, 8192, false, true, 'Tarifa pendiente de calibración manual en Admin (Anthropic)'),
  ('claude-3-7-sonnet-latest', 'anthropic', 'Claude 3.7 Sonnet', 'ADVANCED', true, false, true, 0, 0, 200000, 16384, false, true, 'Tarifa pendiente de calibración manual en Admin (Anthropic)'),
  ('mistral-small-latest', 'mistral', 'Mistral Small Latest', 'ECONOMY', false, false, false, 0, 0, 128000, 8192, false, true, 'Tarifa pendiente de calibración manual en Admin (Mistral)'),
  ('mistral-large-latest', 'mistral', 'Mistral Large Latest', 'ADVANCED', false, false, false, 0, 0, 128000, 8192, false, true, 'Tarifa pendiente de calibración manual en Admin (Mistral)'),
  ('@cf/meta/llama-3.1-8b-instruct', 'cloudflare', 'Llama 3.1 8B Instruct (Workers AI)', 'ECONOMY', false, false, false, 0, 0, 32000, 4096, false, true, 'Tarifa pendiente de calibración manual en Admin (Cloudflare)'),
  ('openrouter/auto', 'openrouter', 'OpenRouter Auto', 'STANDARD', true, false, false, 0, 0, 128000, 8192, false, true, 'Enrutado dinámico OpenRouter (calibrar coste en Admin)'),
  ('llama3.2', 'ollama', 'Llama 3.2 (Ollama)', 'ECONOMY', false, false, false, 0, 0, 64000, 4096, false, true, 'Modelo local/remoto Ollama ($0 API externa)')
ON CONFLICT (model_key) DO NOTHING;

-- 5. Performance indexes for hot queries (safe & idempotent)
CREATE INDEX IF NOT EXISTS tasks_user_due_date_idx
  ON public.tasks (user_id, due_date);

CREATE INDEX IF NOT EXISTS notes_user_updated_at_idx
  ON public.notes (user_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS ai_messages_conv_created_at_idx
  ON public.ai_messages (conversation_id, created_at ASC);

CREATE INDEX IF NOT EXISTS ai_usage_logs_provider_created_idx
  ON public.ai_usage_logs (provider_key, created_at DESC);

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'study_rooms'
  ) THEN
    CREATE INDEX IF NOT EXISTS study_rooms_status_visibility_activity_idx
      ON public.study_rooms (status, visibility, last_activity_at DESC);
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'study_room_messages'
  ) THEN
    CREATE INDEX IF NOT EXISTS study_room_messages_room_created_idx
      ON public.study_room_messages (room_id, created_at DESC);
  END IF;
END $$;

-- 6. Strict RLS hardening so config_json and provider secrets/metrics remain backend-only
ALTER TABLE public.ai_provider_config ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ai_provider_config_deny_all ON public.ai_provider_config;
CREATE POLICY ai_provider_config_deny_all ON public.ai_provider_config FOR ALL USING (false);

ALTER TABLE public.ai_provider_health ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ai_provider_health_deny_all ON public.ai_provider_health;
CREATE POLICY ai_provider_health_deny_all ON public.ai_provider_health FOR ALL USING (false);
