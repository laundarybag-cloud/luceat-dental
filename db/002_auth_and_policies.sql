-- =====================================================================
-- Luceat — who can see what
--
-- 001 enabled row level security on every table holding patient data and
-- stopped there, which denied everything. This file says yes, carefully.
--
-- The model: nobody signs themselves up. A clinic system with an open
-- registration page is one where anyone who finds the URL can read
-- medical records. Accounts are created by the owner, and a login is
-- worth nothing until it is attached to a staff row.
-- =====================================================================

-- ------------------------------------------------------------------ --
-- Who is asking
-- ------------------------------------------------------------------ --

-- The staff row behind the current login, or nothing. `security definer`
-- so the lookup itself is not subject to the policies it is used by,
-- which would be circular.
CREATE FUNCTION current_staff()
  RETURNS staff
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path = public
AS $$
  SELECT s.* FROM staff s
   WHERE s.auth_user_id = auth.uid()
     AND s.status = 'active'
     AND s.archived_at IS NULL
   LIMIT 1
$$;

-- A login with no staff row attached, or one that has been archived, is
-- not a member of the clinic. This is what makes "the owner creates the
-- accounts" true rather than merely intended: an account created any
-- other way can authenticate and still see nothing.
CREATE FUNCTION is_staff()
  RETURNS boolean
  LANGUAGE sql STABLE
AS $$ SELECT (SELECT id FROM current_staff()) IS NOT NULL $$;

CREATE FUNCTION has_role(VARIADIC wanted staff_role[])
  RETURNS boolean
  LANGUAGE sql STABLE
AS $$ SELECT (SELECT role FROM current_staff()) = ANY(wanted) $$;

-- Written out rather than implied, so that adding a role later is a
-- decision about each table rather than an accident.
CREATE FUNCTION can_write_patients()  RETURNS boolean LANGUAGE sql STABLE
  AS $$ SELECT has_role('owner','reception','dentist') $$;
CREATE FUNCTION can_write_schedule()  RETURNS boolean LANGUAGE sql STABLE
  AS $$ SELECT has_role('owner','reception','dentist') $$;
CREATE FUNCTION can_write_clinical()  RETURNS boolean LANGUAGE sql STABLE
  AS $$ SELECT has_role('owner','dentist') $$;
CREATE FUNCTION can_write_money()     RETURNS boolean LANGUAGE sql STABLE
  AS $$ SELECT has_role('owner','reception','accountant') $$;

-- ------------------------------------------------------------------ --
-- Grants
--
-- RLS filters rows; it does not grant access to a table. Both are needed,
-- and `anon` — the key shipped in the browser before anyone logs in —
-- is named nowhere below.
--
-- Being named nowhere is not the same as having nothing, which is what
-- this comment used to claim. On a real Supabase project anon already
-- held a blanket grant on every table before this file ran. 003 takes
-- it away, and must run after this one.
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

-- Deliberately absent: DELETE, to anybody. Records are archived or
-- superseded. A clinic that can delete a patient by accident will.

-- ------------------------------------------------------------------ --
-- Policies
--
-- Read and write are separated everywhere. The common mistake is a
-- single FOR ALL policy, which quietly lets anyone who can see a row
-- change it.
-- ------------------------------------------------------------------ --

-- Reference data: everyone signed in needs it to render a screen.
CREATE POLICY staff_readable        ON staff             FOR SELECT TO authenticated USING (is_staff());
CREATE POLICY branches_readable     ON branches          FOR SELECT TO authenticated USING (is_staff());
CREATE POLICY chairs_readable       ON chairs            FOR SELECT TO authenticated USING (is_staff());
CREATE POLICY services_readable     ON services          FOR SELECT TO authenticated USING (is_staff());
CREATE POLICY staff_services_read   ON staff_services    FOR SELECT TO authenticated USING (is_staff());
CREATE POLICY sessions_readable     ON opening_sessions  FOR SELECT TO authenticated USING (is_staff());
CREATE POLICY exceptions_readable   ON schedule_exceptions FOR SELECT TO authenticated USING (is_staff());

-- Patients.
CREATE POLICY patients_readable ON patients FOR SELECT TO authenticated USING (is_staff());
CREATE POLICY patients_insert   ON patients FOR INSERT TO authenticated WITH CHECK (can_write_patients());
CREATE POLICY patients_update   ON patients FOR UPDATE TO authenticated
  USING (can_write_patients()) WITH CHECK (can_write_patients());

CREATE POLICY flags_readable ON patient_flags FOR SELECT TO authenticated USING (is_staff());
CREATE POLICY flags_insert   ON patient_flags FOR INSERT TO authenticated WITH CHECK (can_write_patients());
CREATE POLICY flags_update   ON patient_flags FOR UPDATE TO authenticated
  USING (can_write_patients()) WITH CHECK (can_write_patients());

CREATE POLICY history_readable ON patient_history FOR SELECT TO authenticated USING (is_staff());
CREATE POLICY history_insert   ON patient_history FOR INSERT TO authenticated WITH CHECK (can_write_patients());
CREATE POLICY history_update   ON patient_history FOR UPDATE TO authenticated
  USING (can_write_patients()) WITH CHECK (can_write_patients());

-- The diary. Everyone sees it — reception cannot run a clinic through a
-- schedule it is not allowed to look at.
CREATE POLICY appointments_readable ON appointments FOR SELECT TO authenticated USING (is_staff());
CREATE POLICY appointments_insert   ON appointments FOR INSERT TO authenticated WITH CHECK (can_write_schedule());
CREATE POLICY appointments_update   ON appointments FOR UPDATE TO authenticated
  USING (can_write_schedule()) WITH CHECK (can_write_schedule());

-- Clinical record. Readable by everyone who treats or prepares — an
-- assistant setting up a tray needs to know the tooth. Written only by
-- the people who are accountable for it.
CREATE POLICY tooth_readable ON tooth_events FOR SELECT TO authenticated USING (is_staff());
CREATE POLICY tooth_insert   ON tooth_events FOR INSERT TO authenticated WITH CHECK (can_write_clinical());
CREATE POLICY tooth_update   ON tooth_events FOR UPDATE TO authenticated
  USING (can_write_clinical()) WITH CHECK (can_write_clinical());

CREATE POLICY plans_readable ON treatment_plans FOR SELECT TO authenticated USING (is_staff());
CREATE POLICY plans_insert   ON treatment_plans FOR INSERT TO authenticated WITH CHECK (can_write_clinical());
CREATE POLICY plans_update   ON treatment_plans FOR UPDATE TO authenticated
  USING (can_write_clinical()) WITH CHECK (can_write_clinical());

CREATE POLICY steps_readable ON plan_steps FOR SELECT TO authenticated USING (is_staff());
CREATE POLICY steps_insert   ON plan_steps FOR INSERT TO authenticated WITH CHECK (can_write_clinical());
CREATE POLICY steps_update   ON plan_steps FOR UPDATE TO authenticated
  USING (can_write_clinical()) WITH CHECK (can_write_clinical());

CREATE POLICY documents_readable ON documents FOR SELECT TO authenticated USING (is_staff());
CREATE POLICY documents_insert   ON documents FOR INSERT TO authenticated WITH CHECK (is_staff());
CREATE POLICY documents_update   ON documents FOR UPDATE TO authenticated
  USING (can_write_clinical()) WITH CHECK (can_write_clinical());

CREATE POLICY prescriptions_readable ON prescriptions FOR SELECT TO authenticated USING (is_staff());
CREATE POLICY prescriptions_insert   ON prescriptions FOR INSERT TO authenticated WITH CHECK (can_write_clinical());
CREATE POLICY prescriptions_update   ON prescriptions FOR UPDATE TO authenticated
  USING (can_write_clinical()) WITH CHECK (can_write_clinical());

CREATE POLICY rx_lines_readable ON prescription_lines FOR SELECT TO authenticated USING (is_staff());
CREATE POLICY rx_lines_insert   ON prescription_lines FOR INSERT TO authenticated WITH CHECK (can_write_clinical());
CREATE POLICY rx_lines_update   ON prescription_lines FOR UPDATE TO authenticated
  USING (can_write_clinical()) WITH CHECK (can_write_clinical());

-- Clinical notes are the exception to "every member of staff can read
-- the record". A note is where a clinician writes what they actually
-- think, and a note the whole clinic reads is a note nobody writes
-- honestly. Reception has no clinical reason to see them.
CREATE POLICY notes_readable ON clinical_notes FOR SELECT TO authenticated
  USING (can_write_clinical());
CREATE POLICY notes_insert   ON clinical_notes FOR INSERT TO authenticated
  WITH CHECK (can_write_clinical() AND author_id = (SELECT id FROM current_staff()));
CREATE POLICY notes_update   ON clinical_notes FOR UPDATE TO authenticated
  USING (author_id = (SELECT id FROM current_staff()))
  WITH CHECK (author_id = (SELECT id FROM current_staff()));

-- Money.
CREATE POLICY invoices_readable ON invoices FOR SELECT TO authenticated USING (can_write_money());
CREATE POLICY invoices_insert   ON invoices FOR INSERT TO authenticated WITH CHECK (can_write_money());
CREATE POLICY invoices_update   ON invoices FOR UPDATE TO authenticated
  USING (can_write_money()) WITH CHECK (can_write_money());

CREATE POLICY items_readable ON invoice_items FOR SELECT TO authenticated USING (can_write_money());
CREATE POLICY items_insert   ON invoice_items FOR INSERT TO authenticated WITH CHECK (can_write_money());
CREATE POLICY items_update   ON invoice_items FOR UPDATE TO authenticated
  USING (can_write_money()) WITH CHECK (can_write_money());

CREATE POLICY payments_readable ON payments FOR SELECT TO authenticated USING (can_write_money());
CREATE POLICY payments_insert   ON payments FOR INSERT TO authenticated WITH CHECK (can_write_money());
-- A taken payment is not edited. A mistake is corrected by a refund,
-- which leaves both rows in place.
CREATE POLICY payments_no_update ON payments FOR UPDATE TO authenticated
  USING (false) WITH CHECK (false);

-- The audit log is readable by the owner and writable by nobody through
-- the API. Entries arrive from triggers, which run regardless of policy.
CREATE POLICY audit_readable ON audit_log FOR SELECT TO authenticated
  USING (has_role('owner'));
