-- Reconciliation migration reconstructed from the verified production/test schema.
-- This is NOT the missing original migration 20261219162847.
-- Idempotent: preserves existing rows and only creates missing schema objects.
-- Scope: activity_type plus session-to-material/question relationships.

ALTER TABLE public.study_sessions
  ADD COLUMN IF NOT EXISTS activity_type text NOT NULL DEFAULT 'general';

DO $migration$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.study_sessions'::regclass
      AND conname = 'study_sessions_activity_type_check'
  ) THEN
    ALTER TABLE public.study_sessions
      ADD CONSTRAINT study_sessions_activity_type_check
      CHECK (activity_type = ANY (ARRAY[
        'general', 'reading', 'questions', 'mock_exam', 'past_exam', 'mixed'
      ]));
  END IF;
END
$migration$;

CREATE TABLE IF NOT EXISTS public.study_session_materials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  study_session_id uuid NOT NULL
    REFERENCES public.study_sessions(id) ON DELETE CASCADE,
  material_id uuid NOT NULL
    REFERENCES public.materials(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT study_session_materials_unique UNIQUE (study_session_id, material_id)
);

CREATE TABLE IF NOT EXISTS public.study_session_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  study_session_id uuid NOT NULL
    REFERENCES public.study_sessions(id) ON DELETE CASCADE,
  question_id uuid NOT NULL
    REFERENCES public.questions(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT study_session_questions_unique UNIQUE (study_session_id, question_id)
);

-- Repair missing constraints on pre-existing tables without duplicating them.
DO $migration$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.study_session_materials'::regclass AND conname='study_session_materials_study_session_id_fkey') THEN
    ALTER TABLE public.study_session_materials ADD CONSTRAINT study_session_materials_study_session_id_fkey FOREIGN KEY (study_session_id) REFERENCES public.study_sessions(id) ON DELETE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.study_session_materials'::regclass AND conname='study_session_materials_material_id_fkey') THEN
    ALTER TABLE public.study_session_materials ADD CONSTRAINT study_session_materials_material_id_fkey FOREIGN KEY (material_id) REFERENCES public.materials(id) ON DELETE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.study_session_materials'::regclass AND conname='study_session_materials_unique') THEN
    ALTER TABLE public.study_session_materials ADD CONSTRAINT study_session_materials_unique UNIQUE (study_session_id, material_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.study_session_questions'::regclass AND conname='study_session_questions_study_session_id_fkey') THEN
    ALTER TABLE public.study_session_questions ADD CONSTRAINT study_session_questions_study_session_id_fkey FOREIGN KEY (study_session_id) REFERENCES public.study_sessions(id) ON DELETE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.study_session_questions'::regclass AND conname='study_session_questions_question_id_fkey') THEN
    ALTER TABLE public.study_session_questions ADD CONSTRAINT study_session_questions_question_id_fkey FOREIGN KEY (question_id) REFERENCES public.questions(id) ON DELETE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.study_session_questions'::regclass AND conname='study_session_questions_unique') THEN
    ALTER TABLE public.study_session_questions ADD CONSTRAINT study_session_questions_unique UNIQUE (study_session_id, question_id);
  END IF;
END
$migration$;

CREATE INDEX IF NOT EXISTS idx_study_session_materials_session
  ON public.study_session_materials (study_session_id);
CREATE INDEX IF NOT EXISTS idx_study_session_materials_material_id
  ON public.study_session_materials (material_id);
CREATE INDEX IF NOT EXISTS idx_study_session_questions_session
  ON public.study_session_questions (study_session_id);
CREATE INDEX IF NOT EXISTS idx_study_session_questions_question_id
  ON public.study_session_questions (question_id);

ALTER TABLE public.study_session_materials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_session_questions ENABLE ROW LEVEL SECURITY;

DO $migration$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='study_session_materials' AND policyname='study_session_materials_owner_read') THEN
    CREATE POLICY study_session_materials_owner_read ON public.study_session_materials
      FOR SELECT TO authenticated
      USING (
        EXISTS (SELECT 1 FROM public.study_sessions s
                WHERE s.id = study_session_materials.study_session_id
                  AND s.user_id = (SELECT auth.uid()))
        AND EXISTS (SELECT 1 FROM public.materials m
                    WHERE m.id = study_session_materials.material_id
                      AND m.is_published = true)
      );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='study_session_materials' AND policyname='study_session_materials_owner_insert') THEN
    CREATE POLICY study_session_materials_owner_insert ON public.study_session_materials
      FOR INSERT TO authenticated
      WITH CHECK (
        EXISTS (SELECT 1 FROM public.study_sessions s
                WHERE s.id = study_session_materials.study_session_id
                  AND s.user_id = (SELECT auth.uid()))
        AND EXISTS (SELECT 1 FROM public.materials m
                    WHERE m.id = study_session_materials.material_id
                      AND m.is_published = true)
      );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='study_session_materials' AND policyname='study_session_materials_owner_delete') THEN
    CREATE POLICY study_session_materials_owner_delete ON public.study_session_materials
      FOR DELETE TO authenticated
      USING (EXISTS (SELECT 1 FROM public.study_sessions s
                     WHERE s.id = study_session_materials.study_session_id
                       AND s.user_id = (SELECT auth.uid())));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='study_session_questions' AND policyname='study_session_questions_owner_read') THEN
    CREATE POLICY study_session_questions_owner_read ON public.study_session_questions
      FOR SELECT TO authenticated
      USING (
        EXISTS (SELECT 1 FROM public.study_sessions s
                WHERE s.id = study_session_questions.study_session_id
                  AND s.user_id = (SELECT auth.uid()))
        AND EXISTS (SELECT 1 FROM public.questions q
                    WHERE q.id = study_session_questions.question_id
                      AND q.is_published = true)
      );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='study_session_questions' AND policyname='study_session_questions_owner_insert') THEN
    CREATE POLICY study_session_questions_owner_insert ON public.study_session_questions
      FOR INSERT TO authenticated
      WITH CHECK (
        EXISTS (SELECT 1 FROM public.study_sessions s
                WHERE s.id = study_session_questions.study_session_id
                  AND s.user_id = (SELECT auth.uid()))
        AND EXISTS (SELECT 1 FROM public.questions q
                    WHERE q.id = study_session_questions.question_id
                      AND q.is_published = true)
      );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='study_session_questions' AND policyname='study_session_questions_owner_delete') THEN
    CREATE POLICY study_session_questions_owner_delete ON public.study_session_questions
      FOR DELETE TO authenticated
      USING (EXISTS (SELECT 1 FROM public.study_sessions s
                     WHERE s.id = study_session_questions.study_session_id
                       AND s.user_id = (SELECT auth.uid())));
  END IF;
END
$migration$;

REVOKE ALL ON TABLE public.study_session_materials, public.study_session_questions FROM anon;
GRANT SELECT, INSERT, DELETE ON TABLE public.study_session_materials, public.study_session_questions TO authenticated;
