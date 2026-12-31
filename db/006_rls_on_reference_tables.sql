-- =====================================================================
-- 006 — Saying out loud what the server was already doing
--
-- 001 turns row level security on for sixteen tables. The live database
-- has it on for all twenty-two. The difference is not something we did.
--
-- Supabase installs an event trigger, `rls_auto_enable()`, that runs
-- `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` after every CREATE TABLE
-- in `public`. So the six reference tables below were protected the
-- moment they existed, by the platform, silently.
--
-- Nothing was wrong; something was unstated, which is its own problem.
-- 002 already writes read policies for all six, and policies on a table
-- without RLS are inert — present in the file, doing nothing. Run these
-- migrations on a plain Postgres and those six tables come out open
-- where the live one is closed, and the files give no hint of it.
--
-- Found by reading a warning about an unfamiliar SECURITY DEFINER
-- function and asking what it was for, rather than dismissing it.
-- =====================================================================

ALTER TABLE branches           ENABLE ROW LEVEL SECURITY;
ALTER TABLE chairs             ENABLE ROW LEVEL SECURITY;
ALTER TABLE services           ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff_services     ENABLE ROW LEVEL SECURITY;
ALTER TABLE opening_sessions   ENABLE ROW LEVEL SECURITY;
ALTER TABLE schedule_exceptions ENABLE ROW LEVEL SECURITY;

-- All twenty-two, now because the files say so.
DO $$
DECLARE open_tables text;
BEGIN
  SELECT string_agg(c.relname, ', ' ORDER BY c.relname) INTO open_tables
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = 'public' AND c.relkind = 'r' AND NOT c.relrowsecurity;
  IF open_tables IS NOT NULL THEN
    RAISE EXCEPTION 'row level security is off for: %', open_tables;
  END IF;
END $$;
