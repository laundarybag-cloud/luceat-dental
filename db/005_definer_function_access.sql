-- =====================================================================
-- 005 — Who may call the one function that runs as the owner
--
-- Supabase's linter, after 004: "Public Can Execute SECURITY DEFINER
-- Function — public.current_staff()".
--
-- `current_staff()` is the only SECURITY DEFINER function here. It runs
-- as the owner, which means it reads `staff` past row level security —
-- that is the whole point of it, since a member of staff has to be able
-- to look themselves up before any policy can ask who they are.
--
-- 003 revoked function rights from `anon` by name. That was not enough:
-- a function also carries an implicit EXECUTE grant to PUBLIC, which is
-- a different thing from `anon` and survives a revoke aimed at a role.
-- So the browser key could still call it.
--
-- Nothing came out when it did: auth.uid() is null for a caller who has
-- not signed in, so the lookup matches nobody. This is tidying a sharp
-- edge, not closing a leak — but a function that runs as the owner
-- should not be reachable by a key that ships inside the browser, and
-- "it happens to return nothing" is not a thing to rely on.
-- =====================================================================

REVOKE EXECUTE ON FUNCTION current_staff() FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION current_staff() TO authenticated;

-- Deliberately not done here: moving btree_gist out of `public`, which
-- the same linter also asks for.
--
-- It is a tidiness warning, not an exposure: the extension's functions
-- are reachable but hold no data of ours. Against that, btree_gist is
-- what the four exclusion constraints are built on — the rules that
-- stop two patients being booked into one chair. Moving the schema
-- underneath them to silence a warning that describes no actual access
-- is the wrong trade to make in passing. It wants its own migration,
-- its own test run, and a moment when nothing else is in flight.
