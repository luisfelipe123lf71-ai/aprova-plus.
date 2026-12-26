DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT tablename
    FROM pg_tables
    WHERE schemaname = 'public'
      AND tablename <> 'profiles'
  LOOP
    EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.%I FROM anon', r.tablename);
    EXECUTE format('REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLE public.%I FROM authenticated', r.tablename);
  END LOOP;
END
$$;

GRANT SELECT ON TABLE
  public.alternatives,
  public.boards,
  public.exam_subjects,
  public.exams,
  public.institutions,
  public.materials,
  public.mock_exams,
  public.mock_questions,
  public.positions,
  public.questions,
  public.subjects,
  public.topics
TO anon;