-- =====================================================================
-- 004 — Pinning where every function looks things up
--
-- Supabase's own security linter reported 0 errors and 20 warnings
-- against this schema, all of one kind: a function whose `search_path`
-- is not fixed.
--
-- A function without one resolves `patients` at call time against
-- whatever the caller's search_path happens to be. Anyone who can
-- create a table in a schema sitting earlier in that path can put their
-- own `patients` in front of ours, and the function reads theirs.
-- `current_staff()` was written with the path pinned because it runs as
-- the owner and the risk there is obvious; the rest were not, and they
-- decide who may write to the record, which is reason enough.
--
-- pg_temp is deliberately left out of the path, so a temporary object
-- cannot stand in for a real one either.
--
-- Two kinds of function are skipped, both for the same reason: we are
-- not their owner and ALTER would fail on them.
--
--   Extension functions. On Supabase these live in their own schema and
--   never came up; on a bare Postgres, where btree_gist and pgcrypto
--   land in public, an unfiltered loop would alter 249 functions we do
--   not own, and the next extension upgrade would undo it anyway.
--
--   The constructors Postgres generates for `CREATE TYPE timerange AS
--   RANGE`. Nobody wrote them and on Supabase they belong to
--   supabase_admin, so `ALTER FUNCTION` fails with "must be owner of
--   function timerange". They are internal C functions that look up no
--   object by name, so there is nothing in them to hijack: the warning
--   is the linter counting, not a hole.
--
-- Measured on the server: 17 functions in public that are not from an
-- extension, 12 ours and 5 of those constructors.
-- =====================================================================

DO $$
DECLARE f record; moved int := 0; skipped int := 0;
BEGIN
  FOR f IN
    SELECT p.oid::regprocedure AS sig,
           pg_has_role(current_user, p.proowner, 'USAGE') AS mine
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public'
       AND p.prokind = 'f'
       AND p.proconfig IS NULL        -- already pinned ones are left alone
       AND NOT EXISTS (
             SELECT 1 FROM pg_depend d
              WHERE d.objid = p.oid
                AND d.classid = 'pg_proc'::regclass
                AND d.deptype = 'e')
  LOOP
    IF f.mine THEN
      EXECUTE format('ALTER FUNCTION %s SET search_path = public', f.sig);
      moved := moved + 1;
    ELSE
      skipped := skipped + 1;
      RAISE NOTICE 'not ours, left alone: %', f.sig;
    END IF;
  END LOOP;
  RAISE NOTICE 'search_path pinned on % function(s), % left alone', moved, skipped;
END $$;

-- What should be true afterwards, as a statement that fails loudly
-- rather than a number to read off a screen.
DO $$
DECLARE loose int;
BEGIN
  SELECT count(*) INTO loose
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.prokind = 'f' AND p.proconfig IS NULL
     AND pg_has_role(current_user, p.proowner, 'USAGE')
     AND NOT EXISTS (
           SELECT 1 FROM pg_depend d
            WHERE d.objid = p.oid AND d.classid = 'pg_proc'::regclass
              AND d.deptype = 'e');
  IF loose > 0 THEN
    RAISE EXCEPTION '% of our own function(s) still have no search_path', loose;
  END IF;
END $$;
