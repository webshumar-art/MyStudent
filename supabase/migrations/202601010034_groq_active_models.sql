-- 202601010034_groq_active_models.sql
-- Migrates retired Groq Llama 3.x models (shutdown August 2026) to active Groq production models

INSERT INTO public.ai_model_config (
  model_key, provider_key, display_name, tier,
  supports_vision, supports_pdf, supports_thinking,
  input_cost_per_1m_usd, output_cost_per_1m_usd,
  max_input_tokens, max_output_tokens, is_default, enabled, notes
)
VALUES
  (
    'openai/gpt-oss-120b',
    'groq',
    'GPT-OSS 120B (Groq)',
    'STANDARD',
    false,
    false,
    true,
    0.15,
    0.75,
    131072,
    32768,
    false,
    true,
    'Modelo de producción activo en Groq (reemplazo oficial de llama-3.3-70b-versatile).'
  ),
  (
    'openai/gpt-oss-20b',
    'groq',
    'GPT-OSS 20B (Groq)',
    'ECONOMY',
    false,
    false,
    true,
    0.10,
    0.50,
    131072,
    16384,
    false,
    true,
    'Modelo rápido de producción activo en Groq (reemplazo oficial de llama-3.1-8b-instant).'
  )
ON CONFLICT (model_key) DO UPDATE SET
  display_name = EXCLUDED.display_name,
  tier = EXCLUDED.tier,
  supports_thinking = EXCLUDED.supports_thinking,
  max_input_tokens = EXCLUDED.max_input_tokens,
  max_output_tokens = EXCLUDED.max_output_tokens,
  enabled = true,
  notes = EXCLUDED.notes,
  updated_at = now();

UPDATE public.ai_model_config
SET enabled = false,
    is_default = false,
    notes = 'Modelo retirado por Groq el 16/08/2026; migrado automáticamente a openai/gpt-oss-*',
    updated_at = now()
WHERE provider_key = 'groq'
  AND model_key IN (
    'llama-3.1-8b-instant',
    'llama-3.3-70b-versatile',
    'llama3-8b-8192',
    'llama3-70b-8192',
    'mixtral-8x7b-32768',
    'gemma2-9b-it'
  );

UPDATE public.ai_operation_config
SET recommended_model_key = 'openai/gpt-oss-120b', updated_at = now()
WHERE recommended_model_key IN ('llama-3.3-70b-versatile', 'llama3-70b-8192', 'mixtral-8x7b-32768');

UPDATE public.ai_operation_config
SET recommended_model_key = 'openai/gpt-oss-20b', updated_at = now()
WHERE recommended_model_key IN ('llama-3.1-8b-instant', 'llama3-8b-8192', 'gemma2-9b-it');

UPDATE public.ai_operation_config
SET fallback_model_key = 'openai/gpt-oss-120b', updated_at = now()
WHERE fallback_model_key IN ('llama-3.3-70b-versatile', 'llama3-70b-8192', 'mixtral-8x7b-32768');

UPDATE public.ai_operation_config
SET fallback_model_key = 'openai/gpt-oss-20b', updated_at = now()
WHERE fallback_model_key IN ('llama-3.1-8b-instant', 'llama3-8b-8192', 'gemma2-9b-it');
