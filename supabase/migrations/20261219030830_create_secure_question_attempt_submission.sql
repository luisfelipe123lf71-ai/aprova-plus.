
CREATE OR REPLACE FUNCTION public.submit_question_attempt(
  p_question_id uuid,
  p_selected_alternative_id uuid,
  p_duration_seconds integer
)
RETURNS TABLE (
  is_correct boolean,
  correct_alternative_id uuid,
  explanation text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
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
    SELECT 1
    FROM public.alternatives AS a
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
    user_id,
    question_id,
    selected_alternative_id,
    is_correct,
    duration_seconds
  )
  VALUES (
    v_user_id,
    p_question_id,
    p_selected_alternative_id,
    v_is_correct,
    p_duration_seconds
  );

  RETURN QUERY
  SELECT v_is_correct, v_correct_alternative_id, v_explanation;
END;
$function$;

REVOKE ALL ON FUNCTION public.submit_question_attempt(uuid, uuid, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.submit_question_attempt(uuid, uuid, integer) FROM anon;
GRANT EXECUTE ON FUNCTION public.submit_question_attempt(uuid, uuid, integer) TO authenticated;
