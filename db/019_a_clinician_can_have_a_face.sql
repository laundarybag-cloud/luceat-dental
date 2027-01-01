-- ===========================================================================
-- 019 — A clinician can have a face
-- ===========================================================================
--
-- The patient app shows a clinician's initials on a coloured disc, which
-- is a decent thing to show and is not a photograph. A patient choosing
-- who to be treated by is making a small act of trust, and a face is
-- most of how that decision is actually made.
--
-- So: one column, and one line added to the view the patient app reads.
--
-- WHAT THIS DELIBERATELY IS NOT
--
-- It is not an upload system. `photo_url` is a text column holding a
-- path the web app can serve — today that is a file committed to the
-- repository under /brand, tomorrow it may be a Supabase Storage URL.
-- Building the storage bucket, its policies and an upload screen before
-- anybody has asked to upload a second photograph would be three
-- features guessing at a workflow nobody has described.
--
-- It is not nullable-by-accident. A clinic with no photographs is the
-- normal case and stays the normal case: every screen draws initials
-- when this is NULL and nothing anywhere treats that as missing data.
--
-- THE VIEW HAS TO BE REPLACED, NOT ALTERED
--
-- `clinicians_public` (017) exists to withhold columns: `staff` carries
-- home telephone numbers, personal e-mail addresses and syndicate
-- registration numbers, and a row policy can hide a row but not a
-- column. Adding a column to the view means rewriting it, and rewriting
-- it means restating exactly which columns a patient may see. That is a
-- feature of doing it this way: the list is in front of whoever changes
-- it, rather than being a diff they never read.
-- ===========================================================================

BEGIN;

ALTER TABLE staff
  ADD COLUMN IF NOT EXISTS photo_url text;

COMMENT ON COLUMN staff.photo_url IS
  'Path or URL to a portrait the patient app may show. NULL is normal '
  'and means the app draws initials. Never a stock photograph: this is '
  'shown to a patient as the person who will treat them.';

-- A path the app can serve, or an https URL. Anything else — a
-- javascript: URL above all — is refused here rather than being
-- sanitised in whichever component happens to render it next.
ALTER TABLE staff
  DROP CONSTRAINT IF EXISTS staff_photo_url_is_safe;
ALTER TABLE staff
  ADD CONSTRAINT staff_photo_url_is_safe
  CHECK (photo_url IS NULL OR photo_url ~ '^(/[A-Za-z0-9._~/-]+|https://[^\s]+)$');

DROP VIEW IF EXISTS clinicians_public;
CREATE VIEW clinicians_public WITH (security_invoker = true) AS
  SELECT s.id, s.full_name, s.specialty, s.photo_url, s.branch_id
    FROM staff s
   WHERE s.role IN ('owner', 'dentist')
     AND s.archived_at IS NULL;

COMMENT ON VIEW clinicians_public IS
  'The half of `staff` a patient may see: who they are, what they do, '
  'and now what they look like. Phone, e-mail, registration number and '
  'joining date are not here, and adding one means deciding to show it.';

GRANT SELECT ON clinicians_public TO authenticated;

-- The one photograph the clinic actually has. Matched on the owner role
-- rather than on a name, because a name is a string somebody may edit
-- and this should keep pointing at the right row when they do.
UPDATE staff
   SET photo_url = '/brand/dr-mariam.webp'
 WHERE role = 'owner'
   AND archived_at IS NULL
   AND photo_url IS NULL;

-- ---------------------------------------------------------------------
-- Self-check.
--
-- Read from the catalogue, never by trying to violate something: an
-- UPDATE that matches no row raises nothing, and this schema has been
-- fooled by that three times.
-- ---------------------------------------------------------------------
DO $$
DECLARE
  n int;
BEGIN
  SELECT count(*) INTO n
    FROM information_schema.columns
   WHERE table_name = 'staff' AND column_name = 'photo_url';
  IF n <> 1 THEN
    RAISE EXCEPTION '019: staff.photo_url was not added';
  END IF;

  SELECT count(*) INTO n
    FROM pg_constraint
   WHERE conname = 'staff_photo_url_is_safe';
  IF n <> 1 THEN
    RAISE EXCEPTION '019: the photo_url format check is missing';
  END IF;

  SELECT count(*) INTO n
    FROM information_schema.columns
   WHERE table_name = 'clinicians_public' AND column_name = 'photo_url';
  IF n <> 1 THEN
    RAISE EXCEPTION '019: clinicians_public does not expose photo_url';
  END IF;

  -- The view must hold exactly these columns and no others.
  --
  -- The first draft of this check listed four column names it expected
  -- to be absent -- and got one of them wrong ('registration_no'; the
  -- column is 'registration'), so a third of the assertion was asking
  -- whether a column that never existed had stopped existing. Comparing
  -- the whole set cannot be wrong in that direction: a column added to
  -- `staff` and carelessly pulled into this view fails here even though
  -- nobody thought to forbid it by name.
  SELECT count(*) INTO n
    FROM (
      SELECT column_name FROM information_schema.columns
       WHERE table_name = 'clinicians_public'
      EXCEPT
      SELECT unnest(ARRAY['id', 'full_name', 'specialty', 'photo_url', 'branch_id'])
    ) AS unexpected;
  IF n <> 0 THEN
    RAISE EXCEPTION '019: clinicians_public exposes a column it should not';
  END IF;

  RAISE NOTICE '019 applied: a clinician can have a face.';
END $$;

COMMIT;
