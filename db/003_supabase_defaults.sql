-- =====================================================================
-- 003 — What Supabase does on its own, and undoing it
--
-- 001 and 002 were written and tested against a bare Postgres, where
-- they are correct. Run against a real Supabase project they are not,
-- for two reasons that no local test could have shown. Both were found
-- by running the check on the server and then probing what a browser
-- key can actually read.
--
--   1. Supabase ships a default privilege rule granting ALL on every
--      new table in `public` to anon, authenticated and service_role.
--      So the careful grant list in 002 was not the whole picture: it
--      added to a blanket grant that was already there. The comment in
--      002 saying anon "gets nothing at all" was simply false here.
--
--   2. A view runs with the privileges of whoever owns it, not whoever
--      queries it. The three views own nothing themselves but read
--      tables owned by postgres, so they bypass RLS entirely. Measured
--      before this file ran:
--
--          anon     -> patients             0 rows   (RLS held)
--          anon     -> patients_with_age    1 row    (RLS bypassed)
--
--      Every patient's name, phone and age, readable with the key that
--      ships inside the browser. The table was safe; the view was a
--      door next to it, standing open.
-- =====================================================================

-- ------------------------------------------------------------------ --
-- The views
--
-- security_invoker makes a view run as whoever queries it, so the
-- policies on the underlying tables apply. This is the real fix: it
-- holds even if someone grants anon access again by mistake.
-- ------------------------------------------------------------------ --

ALTER VIEW patients_with_age   SET (security_invoker = true);
ALTER VIEW tooth_current_state SET (security_invoker = true);
ALTER VIEW invoice_balances    SET (security_invoker = true);

-- ------------------------------------------------------------------ --
-- The blanket grants
--
-- Taken away from everything first, then given back only where 002
-- said to. Revoking before granting is the only order that leaves a
-- known state, since what was there came from a rule we did not write.
-- ------------------------------------------------------------------ --

REVOKE ALL ON ALL TABLES    IN SCHEMA public FROM anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM anon;
REVOKE ALL ON SCHEMA public FROM anon;

-- And for tables made from here on, so the next migration does not
-- quietly reopen the same hole.
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  REVOKE ALL ON TABLES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  REVOKE ALL ON SEQUENCES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  REVOKE ALL ON FUNCTIONS FROM anon;

-- ------------------------------------------------------------------ --
-- Giving back exactly what 002 asked for, and nothing else
-- ------------------------------------------------------------------ --

GRANT USAGE ON SCHEMA public TO authenticated;

GRANT SELECT, INSERT, UPDATE ON
  patients, patient_flags, patient_history, appointments, tooth_events,
  treatment_plans, plan_steps, invoices, invoice_items, payments,
  documents, clinical_notes, prescriptions, prescription_lines
  TO authenticated;

GRANT SELECT ON staff, branches, chairs, services, staff_services,
  opening_sessions, schedule_exceptions, audit_log TO authenticated;

GRANT SELECT ON patients_with_age, tooth_current_state, invoice_balances
  TO authenticated;

-- Still deliberately absent: DELETE, to anybody. Supabase had granted
-- it; now nobody has it again. A clinic that can delete a patient by
-- accident will.
