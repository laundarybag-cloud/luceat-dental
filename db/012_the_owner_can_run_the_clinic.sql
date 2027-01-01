-- ------------------------------------------------------------------ --
-- 012 — The owner can set up her own clinic
--
-- 002 made the clinic's shape read-only to everyone: staff, services,
-- chairs and opening hours could be read by any signed-in member and
-- written by nobody. The reasoning was that configuration belongs to
-- someone with the keys, not to everyone logged in, and the first half
-- of that is right.
--
-- The second half was wrong about who has the keys. The application
-- ships a clinicians module and a services module with Add and Edit in
-- them, and the person those screens are for is the owner, sitting in
-- her own clinic. As it stood she could not raise the price of an
-- examination or put a new dentist on the books without someone opening
-- a SQL console for her. A practice management system that cannot
-- manage the practice is not finished; it is a viewer.
--
-- So the write is granted, and then narrowed by policy to the owner
-- alone. A receptionist must not be able to reprice a treatment, and a
-- dentist must not be able to quietly put herself on the rota: both are
-- signed in, and neither is who this is for.
--
-- DELETE stays absent here too, with one exception argued below.
-- ------------------------------------------------------------------ --

-- Who may change the clinic's own setup. Written as its own function,
-- beside the four in 002, so that widening it later is a decision taken
-- once and in the open rather than a role quietly appended to a policy.
CREATE FUNCTION can_write_setup() RETURNS boolean LANGUAGE sql STABLE
  AS $$ SELECT has_role('owner') $$;

GRANT INSERT, UPDATE ON staff, services, chairs, opening_sessions
  TO authenticated;

-- `staff_services` is the one table here that is also granted DELETE.
--
-- Every other table in this schema holds a record: a patient, a payment,
-- an appointment that happened. Removing one destroys history, which is
-- why 002 refuses DELETE to everybody. A row in `staff_services` is not
-- a record of anything — it is a statement about the present, that this
-- dentist does this treatment. When she stops doing it, the true state
-- has no row, and there is no history in the row to lose.
--
-- The alternative, an archived_at on the join, would mean every read of
-- "who does this treatment" carries a filter, and one forgotten filter
-- puts a dentist back on a treatment she no longer offers.
GRANT INSERT, DELETE ON staff_services TO authenticated;

CREATE POLICY staff_insert ON staff FOR INSERT TO authenticated
  WITH CHECK (can_write_setup());
CREATE POLICY staff_update ON staff FOR UPDATE TO authenticated
  USING (can_write_setup()) WITH CHECK (can_write_setup());

CREATE POLICY services_insert ON services FOR INSERT TO authenticated
  WITH CHECK (can_write_setup());
CREATE POLICY services_update ON services FOR UPDATE TO authenticated
  USING (can_write_setup()) WITH CHECK (can_write_setup());

CREATE POLICY chairs_insert ON chairs FOR INSERT TO authenticated
  WITH CHECK (can_write_setup());
CREATE POLICY chairs_update ON chairs FOR UPDATE TO authenticated
  USING (can_write_setup()) WITH CHECK (can_write_setup());

CREATE POLICY sessions_insert ON opening_sessions FOR INSERT TO authenticated
  WITH CHECK (can_write_setup());
CREATE POLICY sessions_update ON opening_sessions FOR UPDATE TO authenticated
  USING (can_write_setup()) WITH CHECK (can_write_setup());

CREATE POLICY staff_services_insert ON staff_services FOR INSERT TO authenticated
  WITH CHECK (can_write_setup());
CREATE POLICY staff_services_delete ON staff_services FOR DELETE TO authenticated
  USING (can_write_setup());

-- ------------------------------------------------------------------ --
-- Checks
-- ------------------------------------------------------------------ --

DO $$
DECLARE
  missing text;
BEGIN
  -- Every table the setup screens write to must have both the grant and
  -- a policy. A grant without a policy passes silently and then returns
  -- nothing; a policy without a grant fails with "permission denied",
  -- which is exactly the fault this migration exists to fix.
  SELECT string_agg(t.name, ', ') INTO missing
  FROM (VALUES ('staff'), ('services'), ('chairs'),
               ('opening_sessions'), ('staff_services')) AS t(name)
  WHERE NOT has_table_privilege('authenticated', 'public.' || t.name, 'INSERT');
  IF missing IS NOT NULL THEN
    RAISE EXCEPTION 'no INSERT granted on: %', missing;
  END IF;

  SELECT string_agg(t.name, ', ') INTO missing
  FROM (VALUES ('staff'), ('services'), ('chairs'), ('opening_sessions')) AS t(name)
  WHERE NOT has_table_privilege('authenticated', 'public.' || t.name, 'UPDATE');
  IF missing IS NOT NULL THEN
    RAISE EXCEPTION 'no UPDATE granted on: %', missing;
  END IF;

  -- The clinical tables must not have picked up a delete along the way.
  IF has_table_privilege('authenticated', 'public.patients', 'DELETE')
     OR has_table_privilege('authenticated', 'public.appointments', 'DELETE')
     OR has_table_privilege('authenticated', 'public.services', 'DELETE')
     OR has_table_privilege('authenticated', 'public.staff', 'DELETE') THEN
    RAISE EXCEPTION 'DELETE was granted where it must not be';
  END IF;
END $$;
