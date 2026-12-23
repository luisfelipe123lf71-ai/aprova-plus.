-- Saves a question, its alternatives, answer key and optional exam link atomically.
CREATE OR REPLACE FUNCTION public.admin_save_question(
  p_question_id uuid,
  p_question jsonb,
  p_alternatives jsonb,
  p_correct_label text,
  p_mock_exam_id uuid DEFAULT NULL,
  p_past_exam_id uuid DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_question_id uuid;
  v_exam_id uuid;
  v_context_exam_id uuid;
  v_is_published boolean;
  v_label text;
  v_content text;
  v_sort_order integer;
  v_correct_alternative_id uuid;
  v_labels text[];
  v_count integer;
  v_next_order integer;
  v_next_number integer;
BEGIN
  IF auth.uid() IS NULL
     OR auth.jwt() -> 'app_metadata' ->> 'role' IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Acesso restrito à administração.' USING ERRCODE = '42501';
  END IF;

  IF p_question IS NULL OR jsonb_typeof(p_question) <> 'object'
     OR p_alternatives IS NULL OR jsonb_typeof(p_alternatives) <> 'array'
     OR p_correct_label IS NULL
     OR (p_mock_exam_id IS NOT NULL AND p_past_exam_id IS NOT NULL) THEN
    RAISE EXCEPTION 'Dados inválidos para salvar a questão.' USING ERRCODE = '22023';
  END IF;

  IF length(btrim(COALESCE(p_question->>'statement', ''))) = 0
     OR length(p_question->>'statement') > 20000
     OR length(COALESCE(p_question->>'explanation', '')) > 20000
     OR length(COALESCE(p_question->>'source_label', '')) > 300
     OR length(COALESCE(p_question->>'source_url', '')) > 2048
     OR (COALESCE(p_question->>'source_url', '') <> ''
         AND p_question->>'source_url' !~* '^https://[^[:space:]/]+([/?#][^[:space:]]*)?$') THEN
    RAISE EXCEPTION 'Enunciado ou dados da fonte inválidos.' USING ERRCODE = '22023';
  END IF;

  IF COALESCE(p_question->>'difficulty', '') NOT IN ('', 'easy', 'medium', 'hard') THEN
    RAISE EXCEPTION 'Dificuldade inválida.' USING ERRCODE = '22023';
  END IF;

  SELECT count(*), array_agg(item->>'label' ORDER BY ordinality)
    INTO v_count, v_labels
  FROM jsonb_array_elements(p_alternatives) WITH ORDINALITY AS items(item, ordinality);

  IF v_count NOT BETWEEN 4 AND 5
     OR (SELECT count(DISTINCT label) FROM unnest(v_labels) AS labels(label)) <> v_count
     OR NOT (v_labels @> ARRAY['A','B','C','D']::text[])
     OR EXISTS (
       SELECT 1 FROM jsonb_array_elements(p_alternatives) AS items(item)
       WHERE item->>'label' NOT IN ('A','B','C','D','E')
          OR length(btrim(COALESCE(item->>'content',''))) = 0
          OR length(item->>'content') > 5000
     )
     OR (v_count = 5 AND NOT ('E' = ANY(v_labels)))
     OR NOT (p_correct_label = ANY(v_labels)) THEN
    RAISE EXCEPTION 'Alternativas ou gabarito inválidos.' USING ERRCODE = '22023';
  END IF;

  v_exam_id := NULLIF(p_question->>'exam_id', '')::uuid;
  v_is_published := COALESCE((p_question->>'is_published')::boolean, false);

  IF NULLIF(p_question->>'topic_id', '') IS NOT NULL THEN
    IF NULLIF(p_question->>'subject_id', '') IS NULL
       OR NOT EXISTS (
         SELECT 1 FROM public.topics t
         WHERE t.id = (p_question->>'topic_id')::uuid
           AND t.subject_id = (p_question->>'subject_id')::uuid
       ) THEN
      RAISE EXCEPTION 'O tópico não pertence à disciplina selecionada.' USING ERRCODE = '23514';
    END IF;
  END IF;

  IF p_question_id IS NULL THEN
    INSERT INTO public.questions (
      statement, explanation, difficulty, exam_id, board_id, subject_id,
      topic_id, source_label, source_url, is_published
    ) VALUES (
      btrim(p_question->>'statement'),
      NULLIF(p_question->>'explanation', ''),
      NULLIF(p_question->>'difficulty', '')::public.question_difficulty,
      v_exam_id,
      NULLIF(p_question->>'board_id', '')::uuid,
      NULLIF(p_question->>'subject_id', '')::uuid,
      NULLIF(p_question->>'topic_id', '')::uuid,
      NULLIF(p_question->>'source_label', ''),
      NULLIF(p_question->>'source_url', ''),
      v_is_published
    )
    RETURNING id INTO v_question_id;
  ELSE
    UPDATE public.questions
    SET statement = btrim(p_question->>'statement'),
        explanation = NULLIF(p_question->>'explanation', ''),
        difficulty = NULLIF(p_question->>'difficulty', '')::public.question_difficulty,
        exam_id = v_exam_id,
        board_id = NULLIF(p_question->>'board_id', '')::uuid,
        subject_id = NULLIF(p_question->>'subject_id', '')::uuid,
        topic_id = NULLIF(p_question->>'topic_id', '')::uuid,
        source_label = NULLIF(p_question->>'source_label', ''),
        source_url = NULLIF(p_question->>'source_url', ''),
        is_published = v_is_published
    WHERE id = p_question_id
    RETURNING id INTO v_question_id;

    IF v_question_id IS NULL THEN
      RAISE EXCEPTION 'Questão não encontrada.' USING ERRCODE = 'P0002';
    END IF;
  END IF;

  FOR v_label, v_content, v_sort_order IN
    SELECT item->>'label', btrim(item->>'content'), ordinality::integer
    FROM jsonb_array_elements(p_alternatives) WITH ORDINALITY AS items(item, ordinality)
    ORDER BY ordinality
  LOOP
    INSERT INTO public.alternatives (question_id, label, content, sort_order)
    VALUES (v_question_id, v_label, v_content, v_sort_order)
    ON CONFLICT (question_id, label)
    DO UPDATE SET content = EXCLUDED.content, sort_order = EXCLUDED.sort_order;
  END LOOP;

  SELECT a.id INTO v_correct_alternative_id
  FROM public.alternatives a
  WHERE a.question_id = v_question_id AND a.label = p_correct_label;

  IF v_correct_alternative_id IS NULL THEN
    RAISE EXCEPTION 'Não foi possível localizar a alternativa do gabarito.' USING ERRCODE = '23503';
  END IF;

  PERFORM public.admin_set_question_answer_key(v_question_id, v_correct_alternative_id);

  DELETE FROM public.alternatives a
  WHERE a.question_id = v_question_id
    AND NOT (a.label = ANY(v_labels));

  IF v_is_published AND p_mock_exam_id IS NOT NULL THEN
    SELECT me.exam_id INTO v_context_exam_id
    FROM public.mock_exams me
    WHERE me.id = p_mock_exam_id
    FOR UPDATE;

    IF NOT FOUND OR v_context_exam_id IS DISTINCT FROM v_exam_id THEN
      RAISE EXCEPTION 'O simulado não pertence ao concurso selecionado.' USING ERRCODE = '23514';
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM public.mock_questions mq
      WHERE mq.mock_exam_id = p_mock_exam_id AND mq.question_id = v_question_id
    ) THEN
      SELECT COALESCE(max(mq.sort_order), 0) + 1 INTO v_next_order
      FROM public.mock_questions mq WHERE mq.mock_exam_id = p_mock_exam_id;

      INSERT INTO public.mock_questions (mock_exam_id, question_id, sort_order)
      VALUES (p_mock_exam_id, v_question_id, v_next_order);
    END IF;
  ELSIF v_is_published AND p_past_exam_id IS NOT NULL THEN
    SELECT pe.exam_id INTO v_context_exam_id
    FROM public.past_exams pe
    WHERE pe.id = p_past_exam_id
    FOR UPDATE;

    IF NOT FOUND OR v_context_exam_id IS DISTINCT FROM v_exam_id THEN
      RAISE EXCEPTION 'A prova anterior não pertence ao concurso selecionado.' USING ERRCODE = '23514';
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM public.past_exam_questions peq
      WHERE peq.past_exam_id = p_past_exam_id AND peq.question_id = v_question_id
    ) THEN
      SELECT COALESCE(max(peq.question_number), 0) + 1,
             COALESCE(max(peq.display_order), -1) + 1
      INTO v_next_number, v_next_order
      FROM public.past_exam_questions peq WHERE peq.past_exam_id = p_past_exam_id;

      INSERT INTO public.past_exam_questions (
        past_exam_id, question_id, question_number, display_order
      ) VALUES (p_past_exam_id, v_question_id, v_next_number, v_next_order);
    END IF;
  END IF;

  RETURN v_question_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_save_question(uuid, jsonb, jsonb, text, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_save_question(uuid, jsonb, jsonb, text, uuid, uuid) TO authenticated;
