-- MyStudent Supabase Migration 0003: Triggers updated_at, Supabase Realtime y Buckets de Storage

-- 1. Función y triggers para mantener updated_at actualizado automáticamente
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'profiles',
    'subjects',
    'tasks',
    'exams',
    'calendar_events',
    'notes',
    'grades',
    'classes',
    'study_groups',
    'friendships',
    'conversations',
    'reports',
    'support_tickets',
    'platform_settings'
  ]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();',
      tbl,
      tbl
    );
  END LOOP;
END $$;

-- 2. Habilitar Supabase Realtime para mensajería en tiempo real y notificaciones (Plan Gratuito)
ALTER TABLE public.messages REPLICA IDENTITY FULL;
ALTER TABLE public.notifications REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.messages;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
  END IF;
END $$;

-- 3. Buckets opcionales de Supabase Storage (avatars, groups, notes) con límite de 2 MB
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'storage' AND table_name = 'buckets') THEN
    INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    VALUES
      ('avatars', 'avatars', true, 2097152, ARRAY['image/png', 'image/jpeg', 'image/webp']),
      ('groups', 'groups', true, 2097152, ARRAY['image/png', 'image/jpeg', 'image/webp']),
      ('notes', 'notes', false, 2097152, ARRAY['image/png', 'image/jpeg', 'image/webp', 'application/pdf', 'text/plain', 'text/markdown'])
    ON CONFLICT (id) DO NOTHING;
  END IF;
EXCEPTION WHEN insufficient_privilege THEN
  NULL;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'storage' AND table_name = 'objects') THEN
    DROP POLICY IF EXISTS "mystudent_public_avatars_groups_read" ON storage.objects;
    CREATE POLICY "mystudent_public_avatars_groups_read" ON storage.objects
    FOR SELECT TO public
    USING (bucket_id IN ('avatars', 'groups'));

    DROP POLICY IF EXISTS "mystudent_auth_upload_own_folder" ON storage.objects;
    CREATE POLICY "mystudent_auth_upload_own_folder" ON storage.objects
    FOR INSERT TO authenticated
    WITH CHECK (
      bucket_id IN ('avatars', 'groups', 'notes')
      AND (storage.foldername(name))[1] = auth.uid()::text
    );

    DROP POLICY IF EXISTS "mystudent_auth_read_own_notes" ON storage.objects;
    CREATE POLICY "mystudent_auth_read_own_notes" ON storage.objects
    FOR SELECT TO authenticated
    USING (
      bucket_id = 'notes'
      AND (storage.foldername(name))[1] = auth.uid()::text
    );

    DROP POLICY IF EXISTS "mystudent_auth_delete_own_files" ON storage.objects;
    CREATE POLICY "mystudent_auth_delete_own_files" ON storage.objects
    FOR DELETE TO authenticated
    USING (
      bucket_id IN ('avatars', 'groups', 'notes')
      AND (storage.foldername(name))[1] = auth.uid()::text
    );
  END IF;
EXCEPTION WHEN insufficient_privilege THEN
  NULL;
END $$;
