-- ---------------------------------------------------------------------
-- 016 — The clinic keeps its own contact details
--
-- `branches` has carried `phone` and `address` since 001 and nothing
-- ever read them, so the settings screen showed the fixture's: a San
-- Francisco street and a +1 415 telephone number, on an Egyptian
-- practice. That is not a cosmetic default. The screen says underneath
-- the field that this is the number a patient is told to ring when
-- their appointment is cancelled, so the clinic was one cancellation
-- away from sending its patients to a stranger's line in California.
--
-- `email` is added because the screen asks for one and no column
-- existed, which is the same fault the currency had in 015: a field the
-- clinic fills in and the database cannot keep.
-- ---------------------------------------------------------------------

ALTER TABLE branches
  ADD COLUMN email text;

-- Blank is not absent. A column that is NULL says the clinic has not
-- given an address; a column holding '' says it gave an empty one, and
-- the screens then print a label with nothing under it.
ALTER TABLE branches
  ADD CONSTRAINT branch_contact_details_are_not_blank
  CHECK (
    btrim(coalesce(phone, 'x')) <> ''
    AND btrim(coalesce(email, 'x')) <> ''
    AND btrim(coalesce(address, 'x')) <> ''
  );

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'branches' AND column_name = 'email'
  ) THEN
    RAISE EXCEPTION '016: branches.email was not added';
  END IF;

  -- Asserted from the catalogue, not by trying to violate it: a
  -- migration runs before this database has rows, and an UPDATE that
  -- matches nothing raises nothing. See the note in 015.
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'branch_contact_details_are_not_blank'
      AND conrelid = 'branches'::regclass
  ) THEN
    RAISE EXCEPTION '016: the not-blank constraint was not added';
  END IF;
END $$;
