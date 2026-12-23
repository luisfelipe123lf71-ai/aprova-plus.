ALTER TABLE public.study_sessions
  ADD COLUMN IF NOT EXISTS last_activity_at timestamptz;

UPDATE public.study_sessions
SET last_activity_at = started_at
WHERE status = 'in_progress'
  AND started_at IS NOT NULL
  AND last_activity_at IS NULL;

COMMENT ON COLUMN public.study_sessions.last_activity_at IS
  'Último heartbeat confirmado enquanto a sessão de estudo está ativa.';
