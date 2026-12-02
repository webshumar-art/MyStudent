-- MyStudent Supabase Migration 0004: Catálogos estructurales del sistema (Logros, Misiones, Configuración)
-- No inserta ningún usuario, clase, mensaje ni dato académico ficticio.

INSERT INTO public.achievements (slug, name, description, icon, condition_type, condition_target, xp_reward)
VALUES
  ('first-task', 'Primer paso académico', 'Completa tu primera tarea registrada en MyStudent.', 'CheckCircle2', 'TASKS_COMPLETED', 1, 40),
  ('task-master-10', 'Constancia en marcha', 'Completa 10 tareas académicas.', 'Flame', 'TASKS_COMPLETED', 10, 120),
  ('first-note', 'Cronista de clase', 'Guarda tu primer apunte personal.', 'BookOpen', 'NOTES_CREATED', 1, 35),
  ('note-archivist-5', 'Biblioteca personal', 'Crea 5 apuntes organizados por asignatura.', 'Library', 'NOTES_CREATED', 5, 100),
  ('planner-pro', 'Agenda ordenada', 'Planifica 3 eventos en tu calendario académico.', 'CalendarCheck', 'EVENTS_CREATED', 3, 60),
  ('class-collaborator', 'Compañero de aula', 'Únete o crea tu primera clase en MyStudent.', 'GraduationCap', 'CLASSES_JOINED', 1, 50)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.missions (slug, title, description, frequency, action_type, target_count, xp_reward, is_active)
VALUES
  ('daily-complete-task', 'Productividad diaria', 'Completa 1 tarea pendiente hoy.', 'DAILY', 'COMPLETE_TASK', 1, 30, true),
  ('daily-create-note', 'Resumen del día', 'Redacta o guarda 1 apunte hoy.', 'DAILY', 'CREATE_NOTE', 1, 25, true),
  ('weekly-five-tasks', 'Ritmo semanal', 'Completa 5 tareas a lo largo de esta semana.', 'WEEKLY', 'COMPLETE_TASK', 5, 110, true),
  ('weekly-calendar-plan', 'Semana planificada', 'Registra 2 eventos de estudio en tu calendario.', 'WEEKLY', 'ORGANIZE_CALENDAR', 2, 65, true),
  ('special-first-grade', 'Seguimiento de notas', 'Registra tu primera calificación académica.', 'SPECIAL', 'RECORD_GRADE', 1, 50, true)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.platform_settings (key, value)
VALUES (
  'general',
  '{"allowRegistration": true, "maintenanceMode": false, "maxUploadSizeMb": 2, "defaultLocale": "es"}'::jsonb
)
ON CONFLICT (key) DO NOTHING;

-- Procedimiento seguro para promover al primer administrador después de registrarse:
-- UPDATE public.profiles SET role = 'ADMIN' WHERE email = 'tu-correo@ejemplo.com';
