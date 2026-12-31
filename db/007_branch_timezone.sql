-- =====================================================================
-- 007 — A clinic that says it opens at ten, opening at ten
--
-- The opening-hours trigger read every appointment as UTC:
--
--     d date := (NEW.starts_at AT TIME ZONE 'UTC')::date;
--
-- Egypt is UTC+2 in winter and UTC+3 in summer. So a branch that set its
-- hours to 09:00–17:00 was in fact refusing bookings before 11:00 Cairo
-- and accepting them until 19:00 — two hours wrong, in both directions,
-- for every appointment the system has ever been asked to check.
--
-- The tests did not catch it because the tests were written in UTC too.
-- A rule and its test can agree with each other and both be wrong about
-- the world; the only thing that would have caught this is asking what
-- time the clinic thinks it is.
--
-- The zone goes on the branch, not in this file. A clinic with a branch
-- in Cairo and another in Dubai is not a clinic that needs a code
-- change, and hard-coding 'Africa/Cairo' here would only move the bug
-- somewhere harder to see. Egypt is the default because that is where
-- the clinic is.
--
-- Named zones, not offsets: 'Africa/Cairo' knows when summer time
-- starts. '+02' does not, and would be an hour wrong for half the year.
-- =====================================================================

ALTER TABLE branches
  ADD COLUMN timezone text NOT NULL DEFAULT 'Africa/Cairo';

COMMENT ON COLUMN branches.timezone IS
  'IANA zone name for this branch. Opening hours, exceptions and the '
  'date an appointment falls on are all read in it.';

-- A zone name cannot be checked with a CHECK constraint: the list lives
-- in a catalogue view and lookups into it are not immutable. A trigger
-- can, and a wrong name caught here is better than one that surfaces
-- months later as a failed booking.
CREATE FUNCTION branch_timezone_is_real()
  RETURNS trigger
  LANGUAGE plpgsql
  SET search_path = public
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_timezone_names WHERE name = NEW.timezone) THEN
    RAISE EXCEPTION '% is not a time zone name. Use an IANA name such as Africa/Cairo',
      NEW.timezone;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER branches_timezone_is_real
  BEFORE INSERT OR UPDATE OF timezone ON branches
  FOR EACH ROW EXECUTE FUNCTION branch_timezone_is_real();

-- ------------------------------------------------------------------ --
-- The trigger itself
--
-- CREATE OR REPLACE drops any SET clause that is not restated, so
-- `SET search_path = public` is repeated here on purpose: leaving it out
-- would quietly undo 004 for this one function.
-- ------------------------------------------------------------------ --

CREATE OR REPLACE FUNCTION appointment_is_within_opening_hours()
  RETURNS trigger
  LANGUAGE plpgsql
  SET search_path = public
AS $$
DECLARE
  zone text;
  local_from timestamp;
  local_to   timestamp;
  d      date;
  t_from time;
  t_to   time;
  exception_row schedule_exceptions%ROWTYPE;
  fits boolean;
BEGIN
  IF NEW.is_override OR NOT appointment_holds_resources(NEW.status) THEN
    RETURN NEW;
  END IF;

  SELECT b.timezone INTO zone FROM branches b WHERE b.id = NEW.branch_id;
  IF zone IS NULL THEN
    RAISE EXCEPTION 'no such branch: %', NEW.branch_id;
  END IF;

  -- Wall-clock time at the branch. The opening hours are written the way
  -- the receptionist would say them, so the appointment has to be read
  -- the same way before the two can be compared at all.
  local_from := NEW.starts_at AT TIME ZONE zone;
  local_to   := NEW.ends_at   AT TIME ZONE zone;
  d      := local_from::date;
  t_from := local_from::time;
  t_to   := local_to::time;

  -- Crossing midnight is not a dental appointment.
  IF local_to::date <> d OR t_to <= t_from THEN
    RAISE EXCEPTION 'appointment crosses midnight in %', zone;
  END IF;

  SELECT * INTO exception_row FROM schedule_exceptions
   WHERE branch_id = NEW.branch_id AND on_date = d;

  IF FOUND THEN
    IF exception_row.opens_at IS NULL THEN
      RAISE EXCEPTION 'the clinic is closed on % (%)',
        d, coalesce(exception_row.reason, 'no reason recorded');
    END IF;
    IF t_from < exception_row.opens_at OR t_to > exception_row.closes_at THEN
      RAISE EXCEPTION 'on % the clinic opens %–%',
        d, exception_row.opens_at, exception_row.closes_at;
    END IF;
    RETURN NEW;
  END IF;

  -- The whole appointment has to sit inside ONE session. Spanning the gap
  -- between the morning and the evening shift is not a long appointment,
  -- it is one that runs through hours the clinic is shut.
  SELECT EXISTS (
    SELECT 1 FROM opening_sessions s
     WHERE s.branch_id = NEW.branch_id
       AND s.weekday = date_part('dow', d)::smallint
       AND t_from >= s.opens_at
       AND t_to   <= s.closes_at
  ) INTO fits;

  IF NOT fits THEN
    RAISE EXCEPTION 'outside opening hours for % (% local time at the branch)',
      d, t_from;
  END IF;

  RETURN NEW;
END;
$$;
