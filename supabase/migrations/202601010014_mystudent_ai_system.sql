-- Migration: 202601010014_mystudent_ai_system.sql
-- Description: MyStudent AI engine tables, credit ledger, usage telemetry, documents, study materials, assessments, study plans, RLS policies, and seed configuration.
-- Strictly idempotent and non-destructive.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. AI Provider Config
CREATE TABLE IF NOT EXISTS public.ai_provider_config (
  provider_key text PRIMARY KEY,
  display_name text NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  priority integer NOT NULL DEFAULT 1,
  privacy_notice text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2. AI Model Config
CREATE TABLE IF NOT EXISTS public.ai_model_config (
  model_key text PRIMARY KEY,
  provider_key text NOT NULL REFERENCES public.ai_provider_config(provider_key) ON DELETE CASCADE,
  display_name text NOT NULL,
  tier text NOT NULL DEFAULT 'STANDARD',
  supports_vision boolean NOT NULL DEFAULT true,
  supports_pdf boolean NOT NULL DEFAULT true,
  supports_thinking boolean NOT NULL DEFAULT false,
  input_cost_per_1m_usd double precision NOT NULL DEFAULT 0.1,
  output_cost_per_1m_usd double precision NOT NULL DEFAULT 0.4,
  max_input_tokens integer NOT NULL DEFAULT 32000,
  max_output_tokens integer NOT NULL DEFAULT 4096,
  is_default boolean NOT NULL DEFAULT false,
  enabled boolean NOT NULL DEFAULT true,
  notes text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 3. AI Operation / Tool Config
CREATE TABLE IF NOT EXISTS public.ai_operation_config (
  operation_key text PRIMARY KEY,
  display_name text NOT NULL,
  description text NOT NULL DEFAULT '',
  enabled boolean NOT NULL DEFAULT true,
  credit_cost integer NOT NULL DEFAULT 1,
  recommended_model_key text NOT NULL DEFAULT 'gemini-4-hydrogen',
  fallback_model_key text NOT NULL DEFAULT 'gemini-3.1-flash-lite',
  max_input_tokens integer NOT NULL DEFAULT 16000,
  max_output_tokens integer NOT NULL DEFAULT 4096,
  rate_limit_per_min integer NOT NULL DEFAULT 12,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 4. AI Plan Limits (FREE / PLUS / PRO — internal credits, billing inactive)
CREATE TABLE IF NOT EXISTS public.ai_plan_limits (
  plan_key text PRIMARY KEY,
  display_name text NOT NULL,
  monthly_credits integer NOT NULL DEFAULT 100,
  daily_request_limit integer NOT NULL DEFAULT 40,
  per_minute_limit integer NOT NULL DEFAULT 10,
  max_concurrent_requests integer NOT NULL DEFAULT 2,
  max_file_bytes integer NOT NULL DEFAULT 2097152,
  max_files_per_day integer NOT NULL DEFAULT 10,
  enabled boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 5. AI Credit Balances
CREATE TABLE IF NOT EXISTS public.ai_credit_balances (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  plan_key text NOT NULL DEFAULT 'FREE',
  monthly_allowance integer NOT NULL DEFAULT 100,
  credits_remaining integer NOT NULL DEFAULT 100,
  credits_used_cycle integer NOT NULL DEFAULT 0,
  active_requests integer NOT NULL DEFAULT 0,
  cycle_start_at timestamptz NOT NULL DEFAULT now(),
  cycle_renews_at timestamptz NOT NULL DEFAULT (now() + interval '30 days'),
  temporary_lock_until timestamptz,
  lock_reason text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ai_credit_balances_plan_idx ON public.ai_credit_balances(plan_key);

-- 6. AI Credit Transactions
CREATE TABLE IF NOT EXISTS public.ai_credit_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  delta integer NOT NULL,
  balance_after integer NOT NULL,
  tx_type text NOT NULL,
  operation_key text NOT NULL DEFAULT 'system',
  reference_id text,
  reason text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ai_credit_tx_user_created_idx ON public.ai_credit_transactions(user_id, created_at DESC);

-- 7. AI Conversations
CREATE TABLE IF NOT EXISTS public.ai_conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  subject_id uuid REFERENCES public.subjects(id) ON DELETE SET NULL,
  title text NOT NULL DEFAULT 'Nueva conversación',
  mode text NOT NULL DEFAULT 'TUTOR',
  education_level text NOT NULL DEFAULT '',
  course text NOT NULL DEFAULT '',
  last_message_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ai_conversations_user_last_idx ON public.ai_conversations(user_id, last_message_at DESC);

-- 8. AI Messages
CREATE TABLE IF NOT EXISTS public.ai_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.ai_conversations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role text NOT NULL,
  content text NOT NULL DEFAULT '',
  attachment_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  attachment_names jsonb NOT NULL DEFAULT '[]'::jsonb,
  model_used text NOT NULL DEFAULT '',
  operation_key text NOT NULL DEFAULT 'chat',
  credits_charged integer NOT NULL DEFAULT 0,
  input_tokens integer NOT NULL DEFAULT 0,
  output_tokens integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'COMPLETED',
  error_message text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ai_messages_conv_created_idx ON public.ai_messages(conversation_id, created_at ASC);

-- 9. AI Documents
CREATE TABLE IF NOT EXISTS public.ai_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  subject_id uuid REFERENCES public.subjects(id) ON DELETE SET NULL,
  uploaded_file_id uuid REFERENCES public.uploaded_files(id) ON DELETE SET NULL,
  file_name text NOT NULL,
  mime_type text NOT NULL,
  size_bytes integer NOT NULL DEFAULT 0,
  extracted_text text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'READY',
  retention_expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ai_documents_user_created_idx ON public.ai_documents(user_id, created_at DESC);

-- 10. AI Generated Materials
CREATE TABLE IF NOT EXISTS public.ai_generated_materials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  subject_id uuid REFERENCES public.subjects(id) ON DELETE SET NULL,
  source_document_id uuid REFERENCES public.ai_documents(id) ON DELETE SET NULL,
  material_type text NOT NULL,
  title text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  linked_note_id uuid REFERENCES public.notes(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ai_materials_user_type_idx ON public.ai_generated_materials(user_id, material_type, created_at DESC);

-- 11. AI Flashcard Progress
CREATE TABLE IF NOT EXISTS public.ai_flashcard_progress (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  material_id uuid NOT NULL REFERENCES public.ai_generated_materials(id) ON DELETE CASCADE,
  card_index integer NOT NULL,
  ease text NOT NULL DEFAULT 'NORMAL',
  mastered boolean NOT NULL DEFAULT false,
  repetitions integer NOT NULL DEFAULT 0,
  next_review_at timestamptz NOT NULL DEFAULT now(),
  last_reviewed_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS ai_flashcard_user_mat_idx ON public.ai_flashcard_progress(user_id, material_id, card_index);

-- 12. AI Assessments (Tests & Diagnostics)
CREATE TABLE IF NOT EXISTS public.ai_assessments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  subject_id uuid REFERENCES public.subjects(id) ON DELETE SET NULL,
  source_document_id uuid REFERENCES public.ai_documents(id) ON DELETE SET NULL,
  kind text NOT NULL DEFAULT 'TEST',
  title text NOT NULL,
  topic text NOT NULL DEFAULT '',
  difficulty text NOT NULL DEFAULT 'MEDIUM',
  practice_with_solutions boolean NOT NULL DEFAULT false,
  questions_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  answers_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  feedback_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  score_percent integer,
  weak_concepts jsonb NOT NULL DEFAULT '[]'::jsonb,
  recommendations text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'IN_PROGRESS',
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ai_assessments_user_created_idx ON public.ai_assessments(user_id, created_at DESC);

-- 13. AI Study Plans
CREATE TABLE IF NOT EXISTS public.ai_study_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  subject_id uuid REFERENCES public.subjects(id) ON DELETE SET NULL,
  title text NOT NULL,
  goal text NOT NULL DEFAULT '',
  horizon text NOT NULL DEFAULT 'WEEKLY',
  exam_date text,
  hours_per_day double precision NOT NULL DEFAULT 2,
  sessions_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  progress_percent integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ai_study_plans_user_created_idx ON public.ai_study_plans(user_id, created_at DESC);

-- 14. AI Usage Logs (No private chat text stored here)
CREATE TABLE IF NOT EXISTS public.ai_usage_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  operation_key text NOT NULL,
  provider_key text NOT NULL,
  model_key text NOT NULL,
  input_tokens integer NOT NULL DEFAULT 0,
  output_tokens integer NOT NULL DEFAULT 0,
  estimated_cost_usd double precision NOT NULL DEFAULT 0,
  credits_charged integer NOT NULL DEFAULT 0,
  latency_ms integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'SUCCESS',
  error_code text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ai_usage_created_idx ON public.ai_usage_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS ai_usage_user_created_idx ON public.ai_usage_logs(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS ai_usage_model_op_idx ON public.ai_usage_logs(model_key, operation_key);

-- 15. AI Budget & Safety Config
CREATE TABLE IF NOT EXISTS public.ai_budget_config (
  id text PRIMARY KEY,
  daily_budget_usd double precision NOT NULL DEFAULT 5.0,
  monthly_budget_usd double precision NOT NULL DEFAULT 50.0,
  auto_block_on_exceed boolean NOT NULL DEFAULT true,
  emergency_stop boolean NOT NULL DEFAULT false,
  retention_days integer NOT NULL DEFAULT 90,
  alert_50_triggered_at timestamptz,
  alert_75_triggered_at timestamptz,
  alert_90_triggered_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Seed initial AI providers, verified models, operations, plan limits, and budget defaults
INSERT INTO public.ai_provider_config (provider_key, display_name, enabled, priority, privacy_notice)
VALUES
  ('gemini', 'Google Gemini API', true, 1, 'Procesamiento en servidor sin envío de credenciales ni teléfonos personales.'),
  ('openai', 'OpenAI API', false, 2, 'Opcional cuando se configura OPENAI_API_KEY en el servidor.')
ON CONFLICT (provider_key) DO NOTHING;

INSERT INTO public.ai_model_config (
  model_key, provider_key, display_name, tier, supports_vision, supports_pdf, supports_thinking,
  input_cost_per_1m_usd, output_cost_per_1m_usd, max_input_tokens, max_output_tokens, is_default, enabled, notes
)
VALUES
  ('gemini-3.1-flash-lite', 'gemini', 'Gemini Flash-Lite (Económico)', 'ECONOMY', true, true, false, 0.075, 0.30, 32000, 4096, false, true, 'Ideal para preguntas rápidas, flashcards y tests.'),
  ('gemini-4-hydrogen', 'gemini', 'Gemini Flash (Estándar y Multimodal)', 'STANDARD', true, true, true, 0.15, 0.60, 64000, 8192, true, true, 'Modelo predeterminado equilibrado para tutoría, resúmenes, deberes y documentos.'),
  ('gemini-4-neon', 'gemini', 'Gemini Pro / Neon (Razonamiento Avanzado)', 'ADVANCED', true, true, true, 1.25, 5.00, 128000, 8192, false, false, 'Para problemas STEM complejos; requiere API key de nivel de pago si está habilitado.'),
  ('gpt-4o-mini', 'openai', 'OpenAI GPT-4o Mini', 'ECONOMY', true, false, false, 0.15, 0.60, 32000, 4096, false, false, 'Requiere configurar OPENAI_API_KEY en el entorno del servidor.'),
  ('gpt-4o', 'openai', 'OpenAI GPT-4o (Avanzado)', 'ADVANCED', true, false, false, 2.50, 10.00, 64000, 4096, false, false, 'Requiere configurar OPENAI_API_KEY en el entorno del servidor.')
ON CONFLICT (model_key) DO NOTHING;

INSERT INTO public.ai_operation_config (
  operation_key, display_name, description, enabled, credit_cost, recommended_model_key, fallback_model_key, max_input_tokens, max_output_tokens, rate_limit_per_min
)
VALUES
  ('chat', 'Tutor IA (Consulta)', 'Respuestas pedagógicas adaptadas al nivel y asignatura', true, 1, 'gemini-4-hydrogen', 'gemini-3.1-flash-lite', 24000, 4096, 15),
  ('explain', 'Explicación detallada', 'Explicación profunda paso a paso de conceptos o ejercicios', true, 2, 'gemini-4-hydrogen', 'gemini-3.1-flash-lite', 24000, 4096, 12),
  ('summarize_short', 'Resumen breve / esquema', 'Síntesis concisa, conceptos clave o definiciones', true, 3, 'gemini-4-hydrogen', 'gemini-3.1-flash-lite', 32000, 4096, 10),
  ('summarize_full', 'Resumen completo por apartados', 'Estudio completo con fórmulas, fechas y preguntas de repaso', true, 5, 'gemini-4-hydrogen', 'gemini-3.1-flash-lite', 48000, 8192, 8),
  ('flashcards', 'Generador de flashcards', 'Tarjetas de estudio con repetición espaciada', true, 3, 'gemini-3.1-flash-lite', 'gemini-4-hydrogen', 32000, 4096, 10),
  ('test', 'Generador de tests y ejercicios', 'Exámenes tipo test, V/F, respuesta corta o desarrollo con corrección', true, 4, 'gemini-3.1-flash-lite', 'gemini-4-hydrogen', 32000, 6144, 10),
  ('homework', 'Ayuda con deberes', 'Resolución guiada de enunciados, texto, imágenes o documentos', true, 2, 'gemini-4-hydrogen', 'gemini-3.1-flash-lite', 32000, 6144, 12),
  ('study_plan', 'Planificador inteligente', 'Planes diarios, semanales o de examen sincronizados con MyStudent', true, 5, 'gemini-4-hydrogen', 'gemini-3.1-flash-lite', 24000, 4096, 6),
  ('diagnostic', 'Diagnóstico de conocimientos', 'Evaluación inicial para detectar puntos fuertes y débiles', true, 4, 'gemini-4-hydrogen', 'gemini-3.1-flash-lite', 24000, 4096, 8)
ON CONFLICT (operation_key) DO NOTHING;

INSERT INTO public.ai_plan_limits (
  plan_key, display_name, monthly_credits, daily_request_limit, per_minute_limit, max_concurrent_requests, max_file_bytes, max_files_per_day, enabled
)
VALUES
  ('FREE', 'Plan Gratuito (Inicial)', 100, 35, 8, 2, 2097152, 8, true),
  ('PLUS', 'Plan Plus (Preparado futuro)', 600, 120, 15, 3, 5242880, 25, true),
  ('PRO', 'Plan Pro (Preparado futuro)', 1800, 300, 25, 4, 10485760, 60, true)
ON CONFLICT (plan_key) DO NOTHING;

INSERT INTO public.ai_budget_config (id, daily_budget_usd, monthly_budget_usd, auto_block_on_exceed, emergency_stop, retention_days)
VALUES ('default', 5.0, 50.0, true, false, 90)
ON CONFLICT (id) DO NOTHING;

-- Row Level Security (RLS)
ALTER TABLE public.ai_provider_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_model_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_operation_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_plan_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_credit_balances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_credit_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_generated_materials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_flashcard_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_assessments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_study_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_usage_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_budget_config ENABLE ROW LEVEL SECURITY;

-- Strict Owner & Admin RLS Policies
DO $$
BEGIN
  -- User-owned tables: users can only read/manage their own rows (credit_balances/transactions read-only for users!)
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'ai_credit_balances' AND policyname = 'Users read own AI credits') THEN
    CREATE POLICY "Users read own AI credits" ON public.ai_credit_balances FOR SELECT TO authenticated
      USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = ai_credit_balances.user_id AND p.uid = auth.uid()::text));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'ai_credit_transactions' AND policyname = 'Users read own AI credit tx') THEN
    CREATE POLICY "Users read own AI credit tx" ON public.ai_credit_transactions FOR SELECT TO authenticated
      USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = ai_credit_transactions.user_id AND p.uid = auth.uid()::text));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'ai_conversations' AND policyname = 'Users manage own AI conversations') THEN
    CREATE POLICY "Users manage own AI conversations" ON public.ai_conversations FOR ALL TO authenticated
      USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = ai_conversations.user_id AND p.uid = auth.uid()::text))
      WITH CHECK (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = ai_conversations.user_id AND p.uid = auth.uid()::text));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'ai_messages' AND policyname = 'Users manage own AI messages') THEN
    CREATE POLICY "Users manage own AI messages" ON public.ai_messages FOR ALL TO authenticated
      USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = ai_messages.user_id AND p.uid = auth.uid()::text))
      WITH CHECK (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = ai_messages.user_id AND p.uid = auth.uid()::text));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'ai_documents' AND policyname = 'Users manage own AI documents') THEN
    CREATE POLICY "Users manage own AI documents" ON public.ai_documents FOR ALL TO authenticated
      USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = ai_documents.user_id AND p.uid = auth.uid()::text))
      WITH CHECK (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = ai_documents.user_id AND p.uid = auth.uid()::text));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'ai_generated_materials' AND policyname = 'Users manage own AI materials') THEN
    CREATE POLICY "Users manage own AI materials" ON public.ai_generated_materials FOR ALL TO authenticated
      USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = ai_generated_materials.user_id AND p.uid = auth.uid()::text))
      WITH CHECK (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = ai_generated_materials.user_id AND p.uid = auth.uid()::text));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'ai_flashcard_progress' AND policyname = 'Users manage own AI flashcard progress') THEN
    CREATE POLICY "Users manage own AI flashcard progress" ON public.ai_flashcard_progress FOR ALL TO authenticated
      USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = ai_flashcard_progress.user_id AND p.uid = auth.uid()::text))
      WITH CHECK (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = ai_flashcard_progress.user_id AND p.uid = auth.uid()::text));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'ai_assessments' AND policyname = 'Users manage own AI assessments') THEN
    CREATE POLICY "Users manage own AI assessments" ON public.ai_assessments FOR ALL TO authenticated
      USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = ai_assessments.user_id AND p.uid = auth.uid()::text))
      WITH CHECK (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = ai_assessments.user_id AND p.uid = auth.uid()::text));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'ai_study_plans' AND policyname = 'Users manage own AI study plans') THEN
    CREATE POLICY "Users manage own AI study plans" ON public.ai_study_plans FOR ALL TO authenticated
      USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = ai_study_plans.user_id AND p.uid = auth.uid()::text))
      WITH CHECK (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = ai_study_plans.user_id AND p.uid = auth.uid()::text));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'ai_usage_logs' AND policyname = 'Users read own AI usage') THEN
    CREATE POLICY "Users read own AI usage" ON public.ai_usage_logs FOR SELECT TO authenticated
      USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = ai_usage_logs.user_id AND p.uid = auth.uid()::text));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'ai_usage_logs' AND policyname = 'Admins read aggregated AI usage') THEN
    CREATE POLICY "Admins read aggregated AI usage" ON public.ai_usage_logs FOR SELECT TO authenticated
      USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.uid = auth.uid()::text AND p.role IN ('ADMIN', 'SUPERADMIN')));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'ai_operation_config' AND policyname = 'Authenticated read AI tool config') THEN
    CREATE POLICY "Authenticated read AI tool config" ON public.ai_operation_config FOR SELECT TO authenticated USING (true);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'ai_plan_limits' AND policyname = 'Authenticated read AI plans') THEN
    CREATE POLICY "Authenticated read AI plans" ON public.ai_plan_limits FOR SELECT TO authenticated USING (true);
  END IF;
END $$;
