CREATE OR REPLACE FUNCTION public.admin_set_question_answer_key(
  p_question_id uuid,
  p_correct_alternative_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  IF auth.uid() IS NULL
     OR (auth.jwt() -> 'app_metadata' ->> 'role') IS DISTINCT FROM 'admin'
  THEN
    RAISE EXCEPTION 'Acesso permitido somente para administradores.'
      USING ERRCODE = '42501';
  END IF;

  IF p_question_id IS NULL OR p_correct_alternative_id IS NULL THEN
    RAISE EXCEPTION 'Questão e alternativa correta são obrigatórias.'
      USING ERRCODE = '22004';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.alternatives AS a
    WHERE a.id = p_correct_alternative_id
      AND a.question_id = p_question_id
  ) THEN
    RAISE EXCEPTION 'A alternativa não pertence à questão informada.'
      USING ERRCODE = '23503';
  END IF;

  INSERT INTO private.question_answer_keys (
    question_id,
    correct_alternative_id,
    updated_at
  )
  VALUES (
    p_question_id,
    p_correct_alternative_id,
    now()
  )
  ON CONFLICT (question_id)
  DO UPDATE SET
    correct_alternative_id = EXCLUDED.correct_alternative_id,
    updated_at = now();
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_question_answer_key(uuid, uuid)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.admin_set_question_answer_key(uuid, uuid)
TO authenticated;