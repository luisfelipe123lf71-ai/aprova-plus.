-- Restrict privileges inherited by objects created by the postgres role in public.
-- Existing objects are not changed; migrations must grant only the access each object needs.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON TABLES FROM anon, authenticated;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON SEQUENCES FROM anon, authenticated;

-- PostgreSQL grants EXECUTE on new functions to PUBLIC by default.
-- Remove both the implicit PUBLIC grant and the explicit role defaults.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated;
