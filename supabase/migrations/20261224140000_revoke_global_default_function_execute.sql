-- PostgreSQL grants EXECUTE on newly created functions to PUBLIC globally.
-- A schema-scoped REVOKE cannot remove that global default.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

-- Keep explicit role defaults restricted in the exposed public schema.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE EXECUTE ON FUNCTIONS FROM anon, authenticated;
