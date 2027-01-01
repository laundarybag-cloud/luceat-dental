-- ------------------------------------------------------------------ --
-- 014 — An invoice numbers itself, and knows when it is due
--
-- Two things the billing screens cannot honestly do without.
--
-- THE NUMBER
--
-- `invoices.number` is NOT NULL UNIQUE with no default, which left the
-- application to invent it. Any scheme a browser can run -- count the
-- invoices, add one; read the last number, add one -- is a race. Two
-- receptionists taking payment at the same moment read the same last
-- number, and one of the two inserts fails on the unique index after
-- the patient has already paid.
--
-- A sequence is the one counter that two sessions cannot both take. The
-- format carries the year for the clinic's own reading; the counter
-- does not reset, so a number is never reused across years either.
--
-- Gaps are expected and are the point. A rolled-back insert consumes a
-- value, and a voided invoice keeps its number -- 001 says so in its
-- own comment: a void is a status, not a hole in the sequence. An
-- auditor who requires a gapless run needs a different scheme, and the
-- clinic's accountant should be asked before the first real invoice is
-- issued, not after a year of them. This is noted in DATABASE.md.
--
-- THE DUE DATE
--
-- The invoice recorded when it was issued and nothing about when it is
-- owed, so "overdue" and every ageing bucket on the payments screen
-- were uncomputable -- the fixtures have a due date, the database did
-- not, and the screen would have had to invent one per invoice.
--
-- The default is the issue date: an Egyptian dental clinic is normally
-- paid at the visit. A clinic that gives terms sets the column; one
-- that does not never thinks about it, and its ageing starts the day
-- the work was billed, which is the truth.
-- ------------------------------------------------------------------ --

CREATE SEQUENCE invoice_number_seq;

ALTER TABLE invoices
  ALTER COLUMN number SET DEFAULT
    'INV-' || to_char(current_date, 'YYYY') || '-' ||
    lpad(nextval('invoice_number_seq')::text, 5, '0');

-- The sequence is read by the default above, which runs as the inserting
-- role. Without this the insert fails with "permission denied for
-- sequence", which looks nothing like what it is.
GRANT USAGE ON SEQUENCE invoice_number_seq TO authenticated;

ALTER TABLE invoices
  ADD COLUMN due_on date NOT NULL DEFAULT current_date;

-- An invoice cannot be due before it was issued: an ageing bucket built
-- on a negative age is not wrong so much as meaningless.
ALTER TABLE invoices
  ADD CONSTRAINT invoice_due_on_or_after_issue CHECK (due_on >= issued_on);

-- ------------------------------------------------------------------ --
-- A refund says why
--
-- `invoices.void_has_a_reason` already insists that an invoice cannot
-- be cancelled silently. A refund is the same act against money that
-- has actually moved, and it had no such column: the refund dialog asks
-- the clinic for a reason and there was nowhere to keep it, so it would
-- have been typed, shown once, and dropped.
--
-- `reference` was the only text column a payment had, and it is not
-- this: it holds the bank's or the terminal's own reference, which an
-- accountant matches against a statement. Putting a sentence there
-- would corrupt the one field that has to match somebody else's
-- records.
--
-- The column is nullable because an ordinary payment has nothing to
-- explain; the constraint applies it only to refunds. A payment cannot
-- be updated (002 refuses it), so the note is written once, with the
-- refund, and stands.
-- ------------------------------------------------------------------ --

ALTER TABLE payments ADD COLUMN note text;

ALTER TABLE payments
  ADD CONSTRAINT refund_says_why
  CHECK (NOT is_refund OR btrim(coalesce(note, '')) <> '');

-- ------------------------------------------------------------------ --
-- Checks
-- ------------------------------------------------------------------ --

DO $$
DECLARE
  first_number  text;
  second_number text;
  patient       uuid;
  branch        uuid;
BEGIN
  SELECT id INTO patient FROM patients LIMIT 1;
  SELECT id INTO branch  FROM branches LIMIT 1;

  IF patient IS NULL OR branch IS NULL THEN
    -- Nothing to test against on an empty clinic. The default is still
    -- installed; it is exercised by the test suite, which seeds both.
    RAISE NOTICE 'no patient or branch yet: numbering not exercised here';
    RETURN;
  END IF;

  INSERT INTO invoices (patient_id, branch_id) VALUES (patient, branch)
    RETURNING number INTO first_number;
  INSERT INTO invoices (patient_id, branch_id) VALUES (patient, branch)
    RETURNING number INTO second_number;

  IF first_number IS NULL OR first_number = second_number THEN
    RAISE EXCEPTION 'two invoices took the same number: % and %',
      first_number, second_number;
  END IF;
  IF first_number !~ '^INV-[0-9]{4}-[0-9]{5}$' THEN
    RAISE EXCEPTION 'unexpected invoice number format: %', first_number;
  END IF;

  -- A refund with no reason must be refused outright.
  BEGIN
    INSERT INTO payments (patient_id, amount, method, is_refund)
      VALUES (patient, -1, 'cash', true);
    RAISE EXCEPTION 'a refund was accepted without a reason';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;

  -- Checked, not kept: these two exist only to prove the default works.
  DELETE FROM invoices WHERE number IN (first_number, second_number);
END $$;
