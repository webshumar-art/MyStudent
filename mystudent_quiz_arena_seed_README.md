# Guía de importación: `mystudent_quiz_arena_seed.sql`

Este paquete SQL independiente carga un catálogo oficial, verificado e idempotente para **MyStudent Quiz Arena** directamente sobre PostgreSQL / Supabase.

## Contenido incluido

- **12 categorías oficiales** en `public.qa_quiz_categories`.
- **12 quizzes oficiales publicados** en `public.qa_quizzes` (`is_official = true`, `status = 'PUBLISHED'`, `visibility = 'PUBLIC'`), cubriendo todas las asignaturas requeridas:
  1. `Matemáticas` (`es`)
  2. `Física` (`es`)
  3. `Química` (`es`)
  4. `Biología` (`es`)
  5. `Historia` (`es`)
  6. `Geografía` (`ca`)
  7. `Lengua castellana` (`es`)
  8. `Inglés` (`en`)
  9. `Tecnología` (`es`)
  10. `Informática` (`es`)
  11. `Cultura general` (`es`)
  12. `Razonamiento lógico` (`es`)
- **144 preguntas únicas verificadas** en `public.qa_questions` (**12 preguntas por quiz**), combinando `MULTIPLE_CHOICE`, `TRUE_FALSE`, `SEQUENCE`, `SHORT_ANSWER`, `IMAGE_QUIZ` y `OBSERVATION`.
- **Cero imágenes externas rotas**: las preguntas visuales emplean diagramas `data:image/svg+xml;utf8,...` autocontenidos.

---

## Orden de importación en Supabase SQL Editor

1. Asegúrate de haber aplicado las migraciones base del proyecto y la migración de auditoría:
   - `supabase/migrations/202601010039_systems_audit_proposals.sql`
2. Verifica que exista **al menos un usuario/perfil** en `public.profiles` (inicia sesión una vez en la aplicación o crea tu cuenta administradora).
3. Abre el **SQL Editor** de Supabase, pega el contenido completo de `mystudent_quiz_arena_seed.sql` y ejecútalo.
4. La ejecución es transaccional (`BEGIN; ... COMMIT;`) e idempotente: puedes volver a ejecutarlo sin duplicar categorías, quizzes ni preguntas.

---

## Consultas de verificación tras importar

```sql
-- 1. Comprobar los 12 quizzes oficiales y el total de preguntas por quiz
SELECT
  q.slug,
  q.subject,
  q.language,
  q.is_official,
  q.status,
  COUNT(ques.id) AS total_preguntas
FROM public.qa_quizzes q
LEFT JOIN public.qa_questions ques ON ques.quiz_id = q.id
WHERE q.slug LIKE 'oficial-%'
GROUP BY q.id, q.slug, q.subject, q.language, q.is_official, q.status
ORDER BY q.subject;

-- 2. Comprobar que no existen preguntas sin respuesta correcta configurada
SELECT q.slug, ques.position, ques.question_type
FROM public.qa_questions ques
JOIN public.qa_quizzes q ON q.id = ques.quiz_id
WHERE q.slug LIKE 'oficial-%'
  AND (ques.correct_answer_json IS NULL OR ques.correct_answer_json = '{}'::jsonb);
```

---

## Limpieza o reversión (opcional)

Si en algún entorno de pruebas necesitas retirar únicamente este catálogo oficial (siempre que no tenga partidas asociadas en `qa_match_rounds`):

```sql
BEGIN;

DELETE FROM public.qa_quizzes
WHERE slug LIKE 'oficial-%';

COMMIT;
```
