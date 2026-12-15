-- Procedimiento seguro para promover manualmente al primer administrador de MyStudent.
-- Nunca permitir la autoasignación de privilegios ADMIN o MODERATOR desde el registro público.
-- Ejecutar desde consola SQL segura después de que el administrador haya iniciado sesión por primera vez:

-- UPDATE profiles
-- SET role = 'ADMIN'
-- WHERE email = 'tu-correo-admin@ejemplo.com';
