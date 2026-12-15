-- MyStudent: Unified AI Chat Multimodal Persistence
-- Adds intent classification and structured_payload storage to public.ai_messages
-- Safe & non-destructive migration (preserves all existing messages and tables).

ALTER TABLE public.ai_messages
  ADD COLUMN IF NOT EXISTS intent text NOT NULL DEFAULT 'TUTOR';

ALTER TABLE public.ai_messages
  ADD COLUMN IF NOT EXISTS structured_payload jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS ai_messages_conv_intent_idx
  ON public.ai_messages (conversation_id, intent, created_at);
