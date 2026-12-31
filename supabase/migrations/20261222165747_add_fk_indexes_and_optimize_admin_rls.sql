
-- Cover the 28 foreign keys reported by the database advisor.
CREATE INDEX IF NOT EXISTS idx_question_answer_keys_question_correct_alt
  ON private.question_answer_keys (question_id, correct_alternative_id);
CREATE INDEX IF NOT EXISTS idx_exam_subjects_position_id ON public.exam_subjects (position_id);
CREATE INDEX IF NOT EXISTS idx_exam_subjects_subject_id ON public.exam_subjects (subject_id);
CREATE INDEX IF NOT EXISTS idx_exams_board_id ON public.exams (board_id);
CREATE INDEX IF NOT EXISTS idx_exams_institution_id ON public.exams (institution_id);
CREATE INDEX IF NOT EXISTS idx_materials_subject_id ON public.materials (subject_id);
CREATE INDEX IF NOT EXISTS idx_materials_topic_id ON public.materials (topic_id);
CREATE INDEX IF NOT EXISTS idx_mock_answers_question_id ON public.mock_answers (question_id);
CREATE INDEX IF NOT EXISTS idx_mock_answers_question_selected_alt ON public.mock_answers (question_id, selected_alternative_id);
CREATE INDEX IF NOT EXISTS idx_mock_attempts_mock_exam_id ON public.mock_attempts (mock_exam_id);
CREATE INDEX IF NOT EXISTS idx_mock_exams_board_id ON public.mock_exams (board_id);
CREATE INDEX IF NOT EXISTS idx_mock_questions_question_id ON public.mock_questions (question_id);
CREATE INDEX IF NOT EXISTS idx_question_attempts_question_selected_alt ON public.question_attempts (question_id, selected_alternative_id);
CREATE INDEX IF NOT EXISTS idx_question_attempts_question_id ON public.question_attempts (question_id);
CREATE INDEX IF NOT EXISTS idx_question_attempts_study_session_id ON public.question_attempts (study_session_id);
CREATE INDEX IF NOT EXISTS idx_questions_board_id ON public.questions (board_id);
CREATE INDEX IF NOT EXISTS idx_questions_exam_id ON public.questions (exam_id);
CREATE INDEX IF NOT EXISTS idx_questions_subject_id ON public.questions (subject_id);
CREATE INDEX IF NOT EXISTS idx_questions_topic_id ON public.questions (topic_id);
CREATE INDEX IF NOT EXISTS idx_study_plans_exam_id ON public.study_plans (exam_id);
CREATE INDEX IF NOT EXISTS idx_study_session_materials_material_id ON public.study_session_materials (material_id);
CREATE INDEX IF NOT EXISTS idx_study_session_questions_question_id ON public.study_session_questions (question_id);
CREATE INDEX IF NOT EXISTS idx_study_sessions_mock_exam_id ON public.study_sessions (mock_exam_id);
CREATE INDEX IF NOT EXISTS idx_study_sessions_past_exam_id ON public.study_sessions (past_exam_id);
CREATE INDEX IF NOT EXISTS idx_study_sessions_study_plan_id ON public.study_sessions (study_plan_id);
CREATE INDEX IF NOT EXISTS idx_study_sessions_subject_id ON public.study_sessions (subject_id);
CREATE INDEX IF NOT EXISTS idx_study_sessions_topic_id ON public.study_sessions (topic_id);
CREATE INDEX IF NOT EXISTS idx_topics_parent_topic_id ON public.topics (parent_topic_id);

-- Hoist the immutable JWT lookup out of per-row RLS evaluation.
DROP POLICY IF EXISTS alternatives_admin_all ON public.alternatives;
CREATE POLICY alternatives_admin_all ON public.alternatives FOR ALL TO authenticated
USING (((SELECT auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin')
WITH CHECK (((SELECT auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin');

DROP POLICY IF EXISTS boards_admin_all ON public.boards;
CREATE POLICY boards_admin_all ON public.boards FOR ALL TO authenticated
USING (((SELECT auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin')
WITH CHECK (((SELECT auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin');

DROP POLICY IF EXISTS exam_subjects_admin_all ON public.exam_subjects;
CREATE POLICY exam_subjects_admin_all ON public.exam_subjects FOR ALL TO authenticated
USING (((SELECT auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin')
WITH CHECK (((SELECT auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin');

DROP POLICY IF EXISTS exams_admin_all ON public.exams;
CREATE POLICY exams_admin_all ON public.exams FOR ALL TO authenticated
USING (((SELECT auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin')
WITH CHECK (((SELECT auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin');

DROP POLICY IF EXISTS institutions_admin_all ON public.institutions;
CREATE POLICY institutions_admin_all ON public.institutions FOR ALL TO authenticated
USING (((SELECT auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin')
WITH CHECK (((SELECT auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin');

DROP POLICY IF EXISTS materials_admin_all ON public.materials;
CREATE POLICY materials_admin_all ON public.materials FOR ALL TO authenticated
USING (((SELECT auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin')
WITH CHECK (((SELECT auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin');

DROP POLICY IF EXISTS mock_exams_admin_all ON public.mock_exams;
CREATE POLICY mock_exams_admin_all ON public.mock_exams FOR ALL TO authenticated
USING (((SELECT auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin')
WITH CHECK (((SELECT auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin');

DROP POLICY IF EXISTS mock_questions_admin_all ON public.mock_questions;
CREATE POLICY mock_questions_admin_all ON public.mock_questions FOR ALL TO authenticated
USING (((SELECT auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin')
WITH CHECK (((SELECT auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin');

DROP POLICY IF EXISTS past_exam_questions_admin_manage ON public.past_exam_questions;
CREATE POLICY past_exam_questions_admin_manage ON public.past_exam_questions FOR ALL TO authenticated
USING (((SELECT auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin')
WITH CHECK (((SELECT auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin');

DROP POLICY IF EXISTS past_exams_admin_manage ON public.past_exams;
CREATE POLICY past_exams_admin_manage ON public.past_exams FOR ALL TO authenticated
USING (((SELECT auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin')
WITH CHECK (((SELECT auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin');

DROP POLICY IF EXISTS positions_admin_all ON public.positions;
CREATE POLICY positions_admin_all ON public.positions FOR ALL TO authenticated
USING (((SELECT auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin')
WITH CHECK (((SELECT auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin');

DROP POLICY IF EXISTS questions_admin_all ON public.questions;
CREATE POLICY questions_admin_all ON public.questions FOR ALL TO authenticated
USING (((SELECT auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin')
WITH CHECK (((SELECT auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin');

DROP POLICY IF EXISTS subjects_admin_all ON public.subjects;
CREATE POLICY subjects_admin_all ON public.subjects FOR ALL TO authenticated
USING (((SELECT auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin')
WITH CHECK (((SELECT auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin');

DROP POLICY IF EXISTS topics_admin_all ON public.topics;
CREATE POLICY topics_admin_all ON public.topics FOR ALL TO authenticated
USING (((SELECT auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin')
WITH CHECK (((SELECT auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin');
