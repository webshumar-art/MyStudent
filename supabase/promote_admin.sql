-- MyStudent: Promover cuenta principal a Administrador (ADMIN)
-- Ejecuta este SQL en Supabase -> SQL Editor DESPUÉS de iniciar sesión al menos una vez en la app.

UPDATE public.profiles
SET
  role = 'ADMIN',
  status = 'ACTIVE',
  updated_at = now()
WHERE lower(email) = lower('markitusmine2.0@gmail.com');

-- Registrar el evento en auditoría si el perfil existe
INSERT INTO public.admin_logs (actor_id, action, target_type, target_id, metadata)
SELECT
  id,
  'BOOTSTRAP_FIRST_ADMIN',
  'USER',
  id::text,
  jsonb_build_object('email', email)
FROM public.profiles
WHERE lower(email) = lower('markitusmine2.0@gmail.com')
  AND role = 'ADMIN';

-- Verificación (debe devolver 1 fila con role = 'ADMIN')
SELECT id, email, username, display_name, role, status
FROM public.profiles
WHERE lower(email) = lower('markitusmine2.0@gmail.com');
