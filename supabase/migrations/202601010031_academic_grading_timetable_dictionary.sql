-- MyStudent Migration 0031: Intelligent Academic Grading, Post-Exam Follow-Up,
-- Weekly Timetable Alternating Weeks/Breaks, and MyStudent Dictionary / Vocabulary.
-- Idempotent & non-destructive.

-- 1. Profiles timetable alternating week settings
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS schedule_alternating_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS schedule_week_a_start date;

-- 2. Exams extended metadata & post-exam follow-up status
ALTER TABLE public.exams
  ADD COLUMN IF NOT EXISTS start_time text,
  ADD COLUMN IF NOT EXISTS end_time text,
  ADD COLUMN IF NOT EXISTS term integer,
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'UPCOMING',
  ADD COLUMN IF NOT EXISTS observations text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS grade_type text NOT NULL DEFAULT 'NUMERIC',
  ADD COLUMN IF NOT EXISTS grade_prompt_postponed_until timestamptz,
  ADD COLUMN IF NOT EXISTS grade_prompt_outcome text;

CREATE INDEX IF NOT EXISTS exams_user_status_date_idx
  ON public.exams (user_id, status, exam_date);

-- 3. Grading categories per subject & term (weights sum 100%)
CREATE TABLE IF NOT EXISTS public.grading_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  subject_id uuid NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  term integer NOT NULL DEFAULT 1,
  name text NOT NULL,
  weight_pct double precision NOT NULL DEFAULT 0,
  order_index integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS grading_categories_user_subj_term_idx
  ON public.grading_categories (user_id, subject_id, term, order_index);

-- 4. Grades extended fields (category, exam link, term, type, qualitative label)
ALTER TABLE public.grades
  ADD COLUMN IF NOT EXISTS category_id uuid REFERENCES public.grading_categories(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS exam_id uuid REFERENCES public.exams(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS term integer,
  ADD COLUMN IF NOT EXISTS grade_type text NOT NULL DEFAULT 'NUMERIC',
  ADD COLUMN IF NOT EXISTS grade_label text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS counts_toward_average boolean NOT NULL DEFAULT true;

CREATE INDEX IF NOT EXISTS grades_user_subj_term_idx
  ON public.grades (user_id, subject_id, term, graded_at);

-- 5. Grade modification history
CREATE TABLE IF NOT EXISTS public.grade_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  grade_id uuid NOT NULL REFERENCES public.grades(id) ON DELETE CASCADE,
  previous_score double precision,
  previous_max_score double precision,
  previous_label text NOT NULL DEFAULT '',
  new_score double precision,
  new_max_score double precision,
  new_label text NOT NULL DEFAULT '',
  reason text NOT NULL DEFAULT '',
  changed_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS grade_history_user_grade_idx
  ON public.grade_history (user_id, grade_id, changed_at DESC);

-- 6. Subject term & annual configuration + manual official grades (strictly separate from auto averages)
CREATE TABLE IF NOT EXISTS public.subject_term_configs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  subject_id uuid NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  term integer NOT NULL DEFAULT 1, -- 1..3 for term configs, 0 for annual weights config
  rounding_mode text NOT NULL DEFAULT 'TWO_DECIMALS', -- TWO_DECIMALS | ONE_DECIMAL | INTEGER | NONE
  official_score double precision,
  official_max_score double precision DEFAULT 10,
  official_label text NOT NULL DEFAULT '',
  official_comment text NOT NULL DEFAULT '',
  official_updated_at timestamptz,
  annual_weights_json jsonb NOT NULL DEFAULT '{"t1":33.34,"t2":33.33,"t3":33.33}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS subject_term_configs_unique_idx
  ON public.subject_term_configs (user_id, subject_id, term);

-- 7. Class Schedule Entries extended fields (breaks + alternating weeks A/B)
ALTER TABLE public.class_schedule_entries
  ADD COLUMN IF NOT EXISTS entry_type text NOT NULL DEFAULT 'CLASS',
  ADD COLUMN IF NOT EXISTS week_pattern text NOT NULL DEFAULT 'ALL';

-- 8. MyStudent Dictionary History & Favorites
CREATE TABLE IF NOT EXISTS public.dictionary_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  query text NOT NULL,
  source_lang text NOT NULL,
  target_lang text NOT NULL,
  is_favorite boolean NOT NULL DEFAULT false,
  result_snapshot_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS dictionary_history_user_updated_idx
  ON public.dictionary_history (user_id, updated_at DESC);

-- 9. Personal Vocabulary Collections ("Mi vocabulario")
CREATE TABLE IF NOT EXISTS public.vocabulary_collections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name text NOT NULL,
  language_pair text NOT NULL DEFAULT 'en-es',
  description text NOT NULL DEFAULT '',
  color text NOT NULL DEFAULT '#2563EB',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS vocabulary_collections_user_idx
  ON public.vocabulary_collections (user_id, updated_at DESC);

-- 10. Personal Vocabulary Entries
CREATE TABLE IF NOT EXISTS public.vocabulary_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  collection_id uuid REFERENCES public.vocabulary_collections(id) ON DELETE SET NULL,
  word text NOT NULL,
  source_lang text NOT NULL DEFAULT 'en',
  target_lang text NOT NULL DEFAULT 'es',
  translation_es text NOT NULL DEFAULT '',
  translation_ca text NOT NULL DEFAULT '',
  translation_target text NOT NULL DEFAULT '',
  definition text NOT NULL DEFAULT '',
  example text NOT NULL DEFAULT '',
  phonetic text NOT NULL DEFAULT '',
  audio_url text NOT NULL DEFAULT '',
  part_of_speech text NOT NULL DEFAULT '',
  synonyms_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  notes text NOT NULL DEFAULT '',
  is_favorite boolean NOT NULL DEFAULT false,
  review_count integer NOT NULL DEFAULT 0,
  mastery_level integer NOT NULL DEFAULT 0,
  last_reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS vocabulary_entries_user_coll_idx
  ON public.vocabulary_entries (user_id, collection_id, created_at DESC);

-- RLS Policies (Strict user ownership)
ALTER TABLE public.grading_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grade_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subject_term_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dictionary_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vocabulary_collections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vocabulary_entries ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'grading_categories',
    'grade_history',
    'subject_term_configs',
    'dictionary_history',
    'vocabulary_collections',
    'vocabulary_entries'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I;', tbl || '_own_all', tbl);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (user_id = public.my_profile_id() OR user_id = auth.uid()) WITH CHECK (user_id = public.my_profile_id() OR user_id = auth.uid());',
      tbl || '_own_all',
      tbl
    );
  END LOOP;
END $$;

DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'grading_categories',
    'subject_term_configs',
    'dictionary_history',
    'vocabulary_collections',
    'vocabulary_entries'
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
