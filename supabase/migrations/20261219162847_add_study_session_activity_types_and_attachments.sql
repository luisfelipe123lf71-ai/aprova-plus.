
-- Add activity metadata while preserving existing study sessions.
ALTER TABLE public.study_sessions
  ADD COLUMN activity_type text NOT NULL DEFAULT 'general'
    CHECK (activity_type IN ('general', 'reading', 'questions', 'mock_exam', 'past_exam', 'mixed')),
  ADD COLUMN status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'in_progress', 'completed', 'cancelled')),
  ADD COLUMN question_count integer
    CHECK (question_count IS NULL OR question_count > 0),
  ADD COLUMN mock_exam_id uuid
    REFERENCES public.mock_exams(id) ON DELETE SET NULL,
  ADD COLUMN past_exam_id uuid
    REFERENCES public.past_exams(id) ON DELETE SET NULL;

-- Derive the initial status from existing timestamps; no historical rows are deleted.
UPDATE public.study_sessions
SET status = CASE
  WHEN completed_at IS NOT NULL THEN 'completed'
  WHEN started_at IS NOT NULL THEN 'in_progress'
  ELSE 'pending'
END;

-- Allow multiple published materials and questions to be attached to each session.
CREATE TABLE public.study_session_materials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  study_session_id uuid NOT NULL
    REFERENCES public.study_sessions(id) ON DELETE CASCADE,
  material_id uuid NOT NULL
    REFERENCES public.materials(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT study_session_materials_unique UNIQUE (study_session_id, material_id)
);

CREATE TABLE public.study_session_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  study_session_id uuid NOT NULL
    REFERENCES public.study_sessions(id) ON DELETE CASCADE,
  question_id uuid NOT NULL
    REFERENCES public.questions(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT study_session_questions_unique UNIQUE (study_session_id, question_id)
);

CREATE INDEX idx_study_session_materials_session
  ON public.study_session_materials(study_session_id);
CREATE INDEX idx_study_session_questions_session
  ON public.study_session_questions(study_session_id);

-- Junction tables are private to authenticated owners; source content must be published.
ALTER TABLE public.study_session_materials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_session_questions ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.study_session_materials, public.study_session_questions FROM anon, authenticated;
GRANT SELECT, INSERT, DELETE
  ON public.study_session_materials, public.study_session_questions
  TO authenticated;

CREATE POLICY study_session_materials_owner_read
ON public.study_session_materials
FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.study_sessions s
    WHERE s.id = study_session_id
      AND s.user_id = (SELECT auth.uid())
  )
  AND EXISTS (
    SELECT 1 FROM public.materials m
    WHERE m.id = material_id AND m.is_published = true
  )
);

CREATE POLICY study_session_materials_owner_insert
ON public.study_session_materials
FOR INSERT TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.study_sessions s
    WHERE s.id = study_session_id
      AND s.user_id = (SELECT auth.uid())
  )
  AND EXISTS (
    SELECT 1 FROM public.materials m
    WHERE m.id = material_id AND m.is_published = true
  )
);

CREATE POLICY study_session_materials_owner_delete
ON public.study_session_materials
FOR DELETE TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.study_sessions s
    WHERE s.id = study_session_id
      AND s.user_id = (SELECT auth.uid())
  )
);

CREATE POLICY study_session_questions_owner_read
ON public.study_session_questions
FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.study_sessions s
    WHERE s.id = study_session_id
      AND s.user_id = (SELECT auth.uid())
  )
  AND EXISTS (
    SELECT 1 FROM public.questions q
    WHERE q.id = question_id AND q.is_published = true
  )
);

CREATE POLICY study_session_questions_owner_insert
ON public.study_session_questions
FOR INSERT TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.study_sessions s
    WHERE s.id = study_session_id
      AND s.user_id = (SELECT auth.uid())
  )
  AND EXISTS (
    SELECT 1 FROM public.questions q
    WHERE q.id = question_id AND q.is_published = true
  )
);

CREATE POLICY study_session_questions_owner_delete
ON public.study_session_questions
FOR DELETE TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.study_sessions s
    WHERE s.id = study_session_id
      AND s.user_id = (SELECT auth.uid())
  )
);
