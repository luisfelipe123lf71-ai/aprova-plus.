CREATE OR REPLACE FUNCTION public.submit_past_exam_attempt(
  p_past_exam_id uuid,
  p_attempt_group_id uuid,
  p_answers jsonb
)
RETURNS TABLE (
  question_id uuid,
  selected_alternative_id uuid,
  is_correct boolean,
  correct_alternative_id uuid,
  explanation text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
#variable_conflict use_column
DECLARE
  v_user_id uuid;
  v_answer_count integer;
  v_existing_count integer;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'É necessário estar autenticado.'
      USING ERRCODE = '42501';
  END IF;

  IF p_past_exam_id IS NULL OR p_attempt_group_id IS NULL
     OR p_answers IS NULL OR jsonb_typeof(p_answers) IS DISTINCT FROM 'array'
     OR jsonb_array_length(p_answers) = 0 OR jsonb_array_length(p_answers) > 300 THEN
    RAISE EXCEPTION 'Dados da tentativa inválidos.'
      USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.past_exams pe
    WHERE pe.id = p_past_exam_id AND pe.is_published = true
  ) THEN
    RAISE EXCEPTION 'Prova não encontrada ou não publicada.'
      USING ERRCODE = 'P0002';
  END IF;

  v_answer_count := jsonb_array_length(p_answers);
  IF EXISTS (
    SELECT 1
    FROM jsonb_to_recordset(p_answers) AS a(question_id uuid, selected_alternative_id uuid)
    WHERE a.question_id IS NULL OR a.selected_alternative_id IS NULL
  ) OR (
    SELECT count(DISTINCT a.question_id)
    FROM jsonb_to_recordset(p_answers) AS a(question_id uuid, selected_alternative_id uuid)
  ) <> v_answer_count THEN
    RAISE EXCEPTION 'Respostas inválidas ou repetidas.'
      USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_to_recordset(p_answers) AS a(question_id uuid, selected_alternative_id uuid)
    LEFT JOIN public.past_exam_questions peq
      ON peq.past_exam_id = p_past_exam_id AND peq.question_id = a.question_id
    LEFT JOIN public.questions q
      ON q.id = a.question_id AND q.is_published = true
    LEFT JOIN public.alternatives alt
      ON alt.id = a.selected_alternative_id AND alt.question_id = a.question_id
    LEFT JOIN private.question_answer_keys answer_key
      ON answer_key.question_id = a.question_id
    WHERE peq.question_id IS NULL OR q.id IS NULL
       OR alt.id IS NULL OR answer_key.correct_alternative_id IS NULL
  ) THEN
    RAISE EXCEPTION 'Uma ou mais respostas não pertencem à prova ou não podem ser corrigidas.'
      USING ERRCODE = '23514';
  END IF;

  SELECT count(*)::integer INTO v_existing_count
  FROM public.question_attempts qa
  WHERE qa.user_id = v_user_id
    AND qa.attempt_group_id = p_attempt_group_id;

  IF v_existing_count > 0 THEN
    IF v_existing_count <> v_answer_count OR EXISTS (
      SELECT 1
      FROM jsonb_to_recordset(p_answers) AS a(question_id uuid, selected_alternative_id uuid)
      LEFT JOIN public.question_attempts qa
        ON qa.user_id = v_user_id
       AND qa.attempt_group_id = p_attempt_group_id
       AND qa.question_id = a.question_id
       AND qa.selected_alternative_id = a.selected_alternative_id
      WHERE qa.id IS NULL
    ) THEN
      RAISE EXCEPTION 'O identificador desta tentativa já foi usado com outras respostas.'
        USING ERRCODE = '23505';
    END IF;
  ELSE
    INSERT INTO public.question_attempts (
      user_id, question_id, selected_alternative_id, is_correct,
      duration_seconds, attempt_group_id
    )
    SELECT
      v_user_id,
      a.question_id,
      a.selected_alternative_id,
      (a.selected_alternative_id = answer_key.correct_alternative_id),
      0,
      p_attempt_group_id
    FROM jsonb_to_recordset(p_answers) AS a(question_id uuid, selected_alternative_id uuid)
    JOIN private.question_answer_keys answer_key
      ON answer_key.question_id = a.question_id
    ON CONFLICT (user_id, attempt_group_id, question_id)
      WHERE attempt_group_id IS NOT NULL
      DO NOTHING;

    SELECT count(*)::integer INTO v_existing_count
    FROM public.question_attempts qa
    WHERE qa.user_id = v_user_id
      AND qa.attempt_group_id = p_attempt_group_id;

    IF v_existing_count <> v_answer_count OR EXISTS (
      SELECT 1
      FROM jsonb_to_recordset(p_answers) AS a(question_id uuid, selected_alternative_id uuid)
      LEFT JOIN public.question_attempts qa
        ON qa.user_id = v_user_id
       AND qa.attempt_group_id = p_attempt_group_id
       AND qa.question_id = a.question_id
       AND qa.selected_alternative_id = a.selected_alternative_id
      WHERE qa.id IS NULL
    ) THEN
      RAISE EXCEPTION 'O identificador desta tentativa já foi usado com outras respostas.'
        USING ERRCODE = '23505';
    END IF;
  END IF;

  RETURN QUERY
  SELECT qa.question_id, qa.selected_alternative_id, qa.is_correct,
         answer_key.correct_alternative_id, q.explanation
  FROM public.question_attempts qa
  JOIN public.questions q ON q.id = qa.question_id
  JOIN private.question_answer_keys answer_key ON answer_key.question_id = qa.question_id
  JOIN public.past_exam_questions peq
    ON peq.question_id = qa.question_id AND peq.past_exam_id = p_past_exam_id
  WHERE qa.user_id = v_user_id
    AND qa.attempt_group_id = p_attempt_group_id
  ORDER BY peq.display_order;
END;
$function$;


REVOKE ALL ON FUNCTION public.submit_past_exam_attempt(uuid, uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_past_exam_attempt(uuid, uuid, jsonb) TO authenticated;


-- Keep existing question numbers and order stable when the administrator
-- changes the selection. Removed links are deleted; new links are appended.
CREATE OR REPLACE FUNCTION public.admin_save_past_exam_questions(
  p_past_exam_id uuid,
  p_question_ids uuid[]
)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_exam_id uuid;
  v_ids uuid[];
  v_next_number integer;
  v_next_order integer;
BEGIN
  IF auth.uid() IS NULL OR auth.jwt() -> 'app_metadata' ->> 'role' IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Acesso restrito à administração.' USING ERRCODE = '42501';
  END IF;

  v_ids := COALESCE(p_question_ids, ARRAY[]::uuid[]);
  IF p_past_exam_id IS NULL OR cardinality(v_ids) > 300 THEN
    RAISE EXCEPTION 'Selecione no máximo 300 questões.' USING ERRCODE = '22023';
  END IF;
  IF cardinality(v_ids) <> (SELECT count(DISTINCT item_id) FROM unnest(v_ids) AS items(item_id)) THEN
    RAISE EXCEPTION 'A lista contém questões duplicadas.' USING ERRCODE = '22023';
  END IF;

  SELECT pe.exam_id INTO v_exam_id
  FROM public.past_exams pe
  WHERE pe.id = p_past_exam_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Prova anterior não encontrada.' USING ERRCODE = 'P0002';
  END IF;

  IF cardinality(v_ids) > 0 AND (
    SELECT count(*) FROM public.questions q
    WHERE q.id = ANY(v_ids) AND q.exam_id = v_exam_id AND q.is_published = true
  ) <> cardinality(v_ids) THEN
    RAISE EXCEPTION 'Uma ou mais questões não pertencem ao concurso ou não estão publicadas.' USING ERRCODE = '23514';
  END IF;

  DELETE FROM public.past_exam_questions peq
  WHERE peq.past_exam_id = p_past_exam_id
    AND NOT (peq.question_id = ANY(v_ids));

  SELECT COALESCE(MAX(question_number), 0) + 1,
         COALESCE(MAX(display_order), -1) + 1
    INTO v_next_number, v_next_order
  FROM public.past_exam_questions
  WHERE past_exam_id = p_past_exam_id;

  INSERT INTO public.past_exam_questions (
    past_exam_id, question_id, question_number, display_order
  )
  SELECT p_past_exam_id, selected.question_id,
         v_next_number + (selected.ordinality - 1)::integer,
         v_next_order + (selected.ordinality - 1)::integer
  FROM unnest(v_ids) WITH ORDINALITY AS selected(question_id, ordinality)
  WHERE NOT EXISTS (
    SELECT 1 FROM public.past_exam_questions existing
    WHERE existing.past_exam_id = p_past_exam_id
      AND existing.question_id = selected.question_id
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_save_past_exam_questions(uuid, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_save_past_exam_questions(uuid, uuid[]) TO authenticated;
