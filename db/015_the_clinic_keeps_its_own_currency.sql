-- ---------------------------------------------------------------------
-- 015 — The clinic keeps its own currency, and its own branch list
--
-- The settings screen offers a currency, and says underneath it that
-- every price, invoice and report changes with it. That was true of the
-- interface and false of the clinic: `branches` had no currency column,
-- so the choice lived in browser memory and died on reload. The app
-- worked around it by hard-coding EGP when it read a clinic, following
-- the default on `invoices`. That default is the right guess for an
-- Egyptian practice and the wrong place to keep the answer -- a clinic
-- that bills in another currency had no way to say so, and a clinic
-- that changed its mind was told it had when it had not.
--
-- It sits on `branches` rather than on a clinic-wide row because the
-- schema has no clinic table: a branch is the largest thing there is,
-- and a practice that opens a second branch abroad would bill in that
-- country's money. `invoices.currency` stays as it is -- an invoice
-- records what it was actually billed in, which must not move when the
-- clinic changes its setting later.
-- ---------------------------------------------------------------------

ALTER TABLE branches
  ADD COLUMN currency char(3) NOT NULL DEFAULT 'EGP';

-- Three letters, upper case: the ISO code the formatter is given. A
-- lower-case or padded value formats as a literal instead of a symbol,
-- which is how "egp 1,200" reaches a patient's receipt.
ALTER TABLE branches
  ADD CONSTRAINT branch_currency_is_an_iso_code
  CHECK (currency ~ '^[A-Z]{3}$');

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'branches' AND column_name = 'currency'
  ) THEN
    RAISE EXCEPTION '015: branches.currency was not added';
  END IF;

  -- The owner can already UPDATE branches (013). Without that this
  -- column would be as unreachable as no column at all, so it is
  -- asserted here rather than assumed.
  IF NOT has_table_privilege('authenticated', 'public.branches', 'UPDATE') THEN
    RAISE EXCEPTION '015: nobody can set the currency; 013 is missing';
  END IF;

  -- The constraint is asserted from the catalogue, not by trying to
  -- violate it. A migration runs before this database has rows, and an
  -- UPDATE that matches no row checks nothing and raises nothing -- so
  -- the obvious version of this check passed whether the constraint
  -- existed or not. What it actually refuses is proved in
  -- db/test/policies.test.mjs, against a clinic that has a branch.
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'branch_currency_is_an_iso_code'
      AND conrelid = 'branches'::regclass
  ) THEN
    RAISE EXCEPTION '015: the ISO-code constraint was not added';
  END IF;
END $$;
