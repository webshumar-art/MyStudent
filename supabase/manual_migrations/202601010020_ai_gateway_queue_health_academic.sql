-- 202601010020_ai_gateway_queue_health_academic.sql
-- Non-destructive, idempotent migration for Academic V2, Study Room AI isolation,
-- AI Provider Health / Circuit Breaker, Smart Persistent Queues, Hybrid Credit Ledger,
-- Granular Budgets, and official OpenAI fallback model configurations.

-- 1. Academic V2 extensions
ALTER TABLE public.subjects
  ADD COLUMN IF NOT EXISTS topics_json jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.tasks
  ADD COLUMN IF NOT EXISTS subtasks_json jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.exams
  ADD COLUMN IF NOT EXISTS topics_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS linked_grade_id uuid;

ALTER TABLE public.notes
  ADD COLUMN IF NOT EXISTS summary text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS study_status text NOT NULL DEFAULT 'RAW';

-- 2. AI Conversation scoping (strict isolation between PERSONAL AI and STUDY_ROOM AI)
ALTER TABLE public.ai_conversations
  ADD COLUMN IF NOT EXISTS scope text NOT NULL DEFAULT 'PERSONAL',
  ADD COLUMN IF NOT EXISTS room_id uuid;

CREATE INDEX IF NOT EXISTS ai_conversations_scope_room_idx
  ON public.ai_conversations (scope, room_id);

-- Backfill any existing shared Study Room conversations if study_rooms table exists
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'study_rooms'
  ) THEN
    UPDATE public.ai_conversations c
    SET scope = 'STUDY_ROOM', room_id = r.id
    FROM public.study_rooms r
    WHERE r.shared_ai_conversation_id = c.id
      AND (c.scope IS DISTINCT FROM 'STUDY_ROOM' OR c.room_id IS DISTINCT FROM r.id);
  END IF;
END $$;

-- 3. Hybrid Credit Ledger extensions
ALTER TABLE public.ai_credit_transactions
  ADD COLUMN IF NOT EXISTS idempotency_key text,
  ADD COLUMN IF NOT EXISTS room_id uuid,
  ADD COLUMN IF NOT EXISTS reservation_status text NOT NULL DEFAULT 'SETTLED';

CREATE INDEX IF NOT EXISTS ai_credit_tx_idempotency_idx
  ON public.ai_credit_transactions (user_id, idempotency_key);

-- 4. AI Usage Logs extensions
ALTER TABLE public.ai_usage_logs
  ADD COLUMN IF NOT EXISTS initiator_user_id uuid,
  ADD COLUMN IF NOT EXISTS room_id uuid,
  ADD COLUMN IF NOT EXISTS queue_job_id uuid,
  ADD COLUMN IF NOT EXISTS attempts integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS fallback_used boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS finish_reason text NOT NULL DEFAULT '';

-- 5. Granular AI Budget & Dynamic Pricing Calibration Guardrails
ALTER TABLE public.ai_budget_config
  ADD COLUMN IF NOT EXISTS provider_budgets_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS operation_budgets_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS dynamic_credit_pricing_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS dynamic_pricing_calibrated boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS calibration_note text NOT NULL DEFAULT 'Tarifa fija por operación activa hasta calibración con telemetría real.';

-- 6. AI Provider Health & Circuit Breaker State
CREATE TABLE IF NOT EXISTS public.ai_provider_health (
  provider_key text PRIMARY KEY,
  circuit_state text NOT NULL DEFAULT 'CLOSED',
  consecutive_failures integer NOT NULL DEFAULT 0,
  total_requests integer NOT NULL DEFAULT 0,
  total_failures integer NOT NULL DEFAULT 0,
  total_fallbacks integer NOT NULL DEFAULT 0,
  avg_latency_ms integer NOT NULL DEFAULT 0,
  last_error_code text NOT NULL DEFAULT '',
  last_error_message text NOT NULL DEFAULT '',
  last_failure_at timestamptz,
  last_success_at timestamptz,
  opened_at timestamptz,
  cooldown_until timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 7. AI Persistent Smart Queue Jobs
CREATE TABLE IF NOT EXISTS public.ai_queue_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  initiator_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  room_id uuid,
  operation_key text NOT NULL,
  scope text NOT NULL DEFAULT 'PERSONAL',
  idempotency_key text NOT NULL,
  status text NOT NULL DEFAULT 'RECEIVED',
  priority integer NOT NULL DEFAULT 50,
  provider_key text NOT NULL DEFAULT '',
  model_key text NOT NULL DEFAULT '',
  attempts integer NOT NULL DEFAULT 0,
  max_attempts integer NOT NULL DEFAULT 3,
  error_code text NOT NULL DEFAULT '',
  error_message text NOT NULL DEFAULT '',
  queued_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  heartbeat_at timestamptz,
  completed_at timestamptz,
  expires_at timestamptz,
  metadata_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS ai_queue_jobs_user_idempotency_idx
  ON public.ai_queue_jobs (user_id, idempotency_key);
CREATE INDEX IF NOT EXISTS ai_queue_jobs_status_priority_idx
  ON public.ai_queue_jobs (status, priority, created_at);
CREATE INDEX IF NOT EXISTS ai_queue_jobs_room_status_idx
  ON public.ai_queue_jobs (room_id, status);

-- 8. AI Router & Fallback Events Telemetry
CREATE TABLE IF NOT EXISTS public.ai_router_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  queue_job_id uuid,
  user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  room_id uuid,
  operation_key text NOT NULL,
  event_type text NOT NULL,
  from_provider text NOT NULL DEFAULT '',
  from_model text NOT NULL DEFAULT '',
  to_provider text NOT NULL DEFAULT '',
  to_model text NOT NULL DEFAULT '',
  attempt integer NOT NULL DEFAULT 1,
  reason text NOT NULL DEFAULT '',
  latency_ms integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ai_router_events_created_idx
  ON public.ai_router_events (created_at DESC);
CREATE INDEX IF NOT EXISTS ai_router_events_type_created_idx
  ON public.ai_router_events (event_type, created_at DESC);

-- 9. Seed official verified OpenAI models & initial health rows (idempotent)
INSERT INTO public.ai_provider_config (provider_key, display_name, enabled, priority, privacy_notice)
VALUES
  ('gemini', 'Google Gemini', true, 1, 'Solo se envía el contexto estrictamente necesario para la consulta.'),
  ('openai', 'OpenAI', true, 2, 'Proveedor secundario/fallback activado cuando OPENAI_API_KEY está configurada.')
ON CONFLICT (provider_key) DO NOTHING;

INSERT INTO public.ai_provider_health (provider_key, circuit_state)
VALUES
  ('gemini', 'CLOSED'),
  ('openai', 'CLOSED')
ON CONFLICT (provider_key) DO NOTHING;

INSERT INTO public.ai_model_config (
  model_key, provider_key, display_name, tier, supports_vision, supports_pdf,
  supports_thinking, input_cost_per_1m_usd, output_cost_per_1m_usd,
  max_input_tokens, max_output_tokens, is_default, enabled, notes
)
VALUES
  ('gpt-4.1-mini', 'openai', 'GPT-4.1 Mini', 'STANDARD', true, false, false, 0.40, 1.60, 1000000, 16384, false, true, 'Fallback rápido multimodal OpenAI (texto/imagen/JSON)'),
  ('gpt-4.1-nano', 'openai', 'GPT-4.1 Nano', 'ECONOMY', true, false, false, 0.10, 0.40, 1000000, 8192, false, true, 'Modelo económico de baja latencia OpenAI'),
  ('gpt-4o-mini', 'openai', 'GPT-4o Mini', 'ECONOMY', true, false, false, 0.15, 0.60, 128000, 16384, false, true, 'Modelo compacto multimodal OpenAI')
ON CONFLICT (model_key) DO NOTHING;

-- 10. RLS hardening for new internal AI infrastructure tables
ALTER TABLE public.ai_provider_health ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_queue_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_router_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ai_provider_health_deny_all ON public.ai_provider_health;
CREATE POLICY ai_provider_health_deny_all ON public.ai_provider_health FOR ALL USING (false);

DROP POLICY IF EXISTS ai_queue_jobs_deny_all ON public.ai_queue_jobs;
CREATE POLICY ai_queue_jobs_deny_all ON public.ai_queue_jobs FOR ALL USING (false);

DROP POLICY IF EXISTS ai_router_events_deny_all ON public.ai_router_events;
CREATE POLICY ai_router_events_deny_all ON public.ai_router_events FOR ALL USING (false);
