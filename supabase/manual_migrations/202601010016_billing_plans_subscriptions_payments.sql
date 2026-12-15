-- Manual Migration: 202601010016_billing_plans_subscriptions_payments.sql
-- Description: Commercial plans (FREE / PLUS / PRO), provider settings (Stripe + Bizum architecture),
--              user subscriptions, payment ledger, idempotent webhook events, minor guardian purchase approvals,
--              and strict Row Level Security (RLS).
-- Safe, idempotent, non-destructive. Do NOT auto-execute; run manually in Supabase SQL Editor.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Billing Provider & Safety Settings (singleton 'default'; NO secret keys stored in DB)
CREATE TABLE IF NOT EXISTS public.billing_settings (
  id text PRIMARY KEY,
  active_provider text NOT NULL DEFAULT 'stripe', -- stripe | none
  billing_enabled boolean NOT NULL DEFAULT false, -- Inactive until prices, provider & adult review complete
  test_mode boolean NOT NULL DEFAULT true,
  stripe_enabled boolean NOT NULL DEFAULT false,
  bizum_enabled boolean NOT NULL DEFAULT false,
  bizum_mode text NOT NULL DEFAULT 'ONE_TIME_ONLY', -- DISABLED | ONE_TIME_ONLY
  currency text NOT NULL DEFAULT 'eur',
  tax_included boolean NOT NULL DEFAULT true,
  tax_rate_percent double precision NOT NULL DEFAULT 21.0,
  tax_display_note text NOT NULL DEFAULT 'Precios en euros (€). IVA e impuestos aplicables detallados antes de confirmar en Stripe Checkout.',
  minor_require_guardian_approval boolean NOT NULL DEFAULT true,
  trial_days integer NOT NULL DEFAULT 0,
  legal_owner_verified boolean NOT NULL DEFAULT false,
  last_webhook_sync_at timestamptz,
  last_webhook_error text NOT NULL DEFAULT '',
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.billing_settings (id)
VALUES ('default')
ON CONFLICT (id) DO NOTHING;

-- 2. Commercial Plans Catalog (linked to ai_plan_limits by plan_key)
CREATE TABLE IF NOT EXISTS public.billing_plans (
  plan_key text PRIMARY KEY, -- FREE | PLUS | PRO
  name text NOT NULL,
  tagline text NOT NULL DEFAULT '',
  description text NOT NULL DEFAULT '',
  badge_label text NOT NULL DEFAULT '',
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT false, -- Only FREE starts active; PLUS/PRO stay inactive until configured
  is_public boolean NOT NULL DEFAULT true,
  monthly_price_cents integer, -- NULL until configured by SUPERADMIN (0 for FREE)
  annual_price_cents integer,  -- NULL until configured by SUPERADMIN (0 for FREE)
  stripe_product_id text NOT NULL DEFAULT '',
  stripe_monthly_price_id text NOT NULL DEFAULT '',
  stripe_annual_price_id text NOT NULL DEFAULT '',
  allow_one_time_annual_bizum boolean NOT NULL DEFAULT false,
  features_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.billing_plans (
  plan_key, name, tagline, description, badge_label, sort_order, is_active, is_public,
  monthly_price_cents, annual_price_cents, allow_one_time_annual_bizum, features_json
)
VALUES
  (
    'FREE',
    'Free',
    'Esencial para estudiar',
    'Acceso completo a organización académica, horario, estudio, MyStudent Academy, comunidad y créditos iniciales mensuales de MyStudent AI.',
    'Incluido',
    1,
    true,
    true,
    0,
    0,
    false,
    '{
      "allowedOperations": ["chat", "explain", "summarize_short", "flashcards", "test", "homework", "study_plan"],
      "allowedModelTiers": ["ECONOMY", "STANDARD"],
      "maxFlashcardsPerDeck": 12,
      "maxAssessmentQuestions": 10,
      "maxSavedDocuments": 15,
      "advancedAnalyticsEnabled": false,
      "priorityFeaturesEnabled": false,
      "highlights": [
        "Organización académica, horario semanal, calendario y apuntes",
        "Acceso completo a MyStudent Academy y comunidad segura",
        "Créditos mensuales gratuitos en MyStudent AI (Tutor, Resúmenes breves, Flashcards y Tests)"
      ]
    }'::jsonb
  ),
  (
    'PLUS',
    'Plus',
    'Para estudio diario intensivo',
    'Mayor capacidad en MyStudent AI para generar más resúmenes completos, mazos amplios de flashcards, tests de práctica y planes de estudio con documentos.',
    'Pendiente de configurar',
    2,
    false,
    true,
    NULL,
    NULL,
    false,
    '{
      "allowedOperations": ["chat", "explain", "summarize_short", "summarize_full", "flashcards", "test", "homework", "study_plan", "diagnostic"],
      "allowedModelTiers": ["ECONOMY", "STANDARD"],
      "maxFlashcardsPerDeck": 25,
      "maxAssessmentQuestions": 20,
      "maxSavedDocuments": 60,
      "advancedAnalyticsEnabled": false,
      "priorityFeaturesEnabled": false,
      "highlights": [
        "Mayor cupo mensual de créditos de MyStudent AI y límite diario ampliado",
        "Resúmenes completos por apartados, diagnósticos y más flashcards/tests",
        "Mayor capacidad para subir PDF, DOCX e imágenes de apuntes"
      ]
    }'::jsonb
  ),
  (
    'PRO',
    'Pro',
    'Máxima capacidad y análisis',
    'Máxima capacidad de créditos, documentos y evaluaciones en MyStudent AI, modelos avanzados cuando estén activos y análisis detallados de progreso.',
    'Pendiente de configurar',
    3,
    false,
    true,
    NULL,
    NULL,
    false,
    '{
      "allowedOperations": ["chat", "explain", "summarize_short", "summarize_full", "flashcards", "test", "homework", "study_plan", "diagnostic"],
      "allowedModelTiers": ["ECONOMY", "STANDARD", "ADVANCED"],
      "maxFlashcardsPerDeck": 40,
      "maxAssessmentQuestions": 30,
      "maxSavedDocuments": 200,
      "advancedAnalyticsEnabled": true,
      "priorityFeaturesEnabled": true,
      "highlights": [
        "Capacidad superior de créditos mensuales, peticiones y concurrencia",
        "Acceso a modelos avanzados y archivos más amplios",
        "Análisis detallado de progreso y acceso prioritario a nuevas funciones"
      ]
    }'::jsonb
  )
ON CONFLICT (plan_key) DO NOTHING;

-- 3. Synchronized User Subscriptions (Server & verified webhook authoritative)
CREATE TABLE IF NOT EXISTS public.billing_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  plan_key text NOT NULL DEFAULT 'FREE' CHECK (plan_key IN ('FREE', 'PLUS', 'PRO')),
  billing_interval text NOT NULL DEFAULT 'NONE' CHECK (billing_interval IN ('NONE', 'MONTHLY', 'ANNUAL', 'ONE_TIME_ANNUAL')),
  status text NOT NULL DEFAULT 'FREE' CHECK (status IN ('FREE', 'ACTIVE', 'TRIALING', 'PAST_DUE', 'CANCELLED', 'EXPIRED', 'PENDING')),
  provider text NOT NULL DEFAULT 'none', -- none | stripe
  payment_method_type text NOT NULL DEFAULT 'none', -- none | card | bizum
  provider_customer_id text,
  provider_subscription_id text,
  provider_price_id text,
  current_period_start timestamptz,
  current_period_end timestamptz,
  cancel_at_period_end boolean NOT NULL DEFAULT false,
  canceled_at timestamptz,
  ended_at timestamptz,
  trial_ends_at timestamptz,
  last_payment_error text NOT NULL DEFAULT '',
  last_event_created_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS billing_subscriptions_status_idx ON public.billing_subscriptions(status, plan_key);
CREATE INDEX IF NOT EXISTS billing_subscriptions_provider_cust_idx ON public.billing_subscriptions(provider_customer_id);
CREATE INDEX IF NOT EXISTS billing_subscriptions_provider_sub_idx ON public.billing_subscriptions(provider_subscription_id);

-- 4. Payment & Refund Ledger (Real provider transactions only; never stores PAN/CVC)
CREATE TABLE IF NOT EXISTS public.billing_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  subscription_id uuid REFERENCES public.billing_subscriptions(id) ON DELETE SET NULL,
  provider text NOT NULL DEFAULT 'stripe',
  provider_payment_id text UNIQUE,
  provider_invoice_id text,
  provider_checkout_session_id text,
  plan_key text NOT NULL DEFAULT 'FREE',
  billing_interval text NOT NULL DEFAULT 'MONTHLY',
  payment_method_type text NOT NULL DEFAULT 'card', -- card | bizum | unknown
  amount_cents integer NOT NULL DEFAULT 0,
  currency text NOT NULL DEFAULT 'eur',
  tax_amount_cents integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'SUCCEEDED', 'FAILED', 'REFUNDED', 'PARTIALLY_REFUNDED')),
  refunded_amount_cents integer NOT NULL DEFAULT 0,
  failure_reason text NOT NULL DEFAULT '',
  receipt_url text NOT NULL DEFAULT '',
  paid_at timestamptz,
  refunded_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS billing_payments_user_created_idx ON public.billing_payments(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS billing_payments_status_created_idx ON public.billing_payments(status, created_at DESC);

-- 5. Idempotent Webhook Events Registry
CREATE TABLE IF NOT EXISTS public.billing_webhook_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL DEFAULT 'stripe',
  provider_event_id text NOT NULL UNIQUE,
  event_type text NOT NULL,
  event_created_at timestamptz,
  processing_status text NOT NULL DEFAULT 'PROCESSING' CHECK (processing_status IN ('PROCESSING', 'PROCESSED', 'FAILED', 'IGNORED')),
  error_message text NOT NULL DEFAULT '',
  processed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS billing_webhook_events_type_idx ON public.billing_webhook_events(event_type, created_at DESC);

-- 6. Minor Guardian Purchase Approval Requests
CREATE TABLE IF NOT EXISTS public.billing_minor_purchase_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  minor_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  requested_plan_key text NOT NULL CHECK (requested_plan_key IN ('PLUS', 'PRO')),
  requested_interval text NOT NULL CHECK (requested_interval IN ('MONTHLY', 'ANNUAL', 'ONE_TIME_ANNUAL')),
  guardian_full_name text NOT NULL,
  guardian_email text NOT NULL,
  guardian_relationship text NOT NULL DEFAULT 'PADRE_MADRE_TUTOR',
  approval_code text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'CONSUMED', 'EXPIRED')),
  approved_by_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  guardian_confirmed_at timestamptz,
  review_note text NOT NULL DEFAULT '',
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '7 days'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS billing_minor_req_user_idx ON public.billing_minor_purchase_requests(minor_user_id, status, created_at DESC);

-- 7. Row Level Security (Strict Server-Authoritative Access Control)
ALTER TABLE public.billing_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_minor_purchase_requests ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  -- billing_plans: public read for catalog display; admin/server writes only
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'billing_plans' AND policyname = 'Anyone reads public billing plans') THEN
    CREATE POLICY "Anyone reads public billing plans" ON public.billing_plans FOR SELECT TO anon, authenticated
      USING (is_public = true OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.uid = auth.uid()::text AND p.role IN ('ADMIN', 'SUPERADMIN')));
  END IF;

  -- billing_settings: strictly ADMIN / SUPERADMIN read only
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'billing_settings' AND policyname = 'Admins read billing settings') THEN
    CREATE POLICY "Admins read billing settings" ON public.billing_settings FOR SELECT TO authenticated
      USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.uid = auth.uid()::text AND p.role IN ('ADMIN', 'SUPERADMIN')));
  END IF;

  -- billing_subscriptions: users can ONLY read their own row; cannot self-upgrade!
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'billing_subscriptions' AND policyname = 'Users read own subscription') THEN
    CREATE POLICY "Users read own subscription" ON public.billing_subscriptions FOR SELECT TO authenticated
      USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = billing_subscriptions.user_id AND p.uid = auth.uid()::text));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'billing_subscriptions' AND policyname = 'Admins read subscriptions') THEN
    CREATE POLICY "Admins read subscriptions" ON public.billing_subscriptions FOR SELECT TO authenticated
      USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.uid = auth.uid()::text AND p.role IN ('ADMIN', 'SUPERADMIN')));
  END IF;

  -- billing_payments: users can ONLY read their own payments; SUPERADMIN reads all
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'billing_payments' AND policyname = 'Users read own payments') THEN
    CREATE POLICY "Users read own payments" ON public.billing_payments FOR SELECT TO authenticated
      USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = billing_payments.user_id AND p.uid = auth.uid()::text));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'billing_payments' AND policyname = 'Superadmins read all payments') THEN
    CREATE POLICY "Superadmins read all payments" ON public.billing_payments FOR SELECT TO authenticated
      USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.uid = auth.uid()::text AND p.role = 'SUPERADMIN'));
  END IF;

  -- billing_webhook_events: SUPERADMIN read only
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'billing_webhook_events' AND policyname = 'Superadmins read webhook events') THEN
    CREATE POLICY "Superadmins read webhook events" ON public.billing_webhook_events FOR SELECT TO authenticated
      USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.uid = auth.uid()::text AND p.role = 'SUPERADMIN'));
  END IF;

  -- billing_minor_purchase_requests: minor reads own requests & creates PENDING requests; admins manage
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'billing_minor_purchase_requests' AND policyname = 'Users read own minor purchase requests') THEN
    CREATE POLICY "Users read own minor purchase requests" ON public.billing_minor_purchase_requests FOR SELECT TO authenticated
      USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = billing_minor_purchase_requests.minor_user_id AND p.uid = auth.uid()::text));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'billing_minor_purchase_requests' AND policyname = 'Users insert pending minor purchase requests') THEN
    CREATE POLICY "Users insert pending minor purchase requests" ON public.billing_minor_purchase_requests FOR INSERT TO authenticated
      WITH CHECK (
        status = 'PENDING'
        AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = billing_minor_purchase_requests.minor_user_id AND p.uid = auth.uid()::text)
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'billing_minor_purchase_requests' AND policyname = 'Admins manage minor purchase requests') THEN
    CREATE POLICY "Admins manage minor purchase requests" ON public.billing_minor_purchase_requests FOR ALL TO authenticated
      USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.uid = auth.uid()::text AND p.role IN ('ADMIN', 'SUPERADMIN')))
      WITH CHECK (EXISTS (SELECT 1 FROM public.profiles p WHERE p.uid = auth.uid()::text AND p.role IN ('ADMIN', 'SUPERADMIN')));
  END IF;
END $$;
