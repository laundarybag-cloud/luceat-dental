-- =====================================================================
-- 010 — The patient's own dentist
--
-- The intake form has always asked which clinician the patient is under,
-- and the fixture has always carried it. The table never had anywhere to
-- put it, which nobody noticed while both ends were the same file.
--
-- Connecting the form to the database is what found it: the field would
-- have been filled in by a receptionist, validated, accepted, and then
-- dropped on the way to the server. A form that discards what it asked
-- for is worse than one that never asked.
--
-- Nullable, because a patient can arrive before anyone is assigned, and
-- ON DELETE SET NULL rather than RESTRICT: a clinician leaving the
-- practice is not a reason to refuse to delete their record, and it is
-- certainly not a reason to lose the patient.
-- =====================================================================

ALTER TABLE patients
  ADD COLUMN primary_dentist_id uuid REFERENCES staff(id) ON DELETE SET NULL;

COMMENT ON COLUMN patients.primary_dentist_id IS
  'The clinician this patient is normally under. Not who treated them on '
  'any given visit: that is on the appointment.';

CREATE INDEX ON patients (primary_dentist_id);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_name = 'patients' AND column_name = 'primary_dentist_id'
  ) THEN
    RAISE EXCEPTION 'the column did not arrive';
  END IF;
END $$;
