-- =====================================================================
-- Luceat — a patient can hold their own file
--
-- 002 opens with a sentence that is about to stop being true:
--
--     "nobody signs themselves up. A clinic system with an open
--      registration page is one where anyone who finds the URL can read
--      medical records."
--
-- The clinic now wants a patient-facing app, so patients do sign
-- themselves up. The sentence was not wrong, and this file does not
-- repeal it -- it narrows it. What stays true is that **signing up gets
-- you nothing of the clinic's**. A new account can see exactly one
-- patient row: the empty one it just created for itself.
--
-- The dangerous version of this feature, and the reason the obvious
-- implementation is not here:
--
--     A new account says "my number is 0100 123 4567", the database
--     finds the patient row with that number and attaches the account
--     to it.
--
-- That hands a stranger a medical record for the price of a phone
-- number -- and phone numbers are the one thing about a person that
-- everybody already has. So matching on any detail a patient can type
-- is refused everywhere below. A self-registered account ALWAYS gets a
-- brand-new row, and joining it to a file the clinic already holds is a
-- staff action, taken by somebody who has looked at the person.
--
-- `verified_at` is what records that. NULL means "this person typed
-- their own name in and nobody at the clinic has met them". The register
-- stays trustworthy because the untrusted rows say so.
-- =====================================================================

-- ------------------------------------------------------------------ --
-- The link, and the claim it does not make
-- ------------------------------------------------------------------ --

ALTER TABLE patients ADD COLUMN auth_user_id uuid UNIQUE;
ALTER TABLE patients ADD COLUMN verified_at  timestamptz;
ALTER TABLE patients ADD COLUMN verified_by  uuid REFERENCES staff(id) ON DELETE SET NULL;

COMMENT ON COLUMN patients.auth_user_id IS
  'The login that holds this file, if any. Most patients have none: the '
  'clinic has had a file on them for years and they have never used the '
  'app. Null is the normal case, not a defect.';
COMMENT ON COLUMN patients.verified_at IS
  'When a member of staff confirmed this is who they say they are. Null '
  'on every self-registered row until then.';

-- Verification is an event with an author, or it is a box somebody
-- ticked. Both columns travel together or neither is set.
ALTER TABLE patients ADD CONSTRAINT verification_has_an_author
  CHECK ((verified_at IS NULL) = (verified_by IS NULL));

CREATE INDEX ON patients (verified_at) WHERE auth_user_id IS NOT NULL;

-- ------------------------------------------------------------------ --
-- Who is asking, second answer
--
-- `current_staff()` in 002 answers "which member of staff is this". It
-- returns nothing for a patient, which is correct and is why every
-- existing policy already refuses them: `is_staff()` is false, so a
-- patient who signed in today sees zero rows everywhere. That is the
-- behaviour this file replaces -- carefully, one table at a time.
-- ------------------------------------------------------------------ --

CREATE FUNCTION current_patient()
  RETURNS patients
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path = public
AS $$
  SELECT p.* FROM patients p
   WHERE p.auth_user_id = auth.uid()
     AND p.archived_at IS NULL
   LIMIT 1
$$;

CREATE FUNCTION is_patient() RETURNS boolean LANGUAGE sql STABLE
AS $$ SELECT (SELECT id FROM current_patient()) IS NOT NULL $$;

-- The id alone, which is what every policy below actually compares
-- against. Written once so that a policy cannot accidentally be built on
-- a different definition of "mine".
CREATE FUNCTION my_patient_id() RETURNS uuid LANGUAGE sql STABLE
AS $$ SELECT id FROM current_patient() $$;

REVOKE ALL ON FUNCTION current_patient() FROM public, anon;
GRANT EXECUTE ON FUNCTION current_patient() TO authenticated;

-- ------------------------------------------------------------------ --
-- Registering
--
-- The only row an unlinked login may write. Everything that would make
-- the row look like the clinic's own work is refused: no file number, no
-- status beyond 'new', no verification.
-- ------------------------------------------------------------------ --

CREATE POLICY patients_self_insert ON patients FOR INSERT TO authenticated
  WITH CHECK (
    auth_user_id = auth.uid()
    AND verified_at IS NULL
    AND reference   IS NULL
    AND status      = 'new'
    AND archived_at IS NULL
  );

CREATE POLICY patients_self_read ON patients FOR SELECT TO authenticated
  USING (auth_user_id = auth.uid());

CREATE POLICY patients_self_update ON patients FOR UPDATE TO authenticated
  USING (auth_user_id = auth.uid())
  WITH CHECK (auth_user_id = auth.uid());

-- A row policy says which rows; it cannot say which columns. Without the
-- trigger below, `patients_self_update` -- which has to exist, because a
-- patient must be able to correct their own telephone number -- would
-- also let them set their own `verified_at`, award themselves a file
-- number, or move their row to another login. The trigger puts every one
-- of those columns back to what it was, for anybody who is not staff.
CREATE FUNCTION patients_guard_protected_columns()
  RETURNS trigger
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path = public
AS $$
BEGIN
  IF is_staff() THEN
    RETURN NEW;
  END IF;

  NEW.auth_user_id := OLD.auth_user_id;
  NEW.verified_at  := OLD.verified_at;
  NEW.verified_by  := OLD.verified_by;
  NEW.reference    := OLD.reference;
  NEW.status       := OLD.status;
  NEW.archived_at  := OLD.archived_at;
  -- Clinical labels are the clinic's reading of the person, not the
  -- person's description of themselves.
  NEW.insurer      := OLD.insurer;
  NEW.notes        := OLD.notes;
  NEW.registered_on := OLD.registered_on;
  RETURN NEW;
END
$$;

CREATE TRIGGER patients_protect_clinic_columns
  BEFORE UPDATE ON patients
  FOR EACH ROW EXECUTE FUNCTION patients_guard_protected_columns();

-- ------------------------------------------------------------------ --
-- What a patient may look at
--
-- Their own rows, in the tables that describe their own treatment. Each
-- one is a separate decision, spelled out, for the same reason 002 spells
-- its roles out: a table added later should have to be thought about
-- rather than inherited.
-- ------------------------------------------------------------------ --

CREATE POLICY appointments_mine ON appointments FOR SELECT TO authenticated
  USING (patient_id = my_patient_id());

CREATE POLICY plans_mine ON treatment_plans FOR SELECT TO authenticated
  USING (patient_id = my_patient_id());

CREATE POLICY steps_mine ON plan_steps FOR SELECT TO authenticated
  USING (plan_id IN (SELECT id FROM treatment_plans WHERE patient_id = my_patient_id()));

CREATE POLICY tooth_mine ON tooth_events FOR SELECT TO authenticated
  USING (patient_id = my_patient_id());

CREATE POLICY prescriptions_mine ON prescriptions FOR SELECT TO authenticated
  USING (patient_id = my_patient_id());

CREATE POLICY rx_lines_mine ON prescription_lines FOR SELECT TO authenticated
  USING (prescription_id IN (SELECT id FROM prescriptions WHERE patient_id = my_patient_id()));

CREATE POLICY documents_mine ON documents FOR SELECT TO authenticated
  USING (patient_id = my_patient_id());

CREATE POLICY history_mine ON patient_history FOR SELECT TO authenticated
  USING (patient_id = my_patient_id());

CREATE POLICY flags_mine ON patient_flags FOR SELECT TO authenticated
  USING (patient_id = my_patient_id());

-- Money. A patient sees what they were billed and what they paid.
CREATE POLICY invoices_mine ON invoices FOR SELECT TO authenticated
  USING (patient_id = my_patient_id());

CREATE POLICY items_mine ON invoice_items FOR SELECT TO authenticated
  USING (invoice_id IN (SELECT id FROM invoices WHERE patient_id = my_patient_id()));

CREATE POLICY payments_mine ON payments FOR SELECT TO authenticated
  USING (invoice_id IN (SELECT id FROM invoices WHERE patient_id = my_patient_id()));

-- ------------------------------------------------------------------ --
-- What a patient may NOT look at, stated rather than left to silence
--
-- `clinical_notes` gets no patient policy, and this paragraph is the
-- reason, so that nobody later reads the gap as an oversight and fills
-- it in. 002 already keeps notes from reception, on the grounds that "a
-- note the whole clinic reads is a note nobody writes honestly". A note
-- the patient reads is worse: the clinician would be writing for the
-- person they are assessing. The patient's record of their own treatment
-- is the tooth chart, the plan, the prescription and the invoice -- all
-- of which they can see above.
--
-- `audit_log` gets none either: it records who did what, across every
-- patient in the clinic.
-- ------------------------------------------------------------------ --

-- ------------------------------------------------------------------ --
-- What a patient needs in order to book at all
--
-- Services, opening hours and the branch. Plus the clinicians -- but
-- `staff` carries their home telephone number, personal e-mail and
-- syndicate registration, and a row policy cannot hand over a name while
-- withholding a phone number. So the patient app reads a view that was
-- built with only the public half in it, and never the table.
-- ------------------------------------------------------------------ --

CREATE POLICY services_patient_readable ON services FOR SELECT TO authenticated
  USING (is_patient() AND archived_at IS NULL);

CREATE POLICY branches_patient_readable ON branches FOR SELECT TO authenticated
  USING (is_patient());

CREATE POLICY sessions_patient_readable ON opening_sessions FOR SELECT TO authenticated
  USING (is_patient());

CREATE POLICY exceptions_patient_readable ON schedule_exceptions FOR SELECT TO authenticated
  USING (is_patient());

CREATE POLICY staff_services_patient_readable ON staff_services FOR SELECT TO authenticated
  USING (is_patient());

CREATE VIEW clinicians_public
  WITH (security_invoker = true)
AS
  SELECT s.id, s.full_name, s.specialty, s.branch_id
    FROM staff s
   WHERE s.role IN ('owner', 'dentist')
     AND s.status = 'active'
     AND s.archived_at IS NULL;

COMMENT ON VIEW clinicians_public IS
  'The half of a staff row a patient may see: who they are and what they '
  'do. Phone, e-mail, registration number and joining date are not here, '
  'and that is the whole point of the view.';

-- security_invoker means the view obeys the caller's policies rather
-- than its owner's, so it still needs one on `staff` to return anything.
CREATE POLICY staff_patient_readable ON staff FOR SELECT TO authenticated
  USING (is_patient() AND role IN ('owner', 'dentist')
         AND status = 'active' AND archived_at IS NULL);

GRANT SELECT ON clinicians_public TO authenticated;

-- ------------------------------------------------------------------ --
-- Booking
--
-- Not an INSERT policy. An appointment needs a chair, and which chair is
-- free is the clinic's business, not something a patient's phone should
-- be choosing -- and an INSERT policy would have to let them name one.
-- So a booking goes through a function that picks the chair itself and
-- refuses everything a request from outside should be refused: a time in
-- the past, a time the clinic is shut, a clinician who does not do that
-- treatment.
--
-- The double-booking rule is NOT re-implemented here. 001 holds it as two
-- exclusion constraints, and a second copy in application code is a
-- second copy that can disagree. The insert is simply allowed to fail,
-- and the failure is translated into something a patient can read.
-- ------------------------------------------------------------------ --

CREATE FUNCTION request_appointment(
    p_service_id uuid,
    p_dentist_id uuid,
    p_starts_at  timestamptz)
  RETURNS appointments
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path = public
AS $$
DECLARE
  me        uuid := my_patient_id();
  svc       services%ROWTYPE;
  doc       staff%ROWTYPE;
  v_ends_at timestamptz;
  v_chair   uuid;
  booked    appointments%ROWTYPE;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'not-a-patient' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO svc FROM services
   WHERE id = p_service_id AND archived_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no-such-service' USING ERRCODE = 'check_violation';
  END IF;

  SELECT * INTO doc FROM staff
   WHERE id = p_dentist_id AND role IN ('owner','dentist')
     AND status = 'active' AND archived_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no-such-clinician' USING ERRCODE = 'check_violation';
  END IF;

  -- A clinician who does not offer the treatment is refused, but only
  -- once somebody has said who offers what. While staff_services is
  -- empty the clinic has not answered that question, and refusing every
  -- booking would be reading "unanswered" as "no".
  IF EXISTS (SELECT 1 FROM staff_services WHERE staff_id = p_dentist_id)
     AND NOT EXISTS (SELECT 1 FROM staff_services
                      WHERE staff_id = p_dentist_id AND service_id = p_service_id) THEN
    RAISE EXCEPTION 'clinician-does-not-offer-this' USING ERRCODE = 'check_violation';
  END IF;

  IF p_starts_at <= now() THEN
    RAISE EXCEPTION 'time-is-in-the-past' USING ERRCODE = 'check_violation';
  END IF;

  v_ends_at := p_starts_at + make_interval(mins => svc.duration_min);

  -- Opening hours are NOT checked here. 001 holds that rule as a trigger
  -- -- `appointment_is_within_opening_hours` -- which 007 taught to read
  -- the branch's own wall clock, and which also honours the one-off
  -- closures in `schedule_exceptions`. The version that stood in this
  -- spot for one commit re-implemented the easy half of it and queried
  -- `opening_sessions` without a branch, so a clinic with two branches
  -- would have accepted a booking against the other one's hours. The
  -- INSERT below is simply allowed to fail, and the failure is named.

  -- Any chair at that branch that nothing else is holding. Ordered by
  -- name so the choice is repeatable rather than whatever the planner
  -- happened to return.
  SELECT c.id INTO v_chair
    FROM chairs c
   WHERE c.branch_id = doc.branch_id
     AND c.archived_at IS NULL
     AND NOT EXISTS (
       SELECT 1 FROM appointments a
        WHERE a.chair_id = c.id
          AND appointment_holds_resources(a.status)
          AND a.during && tstzrange(p_starts_at, v_ends_at, '[)'))
   ORDER BY c.name
   LIMIT 1;

  IF v_chair IS NULL THEN
    RAISE EXCEPTION 'no-chair-free' USING ERRCODE = 'check_violation';
  END IF;

  -- 'pending', always. A patient's request is a request; the clinic
  -- confirms it. created_by stays null, which is how a booking made
  -- from the patient app is told apart from one reception took.
  BEGIN
    INSERT INTO appointments
        (patient_id, dentist_id, chair_id, service_id, branch_id,
         starts_at, ends_at, status)
    VALUES (me, p_dentist_id, v_chair, p_service_id, doc.branch_id,
            p_starts_at, v_ends_at, 'pending')
    RETURNING * INTO booked;
  EXCEPTION
    -- Somebody took the slot between the chair lookup and the insert.
    -- The exclusion constraints in 001 are what noticed; all this does
    -- is give the answer a name the patient app can translate.
    WHEN exclusion_violation THEN
      RAISE EXCEPTION 'slot-taken' USING ERRCODE = 'check_violation';
    WHEN raise_exception THEN
      -- The opening-hours trigger speaks English prose, by design: it
      -- is read by whoever is debugging a refused booking. Matching on
      -- it here is narrow and deliberate, and anything unrecognised is
      -- re-raised rather than swallowed behind a friendly guess.
      IF SQLERRM ILIKE '%opening hours%'
         OR SQLERRM ILIKE '%clinic is closed%'
         OR SQLERRM ILIKE '%the clinic opens%'
         OR SQLERRM ILIKE '%crosses midnight%' THEN
        RAISE EXCEPTION 'clinic-is-closed-then' USING ERRCODE = 'check_violation';
      END IF;
      RAISE;
  END;

  RETURN booked;
END
$$;

REVOKE ALL ON FUNCTION request_appointment(uuid, uuid, timestamptz) FROM public, anon;
GRANT EXECUTE ON FUNCTION request_appointment(uuid, uuid, timestamptz) TO authenticated;

-- ------------------------------------------------------------------ --
-- Cancelling
--
-- The one change a patient may make to an appointment, and only while it
-- is still ahead of them. Rescheduling is a cancel and a new request,
-- because a patient moving a confirmed booking into a slot the clinic
-- has already planned around is not a thing the clinic agreed to.
-- ------------------------------------------------------------------ --

CREATE FUNCTION cancel_my_appointment(p_appointment_id uuid)
  RETURNS appointments
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path = public
AS $$
DECLARE
  me      uuid := my_patient_id();
  updated appointments%ROWTYPE;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'not-a-patient' USING ERRCODE = 'insufficient_privilege';
  END IF;

  UPDATE appointments
     SET status = 'cancelled', updated_at = now()
   WHERE id = p_appointment_id
     AND patient_id = me
     AND status IN ('pending', 'confirmed')
     AND starts_at > now()
  RETURNING * INTO updated;

  -- An UPDATE that matches no row raises nothing, so the miss has to be
  -- turned into an error by hand. Without this the app would report a
  -- cancellation that never happened -- which is exactly the trap this
  -- schema has already fallen into three times.
  IF NOT FOUND THEN
    RAISE EXCEPTION 'cannot-cancel-this' USING ERRCODE = 'check_violation';
  END IF;

  RETURN updated;
END
$$;

REVOKE ALL ON FUNCTION cancel_my_appointment(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION cancel_my_appointment(uuid) TO authenticated;

-- ------------------------------------------------------------------ --
-- Joining an account to a file the clinic already holds
--
-- Staff only, and deliberately awkward: it takes the staff member's own
-- reading of who the person is. It moves the login from the row the
-- patient registered with onto the clinic's existing row, and archives
-- the registered one -- so the person keeps their history instead of
-- starting a second file beside it.
-- ------------------------------------------------------------------ --

CREATE FUNCTION link_account_to_file(p_registered_id uuid, p_clinic_file_id uuid)
  RETURNS patients
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path = public
AS $$
DECLARE
  who  staff%ROWTYPE;
  acct uuid;
  out_row patients%ROWTYPE;
BEGIN
  SELECT * INTO who FROM current_staff();
  IF who.id IS NULL OR who.role NOT IN ('owner', 'reception') THEN
    RAISE EXCEPTION 'not-allowed' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT auth_user_id INTO acct FROM patients
   WHERE id = p_registered_id AND auth_user_id IS NOT NULL;
  IF acct IS NULL THEN
    RAISE EXCEPTION 'no-account-on-that-row' USING ERRCODE = 'check_violation';
  END IF;

  IF EXISTS (SELECT 1 FROM patients
              WHERE id = p_clinic_file_id AND auth_user_id IS NOT NULL) THEN
    RAISE EXCEPTION 'file-already-claimed' USING ERRCODE = 'unique_violation';
  END IF;

  -- The registered row gives up the login first: auth_user_id is unique,
  -- so the two statements cannot be done the other way round.
  UPDATE patients
     SET auth_user_id = NULL,
         archived_at  = now(),
         notes = btrim(coalesce(notes, '') ||
                 E'\nMerged into the clinic file on ' || current_date)
   WHERE id = p_registered_id;

  UPDATE patients
     SET auth_user_id = acct,
         verified_at  = now(),
         verified_by  = who.id
   WHERE id = p_clinic_file_id
  RETURNING * INTO out_row;

  RETURN out_row;
END
$$;

REVOKE ALL ON FUNCTION link_account_to_file(uuid, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION link_account_to_file(uuid, uuid) TO authenticated;

-- ------------------------------------------------------------------ --
-- Self-check
--
-- Asserted from the catalogue, not by trying to violate anything. This
-- migration runs before the table has the rows a behavioural test would
-- need, and an UPDATE or INSERT that matches nothing raises nothing --
-- the trap that has already made three of this schema's self-checks pass
-- whether or not they were testing something. What these rules actually
-- refuse is proved in db/test/policies.test.mjs, against a seeded clinic.
-- ------------------------------------------------------------------ --

DO $$
DECLARE
  missing text;
BEGIN
  SELECT string_agg(c, ', ') INTO missing FROM unnest(ARRAY[
    'auth_user_id', 'verified_at', 'verified_by']) AS t(c)
   WHERE NOT EXISTS (
     SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'patients'
        AND column_name = c);
  IF missing IS NOT NULL THEN
    RAISE EXCEPTION '017: patients is missing %', missing;
  END IF;

  SELECT string_agg(f, ', ') INTO missing FROM unnest(ARRAY[
    'current_patient', 'is_patient', 'my_patient_id',
    'request_appointment', 'cancel_my_appointment',
    'link_account_to_file']) AS t(f)
   WHERE NOT EXISTS (
     SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public' AND p.proname = f);
  IF missing IS NOT NULL THEN
    RAISE EXCEPTION '017: these functions were not created: %', missing;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
     WHERE tgname = 'patients_protect_clinic_columns'
       AND tgrelid = 'patients'::regclass) THEN
    RAISE EXCEPTION '017: the column guard trigger is not on patients';
  END IF;

  -- The absence that matters most. If a later edit ever gives patients a
  -- way into clinical_notes, this stops the migration rather than the
  -- clinic finding out from a patient who read their dentist's notes.
  IF EXISTS (
    SELECT 1 FROM pg_policies
     WHERE schemaname = 'public' AND tablename = 'clinical_notes'
       AND qual ILIKE '%patient%') THEN
    RAISE EXCEPTION '017: clinical_notes must not be readable by patients';
  END IF;
END
$$;
