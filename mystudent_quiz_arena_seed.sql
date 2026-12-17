-- ============================================================================
-- MyStudent Quiz Arena — Official Verified Catalog Seed
-- ============================================================================
-- Transactional, idempotent SQL seed for Supabase / PostgreSQL.
-- Populates:
--   * 12 official categories in public.qa_quiz_categories
--   * 12 official published quizzes in public.qa_quizzes (1 per required subject)
--   * 144 verified unique questions in public.qa_questions (12 per quiz)
-- Safe to re-run multiple times without duplicating quizzes or breaking
-- existing qa_match_rounds foreign keys.
-- Zero external image URLs: visual questions use inline SVG data URIs only.
-- ============================================================================

BEGIN;

-- 1. Ensure all 12 official subject categories exist and are active
INSERT INTO public.qa_quiz_categories (slug, name, description, icon, color, sort_order, is_active)
VALUES
  ('matematicas', 'Matemáticas', 'Álgebra, geometría, cálculo, probabilidad y aritmética aplicada.', 'Calculator', '#2563EB', 1, true),
  ('fisica', 'Física', 'Mecánica, electricidad, óptica, termodinámica y leyes fundamentales.', 'Atom', '#7C3AED', 2, true),
  ('quimica', 'Química', 'Tabla periódica, enlaces, estequiometría, reacciones y pH.', 'FlaskConical', '#10B981', 3, true),
  ('biologia', 'Biología', 'Célula, genética, anatomía, ecología y evolución.', 'Dna', '#059669', 4, true),
  ('historia', 'Historia', 'Edad Antigua, Medieval, Moderna y Contemporánea.', 'Landmark', '#D97706', 5, true),
  ('geografia', 'Geografía', 'Relieve, clima, demografía, continentes y cartografía.', 'Globe', '#0284C7', 6, true),
  ('lengua-castellana', 'Lengua castellana', 'Morfología, sintaxis, ortografía, semántica y literatura.', 'BookOpen', '#E11D48', 7, true),
  ('ingles', 'Inglés', 'Grammar, vocabulary, idioms, phrasal verbs and reading comprehension.', 'Languages', '#4F46E5', 8, true),
  ('tecnologia', 'Tecnología', 'Estructuras, mecanismos, materiales, energía y electrónica básica.', 'Wrench', '#EA580C', 9, true),
  ('informatica', 'Informática', 'Algoritmos, redes, bases de datos, sistemas operativos y ciberseguridad.', 'Cpu', '#0F172A', 10, true),
  ('cultura-general', 'Cultura general', 'Arte, ciencia, sociedad, música, cine y curiosidades universales.', 'Sparkles', '#9333EA', 11, true),
  ('razonamiento-logico', 'Razonamiento lógico', 'Series, deducción, silogismos, patrones visuales y lógica matemática.', 'Brain', '#0D9488', 12, true)
ON CONFLICT (slug) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  icon = EXCLUDED.icon,
  color = EXCLUDED.color,
  sort_order = EXCLUDED.sort_order,
  is_active = true;

-- 2. Seed official quizzes and questions atomically and idempotently
DO $$
DECLARE
  v_creator_id uuid;
  v_quiz_id uuid;
  v_cat_id uuid;
  v_has_rounds boolean;

  -- Clean, offline-safe SVG diagrams (data:image/svg+xml;utf8,...)
  v_svg_triangle text := 'data:image/svg+xml;utf8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%20640%20360%22%3E%3Crect%20width%3D%22640%22%20height%3D%22360%22%20rx%3D%2220%22%20fill%3D%22%230f172a%22%2F%3E%3Cpolygon%20points%3D%22180%2C270%20460%2C270%20180%2C80%22%20fill%3D%22rgba(37%2C99%2C235%2C0.3)%22%20stroke%3D%22%2360a5fa%22%20stroke-width%3D%224%22%2F%3E%3Ctext%20x%3D%22130%22%20y%3D%22185%22%20fill%3D%22%23e2e8f0%22%20font-family%3D%22sans-serif%22%20font-size%3D%2224%22%20font-weight%3D%22bold%22%3E6%20cm%3C%2Ftext%3E%3Ctext%20x%3D%22300%22%20y%3D%22305%22%20fill%3D%22%23e2e8f0%22%20font-family%3D%22sans-serif%22%20font-size%3D%2224%22%20font-weight%3D%22bold%22%3E8%20cm%3C%2Ftext%3E%3Ctext%20x%3D%22340%22%20y%3D%22160%22%20fill%3D%22%23fbbf24%22%20font-family%3D%22sans-serif%22%20font-size%3D%2226%22%20font-weight%3D%22bold%22%3Eh%20%3D%20%3F%3C%2Ftext%3E%3C%2Fsvg%3E';
  v_svg_circuit text := 'data:image/svg+xml;utf8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%20640%20360%22%3E%3Crect%20width%3D%22640%22%20height%3D%22360%22%20rx%3D%2220%22%20fill%3D%22%230c4a6e%22%2F%3E%3Crect%20x%3D%22140%22%20y%3D%2290%22%20width%3D%22360%22%20height%3D%22180%22%20rx%3D%2216%22%20fill%3D%22none%22%20stroke%3D%22%2338bdf8%22%20stroke-width%3D%225%22%2F%3E%3Ccircle%20cx%3D%22140%22%20cy%3D%22180%22%20r%3D%2228%22%20fill%3D%22%23f59e0b%22%2F%3E%3Ctext%20x%3D%22140%22%20y%3D%22188%22%20text-anchor%3D%22middle%22%20fill%3D%22%230f172a%22%20font-family%3D%22sans-serif%22%20font-size%3D%2220%22%20font-weight%3D%22bold%22%3E12V%3C%2Ftext%3E%3Crect%20x%3D%22280%22%20y%3D%2270%22%20width%3D%2280%22%20height%3D%2240%22%20rx%3D%228%22%20fill%3D%22%236366f1%22%2F%3E%3Ctext%20x%3D%22320%22%20y%3D%2296%22%20text-anchor%3D%22middle%22%20fill%3D%22%23fff%22%20font-family%3D%22sans-serif%22%20font-size%3D%2220%22%20font-weight%3D%22bold%22%3E4%20%CE%A9%3C%2Ftext%3E%3Ctext%20x%3D%22320%22%20y%3D%22200%22%20text-anchor%3D%22middle%22%20fill%3D%22%23e2e8f0%22%20font-family%3D%22sans-serif%22%20font-size%3D%2222%22%20font-weight%3D%22bold%22%3EI%20%3D%20V%20%2F%20R%3C%2Ftext%3E%3C%2Fsvg%3E';
  v_svg_cell text := 'data:image/svg+xml;utf8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%20640%20360%22%3E%3Crect%20width%3D%22640%22%20height%3D%22360%22%20rx%3D%2220%22%20fill%3D%22%23064e3b%22%2F%3E%3Cellipse%20cx%3D%22320%22%20cy%3D%22180%22%20rx%3D%22200%22%20ry%3D%22120%22%20fill%3D%22rgba(16%2C185%2C129%2C0.2)%22%20stroke%3D%22%2334d399%22%20stroke-width%3D%225%22%2F%3E%3Ccircle%20cx%3D%22300%22%20cy%3D%22180%22%20r%3D%2250%22%20fill%3D%22rgba(139%2C92%2C246%2C0.5)%22%20stroke%3D%22%23c4b5fd%22%20stroke-width%3D%223%22%2F%3E%3Cellipse%20cx%3D%22425%22%20cy%3D%22145%22%20rx%3D%2236%22%20ry%3D%2218%22%20fill%3D%22rgba(245%2C158%2C11%2C0.7)%22%20stroke%3D%22%23fcd34d%22%20stroke-width%3D%223%22%2F%3E%3Ctext%20x%3D%22425%22%20y%3D%22115%22%20text-anchor%3D%22middle%22%20fill%3D%22%23fde68a%22%20font-family%3D%22sans-serif%22%20font-size%3D%2222%22%20font-weight%3D%22bold%22%3EA%3C%2Ftext%3E%3Ctext%20x%3D%22300%22%20y%3D%22188%22%20text-anchor%3D%22middle%22%20fill%3D%22%23fff%22%20font-family%3D%22sans-serif%22%20font-size%3D%2222%22%20font-weight%3D%22bold%22%3EB%3C%2Ftext%3E%3C%2Fsvg%3E';
  v_svg_pattern text := 'data:image/svg+xml;utf8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%20640%20360%22%3E%3Crect%20width%3D%22640%22%20height%3D%22360%22%20rx%3D%2220%22%20fill%3D%22%231e1b4b%22%2F%3E%3Cg%20font-family%3D%22sans-serif%22%20font-weight%3D%22bold%22%20text-anchor%3D%22middle%22%3E%3Crect%20x%3D%2270%22%20y%3D%22120%22%20width%3D%22100%22%20height%3D%22100%22%20rx%3D%2216%22%20fill%3D%22%232563eb%22%2F%3E%3Ctext%20x%3D%22120%22%20y%3D%22185%22%20fill%3D%22%23fff%22%20font-size%3D%2238%22%3E3%3C%2Ftext%3E%3Crect%20x%3D%22195%22%20y%3D%22120%22%20width%3D%22100%22%20height%3D%22100%22%20rx%3D%2216%22%20fill%3D%22%2310b981%22%2F%3E%3Ctext%20x%3D%22245%22%20y%3D%22185%22%20fill%3D%22%23fff%22%20font-size%3D%2238%22%3E6%3C%2Ftext%3E%3Crect%20x%3D%22320%22%20y%3D%22120%22%20width%3D%22100%22%20height%3D%22100%22%20rx%3D%2216%22%20fill%3D%22%23f59e0b%22%2F%3E%3Ctext%20x%3D%22370%22%20y%3D%22185%22%20fill%3D%22%23fff%22%20font-size%3D%2238%22%3E12%3C%2Ftext%3E%3Crect%20x%3D%22445%22%20y%3D%22120%22%20width%3D%22120%22%20height%3D%22100%22%20rx%3D%2216%22%20fill%3D%22%237c3aed%22%2F%3E%3Ctext%20x%3D%22505%22%20y%3D%22185%22%20fill%3D%22%23fff%22%20font-size%3D%2238%22%3E%3F%3C%2Ftext%3E%3C%2Fg%3E%3C%2Fsvg%3E';
BEGIN
  SELECT id INTO v_creator_id
  FROM public.profiles
  ORDER BY CASE WHEN role IN ('SUPERADMIN', 'ADMIN') THEN 0 ELSE 1 END, created_at ASC
  LIMIT 1;

  IF v_creator_id IS NULL THEN
    RAISE EXCEPTION 'No existe ningún perfil en public.profiles. Inicia sesión al menos una vez antes de importar esta semilla.';
  END IF;

  -- ==========================================================================
  -- QUIZ 1: Matemáticas (es) — 12 preguntas
  -- ==========================================================================
  SELECT id INTO v_cat_id FROM public.qa_quiz_categories WHERE slug = 'matematicas' LIMIT 1;
  INSERT INTO public.qa_quizzes (slug, creator_id, category_id, title, description, subject, education_level, is_official, language, visibility, status, tags_json, default_time_sec, powerups_enabled)
  VALUES (
    'oficial-matematicas-maestria', v_creator_id, v_cat_id,
    'Desafío Oficial de Matemáticas',
    'Álgebra, geometría, probabilidad, fracciones y cálculo mental para competir en Quiz Arena.',
    'Matemáticas', 'ALL', true, 'es', 'PUBLIC', 'PUBLISHED',
    '["álgebra","geometría","cálculo","oficial"]'::jsonb, 20, true
  )
  ON CONFLICT (slug) DO UPDATE SET
    category_id = EXCLUDED.category_id, title = EXCLUDED.title, description = EXCLUDED.description,
    subject = EXCLUDED.subject, is_official = true, language = 'es', visibility = 'PUBLIC', status = 'PUBLISHED', updated_at = now()
  RETURNING id INTO v_quiz_id;

  SELECT EXISTS (SELECT 1 FROM public.qa_match_rounds r JOIN public.qa_questions q ON r.question_id = q.id WHERE q.quiz_id = v_quiz_id) INTO v_has_rounds;
  IF NOT v_has_rounds THEN
    DELETE FROM public.qa_questions WHERE quiz_id = v_quiz_id;
    INSERT INTO public.qa_questions (quiz_id, position, question_type, prompt, explanation, image_url, options_json, correct_answer_json, time_limit_sec, difficulty, points_base) VALUES
    (v_quiz_id, 0, 'OBSERVATION', 'Observa el triángulo rectángulo con catetos de 6 cm y 8 cm. ¿Cuánto mide su hipotenusa h?', 'Por el teorema de Pitágoras: sqrt(6² + 8²) = sqrt(36 + 64) = 10 cm.', v_svg_triangle, '[{"id":"opt_1","text":"10 cm"},{"id":"opt_2","text":"12 cm"},{"id":"opt_3","text":"14 cm"},{"id":"opt_4","text":"9 cm"}]'::jsonb, '{"optionId":"opt_1"}'::jsonb, 22, 'EASY', 800),
    (v_quiz_id, 1, 'MULTIPLE_CHOICE', '¿Cuál es la solución de la ecuación lineal 3x - 7 = 14?', 'Sumando 7 en ambos lados: 3x = 21, por tanto x = 7.', NULL, '[{"id":"opt_1","text":"x = 5"},{"id":"opt_2","text":"x = 7"},{"id":"opt_3","text":"x = 9"},{"id":"opt_4","text":"x = 21"}]'::jsonb, '{"optionId":"opt_2"}'::jsonb, 18, 'EASY', 750),
    (v_quiz_id, 2, 'TRUE_FALSE', 'Todo número primo mayor que 2 es impar.', 'El único número primo par es el 2; cualquier otro número par es divisible entre 2.', NULL, '[{"id":"opt_1","text":"Verdadero"},{"id":"opt_2","text":"Falso"}]'::jsonb, '{"optionId":"opt_1"}'::jsonb, 12, 'EASY', 650),
    (v_quiz_id, 3, 'SHORT_ANSWER', '¿Cuánto suman los ángulos interiores de cualquier triángulo en geometría euclidiana (en grados)?', 'La suma de los tres ángulos interiores de todo triángulo plano es siempre 180 grados.', NULL, '[]'::jsonb, '{"accepted":["180","180 grados"],"text":"180"}'::jsonb, 16, 'EASY', 700),
    (v_quiz_id, 4, 'SEQUENCE', 'Ordena estos valores de menor a mayor: 3/4, 0.5, 7/8 y 25%.', 'En forma decimal: 25% = 0.25 < 0.5 < 3/4 (0.75) < 7/8 (0.875).', NULL, '[{"id":"opt_3","text":"3/4"},{"id":"opt_1","text":"25%"},{"id":"opt_4","text":"7/8"},{"id":"opt_2","text":"0.5"}]'::jsonb, '{"order":["opt_1","opt_2","opt_3","opt_4"]}'::jsonb, 26, 'MEDIUM', 950),
    (v_quiz_id, 5, 'MULTIPLE_CHOICE', 'Si lanzas un dado cúbico equilibrado de 6 caras, ¿cuál es la probabilidad de obtener un número múltiplo de 3?', 'Los múltiplos de 3 en el dado son 3 y 6 (2 de 6 casos posibles), es decir, 2/6 = 1/3.', NULL, '[{"id":"opt_1","text":"1/6"},{"id":"opt_2","text":"1/3"},{"id":"opt_3","text":"1/2"},{"id":"opt_4","text":"2/3"}]'::jsonb, '{"optionId":"opt_2"}'::jsonb, 18, 'MEDIUM', 850),
    (v_quiz_id, 6, 'MULTIPLE_CHOICE', '¿Cuál es el área de un círculo cuyo radio mide 5 cm (expresada en función de π)?', 'El área del círculo es π · r² = π · 5² = 25π cm².', NULL, '[{"id":"opt_1","text":"10π cm²"},{"id":"opt_2","text":"25π cm²"},{"id":"opt_3","text":"5π cm²"},{"id":"opt_4","text":"50π cm²"}]'::jsonb, '{"optionId":"opt_2"}'::jsonb, 18, 'MEDIUM', 850),
    (v_quiz_id, 7, 'MULTIPLE_CHOICE', '¿Qué valor tiene log₁₀(1000)?', 'Como 10³ = 1000, el logaritmo en base 10 de 1000 es 3.', NULL, '[{"id":"opt_1","text":"2"},{"id":"opt_2","text":"3"},{"id":"opt_3","text":"10"},{"id":"opt_4","text":"100"}]'::jsonb, '{"optionId":"opt_2"}'::jsonb, 16, 'MEDIUM', 850),
    (v_quiz_id, 8, 'TRUE_FALSE', 'El producto de dos números negativos siempre da como resultado un número negativo.', 'Falso: por la regla de los signos, menos por menos es más.', NULL, '[{"id":"opt_1","text":"Verdadero"},{"id":"opt_2","text":"Falso"}]'::jsonb, '{"optionId":"opt_2"}'::jsonb, 12, 'EASY', 650),
    (v_quiz_id, 9, 'MULTIPLE_CHOICE', '¿Cuál es la derivada de f(x) = x³ + 4x respecto a x?', 'Aplicando la regla de la potencia: d/dx(x³) = 3x² y d/dx(4x) = 4.', NULL, '[{"id":"opt_1","text":"3x² + 4"},{"id":"opt_2","text":"x² + 4"},{"id":"opt_3","text":"3x + 4"},{"id":"opt_4","text":"3x³ + 4"}]'::jsonb, '{"optionId":"opt_1"}'::jsonb, 22, 'HARD', 1100),
    (v_quiz_id, 10, 'SHORT_ANSWER', '¿Cuál es el mínimo común múltiplo (mcm) de 12 y 18?', 'Los múltiplos de 18 son 18, 36... y 36 también es divisible por 12.', NULL, '[]'::jsonb, '{"accepted":["36"],"text":"36"}'::jsonb, 18, 'MEDIUM', 850),
    (v_quiz_id, 11, 'MULTIPLE_CHOICE', 'Una camiseta cuesta 40 € y tiene un descuento del 25%. ¿Cuál es su precio final?', 'El 25% de 40 € es 10 €, por lo que 40 - 10 = 30 €.', NULL, '[{"id":"opt_1","text":"28 €"},{"id":"opt_2","text":"30 €"},{"id":"opt_3","text":"32 €"},{"id":"opt_4","text":"35 €"}]'::jsonb, '{"optionId":"opt_2"}'::jsonb, 16, 'EASY', 750);
  END IF;

  -- ==========================================================================
  -- QUIZ 2: Física (es) — 12 preguntas
  -- ==========================================================================
  SELECT id INTO v_cat_id FROM public.qa_quiz_categories WHERE slug = 'fisica' LIMIT 1;
  INSERT INTO public.qa_quizzes (slug, creator_id, category_id, title, description, subject, education_level, is_official, language, visibility, status, tags_json, default_time_sec, powerups_enabled)
  VALUES (
    'oficial-fisica-universo', v_creator_id, v_cat_id,
    'Física en Acción: Leyes y Energía',
    'Pon a prueba tus conocimientos de cinemática, fuerzas, electricidad, ondas y astronomía.',
    'Física', 'ALL', true, 'es', 'PUBLIC', 'PUBLISHED',
    '["mecánica","electricidad","óptica","oficial"]'::jsonb, 20, true
  )
  ON CONFLICT (slug) DO UPDATE SET
    category_id = EXCLUDED.category_id, title = EXCLUDED.title, description = EXCLUDED.description,
    subject = EXCLUDED.subject, is_official = true, language = 'es', visibility = 'PUBLIC', status = 'PUBLISHED', updated_at = now()
  RETURNING id INTO v_quiz_id;

  SELECT EXISTS (SELECT 1 FROM public.qa_match_rounds r JOIN public.qa_questions q ON r.question_id = q.id WHERE q.quiz_id = v_quiz_id) INTO v_has_rounds;
  IF NOT v_has_rounds THEN
    DELETE FROM public.qa_questions WHERE quiz_id = v_quiz_id;
    INSERT INTO public.qa_questions (quiz_id, position, question_type, prompt, explanation, image_url, options_json, correct_answer_json, time_limit_sec, difficulty, points_base) VALUES
    (v_quiz_id, 0, 'IMAGE_QUIZ', 'Según el diagrama del circuito (12 V y resistencia de 4 Ω), ¿qué intensidad de corriente circula?', 'Por la ley de Ohm, I = V / R = 12 V / 4 Ω = 3 A.', v_svg_circuit, '[{"id":"opt_1","text":"2 A"},{"id":"opt_2","text":"3 A"},{"id":"opt_3","text":"4 A"},{"id":"opt_4","text":"48 A"}]'::jsonb, '{"optionId":"opt_2"}'::jsonb, 22, 'EASY', 800),
    (v_quiz_id, 1, 'MULTIPLE_CHOICE', '¿Cuál es la unidad de medida de la fuerza en el Sistema Internacional (SI)?', 'La fuerza se mide en newtons (N), equivalente a kg·m/s².', NULL, '[{"id":"opt_1","text":"Julio (J)"},{"id":"opt_2","text":"Vatio (W)"},{"id":"opt_3","text":"Newton (N)"},{"id":"opt_4","text":"Pascal (Pa)"}]'::jsonb, '{"optionId":"opt_3"}'::jsonb, 15, 'EASY', 700),
    (v_quiz_id, 2, 'TRUE_FALSE', 'La masa de un objeto cambia cuando se traslada de la Tierra a la Luna.', 'Falso: lo que cambia es el peso (por la menor gravedad lunar); la masa permanece constante.', NULL, '[{"id":"opt_1","text":"Verdadero"},{"id":"opt_2","text":"Falso"}]'::jsonb, '{"optionId":"opt_2"}'::jsonb, 14, 'EASY', 700),
    (v_quiz_id, 3, 'MULTIPLE_CHOICE', 'Un coche circula a velocidad constante de 90 km/h. ¿A cuántos metros por segundo equivale?', 'Para pasar de km/h a m/s dividimos entre 3.6: 90 / 3.6 = 25 m/s.', NULL, '[{"id":"opt_1","text":"15 m/s"},{"id":"opt_2","text":"25 m/s"},{"id":"opt_3","text":"30 m/s"},{"id":"opt_4","text":"45 m/s"}]'::jsonb, '{"optionId":"opt_2"}'::jsonb, 20, 'MEDIUM', 850),
    (v_quiz_id, 4, 'SHORT_ANSWER', '¿Qué nombre recibe la magnitud física que mide el trabajo realizado por unidad de tiempo?', 'La potencia (P = W / t) se mide en vatios (W).', NULL, '[]'::jsonb, '{"accepted":["potencia","la potencia"],"text":"Potencia"}'::jsonb, 18, 'MEDIUM', 850),
    (v_quiz_id, 5, 'MULTIPLE_CHOICE', '¿Qué ley de Newton afirma que a toda fuerza de acción le corresponde una reacción igual y opuesta?', 'Es la Tercera Ley de Newton o principio de acción y reacción.', NULL, '[{"id":"opt_1","text":"Primera ley (Inercia)"},{"id":"opt_2","text":"Segunda ley (F=m·a)"},{"id":"opt_3","text":"Tercera ley (Acción-reacción)"},{"id":"opt_4","text":"Ley de gravitación universal"}]'::jsonb, '{"optionId":"opt_3"}'::jsonb, 16, 'EASY', 750),
    (v_quiz_id, 6, 'SEQUENCE', 'Ordena estas ondas electromagnéticas de menor a mayor frecuencia (de menor energía a mayor energía):', 'El orden creciente en frecuencia es: Microondas < Luz visible < Rayos X < Rayos gamma.', NULL, '[{"id":"opt_3","text":"Rayos X"},{"id":"opt_1","text":"Microondas"},{"id":"opt_4","text":"Rayos gamma"},{"id":"opt_2","text":"Luz visible"}]'::jsonb, '{"order":["opt_1","opt_2","opt_3","opt_4"]}'::jsonb, 25, 'HARD', 1050),
    (v_quiz_id, 7, 'MULTIPLE_CHOICE', 'La velocidad aproximada de la luz en el vacío es:', 'La velocidad de la luz en el vacío c ≈ 299 792 458 m/s ≈ 300 000 km/s.', NULL, '[{"id":"opt_1","text":"340 m/s"},{"id":"opt_2","text":"3 000 km/s"},{"id":"opt_3","text":"300 000 km/s"},{"id":"opt_4","text":"3 000 000 km/s"}]'::jsonb, '{"optionId":"opt_3"}'::jsonb, 16, 'EASY', 750),
    (v_quiz_id, 8, 'TRUE_FALSE', 'El sonido puede propagarse en el vacío absoluto del espacio exterior.', 'Falso: el sonido es una onda mecánica que necesita un medio material (aire, agua, sólidos) para propagarse.', NULL, '[{"id":"opt_1","text":"Verdadero"},{"id":"opt_2","text":"Falso"}]'::jsonb, '{"optionId":"opt_2"}'::jsonb, 12, 'EASY', 650),
    (v_quiz_id, 9, 'MULTIPLE_CHOICE', 'Si un cuerpo de 4 kg cae libremente en la Tierra (g ≈ 9.8 m/s²) desde 5 m de altura, su energía potencial inicial es:', 'Ep = m · g · h = 4 · 9.8 · 5 = 196 julios.', NULL, '[{"id":"opt_1","text":"98 J"},{"id":"opt_2","text":"196 J"},{"id":"opt_3","text":"49 J"},{"id":"opt_4","text":"392 J"}]'::jsonb, '{"optionId":"opt_2"}'::jsonb, 22, 'MEDIUM', 950),
    (v_quiz_id, 10, 'MULTIPLE_CHOICE', '¿Qué fenómeno óptico explica que una cuchara parezca doblarse dentro de un vaso con agua?', 'La refracción se produce cuando la luz cambia de velocidad y dirección al pasar de un medio a otro.', NULL, '[{"id":"opt_1","text":"Reflexión total"},{"id":"opt_2","text":"Refracción"},{"id":"opt_3","text":"Polarización"},{"id":"opt_4","text":"Difracción"}]'::jsonb, '{"optionId":"opt_2"}'::jsonb, 18, 'MEDIUM', 850),
    (v_quiz_id, 11, 'SHORT_ANSWER', '¿Cómo se llama la unidad del SI utilizada para medir la frecuencia (ciclos por segundo)?', 'Un hercio (Hz) equivale a un ciclo por segundo.', NULL, '[]'::jsonb, '{"accepted":["hercio","hercios","hertz","hz"],"text":"Hercio"}'::jsonb, 16, 'MEDIUM', 800);
  END IF;

  -- ==========================================================================
  -- QUIZ 3: Química (es) — 12 preguntas
  -- ==========================================================================
  SELECT id INTO v_cat_id FROM public.qa_quiz_categories WHERE slug = 'quimica' LIMIT 1;
  INSERT INTO public.qa_quizzes (slug, creator_id, category_id, title, description, subject, education_level, is_official, language, visibility, status, tags_json, default_time_sec, powerups_enabled)
  VALUES (
    'oficial-quimica-elementos', v_creator_id, v_cat_id,
    'Química Esencial: Átomos y Reacciones',
    'Símbolos químicos, pH, enlaces, estados de la materia y estequiometría fundamental.',
    'Química', 'ALL', true, 'es', 'PUBLIC', 'PUBLISHED',
    '["elementos","reacciones","enlaces","oficial"]'::jsonb, 20, true
  )
  ON CONFLICT (slug) DO UPDATE SET
    category_id = EXCLUDED.category_id, title = EXCLUDED.title, description = EXCLUDED.description,
    subject = EXCLUDED.subject, is_official = true, language = 'es', visibility = 'PUBLIC', status = 'PUBLISHED', updated_at = now()
  RETURNING id INTO v_quiz_id;

  SELECT EXISTS (SELECT 1 FROM public.qa_match_rounds r JOIN public.qa_questions q ON r.question_id = q.id WHERE q.quiz_id = v_quiz_id) INTO v_has_rounds;
  IF NOT v_has_rounds THEN
    DELETE FROM public.qa_questions WHERE quiz_id = v_quiz_id;
    INSERT INTO public.qa_questions (quiz_id, position, question_type, prompt, explanation, image_url, options_json, correct_answer_json, time_limit_sec, difficulty, points_base) VALUES
    (v_quiz_id, 0, 'MULTIPLE_CHOICE', '¿Cuál es el símbolo químico del oro en la tabla periódica?', 'Au procede del latín "aurum". Ag corresponde a la plata.', NULL, '[{"id":"opt_1","text":"Ag"},{"id":"opt_2","text":"Au"},{"id":"opt_3","text":"Fe"},{"id":"opt_4","text":"Or"}]'::jsonb, '{"optionId":"opt_2"}'::jsonb, 14, 'EASY', 700),
    (v_quiz_id, 1, 'MULTIPLE_CHOICE', 'Una disolución con pH = 2 se considera:', 'En la escala de 0 a 14, valores menores que 7 son ácidos, 7 es neutro y mayores que 7 son básicos.', NULL, '[{"id":"opt_1","text":"Neutra"},{"id":"opt_2","text":"Fuertemente ácida"},{"id":"opt_3","text":"Básica"},{"id":"opt_4","text":"Alcalina débil"}]'::jsonb, '{"optionId":"opt_2"}'::jsonb, 16, 'EASY', 750),
    (v_quiz_id, 2, 'TRUE_FALSE', 'Los protones tienen carga eléctrica negativa y orbitan fuera del núcleo atómico.', 'Falso: los protones tienen carga positiva y residen en el núcleo junto con los neutrones.', NULL, '[{"id":"opt_1","text":"Verdadero"},{"id":"opt_2","text":"Falso"}]'::jsonb, '{"optionId":"opt_2"}'::jsonb, 12, 'EASY', 650),
    (v_quiz_id, 3, 'SHORT_ANSWER', '¿Cuál es la fórmula química del cloruro de sodio (sal común)?', 'Está formado por un átomo de sodio (Na) y uno de cloro (Cl): NaCl.', NULL, '[]'::jsonb, '{"accepted":["nacl"],"text":"NaCl"}'::jsonb, 16, 'EASY', 750),
    (v_quiz_id, 4, 'MULTIPLE_CHOICE', '¿Qué tipo de enlace químico se forma al compartir pares de electrones entre átomos no metálicos?', 'En el enlace covalente los átomos comparten electrones; en el iónico los transfieren.', NULL, '[{"id":"opt_1","text":"Enlace iónico"},{"id":"opt_2","text":"Enlace covalente"},{"id":"opt_3","text":"Enlace metálico"},{"id":"opt_4","text":"Fuerza centrífuga"}]'::jsonb, '{"optionId":"opt_2"}'::jsonb, 18, 'MEDIUM', 850),
    (v_quiz_id, 5, 'MULTIPLE_CHOICE', '¿Cómo se denomina el paso directo de estado sólido a estado gaseoso sin pasar por líquido?', 'Este cambio de estado se llama sublimación (por ejemplo, en el yodo o hielo seco).', NULL, '[{"id":"opt_1","text":"Condensación"},{"id":"opt_2","text":"Fusión"},{"id":"opt_3","text":"Sublimación"},{"id":"opt_4","text":"Solidificación"}]'::jsonb, '{"optionId":"opt_3"}'::jsonb, 16, 'MEDIUM', 850),
    (v_quiz_id, 6, 'SEQUENCE', 'Ordena estos cuatro elementos según su número atómico creciente (Z):', 'Números atómicos: Hidrógeno (1) < Helio (2) < Carbono (6) < Oxígeno (8).', NULL, '[{"id":"opt_3","text":"Carbono (C)"},{"id":"opt_1","text":"Hidrógeno (H)"},{"id":"opt_4","text":"Oxígeno (O)"},{"id":"opt_2","text":"Helio (He)"}]'::jsonb, '{"order":["opt_1","opt_2","opt_3","opt_4"]}'::jsonb, 22, 'MEDIUM', 900),
    (v_quiz_id, 7, 'MULTIPLE_CHOICE', '¿Cuál es el gas más abundante en la atmósfera terrestre (aproximadamente el 78%)?', 'El aire seco contiene ~78% de nitrógeno (N₂), ~21% de oxígeno (O₂) y ~1% de argón y otros gases.', NULL, '[{"id":"opt_1","text":"Oxígeno (O₂)"},{"id":"opt_2","text":"Dióxido de carbono (CO₂)"},{"id":"opt_3","text":"Nitrógeno (N₂)"},{"id":"opt_4","text":"Hidrógeno (H₂)"}]'::jsonb, '{"optionId":"opt_3"}'::jsonb, 15, 'EASY', 750),
    (v_quiz_id, 8, 'TRUE_FALSE', 'En una reacción química ordinaria, la masa total de los reactivos es igual a la masa total de los productos.', 'Verdadero: es la ley de conservación de la masa formulada por Antoine Lavoisier.', NULL, '[{"id":"opt_1","text":"Verdadero"},{"id":"opt_2","text":"Falso"}]'::jsonb, '{"optionId":"opt_1"}'::jsonb, 14, 'EASY', 700),
    (v_quiz_id, 9, 'MULTIPLE_CHOICE', '¿Qué partículas definen exactamente a qué elemento químico pertenece un átomo?', 'El número atómico (Z) es el número de protones en el núcleo y determina el elemento.', NULL, '[{"id":"opt_1","text":"Neutrones"},{"id":"opt_2","text":"Protones"},{"id":"opt_3","text":"Electrones de valencia"},{"id":"opt_4","text":"Fotones"}]'::jsonb, '{"optionId":"opt_2"}'::jsonb, 18, 'MEDIUM', 850),
    (v_quiz_id, 10, 'MULTIPLE_CHOICE', 'Un mol de cualquier sustancia contiene aproximadamente cuántas entidades elementales (constante de Avogadro)?', 'La constante de Avogadro es Nₐ ≈ 6.022 × 10²³ mol⁻¹.', NULL, '[{"id":"opt_1","text":"6.022 × 10²³"},{"id":"opt_2","text":"3.14 × 10¹²"},{"id":"opt_3","text":"9.81 × 10⁹"},{"id":"opt_4","text":"1.60 × 10⁻¹⁹"}]'::jsonb, '{"optionId":"opt_1"}'::jsonb, 20, 'HARD', 1000),
    (v_quiz_id, 11, 'SHORT_ANSWER', '¿Qué símbolo químico representa al hierro?', 'Fe procede del latín "ferrum".', NULL, '[]'::jsonb, '{"accepted":["fe"],"text":"Fe"}'::jsonb, 14, 'EASY', 700);
  END IF;

  -- ==========================================================================
  -- QUIZ 4: Biología (es) — 12 preguntas
  -- ==========================================================================
  SELECT id INTO v_cat_id FROM public.qa_quiz_categories WHERE slug = 'biologia' LIMIT 1;
  INSERT INTO public.qa_quizzes (slug, creator_id, category_id, title, description, subject, education_level, is_official, language, visibility, status, tags_json, default_time_sec, powerups_enabled)
  VALUES (
    'oficial-biologia-vida', v_creator_id, v_cat_id,
    'Biología Celular, Genética y Vida',
    'Explora la estructura celular, la fotosíntesis, el ADN, el cuerpo humano y los ecosistemas.',
    'Biología', 'ALL', true, 'es', 'PUBLIC', 'PUBLISHED',
    '["célula","genética","anatomía","oficial"]'::jsonb, 20, true
  )
  ON CONFLICT (slug) DO UPDATE SET
    category_id = EXCLUDED.category_id, title = EXCLUDED.title, description = EXCLUDED.description,
    subject = EXCLUDED.subject, is_official = true, language = 'es', visibility = 'PUBLIC', status = 'PUBLISHED', updated_at = now()
  RETURNING id INTO v_quiz_id;

  SELECT EXISTS (SELECT 1 FROM public.qa_match_rounds r JOIN public.qa_questions q ON r.question_id = q.id WHERE q.quiz_id = v_quiz_id) INTO v_has_rounds;
  IF NOT v_has_rounds THEN
    DELETE FROM public.qa_questions WHERE quiz_id = v_quiz_id;
    INSERT INTO public.qa_questions (quiz_id, position, question_type, prompt, explanation, image_url, options_json, correct_answer_json, time_limit_sec, difficulty, points_base) VALUES
    (v_quiz_id, 0, 'IMAGE_QUIZ', 'En este esquema de una célula eucariota, ¿qué orgánulo marcado con la letra A produce energía (ATP)?', 'La mitocondria es la central energética de la célula mediante la respiración celular.', v_svg_cell, '[{"id":"opt_1","text":"Ribosoma"},{"id":"opt_2","text":"Mitocondria"},{"id":"opt_3","text":"Lisosoma"},{"id":"opt_4","text":"Aparato de Golgi"}]'::jsonb, '{"optionId":"opt_2"}'::jsonb, 20, 'EASY', 800),
    (v_quiz_id, 1, 'MULTIPLE_CHOICE', '¿En qué orgánulo de las células vegetales ocurre principalmente la fotosíntesis?', 'Los cloroplastos contienen clorofila y transforman energía luminosa en energía química.', NULL, '[{"id":"opt_1","text":"Mitocondria"},{"id":"opt_2","text":"Cloroplasto"},{"id":"opt_3","text":"Centriolo"},{"id":"opt_4","text":"Núcleo"}]'::jsonb, '{"optionId":"opt_2"}'::jsonb, 16, 'EASY', 750),
    (v_quiz_id, 2, 'TRUE_FALSE', 'Las células procariotas carecen de envoltura nuclear definida que rodee su material genético.', 'Verdadero: en las bacterias (procariotas) el ADN se encuentra en el nucleoide sin membrana nuclear.', NULL, '[{"id":"opt_1","text":"Verdadero"},{"id":"opt_2","text":"Falso"}]'::jsonb, '{"optionId":"opt_1"}'::jsonb, 14, 'EASY', 700),
    (v_quiz_id, 3, 'SHORT_ANSWER', '¿Qué base nitrogenada se empareja siempre con la Adenina (A) en la doble hélice de ADN?', 'En el ADN, la Adenina se empareja con la Timina (A-T) y la Citosina con la Guanina (C-G).', NULL, '[]'::jsonb, '{"accepted":["timina","t"],"text":"Timina"}'::jsonb, 18, 'MEDIUM', 850),
    (v_quiz_id, 4, 'SEQUENCE', 'Ordena los niveles de organización biológica de menor a mayor complejidad:', 'La jerarquía biológica va de célula -> tejido -> órgano -> sistema/aparato.', NULL, '[{"id":"opt_3","text":"Órgano"},{"id":"opt_1","text":"Célula"},{"id":"opt_4","text":"Sistema"},{"id":"opt_2","text":"Tejido"}]'::jsonb, '{"order":["opt_1","opt_2","opt_3","opt_4"]}'::jsonb, 22, 'EASY', 800),
    (v_quiz_id, 5, 'MULTIPLE_CHOICE', '¿Cuál es el tipo de división celular que reduce a la mitad el número de cromosomas para formar gametos?', 'La meiosis genera células haploides (gametos), mientras que la mitosis conserva el número diploide.', NULL, '[{"id":"opt_1","text":"Mitosis"},{"id":"opt_2","text":"Meiosis"},{"id":"opt_3","text":"Bipartición"},{"id":"opt_4","text":"Gemación"}]'::jsonb, '{"optionId":"opt_2"}'::jsonb, 18, 'MEDIUM', 850),
    (v_quiz_id, 6, 'MULTIPLE_CHOICE', '¿Qué proteína de los glóbulos rojos transporta el oxígeno desde los pulmones hasta los tejidos?', 'La hemoglobina contiene hierro en su grupo hemo y fija el O₂ de forma reversible.', NULL, '[{"id":"opt_1","text":"Insulina"},{"id":"opt_2","text":"Queratina"},{"id":"opt_3","text":"Hemoglobina"},{"id":"opt_4","text":"Amilasa"}]'::jsonb, '{"optionId":"opt_3"}'::jsonb, 16, 'EASY', 750),
    (v_quiz_id, 7, 'TRUE_FALSE', 'Los hongos pertenecen al reino vegetal porque no se desplazan activamente.', 'Falso: los hongos pertenecen al reino Fungi, son heterótrofos y poseen paredes de quitina.', NULL, '[{"id":"opt_1","text":"Verdadero"},{"id":"opt_2","text":"Falso"}]'::jsonb, '{"optionId":"opt_2"}'::jsonb, 14, 'EASY', 700),
    (v_quiz_id, 8, 'MULTIPLE_CHOICE', '¿Cuántos cromosomas tiene normalmente una célula somática humana diploide?', 'Los seres humanos tenemos 23 pares de cromosomas, es decir, 46 cromosomas en total.', NULL, '[{"id":"opt_1","text":"23"},{"id":"opt_2","text":"46"},{"id":"opt_3","text":"48"},{"id":"opt_4","text":"32"}]'::jsonb, '{"optionId":"opt_2"}'::jsonb, 15, 'EASY', 750),
    (v_quiz_id, 9, 'MULTIPLE_CHOICE', 'En una cadena trófica, ¿qué papel cumplen las bacterias descomponedoras y muchos hongos?', 'Transforman la materia orgánica muerta en nutrientes minerales reutilizables por los productores.', NULL, '[{"id":"opt_1","text":"Productores primarios"},{"id":"opt_2","text":"Consumidores cuaternarios"},{"id":"opt_3","text":"Descomponedores"},{"id":"opt_4","text":"Parásitos exclusivos"}]'::jsonb, '{"optionId":"opt_3"}'::jsonb, 16, 'EASY', 750),
    (v_quiz_id, 10, 'MULTIPLE_CHOICE', '¿Qué molécula actúa como mensajera llevando la información genética del núcleo a los ribosomas?', 'El ARN mensajero (ARNm) transcribe la secuencia del ADN para dirigir la síntesis de proteínas.', NULL, '[{"id":"opt_1","text":"ARN mensajero (ARNm)"},{"id":"opt_2","text":"Glucógeno"},{"id":"opt_3","text":"Colesterol"},{"id":"opt_4","text":"Celulosa"}]'::jsonb, '{"optionId":"opt_1"}'::jsonb, 18, 'MEDIUM', 900),
    (v_quiz_id, 11, 'SHORT_ANSWER', '¿Cómo se llama la teoría evolutiva propuesta por Charles Darwin basada en el éxito reproductivo diferencial?', 'Charles Darwin formuló la evolución por selección natural en "El origen de las especies" (1859).', NULL, '[]'::jsonb, '{"accepted":["seleccion natural","selección natural"],"text":"Selección natural"}'::jsonb, 18, 'MEDIUM', 850);
  END IF;

  -- ==========================================================================
  -- QUIZ 5: Historia (es) — 12 preguntas
  -- ==========================================================================
  SELECT id INTO v_cat_id FROM public.qa_quiz_categories WHERE slug = 'historia' LIMIT 1;
  INSERT INTO public.qa_quizzes (slug, creator_id, category_id, title, description, subject, education_level, is_official, language, visibility, status, tags_json, default_time_sec, powerups_enabled)
  VALUES (
    'oficial-historia-universal', v_creator_id, v_cat_id,
    'Crónicas de la Historia Universal',
    'Recorre desde la Antigüedad y el Renacimiento hasta las revoluciones contemporáneas.',
    'Historia', 'ALL', true, 'es', 'PUBLIC', 'PUBLISHED',
    '["civilizaciones","edad moderna","contemporánea","oficial"]'::jsonb, 20, true
  )
  ON CONFLICT (slug) DO UPDATE SET
    category_id = EXCLUDED.category_id, title = EXCLUDED.title, description = EXCLUDED.description,
    subject = EXCLUDED.subject, is_official = true, language = 'es', visibility = 'PUBLIC', status = 'PUBLISHED', updated_at = now()
  RETURNING id INTO v_quiz_id;

  SELECT EXISTS (SELECT 1 FROM public.qa_match_rounds r JOIN public.qa_questions q ON r.question_id = q.id WHERE q.quiz_id = v_quiz_id) INTO v_has_rounds;
  IF NOT v_has_rounds THEN
    DELETE FROM public.qa_questions WHERE quiz_id = v_quiz_id;
    INSERT INTO public.qa_questions (quiz_id, position, question_type, prompt, explanation, image_url, options_json, correct_answer_json, time_limit_sec, difficulty, points_base) VALUES
    (v_quiz_id, 0, 'SEQUENCE', 'Ordena cronológicamente estas grandes etapas históricas de la más antigua a la más reciente:', 'Secuencia clásica: Prehistoria -> Edad Antigua -> Edad Media -> Edad Moderna.', NULL, '[{"id":"opt_3","text":"Edad Media"},{"id":"opt_1","text":"Prehistoria"},{"id":"opt_4","text":"Edad Moderna"},{"id":"opt_2","text":"Edad Antigua"}]'::jsonb, '{"order":["opt_1","opt_2","opt_3","opt_4"]}'::jsonb, 22, 'EASY', 800),
    (v_quiz_id, 1, 'MULTIPLE_CHOICE', '¿Qué acontecimiento suele marcar tradicionalmente el inicio de la Edad Contemporánea en Europa?', 'La Revolución francesa de 1789 transformó el orden político y social del Antiguo Régimen.', NULL, '[{"id":"opt_1","text":"La caída de Roma en 476"},{"id":"opt_2","text":"La invención de la imprenta"},{"id":"opt_3","text":"La Revolución francesa (1789)"},{"id":"opt_4","text":"La Primera Guerra Mundial"}]'::jsonb, '{"optionId":"opt_3"}'::jsonb, 18, 'EASY', 750),
    (v_quiz_id, 2, 'TRUE_FALSE', 'La escritura cuneiforme surgió en Mesopotamia hace más de cinco mil años.', 'Verdadero: los sumerios desarrollaron la escritura cuneiforme sobre tablillas de arcilla hacia el 3200 a. C.', NULL, '[{"id":"opt_1","text":"Verdadero"},{"id":"opt_2","text":"Falso"}]'::jsonb, '{"optionId":"opt_1"}'::jsonb, 14, 'EASY', 700),
    (v_quiz_id, 3, 'SHORT_ANSWER', '¿En qué año llegó Cristóbal Colón a América por primera vez?', 'El 12 de octubre de 1492 arribó al Caribe americano.', NULL, '[]'::jsonb, '{"accepted":["1492"],"text":"1492"}'::jsonb, 15, 'EASY', 700),
    (v_quiz_id, 4, 'MULTIPLE_CHOICE', '¿Quién perfeccionó la imprenta de tipos móviles en Europa hacia 1440?', 'Johannes Gutenberg en Maguncia revolucionó la difusión del conocimiento.', NULL, '[{"id":"opt_1","text":"Leonardo da Vinci"},{"id":"opt_2","text":"Johannes Gutenberg"},{"id":"opt_3","text":"Galileo Galilei"},{"id":"opt_4","text":"Erasmo de Róterdam"}]'::jsonb, '{"optionId":"opt_2"}'::jsonb, 16, 'EASY', 750),
    (v_quiz_id, 5, 'MULTIPLE_CHOICE', '¿En qué ciudad-estado griega nació la primera democracia directa en la Antigüedad?', 'Atenas desarrolló en el siglo V a. C. instituciones democráticas como la Asamblea (Ekklesía).', NULL, '[{"id":"opt_1","text":"Esparta"},{"id":"opt_2","text":"Atenas"},{"id":"opt_3","text":"Corinto"},{"id":"opt_4","text":"Tebas"}]'::jsonb, '{"optionId":"opt_2"}'::jsonb, 16, 'EASY', 750),
    (v_quiz_id, 6, 'MULTIPLE_CHOICE', '¿Qué tratado puso fin oficialmente a la Primera Guerra Mundial en 1919?', 'El Tratado de Versalles fue firmado el 28 de junio de 1919.', NULL, '[{"id":"opt_1","text":"Tratado de Tordesillas"},{"id":"opt_2","text":"Paz de Westfalia"},{"id":"opt_3","text":"Tratado de Versalles"},{"id":"opt_4","text":"Conferencia de Yalta"}]'::jsonb, '{"optionId":"opt_3"}'::jsonb, 18, 'MEDIUM', 850),
    (v_quiz_id, 7, 'TRUE_FALSE', 'La Revolución Industrial comenzó primero en Francia antes que en Gran Bretaña.', 'Falso: comenzó en Gran Bretaña en la segunda mitad del siglo XVIII gracias al carbón, el vapor y la industria textil.', NULL, '[{"id":"opt_1","text":"Verdadero"},{"id":"opt_2","text":"Falso"}]'::jsonb, '{"optionId":"opt_2"}'::jsonb, 14, 'EASY', 700),
    (v_quiz_id, 8, 'MULTIPLE_CHOICE', '¿Qué civilización precolombina construyó la ciudadela andina de Machu Picchu?', 'Machu Picchu fue erigida por el Imperio inca en el siglo XV.', NULL, '[{"id":"opt_1","text":"Maya"},{"id":"opt_2","text":"Mexica (azteca)"},{"id":"opt_3","text":"Inca"},{"id":"opt_4","text":"Olmeca"}]'::jsonb, '{"optionId":"opt_3"}'::jsonb, 16, 'EASY', 750),
    (v_quiz_id, 9, 'MULTIPLE_CHOICE', '¿Qué evento de noviembre de 1989 simbolizó el fin de la Guerra Fría en Europa?', 'La caída del Muro de Berlín en noviembre de 1989 abrió el camino hacia la reunificación alemana.', NULL, '[{"id":"opt_1","text":"La caída del Muro de Berlín"},{"id":"opt_2","text":"La crisis de los misiles"},{"id":"opt_3","text":"El Plan Marshall"},{"id":"opt_4","text":"La llegada a la Luna"}]'::jsonb, '{"optionId":"opt_1"}'::jsonb, 16, 'EASY', 750),
    (v_quiz_id, 10, 'MULTIPLE_CHOICE', '¿Qué movimiento cultural de los siglos XV y XVI recuperó el humanismo clásico y transformó el arte europeo?', 'El Renacimiento impulsó el estudio de la Antigüedad clásica y el espíritu científico.', NULL, '[{"id":"opt_1","text":"Barroco"},{"id":"opt_2","text":"Renacimiento"},{"id":"opt_3","text":"Romanticismo"},{"id":"opt_4","text":"Realismo"}]'::jsonb, '{"optionId":"opt_2"}'::jsonb, 16, 'EASY', 750),
    (v_quiz_id, 11, 'SHORT_ANSWER', '¿En qué año aprobó las Naciones Unidas la Declaración Universal de los Derechos Humanos?', 'La Asamblea General de la ONU la proclamó en París el 10 de diciembre de 1948.', NULL, '[]'::jsonb, '{"accepted":["1948"],"text":"1948"}'::jsonb, 18, 'MEDIUM', 900);
  END IF;

  -- ==========================================================================
  -- QUIZ 6: Geografía (ca) — 12 preguntas en català
  -- ==========================================================================
  SELECT id INTO v_cat_id FROM public.qa_quiz_categories WHERE slug = 'geografia' LIMIT 1;
  INSERT INTO public.qa_quizzes (slug, creator_id, category_id, title, description, subject, education_level, is_official, language, visibility, status, tags_json, default_time_sec, powerups_enabled)
  VALUES (
    'oficial-geografia-planeta', v_creator_id, v_cat_id,
    'Atles Global de Geografia',
    'Reptes oficials sobre rius, serralades, oceans, climes, capitals i cartografia del planeta.',
    'Geografía', 'ALL', true, 'ca', 'PUBLIC', 'PUBLISHED',
    '["planeta","cartografia","climes","oficial"]'::jsonb, 20, true
  )
  ON CONFLICT (slug) DO UPDATE SET
    category_id = EXCLUDED.category_id, title = EXCLUDED.title, description = EXCLUDED.description,
    subject = EXCLUDED.subject, is_official = true, language = 'ca', visibility = 'PUBLIC', status = 'PUBLISHED', updated_at = now()
  RETURNING id INTO v_quiz_id;

  SELECT EXISTS (SELECT 1 FROM public.qa_match_rounds r JOIN public.qa_questions q ON r.question_id = q.id WHERE q.quiz_id = v_quiz_id) INTO v_has_rounds;
  IF NOT v_has_rounds THEN
    DELETE FROM public.qa_questions WHERE quiz_id = v_quiz_id;
    INSERT INTO public.qa_questions (quiz_id, position, question_type, prompt, explanation, image_url, options_json, correct_answer_json, time_limit_sec, difficulty, points_base) VALUES
    (v_quiz_id, 0, 'MULTIPLE_CHOICE', 'Quin és l''oceà més gran i profund de la Terra?', 'L''oceà Pacífic cobreix aproximadament un terç de la superfície terrestre i conté la fossa de les Mariannes.', NULL, '[{"id":"opt_1","text":"Oceà Atlàntic"},{"id":"opt_2","text":"Oceà Índic"},{"id":"opt_3","text":"Oceà Pacífic"},{"id":"opt_4","text":"Oceà Àrtic"}]'::jsonb, '{"optionId":"opt_3"}'::jsonb, 15, 'EASY', 700),
    (v_quiz_id, 1, 'TRUE_FALSE', 'La línia de l''Equador divideix la Terra en hemisferi nord i hemisferi sud.', 'Cert: l''Equador correspon a la latitud 0° i separa els dos hemisferis.', NULL, '[{"id":"opt_1","text":"Verdadero"},{"id":"opt_2","text":"Falso"}]'::jsonb, '{"optionId":"opt_1"}'::jsonb, 12, 'EASY', 650),
    (v_quiz_id, 2, 'SHORT_ANSWER', 'Quin és el riu més cabalós del món situat a l''Amèrica del Sud?', 'El riu Amazones aporta prop d''una cinquena part de tota l''aigua dolça fluvial que arriba als oceans.', NULL, '[]'::jsonb, '{"accepted":["amazones","amazonas","el amazones","l''amazones"],"text":"Amazones"}'::jsonb, 16, 'EASY', 750),
    (v_quiz_id, 3, 'MULTIPLE_CHOICE', 'En quina serralada europea fan frontera natural Espanya i França?', 'Els Pirineus s''estenen des del mar Cantàbric fins al mar Mediterrani.', NULL, '[{"id":"opt_1","text":"Els Alps"},{"id":"opt_2","text":"Els Pirineus"},{"id":"opt_3","text":"Els Apenins"},{"id":"opt_4","text":"Els Carpats"}]'::jsonb, '{"optionId":"opt_2"}'::jsonb, 15, 'EASY', 700),
    (v_quiz_id, 4, 'SEQUENCE', 'Ordena aquests continents de més petit a més gran en superfície:', 'Superfície aproximada: Oceania < Europa < Amèrica < Àsia.', NULL, '[{"id":"opt_3","text":"Amèrica"},{"id":"opt_1","text":"Oceania"},{"id":"opt_4","text":"Àsia"},{"id":"opt_2","text":"Europa"}]'::jsonb, '{"order":["opt_1","opt_2","opt_3","opt_4"]}'::jsonb, 24, 'MEDIUM', 900),
    (v_quiz_id, 5, 'MULTIPLE_CHOICE', 'Quina ciutat és la capital del Japó?', 'Tòquio és la capital del Japó des de 1868; anteriorment ho va ser Kyoto.', NULL, '[{"id":"opt_1","text":"Kyoto"},{"id":"opt_2","text":"Osaka"},{"id":"opt_3","text":"Tòquio"},{"id":"opt_4","text":"Seül"}]'::jsonb, '{"optionId":"opt_3"}'::jsonb, 14, 'EASY', 700),
    (v_quiz_id, 6, 'MULTIPLE_CHOICE', 'Com s''anomena la línia imaginària de longitud 0° que serveix de referència horària internacional?', 'El meridià de Greenwich passa per l''observatori homònim a Londres.', NULL, '[{"id":"opt_1","text":"Tròpic de Càncer"},{"id":"opt_2","text":"Meridià de Greenwich"},{"id":"opt_3","text":"Cercle Polar Àrtic"},{"id":"opt_4","text":"Tròpic de Capricorn"}]'::jsonb, '{"optionId":"opt_2"}'::jsonb, 16, 'EASY', 750),
    (v_quiz_id, 7, 'TRUE_FALSE', 'El desert del Sàhara és el desert càlid més extens del planeta.', 'Cert: ocupa gran part del nord d''Àfrica amb més de 9 milions de km².', NULL, '[{"id":"opt_1","text":"Verdadero"},{"id":"opt_2","text":"Falso"}]'::jsonb, '{"optionId":"opt_1"}'::jsonb, 12, 'EASY', 650),
    (v_quiz_id, 8, 'MULTIPLE_CHOICE', 'Quin estret separa la península Ibèrica del nord d''Àfrica?', 'L''estret de Gibraltar connecta l''oceà Atlàntic amb el mar Mediterrani.', NULL, '[{"id":"opt_1","text":"Estret de Bòsfor"},{"id":"opt_2","text":"Estret de Bering"},{"id":"opt_3","text":"Estret de Gibraltar"},{"id":"opt_4","text":"Canal de la Mànega"}]'::jsonb, '{"optionId":"opt_3"}'::jsonb, 16, 'EASY', 750),
    (v_quiz_id, 9, 'MULTIPLE_CHOICE', 'Quin tret caracteritza principalment el clima mediterrani?', 'Presenta hiverns suaus i plujosos i estius càlids i secs.', NULL, '[{"id":"opt_1","text":"Pluges constants tot l''any i temperatures glacials"},{"id":"opt_2","text":"Estius càlids i secs amb hiverns suaus"},{"id":"opt_3","text":"Absència total d''estacions"},{"id":"opt_4","text":"Nevades permanents a l''agost"}]'::jsonb, '{"optionId":"opt_2"}'::jsonb, 18, 'MEDIUM', 850),
    (v_quiz_id, 10, 'MULTIPLE_CHOICE', 'Quin país sud-americà té com a capitals constitucional i seu de govern Sucre i La Paz?', 'Bolívia compta amb Sucre com a capital constitucional i La Paz com a seu del govern.', NULL, '[{"id":"opt_1","text":"Xile"},{"id":"opt_2","text":"Perú"},{"id":"opt_3","text":"Bolívia"},{"id":"opt_4","text":"Equador"}]'::jsonb, '{"optionId":"opt_3"}'::jsonb, 20, 'HARD', 1000),
    (v_quiz_id, 11, 'SHORT_ANSWER', 'Quin continent no té població humana permanent sinó principalment bases científiques?', 'L''Antàrtida està dedicada a la investigació científica pacífica segons el Tractat Antàrtic.', NULL, '[]'::jsonb, '{"accepted":["antartida","antàrtida","l''antartida","l''antàrtida"],"text":"Antàrtida"}'::jsonb, 16, 'EASY', 750);
  END IF;

  -- ==========================================================================
  -- QUIZ 7: Lengua castellana (es) — 12 preguntas
  -- ==========================================================================
  SELECT id INTO v_cat_id FROM public.qa_quiz_categories WHERE slug = 'lengua-castellana' LIMIT 1;
  INSERT INTO public.qa_quizzes (slug, creator_id, category_id, title, description, subject, education_level, is_official, language, visibility, status, tags_json, default_time_sec, powerups_enabled)
  VALUES (
    'oficial-lengua-castellana', v_creator_id, v_cat_id,
    'Lengua Castellana: Gramática y Literatura',
    'Acentuación, categorías gramaticales, figuras retóricas y obras maestras en español.',
    'Lengua castellana', 'ALL', true, 'es', 'PUBLIC', 'PUBLISHED',
    '["ortografía","sintaxis","literatura","oficial"]'::jsonb, 20, true
  )
  ON CONFLICT (slug) DO UPDATE SET
    category_id = EXCLUDED.category_id, title = EXCLUDED.title, description = EXCLUDED.description,
    subject = EXCLUDED.subject, is_official = true, language = 'es', visibility = 'PUBLIC', status = 'PUBLISHED', updated_at = now()
  RETURNING id INTO v_quiz_id;

  SELECT EXISTS (SELECT 1 FROM public.qa_match_rounds r JOIN public.qa_questions q ON r.question_id = q.id WHERE q.quiz_id = v_quiz_id) INTO v_has_rounds;
  IF NOT v_has_rounds THEN
    DELETE FROM public.qa_questions WHERE quiz_id = v_quiz_id;
    INSERT INTO public.qa_questions (quiz_id, position, question_type, prompt, explanation, image_url, options_json, correct_answer_json, time_limit_sec, difficulty, points_base) VALUES
    (v_quiz_id, 0, 'MULTIPLE_CHOICE', 'Según las reglas de acentuación, ¿qué tipo de palabra es "brújula"?', 'Su sílaba tónica es la antepenúltima (BRÚ-ju-la), por lo que es esdrújula y siempre lleva tilde.', NULL, '[{"id":"opt_1","text":"Aguda"},{"id":"opt_2","text":"Llana o grave"},{"id":"opt_3","text":"Esdrújula"},{"id":"opt_4","text":"Sobresdrújula"}]'::jsonb, '{"optionId":"opt_3"}'::jsonb, 16, 'EASY', 750),
    (v_quiz_id, 1, 'TRUE_FALSE', 'Las palabras llanas llevan tilde cuando terminan en vocal, -n o -s.', 'Falso: las palabras llanas llevan tilde precisamente cuando NO terminan en vocal, -n ni -s.', NULL, '[{"id":"opt_1","text":"Verdadero"},{"id":"opt_2","text":"Falso"}]'::jsonb, '{"optionId":"opt_2"}'::jsonb, 14, 'EASY', 700),
    (v_quiz_id, 2, 'MULTIPLE_CHOICE', '¿Cuál de estas frases contiene una metáfora pura o directa?', '"Tus dientes son perlas" identifica directamente un término real con otro imaginario sin nexo comparativo.', NULL, '[{"id":"opt_1","text":"Corre tan rápido como el viento"},{"id":"opt_2","text":"Tus dientes son perlas"},{"id":"opt_3","text":"Llueve con mucha fuerza"},{"id":"opt_4","text":"Llegó tarde pero contento"}]'::jsonb, '{"optionId":"opt_2"}'::jsonb, 18, 'MEDIUM', 850),
    (v_quiz_id, 3, 'SHORT_ANSWER', '¿Cómo se llama el autor de "Don Quijote de la Mancha"?', 'Miguel de Cervantes Saavedra publicó la primera parte en 1605.', NULL, '[]'::jsonb, '{"accepted":["cervantes","miguel de cervantes","miguel de cervantes saavedra"],"text":"Miguel de Cervantes"}'::jsonb, 16, 'EASY', 750),
    (v_quiz_id, 4, 'MULTIPLE_CHOICE', 'En la oración "María entregó el informe ayer", ¿qué función sintáctica cumple "el informe"?', 'Responde a "¿qué entregó?" y puede sustituirse por "lo": es el complemento directo (CD).', NULL, '[{"id":"opt_1","text":"Sujeto"},{"id":"opt_2","text":"Complemento directo"},{"id":"opt_3","text":"Complemento indirecto"},{"id":"opt_4","text":"Atributo"}]'::jsonb, '{"optionId":"opt_2"}'::jsonb, 20, 'MEDIUM', 850),
    (v_quiz_id, 5, 'MULTIPLE_CHOICE', '¿Qué pareja de palabras son antónimas?', 'Efímero (pasajero) y duradero (permanente) tienen significados opuestos.', NULL, '[{"id":"opt_1","text":"Efímero — Duradero"},{"id":"opt_2","text":"Vasto — Extenso"},{"id":"opt_3","text":"Casa — Caza"},{"id":"opt_4","text":"Veloz — Rápido"}]'::jsonb, '{"optionId":"opt_1"}'::jsonb, 15, 'EASY', 750),
    (v_quiz_id, 6, 'MULTIPLE_CHOICE', '¿Cuál es el núcleo habitual de un sintagma verbal?', 'Todo sintagma verbal tiene como núcleo una forma verbal (simple, compuesta o perífrasis).', NULL, '[{"id":"opt_1","text":"Un adjetivo"},{"id":"opt_2","text":"Un verbo"},{"id":"opt_3","text":"Una preposición"},{"id":"opt_4","text":"Un determinante"}]'::jsonb, '{"optionId":"opt_2"}'::jsonb, 14, 'EASY', 700),
    (v_quiz_id, 7, 'SEQUENCE', 'Ordena la estructura clásica de un texto narrativo tradicional de principio a fin:', 'El esquema narrativo clásico sigue: Planteamiento -> Nudo -> Clímax -> Desenlace.', NULL, '[{"id":"opt_3","text":"Clímax"},{"id":"opt_1","text":"Planteamiento"},{"id":"opt_4","text":"Desenlace"},{"id":"opt_2","text":"Nudo"}]'::jsonb, '{"order":["opt_1","opt_2","opt_3","opt_4"]}'::jsonb, 20, 'EASY', 800),
    (v_quiz_id, 8, 'TRUE_FALSE', 'En "El perro de mi vecina ladra mucho", la palabra "ladra" está conjugada en pretérito imperfecto.', 'Falso: "ladra" está en presente de indicativo.', NULL, '[{"id":"opt_1","text":"Verdadero"},{"id":"opt_2","text":"Falso"}]'::jsonb, '{"optionId":"opt_2"}'::jsonb, 14, 'EASY', 700),
    (v_quiz_id, 9, 'MULTIPLE_CHOICE', '¿Qué escritor español pertenece a la Generación del 27 y escribió "Romancero gitano"?', 'Federico García Lorca fue una de las figuras centrales de la Generación del 27.', NULL, '[{"id":"opt_1","text":"Pío Baroja"},{"id":"opt_2","text":"Federico García Lorca"},{"id":"opt_3","text":"Benito Pérez Galdós"},{"id":"opt_4","text":"Gustavo Adolfo Bécquer"}]'::jsonb, '{"optionId":"opt_2"}'::jsonb, 18, 'MEDIUM', 850),
    (v_quiz_id, 10, 'MULTIPLE_CHOICE', '¿Por qué lleva tilde la palabra "país"?', 'Contiene un hiato formado por vocal abierta (a) + vocal cerrada tónica (í), que siempre lleva tilde.', NULL, '[{"id":"opt_1","text":"Por ser llana acabada en -s"},{"id":"opt_2","text":"Por hiato de vocal cerrada tónica"},{"id":"opt_3","text":"Por ser esdrújula"},{"id":"opt_4","text":"Por tilde diacrítica"}]'::jsonb, '{"optionId":"opt_2"}'::jsonb, 20, 'MEDIUM', 900),
    (v_quiz_id, 11, 'SHORT_ANSWER', '¿Qué nombre reciben las palabras que se pronuncian igual aunque se escriban distinto, como "vaya" y "valla"?', 'Las palabras con igual pronunciación pero distinta grafía y significado son homófonas.', NULL, '[]'::jsonb, '{"accepted":["homofonas","homófonas","homofonos","homónimos","homonimas"],"text":"Homófonas"}'::jsonb, 20, 'HARD', 1000);
  END IF;

  -- ==========================================================================
  -- QUIZ 8: Inglés (en) — 12 preguntas en inglés
  -- ==========================================================================
  SELECT id INTO v_cat_id FROM public.qa_quiz_categories WHERE slug = 'ingles' LIMIT 1;
  INSERT INTO public.qa_quizzes (slug, creator_id, category_id, title, description, subject, education_level, is_official, language, visibility, status, tags_json, default_time_sec, powerups_enabled)
  VALUES (
    'oficial-english-mastery', v_creator_id, v_cat_id,
    'English Mastery: Grammar & Vocabulary',
    'Challenge yourself with verb tenses, conditionals, prepositions, phrasal verbs and idioms.',
    'Inglés', 'ALL', true, 'en', 'PUBLIC', 'PUBLISHED',
    '["grammar","vocabulary","english","official"]'::jsonb, 20, true
  )
  ON CONFLICT (slug) DO UPDATE SET
    category_id = EXCLUDED.category_id, title = EXCLUDED.title, description = EXCLUDED.description,
    subject = EXCLUDED.subject, is_official = true, language = 'en', visibility = 'PUBLIC', status = 'PUBLISHED', updated_at = now()
  RETURNING id INTO v_quiz_id;

  SELECT EXISTS (SELECT 1 FROM public.qa_match_rounds r JOIN public.qa_questions q ON r.question_id = q.id WHERE q.quiz_id = v_quiz_id) INTO v_has_rounds;
  IF NOT v_has_rounds THEN
    DELETE FROM public.qa_questions WHERE quiz_id = v_quiz_id;
    INSERT INTO public.qa_questions (quiz_id, position, question_type, prompt, explanation, image_url, options_json, correct_answer_json, time_limit_sec, difficulty, points_base) VALUES
    (v_quiz_id, 0, 'MULTIPLE_CHOICE', 'Choose the correct option: "She ___ in Madrid since 2021."', 'With "since + point in time", we use the present perfect ("has lived").', NULL, '[{"id":"opt_1","text":"lives"},{"id":"opt_2","text":"has lived"},{"id":"opt_3","text":"is living"},{"id":"opt_4","text":"lived"}]'::jsonb, '{"optionId":"opt_2"}'::jsonb, 16, 'MEDIUM', 850),
    (v_quiz_id, 1, 'TRUE_FALSE', '"Information" is an uncountable noun in English, so we do not normally say "informations".', 'True: uncountable nouns like "information", "advice" and "luggage" take singular verbs and no -s plural.', NULL, '[{"id":"opt_1","text":"Verdadero"},{"id":"opt_2","text":"Falso"}]'::jsonb, '{"optionId":"opt_1"}'::jsonb, 14, 'EASY', 700),
    (v_quiz_id, 2, 'MULTIPLE_CHOICE', 'Complete the Second Conditional sentence: "If I ___ more time, I would learn Japanese."', 'Second Conditional uses If + Past Simple, ... would + base verb.', NULL, '[{"id":"opt_1","text":"have"},{"id":"opt_2","text":"will have"},{"id":"opt_3","text":"had"},{"id":"opt_4","text":"having"}]'::jsonb, '{"optionId":"opt_3"}'::jsonb, 16, 'MEDIUM', 850),
    (v_quiz_id, 3, 'SHORT_ANSWER', 'What is the past participle of the irregular verb "write"?', 'The three principal parts are write — wrote — written.', NULL, '[]'::jsonb, '{"accepted":["written"],"text":"written"}'::jsonb, 15, 'EASY', 750),
    (v_quiz_id, 4, 'MULTIPLE_CHOICE', 'What does the phrasal verb "to put off" mean?', '"Put off" means to postpone or delay an event or task.', NULL, '[{"id":"opt_1","text":"To postpone"},{"id":"opt_2","text":"To extinguish fire"},{"id":"opt_3","text":"To wear clothes"},{"id":"opt_4","text":"To invent a story"}]'::jsonb, '{"optionId":"opt_1"}'::jsonb, 18, 'MEDIUM', 900),
    (v_quiz_id, 5, 'MULTIPLE_CHOICE', 'Which preposition completes the sentence correctly? "I am really interested ___ astrophysics."', 'The adjective "interested" is always followed by "in".', NULL, '[{"id":"opt_1","text":"on"},{"id":"opt_2","text":"at"},{"id":"opt_3","text":"in"},{"id":"opt_4","text":"for"}]'::jsonb, '{"optionId":"opt_3"}'::jsonb, 14, 'EASY', 700),
    (v_quiz_id, 6, 'SEQUENCE', 'Arrange these frequency adverbs from lowest frequency (0%) to highest frequency (100%):', 'Ascending order: never (0%) < rarely (~15%) < often (~70%) < always (100%).', NULL, '[{"id":"opt_3","text":"often"},{"id":"opt_1","text":"never"},{"id":"opt_4","text":"always"},{"id":"opt_2","text":"rarely"}]'::jsonb, '{"order":["opt_1","opt_2","opt_3","opt_4"]}'::jsonb, 20, 'EASY', 800),
    (v_quiz_id, 7, 'MULTIPLE_CHOICE', 'Choose the passive voice equivalent of "Scientists discovered a new exoplanet."', 'Past simple passive: was/were + past participle ("was discovered").', NULL, '[{"id":"opt_1","text":"A new exoplanet is discovered by scientists."},{"id":"opt_2","text":"A new exoplanet was discovered by scientists."},{"id":"opt_3","text":"A new exoplanet discovered scientists."},{"id":"opt_4","text":"A new exoplanet has discovering."}]'::jsonb, '{"optionId":"opt_2"}'::jsonb, 18, 'MEDIUM', 850),
    (v_quiz_id, 8, 'TRUE_FALSE', 'The comparative form of the adjective "good" is "gooder".', 'False: "good" is irregular; its comparative is "better" and its superlative is "best".', NULL, '[{"id":"opt_1","text":"Verdadero"},{"id":"opt_2","text":"Falso"}]'::jsonb, '{"optionId":"opt_2"}'::jsonb, 12, 'EASY', 650),
    (v_quiz_id, 9, 'MULTIPLE_CHOICE', 'What does the idiom "a piece of cake" mean?', 'It refers to something that is very easy to accomplish.', NULL, '[{"id":"opt_1","text":"Very expensive"},{"id":"opt_2","text":"Very easy"},{"id":"opt_3","text":"Completely broken"},{"id":"opt_4","text":"Secret plan"}]'::jsonb, '{"optionId":"opt_2"}'::jsonb, 15, 'EASY', 750),
    (v_quiz_id, 10, 'MULTIPLE_CHOICE', 'Select the sentence with correct reported speech for: Tom said, "I am studying now."', 'Present continuous backshifts to past continuous, and "now" becomes "then".', NULL, '[{"id":"opt_1","text":"Tom said he was studying then."},{"id":"opt_2","text":"Tom said he is studying now."},{"id":"opt_3","text":"Tom said I were studying."},{"id":"opt_4","text":"Tom told he studies."}]'::jsonb, '{"optionId":"opt_1"}'::jsonb, 20, 'HARD', 950),
    (v_quiz_id, 11, 'SHORT_ANSWER', 'Complete with one word (comparative): "Mount Everest is ___ than Mont Blanc." (tall)', '"Tall" is a one-syllable adjective, so its comparative adds -er: "taller".', NULL, '[]'::jsonb, '{"accepted":["taller","higher"],"text":"taller"}'::jsonb, 15, 'EASY', 700);
  END IF;

  -- ==========================================================================
  -- QUIZ 9: Tecnología (es) — 12 preguntas
  -- ==========================================================================
  SELECT id INTO v_cat_id FROM public.qa_quiz_categories WHERE slug = 'tecnologia' LIMIT 1;
  INSERT INTO public.qa_quizzes (slug, creator_id, category_id, title, description, subject, education_level, is_official, language, visibility, status, tags_json, default_time_sec, powerups_enabled)
  VALUES (
    'oficial-tecnologia-ingenieria', v_creator_id, v_cat_id,
    'Tecnología, Estructuras y Energía',
    'Mecanismos, materiales industriales, energías renovables, electrónica y diseño técnico.',
    'Tecnología', 'ALL', true, 'es', 'PUBLIC', 'PUBLISHED',
    '["mecanismos","electrónica","energía","oficial"]'::jsonb, 20, true
  )
  ON CONFLICT (slug) DO UPDATE SET
    category_id = EXCLUDED.category_id, title = EXCLUDED.title, description = EXCLUDED.description,
    subject = EXCLUDED.subject, is_official = true, language = 'es', visibility = 'PUBLIC', status = 'PUBLISHED', updated_at = now()
  RETURNING id INTO v_quiz_id;

  SELECT EXISTS (SELECT 1 FROM public.qa_match_rounds r JOIN public.qa_questions q ON r.question_id = q.id WHERE q.quiz_id = v_quiz_id) INTO v_has_rounds;
  IF NOT v_has_rounds THEN
    DELETE FROM public.qa_questions WHERE quiz_id = v_quiz_id;
    INSERT INTO public.qa_questions (quiz_id, position, question_type, prompt, explanation, image_url, options_json, correct_answer_json, time_limit_sec, difficulty, points_base) VALUES
    (v_quiz_id, 0, 'MULTIPLE_CHOICE', '¿Qué componente electrónico permite el paso de corriente en un solo sentido (usado en rectificadores y LED)?', 'El diodo conduce en polarización directa y bloquea la corriente en sentido inverso.', NULL, '[{"id":"opt_1","text":"Resistencia"},{"id":"opt_2","text":"Diodo"},{"id":"opt_3","text":"Condensador"},{"id":"opt_4","text":"Potenciómetro"}]'::jsonb, '{"optionId":"opt_2"}'::jsonb, 18, 'EASY', 750),
    (v_quiz_id, 1, 'MULTIPLE_CHOICE', 'En una palanca de primer grado (como unas tijeras o un balancín), ¿qué elemento se sitúa entre los otros dos?', 'El punto de apoyo (fulcro) se encuentra entre la potencia y la resistencia.', NULL, '[{"id":"opt_1","text":"El fulcro o punto de apoyo"},{"id":"opt_2","text":"La carga pesada"},{"id":"opt_3","text":"El motor eléctrico"},{"id":"opt_4","text":"La batería"}]'::jsonb, '{"optionId":"opt_1"}'::jsonb, 18, 'EASY', 750),
    (v_quiz_id, 2, 'TRUE_FALSE', 'En un circuito con dos resistencias conectadas en paralelo, la tensión eléctrica (voltaje) es la misma en ambas.', 'Verdadero: en conexión en paralelo cada rama recibe la misma diferencia de potencial.', NULL, '[{"id":"opt_1","text":"Verdadero"},{"id":"opt_2","text":"Falso"}]'::jsonb, '{"optionId":"opt_1"}'::jsonb, 15, 'MEDIUM', 850),
    (v_quiz_id, 3, 'SHORT_ANSWER', '¿Qué metal muy conductor, de símbolo Cu, se utiliza habitualmente en el cableado eléctrico doméstico?', 'El cobre combina alta conductividad eléctrica, ductilidad y buena relación coste-rendimiento.', NULL, '[]'::jsonb, '{"accepted":["cobre","el cobre"],"text":"Cobre"}'::jsonb, 15, 'EASY', 700),
    (v_quiz_id, 4, 'MULTIPLE_CHOICE', '¿Qué figura geométrica aporta mayor rigidez e indeformabilidad a las estructuras de celosía (grúas, puentes)?', 'El triángulo es el único polígono que no se deforma sin variar la longitud de sus lados.', NULL, '[{"id":"opt_1","text":"Cuadrado"},{"id":"opt_2","text":"Triángulo"},{"id":"opt_3","text":"Pentágono"},{"id":"opt_4","text":"Hexágono"}]'::jsonb, '{"optionId":"opt_2"}'::jsonb, 15, 'EASY', 750),
    (v_quiz_id, 5, 'MULTIPLE_CHOICE', 'Si un engranaje motriz de 20 dientes engrana con otro conducido de 40 dientes, el conducido girará:', 'Relación de transmisión 20/40 = 1/2: gira a la mitad de velocidad pero con el doble de par.', NULL, '[{"id":"opt_1","text":"Al doble de velocidad"},{"id":"opt_2","text":"A la mitad de velocidad y en sentido contrario"},{"id":"opt_3","text":"A igual velocidad y mismo sentido"},{"id":"opt_4","text":"No girará"}]'::jsonb, '{"optionId":"opt_2"}'::jsonb, 22, 'MEDIUM', 950),
    (v_quiz_id, 6, 'MULTIPLE_CHOICE', '¿Cuál de las siguientes fuentes de energía NO es renovable?', 'El gas natural es un combustible fósil con reservas finitas.', NULL, '[{"id":"opt_1","text":"Energía solar fotovoltaica"},{"id":"opt_2","text":"Energía eólica"},{"id":"opt_3","text":"Gas natural"},{"id":"opt_4","text":"Energía hidráulica"}]'::jsonb, '{"optionId":"opt_3"}'::jsonb, 14, 'EASY', 700),
    (v_quiz_id, 7, 'SEQUENCE', 'Ordena las fases habituales del proceso tecnológico desde el origen hasta la entrega:', 'Ciclo técnico: Identificar el problema -> Diseñar solución -> Construir prototipo -> Evaluar resultados.', NULL, '[{"id":"opt_3","text":"Construir el prototipo"},{"id":"opt_1","text":"Identificar el problema"},{"id":"opt_4","text":"Evaluar resultados"},{"id":"opt_2","text":"Diseñar la solución"}]'::jsonb, '{"order":["opt_1","opt_2","opt_3","opt_4"]}'::jsonb, 22, 'EASY', 800),
    (v_quiz_id, 8, 'TRUE_FALSE', 'La impresión 3D por deposición de filamento fundido (FDM) es una técnica de fabricación aditiva.', 'Verdadero: añade material capa a capa en lugar de arrancarlo por mecanizado.', NULL, '[{"id":"opt_1","text":"Verdadero"},{"id":"opt_2","text":"Falso"}]'::jsonb, '{"optionId":"opt_1"}'::jsonb, 14, 'EASY', 700),
    (v_quiz_id, 9, 'MULTIPLE_CHOICE', '¿Qué esfuerzo mecánico soporta principalmente un cable del que cuelga un ascensor?', 'Un cable tirante está sometido a tracción (fuerzas que tienden a estirarlo).', NULL, '[{"id":"opt_1","text":"Compresión"},{"id":"opt_2","text":"Tracción"},{"id":"opt_3","text":"Torsión"},{"id":"opt_4","text":"Cizalladura"}]'::jsonb, '{"optionId":"opt_2"}'::jsonb, 16, 'MEDIUM', 850),
    (v_quiz_id, 10, 'MULTIPLE_CHOICE', '¿Qué componente almacena energía en forma de campo eléctrico y se mide en faradios (F)?', 'El condensador o capacitor acumula carga eléctrica temporalmente entre sus placas.', NULL, '[{"id":"opt_1","text":"Transistor"},{"id":"opt_2","text":"Condensador"},{"id":"opt_3","text":"Relé"},{"id":"opt_4","text":"Termistor"}]'::jsonb, '{"optionId":"opt_2"}'::jsonb, 18, 'MEDIUM', 900),
    (v_quiz_id, 11, 'SHORT_ANSWER', '¿Qué siglas designan el diseño asistido por ordenador empleado para crear planos y modelos 3D?', 'CAD corresponde a Computer-Aided Design (Diseño Asistido por Ordenador).', NULL, '[]'::jsonb, '{"accepted":["cad"],"text":"CAD"}'::jsonb, 16, 'MEDIUM', 850);
  END IF;

  -- ==========================================================================
  -- QUIZ 10: Informática (es) — 12 preguntas
  -- ==========================================================================
  SELECT id INTO v_cat_id FROM public.qa_quiz_categories WHERE slug = 'informatica' LIMIT 1;
  INSERT INTO public.qa_quizzes (slug, creator_id, category_id, title, description, subject, education_level, is_official, language, visibility, status, tags_json, default_time_sec, powerups_enabled)
  VALUES (
    'oficial-informatica-codigo', v_creator_id, v_cat_id,
    'Informática, Redes y Programación',
    'Sistema binario, algoritmos, HTTP, bases de datos, arquitectura y ciberseguridad.',
    'Informática', 'ALL', true, 'es', 'PUBLIC', 'PUBLISHED',
    '["programación","redes","ciberseguridad","oficial"]'::jsonb, 20, true
  )
  ON CONFLICT (slug) DO UPDATE SET
    category_id = EXCLUDED.category_id, title = EXCLUDED.title, description = EXCLUDED.description,
    subject = EXCLUDED.subject, is_official = true, language = 'es', visibility = 'PUBLIC', status = 'PUBLISHED', updated_at = now()
  RETURNING id INTO v_quiz_id;

  SELECT EXISTS (SELECT 1 FROM public.qa_match_rounds r JOIN public.qa_questions q ON r.question_id = q.id WHERE q.quiz_id = v_quiz_id) INTO v_has_rounds;
  IF NOT v_has_rounds THEN
    DELETE FROM public.qa_questions WHERE quiz_id = v_quiz_id;
    INSERT INTO public.qa_questions (quiz_id, position, question_type, prompt, explanation, image_url, options_json, correct_answer_json, time_limit_sec, difficulty, points_base) VALUES
    (v_quiz_id, 0, 'MULTIPLE_CHOICE', '¿A qué número decimal equivale el número binario 1010?', '1·8 + 0·4 + 1·2 + 0·1 = 10.', NULL, '[{"id":"opt_1","text":"8"},{"id":"opt_2","text":"10"},{"id":"opt_3","text":"12"},{"id":"opt_4","text":"14"}]'::jsonb, '{"optionId":"opt_2"}'::jsonb, 18, 'EASY', 750),
    (v_quiz_id, 1, 'MULTIPLE_CHOICE', '¿Cuántos bits forman un byte?', 'Un byte estándar equivale a 8 bits (256 valores posibles).', NULL, '[{"id":"opt_1","text":"4 bits"},{"id":"opt_2","text":"8 bits"},{"id":"opt_3","text":"16 bits"},{"id":"opt_4","text":"32 bits"}]'::jsonb, '{"optionId":"opt_2"}'::jsonb, 12, 'EASY', 650),
    (v_quiz_id, 2, 'TRUE_FALSE', 'La memoria RAM conserva todos los datos intactos aunque se apague completamente el ordenador.', 'Falso: la RAM es memoria volátil; los datos persistentes se guardan en unidades SSD o HDD.', NULL, '[{"id":"opt_1","text":"Verdadero"},{"id":"opt_2","text":"Falso"}]'::jsonb, '{"optionId":"opt_2"}'::jsonb, 14, 'EASY', 700),
    (v_quiz_id, 3, 'SHORT_ANSWER', '¿Qué protocolo traduce nombres de dominio como "ejemplo.org" en direcciones IP numéricas?', 'DNS (Domain Name System) actúa como guía telefónica de Internet.', NULL, '[]'::jsonb, '{"accepted":["dns","domain name system"],"text":"DNS"}'::jsonb, 16, 'MEDIUM', 850),
    (v_quiz_id, 4, 'MULTIPLE_CHOICE', 'En programación y bases de datos, ¿qué estructura de datos sigue la regla LIFO (último en entrar, primero en salir)?', 'Una pila (Stack) apila elementos y saca primero el último insertado.', NULL, '[{"id":"opt_1","text":"Cola (Queue)"},{"id":"opt_2","text":"Pila (Stack)"},{"id":"opt_3","text":"Tabla Hash"},{"id":"opt_4","text":"Grafo"}]'::jsonb, '{"optionId":"opt_2"}'::jsonb, 18, 'MEDIUM', 850),
    (v_quiz_id, 5, 'MULTIPLE_CHOICE', '¿Qué código de estado HTTP indica que el recurso solicitado no se ha encontrado en el servidor?', 'El código 404 Not Found indica que la ruta o recurso no existe.', NULL, '[{"id":"opt_1","text":"200"},{"id":"opt_2","text":"301"},{"id":"opt_3","text":"404"},{"id":"opt_4","text":"500"}]'::jsonb, '{"optionId":"opt_3"}'::jsonb, 14, 'EASY', 750),
    (v_quiz_id, 6, 'SEQUENCE', 'Ordena estas unidades de almacenamiento digital de menor a mayor capacidad:', 'Jerarquía creciente: Kilobyte (KB) < Megabyte (MB) < Gigabyte (GB) < Terabyte (TB).', NULL, '[{"id":"opt_3","text":"Gigabyte (GB)"},{"id":"opt_1","text":"Kilobyte (KB)"},{"id":"opt_4","text":"Terabyte (TB)"},{"id":"opt_2","text":"Megabyte (MB)"}]'::jsonb, '{"order":["opt_1","opt_2","opt_3","opt_4"]}'::jsonb, 18, 'EASY', 750),
    (v_quiz_id, 7, 'MULTIPLE_CHOICE', '¿Qué técnica de ciberseguridad consiste en enviar mensajes falsos suplantando a una entidad legítima para robar credenciales?', 'El phishing engaña al usuario mediante correos, SMS o webs fraudulentas.', NULL, '[{"id":"opt_1","text":"Phishing"},{"id":"opt_2","text":"Cifrado asimétrico"},{"id":"opt_3","text":"Compresión"},{"id":"opt_4","text":"Indexación"}]'::jsonb, '{"optionId":"opt_1"}'::jsonb, 16, 'EASY', 750),
    (v_quiz_id, 8, 'TRUE_FALSE', 'En SQL, la cláusula WHERE permite filtrar las filas devueltas por una consulta SELECT.', 'Verdadero: WHERE filtra registros antes de la proyección o agrupación.', NULL, '[{"id":"opt_1","text":"Verdadero"},{"id":"opt_2","text":"Falso"}]'::jsonb, '{"optionId":"opt_1"}'::jsonb, 14, 'EASY', 700),
    (v_quiz_id, 9, 'MULTIPLE_CHOICE', '¿Cuál es la complejidad temporal de la búsqueda binaria sobre un vector ordenado de N elementos?', 'En cada paso se descarta la mitad del intervalo: complejidad O(log n).', NULL, '[{"id":"opt_1","text":"O(1)"},{"id":"opt_2","text":"O(log n)"},{"id":"opt_3","text":"O(n)"},{"id":"opt_4","text":"O(n²)"}]'::jsonb, '{"optionId":"opt_2"}'::jsonb, 20, 'HARD', 1050),
    (v_quiz_id, 10, 'MULTIPLE_CHOICE', '¿Qué diferencia principal aporta HTTPS frente a HTTP?', 'HTTPS añade cifrado e identidad mediante TLS/SSL sobre el tráfico web.', NULL, '[{"id":"opt_1","text":"Aumenta la resolución de las imágenes"},{"id":"opt_2","text":"Cifra la comunicación mediante TLS/SSL"},{"id":"opt_3","text":"Elimina la necesidad de IP"},{"id":"opt_4","text":"Funciona solo sin conexión"}]'::jsonb, '{"optionId":"opt_2"}'::jsonb, 16, 'EASY', 750),
    (v_quiz_id, 11, 'SHORT_ANSWER', '¿Qué lenguaje estándar de estilos controla la apariencia visual, tipografía y diseño de las páginas web?', 'CSS (Cascading Style Sheets) define el estilo de los documentos HTML.', NULL, '[]'::jsonb, '{"accepted":["css","cascading style sheets"],"text":"CSS"}'::jsonb, 14, 'EASY', 700);
  END IF;

  -- ==========================================================================
  -- QUIZ 11: Cultura general (es) — 12 preguntas
  -- ==========================================================================
  SELECT id INTO v_cat_id FROM public.qa_quiz_categories WHERE slug = 'cultura-general' LIMIT 1;
  INSERT INTO public.qa_quizzes (slug, creator_id, category_id, title, description, subject, education_level, is_official, language, visibility, status, tags_json, default_time_sec, powerups_enabled)
  VALUES (
    'oficial-cultura-general-global', v_creator_id, v_cat_id,
    'Gran Trivial de Cultura General',
    'Arte, música, inventos, mitología, ciencia cotidiana y cultura universal para toda la clase.',
    'Cultura general', 'ALL', true, 'es', 'PUBLIC', 'PUBLISHED',
    '["arte","música","trivial","oficial"]'::jsonb, 20, true
  )
  ON CONFLICT (slug) DO UPDATE SET
    category_id = EXCLUDED.category_id, title = EXCLUDED.title, description = EXCLUDED.description,
    subject = EXCLUDED.subject, is_official = true, language = 'es', visibility = 'PUBLIC', status = 'PUBLISHED', updated_at = now()
  RETURNING id INTO v_quiz_id;

  SELECT EXISTS (SELECT 1 FROM public.qa_match_rounds r JOIN public.qa_questions q ON r.question_id = q.id WHERE q.quiz_id = v_quiz_id) INTO v_has_rounds;
  IF NOT v_has_rounds THEN
    DELETE FROM public.qa_questions WHERE quiz_id = v_quiz_id;
    INSERT INTO public.qa_questions (quiz_id, position, question_type, prompt, explanation, image_url, options_json, correct_answer_json, time_limit_sec, difficulty, points_base) VALUES
    (v_quiz_id, 0, 'MULTIPLE_CHOICE', '¿Quién pintó el famoso lienzo "La noche estrellada" en 1889?', 'Vincent van Gogh pintó "La noche estrellada" durante su estancia en Saint-Rémy-de-Provence.', NULL, '[{"id":"opt_1","text":"Claude Monet"},{"id":"opt_2","text":"Vincent van Gogh"},{"id":"opt_3","text":"Pablo Picasso"},{"id":"opt_4","text":"Salvador Dalí"}]'::jsonb, '{"optionId":"opt_2"}'::jsonb, 15, 'EASY', 700),
    (v_quiz_id, 1, 'MULTIPLE_CHOICE', '¿Qué científica fue la primera persona en ganar dos premios Nobel en disciplinas distintas (Física y Química)?', 'Marie Curie recibió el Nobel de Física en 1903 y el de Química en 1911.', NULL, '[{"id":"opt_1","text":"Rosalind Franklin"},{"id":"opt_2","text":"Marie Curie"},{"id":"opt_3","text":"Ada Lovelace"},{"id":"opt_4","text":"Hypatia de Alejandría"}]'::jsonb, '{"optionId":"opt_2"}'::jsonb, 16, 'EASY', 750),
    (v_quiz_id, 2, 'TRUE_FALSE', 'Un piano de concierto estándar tiene 88 teclas entre blancas y negras.', 'Verdadero: 52 teclas blancas y 36 teclas negras suman 88 teclas.', NULL, '[{"id":"opt_1","text":"Verdadero"},{"id":"opt_2","text":"Falso"}]'::jsonb, '{"optionId":"opt_1"}'::jsonb, 14, 'EASY', 700),
    (v_quiz_id, 3, 'SHORT_ANSWER', '¿Cuál es el planeta más grande del sistema solar?', 'Júpiter es un gigante gaseoso cuyo diámetro es más de 11 veces el de la Tierra.', NULL, '[]'::jsonb, '{"accepted":["jupiter","júpiter"],"text":"Júpiter"}'::jsonb, 14, 'EASY', 700),
    (v_quiz_id, 4, 'MULTIPLE_CHOICE', '¿En qué ciudad italiana se encuentra el Coliseo antiguo?', 'El Anfiteatro Flavio (Coliseo) se alza en el centro de Roma desde el siglo I d. C.', NULL, '[{"id":"opt_1","text":"Florencia"},{"id":"opt_2","text":"Venecia"},{"id":"opt_3","text":"Roma"},{"id":"opt_4","text":"Milán"}]'::jsonb, '{"optionId":"opt_3"}'::jsonb, 14, 'EASY', 700),
    (v_quiz_id, 5, 'MULTIPLE_CHOICE', '¿Qué compositor sordo en sus últimos años escribió la Novena Sinfonía ("Himno a la Alegría")?', 'Ludwig van Beethoven estrenó su Novena Sinfonía en Viena en 1824.', NULL, '[{"id":"opt_1","text":"Wolfgang Amadeus Mozart"},{"id":"opt_2","text":"Johann Sebastian Bach"},{"id":"opt_3","text":"Ludwig van Beethoven"},{"id":"opt_4","text":"Frédéric Chopin"}]'::jsonb, '{"optionId":"opt_3"}'::jsonb, 16, 'EASY', 750),
    (v_quiz_id, 6, 'SEQUENCE', 'Ordena estos planetas del sistema solar del más cercano al más lejano respecto al Sol:', 'Orden solar: Mercurio -> Venus -> Tierra -> Marte.', NULL, '[{"id":"opt_3","text":"Tierra"},{"id":"opt_1","text":"Mercurio"},{"id":"opt_4","text":"Marte"},{"id":"opt_2","text":"Venus"}]'::jsonb, '{"order":["opt_1","opt_2","opt_3","opt_4"]}'::jsonb, 20, 'EASY', 800),
    (v_quiz_id, 7, 'MULTIPLE_CHOICE', '¿De qué país es originario el arte tradicional del origami (papiroflexia)?', 'El término proviene del japonés: "ori" (doblar) y "kami" (papel).', NULL, '[{"id":"opt_1","text":"China"},{"id":"opt_2","text":"Japón"},{"id":"opt_3","text":"Corea del Sur"},{"id":"opt_4","text":"Tailandia"}]'::jsonb, '{"optionId":"opt_2"}'::jsonb, 15, 'EASY', 750),
    (v_quiz_id, 8, 'TRUE_FALSE', 'Los murciélagos son aves nocturnas capaces de volar mediante plumas ligeras.', 'Falso: son mamíferos placentarios con membranas alares (patagio).', NULL, '[{"id":"opt_1","text":"Verdadero"},{"id":"opt_2","text":"Falso"}]'::jsonb, '{"optionId":"opt_2"}'::jsonb, 14, 'EASY', 700),
    (v_quiz_id, 9, 'MULTIPLE_CHOICE', '¿Qué arquitecto diseñó la basílica de la Sagrada Familia en Barcelona?', 'Antoni Gaudí dedicó más de cuarenta años de su vida al proyecto de la Sagrada Familia.', NULL, '[{"id":"opt_1","text":"Santiago Calatrava"},{"id":"opt_2","text":"Antoni Gaudí"},{"id":"opt_3","text":"Frank Gehry"},{"id":"opt_4","text":"Le Corbusier"}]'::jsonb, '{"optionId":"opt_2"}'::jsonb, 15, 'EASY', 750),
    (v_quiz_id, 10, 'MULTIPLE_CHOICE', '¿Cada cuántos años se celebran tradicionalmente los Juegos Olímpicos de Verano?', 'Las Olimpiadas modernas se celebran cada 4 años (salvo excepciones históricas extraordinarias).', NULL, '[{"id":"opt_1","text":"Cada 2 años"},{"id":"opt_2","text":"Cada 4 años"},{"id":"opt_3","text":"Cada 5 años"},{"id":"opt_4","text":"Cada 6 años"}]'::jsonb, '{"optionId":"opt_2"}'::jsonb, 14, 'EASY', 700),
    (v_quiz_id, 11, 'SHORT_ANSWER', '¿Qué idioma oficial es el más hablado en Brasil?', 'Brasil es el país lusófono más poblado del mundo: su lengua oficial es el portugués.', NULL, '[]'::jsonb, '{"accepted":["portugues","portugués"],"text":"Portugués"}'::jsonb, 14, 'EASY', 700);
  END IF;

  -- ==========================================================================
  -- QUIZ 12: Razonamiento lógico (es) — 12 preguntas
  -- ==========================================================================
  SELECT id INTO v_cat_id FROM public.qa_quiz_categories WHERE slug = 'razonamiento-logico' LIMIT 1;
  INSERT INTO public.qa_quizzes (slug, creator_id, category_id, title, description, subject, education_level, is_official, language, visibility, status, tags_json, default_time_sec, powerups_enabled)
  VALUES (
    'oficial-razonamiento-logico', v_creator_id, v_cat_id,
    'Arena de Razonamiento Lógico',
    'Series numéricas, silogismos, acertijos deductivos, patrones visuales y lógica combinatoria.',
    'Razonamiento lógico', 'ALL', true, 'es', 'PUBLIC', 'PUBLISHED',
    '["lógica","series","deducción","oficial"]'::jsonb, 22, true
  )
  ON CONFLICT (slug) DO UPDATE SET
    category_id = EXCLUDED.category_id, title = EXCLUDED.title, description = EXCLUDED.description,
    subject = EXCLUDED.subject, is_official = true, language = 'es', visibility = 'PUBLIC', status = 'PUBLISHED', updated_at = now()
  RETURNING id INTO v_quiz_id;

  SELECT EXISTS (SELECT 1 FROM public.qa_match_rounds r JOIN public.qa_questions q ON r.question_id = q.id WHERE q.quiz_id = v_quiz_id) INTO v_has_rounds;
  IF NOT v_has_rounds THEN
    DELETE FROM public.qa_questions WHERE quiz_id = v_quiz_id;
    INSERT INTO public.qa_questions (quiz_id, position, question_type, prompt, explanation, image_url, options_json, correct_answer_json, time_limit_sec, difficulty, points_base) VALUES
    (v_quiz_id, 0, 'OBSERVATION', 'Observa la secuencia de bloques (3, 6, 12, ?). ¿Qué número completa el cuarto bloque?', 'Cada término se multiplica por 2 respecto al anterior: 3×2=6, 6×2=12, 12×2=24.', v_svg_pattern, '[{"id":"opt_1","text":"18"},{"id":"opt_2","text":"21"},{"id":"opt_3","text":"24"},{"id":"opt_4","text":"36"}]'::jsonb, '{"optionId":"opt_3"}'::jsonb, 20, 'EASY', 800),
    (v_quiz_id, 1, 'MULTIPLE_CHOICE', 'Completa la serie de Fibonacci: 1, 1, 2, 3, 5, 8, 13, ___', 'Cada término suma los dos anteriores: 8 + 13 = 21.', NULL, '[{"id":"opt_1","text":"18"},{"id":"opt_2","text":"20"},{"id":"opt_3","text":"21"},{"id":"opt_4","text":"26"}]'::jsonb, '{"optionId":"opt_3"}'::jsonb, 18, 'EASY', 800),
    (v_quiz_id, 2, 'MULTIPLE_CHOICE', 'Si "todos los libros de esta estantería son novelas" y "algunas novelas son históricas", podemos concluir con certeza que:', 'No sabemos si las novelas históricas están en esta estantería, pero sí que todo libro de la estantería es una novela.', NULL, '[{"id":"opt_1","text":"Todo libro de esta estantería es histórico"},{"id":"opt_2","text":"Ningún libro de la estantería es novela"},{"id":"opt_3","text":"Si tomo un libro de esta estantería, seguro es una novela"},{"id":"opt_4","text":"Todas las novelas están en esta estantería"}]'::jsonb, '{"optionId":"opt_3"}'::jsonb, 24, 'MEDIUM', 950),
    (v_quiz_id, 3, 'SHORT_ANSWER', 'Si adelantas al corredor que iba en 2ª posición en una carrera, ¿en qué posición vas ahora?', 'Si superas al 2º, ocupas su lugar: pasas a ir en 2ª posición.', NULL, '[]'::jsonb, '{"accepted":["2","2a","2º","segunda","segundo"],"text":"2ª"}'::jsonb, 18, 'EASY', 800),
    (v_quiz_id, 4, 'TRUE_FALSE', 'Si A > B y B > C, entonces necesariamente C > A.', 'Falso: por transitividad del orden, si A > B y B > C entonces A > C.', NULL, '[{"id":"opt_1","text":"Verdadero"},{"id":"opt_2","text":"Falso"}]'::jsonb, '{"optionId":"opt_2"}'::jsonb, 14, 'EASY', 700),
    (v_quiz_id, 5, 'MULTIPLE_CHOICE', 'En una sala hay 4 personas y todas se dan la mano exactamente una vez entre sí. ¿Cuántos apretones hay en total?', 'Combinaciones C(4,2) = (4 × 3) / 2 = 6 apretones de mano.', NULL, '[{"id":"opt_1","text":"4"},{"id":"opt_2","text":"6"},{"id":"opt_3","text":"8"},{"id":"opt_4","text":"12"}]'::jsonb, '{"optionId":"opt_2"}'::jsonb, 22, 'MEDIUM', 950),
    (v_quiz_id, 6, 'SEQUENCE', 'Ana es mayor que Luis; Luis es mayor que Marta; Carlos es mayor que Ana. Ordénalos del más joven al mayor:', 'De menor a mayor edad: Marta < Luis < Ana < Carlos.', NULL, '[{"id":"opt_3","text":"Ana"},{"id":"opt_1","text":"Marta"},{"id":"opt_4","text":"Carlos"},{"id":"opt_2","text":"Luis"}]'::jsonb, '{"order":["opt_1","opt_2","opt_3","opt_4"]}'::jsonb, 26, 'MEDIUM', 950),
    (v_quiz_id, 7, 'MULTIPLE_CHOICE', '¿Qué letra sigue en la secuencia lógica del abecedario español (sin dígrafos): A, C, F, J, ___?', 'Los saltos crecen: A(+2)->C, C(+3)->F, F(+4)->J, J(+5)->Ñ (o O en inglés: aquí Ñ en español es la 15ª tras J: J=10, K=11, L=12, M=13, N=14, Ñ=15).', NULL, '[{"id":"opt_1","text":"M"},{"id":"opt_2","text":"N"},{"id":"opt_3","text":"Ñ"},{"id":"opt_4","text":"P"}]'::jsonb, '{"optionId":"opt_3"}'::jsonb, 24, 'HARD', 1050),
    (v_quiz_id, 8, 'MULTIPLE_CHOICE', 'Un reloj marca las 3:15. ¿Qué ángulo forman aproximadamente la aguja horaria y el minutero?', 'El minutero está en el 3 (90°), pero la aguja horaria avanzó un cuarto de hora más allá del 3 (7.5°).', NULL, '[{"id":"opt_1","text":"0°"},{"id":"opt_2","text":"7.5°"},{"id":"opt_3","text":"15°"},{"id":"opt_4","text":"30°"}]'::jsonb, '{"optionId":"opt_2"}'::jsonb, 24, 'HARD', 1100),
    (v_quiz_id, 9, 'TRUE_FALSE', 'Si 5 máquinas tardan 5 minutos en fabricar 5 piezas a igual ritmo, 100 máquinas tardarán 100 minutos en hacer 100 piezas.', 'Falso: cada máquina fabrica 1 pieza en 5 minutos, así que 100 máquinas hacen 100 piezas en 5 minutos.', NULL, '[{"id":"opt_1","text":"Verdadero"},{"id":"opt_2","text":"Falso"}]'::jsonb, '{"optionId":"opt_2"}'::jsonb, 18, 'MEDIUM', 850),
    (v_quiz_id, 10, 'MULTIPLE_CHOICE', 'En un cajón hay 10 calcetines negros y 10 calcetines blancos mezclados a oscuras. ¿Cuántos debes sacar como mínimo para asegurar un par del mismo color?', 'Por el principio del palomar, con 3 calcetines siempre habrá al menos 2 negros o 2 blancos.', NULL, '[{"id":"opt_1","text":"2"},{"id":"opt_2","text":"3"},{"id":"opt_3","text":"11"},{"id":"opt_4","text":"12"}]'::jsonb, '{"optionId":"opt_2"}'::jsonb, 20, 'MEDIUM', 900),
    (v_quiz_id, 11, 'SHORT_ANSWER', 'Un caracol sube un muro de 5 metros: de día avanza 3 metros y de noche resbala 2. ¿En cuántos días alcanza la cima?', 'Días 1 y 2 queda a 1 m y 2 m; el día 3 sube de 2 m a 5 m y ya no resbala: 3 días.', NULL, '[]'::jsonb, '{"accepted":["3","3 dias","3 días","tres"],"text":"3"}'::jsonb, 24, 'HARD', 1050);
  END IF;

END $$;

COMMIT;
