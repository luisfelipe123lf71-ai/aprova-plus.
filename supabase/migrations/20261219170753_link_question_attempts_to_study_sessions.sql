
ALTER TABLE public.question_attempts
  ADD COLUMN study_session_id uuid NULL
  REFERENCES public.study_sessions(id) ON DELETE SET NULL;

CREATE INDEX question_attempts_user_session_idx
  ON public.question_attempts (user_id, study_session_id)
  WHERE study_session_id IS NOT NULL;

DROP FUNCTION public.submit_question_attempt(uuid, uuid, integer);

CREATE FUNCTION public.submit_question_attempt(
  p_question_id uuid,
  p_selected_alternative_id uuid,
  p_duration_seconds integer,
  p_study_session_id uuid DEFAULT NULL
)
RETURNS TABLE(is_correct boolean, correct_alternative_id uuid, explanation text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog'
AS $function$
DECLARE
  v_user_id uuid;
  v_correct_alternative_id uuid;
  v_explanation text;
  v_is_correct boolean;
BEGIN
  v_user_id := auth.uid();

  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'É necessário estar autenticado para responder questões.'
      USING ERRCODE = '42501';
  END IF;

  IF p_question_id IS NULL OR p_selected_alternative_id IS NULL THEN
    RAISE EXCEPTION 'Questão e alternativa são obrigatórias.'
      USING ERRCODE = '22004';
  END IF;

  IF p_duration_seconds IS NULL OR p_duration_seconds < 0 OR p_duration_seconds > 86400 THEN
    RAISE EXCEPTION 'Tempo de resposta inválido.'
      USING ERRCODE = '22023';
  END IF;

  IF p_study_session_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.study_sessions AS s
      WHERE s.id = p_study_session_id AND s.user_id = v_user_id
    ) THEN
      RAISE EXCEPTION 'Atividade não encontrada ou não pertence ao aluno.'
        USING ERRCODE = '42501';
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM public.study_session_questions AS ssq
      WHERE ssq.study_session_id = p_study_session_id
        AND ssq.question_id = p_question_id
    ) THEN
      RAISE EXCEPTION 'Esta questão não está vinculada à atividade.'
        USING ERRCODE = '23503';
    END IF;
  END IF;

  SELECT q.explanation
    INTO v_explanation
  FROM public.questions AS q
  WHERE q.id = p_question_id
    AND q.is_published = true;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Questão não encontrada ou não publicada.'
      USING ERRCODE = 'P0002';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.alternatives AS a
    WHERE a.id = p_selected_alternative_id
      AND a.question_id = p_question_id
  ) THEN
    RAISE EXCEPTION 'A alternativa selecionada não pertence à questão.'
      USING ERRCODE = '23503';
  END IF;

  SELECT k.correct_alternative_id
    INTO v_correct_alternative_id
  FROM private.question_answer_keys AS k
  WHERE k.question_id = p_question_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'O gabarito desta questão ainda não foi configurado.'
      USING ERRCODE = 'P0002';
  END IF;

  v_is_correct := (p_selected_alternative_id = v_correct_alternative_id);

  INSERT INTO public.question_attempts (
    user_id, question_id, selected_alternative_id, is_correct,
    duration_seconds, study_session_id
  )
  VALUES (
    v_user_id, p_question_id, p_selected_alternative_id, v_is_correct,
    p_duration_seconds, p_study_session_id
  );

  RETURN QUERY
  SELECT v_is_correct, v_correct_alternative_id, v_explanation;
END;
$function$;

REVOKE ALL ON FUNCTION public.submit_question_attempt(uuid, uuid, integer, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_question_attempt(uuid, uuid, integer, uuid) TO authenticated;
