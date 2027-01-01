-- ------------------------------------------------------------------ --
-- 013 — The settings screen can save what it accepts
--
-- 012 let the owner edit staff, services and chairs. It missed two
-- things the settings screen also offers, and the gap is the kind that
-- is worse than a plain refusal: the screen takes the edit, shows it
-- applied, and loses it on the next reload, because the read comes back
-- from a database that never heard about it.
--
--   * `branches` was granted no UPDATE at all, so renaming the clinic
--     did nothing.
--   * `opening_sessions` was granted INSERT and UPDATE but not DELETE,
--     and a day's hours cannot be rewritten without removing a session:
--     a clinic that drops its evening shift goes from two rows to one.
--
-- DELETE is granted here for the same reason it was granted on
-- staff_services in 012, and for no wider one. An opening session is
-- not a record of anything that happened -- it is a statement about
-- when the clinic is open now. When the evening shift ends, the true
-- state is that the row is gone, and there is no history inside the row
-- to lose. An appointment already booked into those hours keeps its own
-- times, because it stores instants and not a reference to a session.
--
-- Chairs are deliberately NOT given DELETE. A chair is referenced by
-- every appointment ever held in it, so removing one would either fail
-- on the foreign key or orphan the history. `chairs.archived_at` is how
-- a chair leaves service, and the UPDATE granted in 012 already covers
-- setting it.
-- ------------------------------------------------------------------ --

GRANT UPDATE ON branches TO authenticated;
GRANT DELETE ON opening_sessions TO authenticated;

CREATE POLICY branches_update ON branches FOR UPDATE TO authenticated
  USING (can_write_setup()) WITH CHECK (can_write_setup());

CREATE POLICY sessions_delete ON opening_sessions FOR DELETE TO authenticated
  USING (can_write_setup());

-- ------------------------------------------------------------------ --
-- Checks
-- ------------------------------------------------------------------ --

DO $$
BEGIN
  IF NOT has_table_privilege('authenticated', 'public.branches', 'UPDATE') THEN
    RAISE EXCEPTION 'the clinic still cannot be renamed';
  END IF;
  IF NOT has_table_privilege('authenticated', 'public.opening_sessions', 'DELETE') THEN
    RAISE EXCEPTION 'a day''s hours still cannot be rewritten';
  END IF;

  -- The narrowness of that DELETE is the whole argument above, so it is
  -- asserted rather than assumed. A chair carries history; a patient,
  -- an appointment and a payment carry more.
  IF has_table_privilege('authenticated', 'public.chairs', 'DELETE')
     OR has_table_privilege('authenticated', 'public.patients', 'DELETE')
     OR has_table_privilege('authenticated', 'public.appointments', 'DELETE')
     OR has_table_privilege('authenticated', 'public.payments', 'DELETE')
     OR has_table_privilege('authenticated', 'public.invoices', 'DELETE') THEN
    RAISE EXCEPTION 'DELETE reached a table that holds history';
  END IF;
END $$;
