-- Event-trigger functions are invoked by PostgreSQL's DDL event system.
-- They are not intended to be callable through the PostgREST RPC surface.
REVOKE ALL ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;
