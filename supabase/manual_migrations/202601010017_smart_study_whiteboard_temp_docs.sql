-- MyStudent Migration 0017: Smart Study Daily Logs, Whiteboard Materials & Temporary AI Documents
-- Safe, idempotent, non-destructive migration. Execute manually in Supabase SQL Editor.

-- 1. Extend ai_documents for PERMANENT vs TEMPORARY lifecycle and optional Supabase Storage path
ALTER TABLE public.ai_documents
  ADD COLUMN IF NOT EXISTS storage_mode TEXT NOT NULL DEFAULT 'PERMANENT',
  ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS batch_id TEXT,
  ADD COLUMN IF NOT EXISTS storage_path TEXT;

CREATE INDEX IF NOT EXISTS ai_documents_temp_expiry_idx
  ON public.ai_documents (storage_mode, expires_at);

CREATE INDEX IF NOT EXISTS ai_documents_user_batch_idx
  ON public.ai_documents (user_id, batch_id);

-- 2. Extend notes for Smart Study ("¿Qué has hecho hoy en clase?"): topic tags, learned date & multi-attachments
ALTER TABLE public.notes
  ADD COLUMN IF NOT EXISTS topic_tags JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS learned_date TEXT,
  ADD COLUMN IF NOT EXISTS attachments_json JSONB NOT NULL DEFAULT '[]'::jsonb;

CREATE INDEX IF NOT EXISTS notes_user_subject_learned_idx
  ON public.notes (user_id, subject_id, learned_date);

-- 3. Backfill learned_date cleanly on existing Diario de Aprendizaje rows where null
UPDATE public.notes
SET learned_date = to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD')
WHERE category = 'Diario de Aprendizaje'
  AND learned_date IS NULL;

-- 4. Storage bucket + strict per-user RLS policy for private MyStudent AI documents (optional Supabase Storage)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'storage' AND table_name = 'buckets'
  ) THEN
    INSERT INTO storage.buckets (id, name, public, file_size_limit)
    VALUES ('mystudent-private-docs', 'mystudent-private-docs', false, 15728640)
    ON CONFLICT (id) DO NOTHING;
  END IF;
EXCEPTION WHEN insufficient_privilege THEN
  NULL;
END $$;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'storage' AND table_name = 'objects'
  ) THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies
      WHERE schemaname = 'storage'
        AND tablename = 'objects'
        AND policyname = 'mystudent_private_docs_owner_select'
    ) THEN
      CREATE POLICY mystudent_private_docs_owner_select
        ON storage.objects FOR SELECT
        TO authenticated
        USING (bucket_id = 'mystudent-private-docs' AND (storage.foldername(name))[1] = auth.uid()::text);
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM pg_policies
      WHERE schemaname = 'storage'
        AND tablename = 'objects'
        AND policyname = 'mystudent_private_docs_owner_insert'
    ) THEN
      CREATE POLICY mystudent_private_docs_owner_insert
        ON storage.objects FOR INSERT
        TO authenticated
        WITH CHECK (bucket_id = 'mystudent-private-docs' AND (storage.foldername(name))[1] = auth.uid()::text);
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM pg_policies
      WHERE schemaname = 'storage'
        AND tablename = 'objects'
        AND policyname = 'mystudent_private_docs_owner_delete'
    ) THEN
      CREATE POLICY mystudent_private_docs_owner_delete
        ON storage.objects FOR DELETE
        TO authenticated
        USING (bucket_id = 'mystudent-private-docs' AND (storage.foldername(name))[1] = auth.uid()::text);
    END IF;
  END IF;
EXCEPTION WHEN insufficient_privilege THEN
  NULL;
END $$;
