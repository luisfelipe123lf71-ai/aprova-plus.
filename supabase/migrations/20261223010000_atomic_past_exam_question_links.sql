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
  v_next_number integer;
  v_next_order integer;
  v_ids uuid[];
BEGIN
  IF auth.uid() IS NULL OR auth.jwt() -> 'app_metadata' ->> 'role' IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Acesso restrito à administração.' USING ERRCODE = '42501';
  END IF;

  v_ids := COALESCE(p_question_ids, ARRAY[]::uuid[]);
  IF p_past_exam_id IS NULL OR cardinality(v_ids) > 300 THEN
    RAISE EXCEPTION 'Dados inválidos para vincular questões.' USING ERRCODE = '22023';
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

  SELECT COALESCE(max(question_number), 0) + 1,
         COALESCE(max(display_order), -1) + 1
  INTO v_next_number, v_next_order
  FROM public.past_exam_questions
  WHERE past_exam_id = p_past_exam_id;

  DELETE FROM public.past_exam_questions peq
  WHERE peq.past_exam_id = p_past_exam_id
    AND NOT (peq.question_id = ANY(v_ids));

  INSERT INTO public.past_exam_questions (
    past_exam_id, question_id, question_number, display_order
  )
  SELECT p_past_exam_id, chosen.question_id,
         v_next_number + chosen.ordinality::integer - 1,
         v_next_order + chosen.ordinality::integer - 1
  FROM unnest(v_ids) WITH ORDINALITY AS chosen(question_id, ordinality)
  WHERE NOT EXISTS (
    SELECT 1 FROM public.past_exam_questions existing
    WHERE existing.past_exam_id = p_past_exam_id
      AND existing.question_id = chosen.question_id
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_save_past_exam_questions(uuid, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_save_past_exam_questions(uuid, uuid[]) TO authenticated;
