-- =====================================================================
-- Luceat — the patient can see what is free
--
-- 017 lets a patient ask for an appointment. It does not let them find
-- one, and the reason is the same rule that makes the rest of 017 safe:
-- a patient cannot read other patients' appointments, so they cannot
-- work out which hours are taken. A booking screen that cannot tell a
-- free hour from a busy one is a screen that offers every hour and
-- refuses most of them on submit.
--
-- The answer is a function that knows and will only say "free" or
-- "taken". It runs as definer, so it sees the whole diary; it returns
-- times and nothing else, so the patient learns that eleven o'clock is
-- gone without learning whose it is.
--
-- It is NOT the authority on any of this. The opening-hours trigger from
-- 001/007 and the exclusion constraints from 001 remain the only things
-- that decide whether a booking stands. This generates candidates, and a
-- candidate that turns out to be wrong is refused on insert like any
-- other. Saying that plainly matters, because the obvious next edit is
-- to "fix" a disagreement by trusting this function, and the whole point
-- of the constraints is that they are what gets trusted.
-- =====================================================================

-- ------------------------------------------------------------------ --
-- The grid
--
-- The clinic's settings screen has offered a slot length since the first
-- week -- 10, 15, 20, 30 or 60 minutes -- and, like the currency before
-- 015 and the telephone number before 016, it had nowhere in the
-- database to live. It sat in browser memory and was forgotten on
-- reload. The booking grid below is the first thing that actually needs
-- to know it, so it gets a column.
-- ------------------------------------------------------------------ --

ALTER TABLE branches
  ADD COLUMN slot_minutes smallint NOT NULL DEFAULT 15;

ALTER TABLE branches ADD CONSTRAINT slot_is_a_sensible_length
  CHECK (slot_minutes BETWEEN 5 AND 120);

COMMENT ON COLUMN branches.slot_minutes IS
  'How far apart the start times on the booking grid are. Not how long '
  'an appointment is -- that comes from the service.';

-- ------------------------------------------------------------------ --
-- Free times
--
-- `p_dentist_id` may be null, meaning "whoever is free". The answer then
-- carries the clinician with each time, because the patient app has to
-- pass one back to `request_appointment`, and picking one at submit time
-- would be picking a second time from a diary that may have moved.
-- ------------------------------------------------------------------ --

CREATE FUNCTION free_slots(
    p_service_id uuid,
    p_day        date,
    p_dentist_id uuid DEFAULT NULL)
  RETURNS TABLE (starts_at timestamptz, dentist_id uuid)
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path = public
AS $$
DECLARE
  svc      services%ROWTYPE;
  v_branch uuid;
  zone     text;
  step     integer;
  exc      schedule_exceptions%ROWTYPE;
BEGIN
  -- Staff use the clinic's own diary; this is for the patient app, and
  -- an unauthenticated caller gets nothing at all.
  IF NOT (is_patient() OR is_staff()) THEN
    RETURN;
  END IF;

  SELECT * INTO svc FROM services
   WHERE id = p_service_id AND archived_at IS NULL;
  IF NOT FOUND THEN RETURN; END IF;

  IF p_dentist_id IS NOT NULL THEN
    SELECT s.branch_id INTO v_branch FROM staff s
     WHERE s.id = p_dentist_id AND s.role IN ('owner','dentist')
       AND s.status = 'active' AND s.archived_at IS NULL;
    IF v_branch IS NULL THEN RETURN; END IF;
  ELSE
    SELECT b.id INTO v_branch FROM branches b ORDER BY b.name LIMIT 1;
  END IF;

  SELECT b.timezone, b.slot_minutes INTO zone, step
    FROM branches b WHERE b.id = v_branch;
  IF zone IS NULL THEN RETURN; END IF;

  SELECT * INTO exc FROM schedule_exceptions
   WHERE branch_id = v_branch AND on_date = p_day;

  -- A day the clinic declared shut has no free times, and saying so here
  -- rather than letting the trigger refuse each attempt is the one thing
  -- this function exists to do.
  IF FOUND AND exc.opens_at IS NULL THEN RETURN; END IF;

  RETURN QUERY
  WITH windows AS (
    SELECT exc.opens_at AS opens_at, exc.closes_at AS closes_at
     WHERE exc.id IS NOT NULL
    UNION ALL
    SELECT os.opens_at, os.closes_at
      FROM opening_sessions os
     WHERE exc.id IS NULL
       AND os.branch_id = v_branch
       AND os.weekday = date_part('dow', p_day)::smallint
  ),
  clinicians AS (
    SELECT s.id FROM staff s
     WHERE s.branch_id = v_branch
       AND s.role IN ('owner','dentist')
       AND s.status = 'active'
       AND s.archived_at IS NULL
       AND (p_dentist_id IS NULL OR s.id = p_dentist_id)
       -- A clinician who has said what they do must have said they do
       -- this. One who has said nothing is not excluded: an empty
       -- staff_services means the clinic has not answered the question,
       -- and reading silence as "no" would empty the whole grid.
       AND (NOT EXISTS (SELECT 1 FROM staff_services ss WHERE ss.staff_id = s.id)
            OR EXISTS (SELECT 1 FROM staff_services ss
                        WHERE ss.staff_id = s.id AND ss.service_id = p_service_id))
  ),
  candidates AS (
    -- The series runs over wall-clock timestamps at the branch and is
    -- converted once, at the end. Stepping in UTC instead would drift by
    -- an hour across the day summer time starts -- on exactly the kind
    -- of day a clinic is least able to absorb a shifted diary.
    SELECT
      (g.t AT TIME ZONE zone) AS s_at,
      ((g.t + make_interval(mins => svc.duration_min)) AT TIME ZONE zone) AS e_at,
      c.id AS who
      FROM windows w
      CROSS JOIN LATERAL generate_series(
           (p_day + w.opens_at)::timestamp,
           (p_day + w.closes_at)::timestamp - make_interval(mins => svc.duration_min),
           make_interval(mins => step)) AS g(t)
      CROSS JOIN clinicians c
  )
  SELECT cd.s_at, cd.who
    FROM candidates cd
   WHERE cd.s_at > now()
     -- The clinician is not already somewhere else.
     AND NOT EXISTS (
       SELECT 1 FROM appointments a
        WHERE a.dentist_id = cd.who
          AND a.holds_resources
          AND a.during && tstzrange(cd.s_at, cd.e_at, '[)'))
     -- And some chair is free to put them in.
     AND EXISTS (
       SELECT 1 FROM chairs ch
        WHERE ch.branch_id = v_branch
          AND ch.archived_at IS NULL
          AND NOT EXISTS (
            SELECT 1 FROM appointments a2
             WHERE a2.chair_id = ch.id
               AND a2.holds_resources
               AND a2.during && tstzrange(cd.s_at, cd.e_at, '[)')))
   ORDER BY cd.s_at, cd.who;
END
$$;

REVOKE ALL ON FUNCTION free_slots(uuid, date, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION free_slots(uuid, date, uuid) TO authenticated;

-- ------------------------------------------------------------------ --
-- Self-check, from the catalogue. See the note at the end of 015.
-- ------------------------------------------------------------------ --

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'branches'
       AND column_name = 'slot_minutes') THEN
    RAISE EXCEPTION '018: branches has no slot_minutes';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.proname = 'free_slots') THEN
    RAISE EXCEPTION '018: free_slots was not created';
  END IF;

  -- Definer, or it reads only the caller's own appointments and reports
  -- a clinic with one patient in it as completely empty.
  IF NOT EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.proname = 'free_slots'
       AND p.prosecdef) THEN
    RAISE EXCEPTION '018: free_slots must be SECURITY DEFINER';
  END IF;
END
$$;
