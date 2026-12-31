-- =====================================================================
-- 011 — A view does not notice a new column
--
-- patients_with_age was written as `SELECT p.*`, which reads like it
-- follows the table. It does not. Postgres expands the star once, when
-- the view is created, and stores the column list it found. The column
-- 010 added to `patients` is simply not in the view, and asking for it
-- through the view gets 42703, column does not exist.
--
-- This was found by the register showing an empty list. The read had
-- been refused and the screen said "no patients", which is the same
-- thing a clinic with no patients sees. Nothing was broken loudly.
--
-- CREATE OR REPLACE will not do it: it can append a column but not
-- insert one, and the table's new column lands before age_years. So the
-- view is dropped and rebuilt, which means its grant and its
-- security_invoker setting have to be put back by hand -- a dropped view
-- takes both with it, and a view that reads past row level security is
-- not something to leave to chance.
--
-- age_years moves to the front, and that is the actual repair. With the
-- computed column first, `p.*` expands at the end, so the next column
-- added to `patients` can be picked up by a plain CREATE OR REPLACE
-- instead of a drop. The order of columns in a view nobody selects
-- positionally costs nothing; needing a drop every time costs something
-- every time.
--
-- Still true, and worth remembering: `p.*` in a view is a snapshot, not
-- a subscription. A migration that adds a column to `patients` has to
-- come back here.
-- =====================================================================

DROP VIEW patients_with_age;

CREATE VIEW patients_with_age AS
  SELECT CASE WHEN p.date_of_birth IS NULL THEN NULL
              ELSE date_part('year', age(p.date_of_birth))::int
         END AS age_years,
         p.*
  FROM patients p;

ALTER VIEW patients_with_age SET (security_invoker = true);
GRANT SELECT ON patients_with_age TO authenticated;

DO $$
DECLARE missing text;
BEGIN
  SELECT string_agg(c.column_name, ', ') INTO missing
    FROM information_schema.columns c
   WHERE c.table_name = 'patients'
     AND NOT EXISTS (
       SELECT 1 FROM information_schema.columns v
        WHERE v.table_name = 'patients_with_age'
          AND v.column_name = c.column_name
     );
  IF missing IS NOT NULL THEN
    RAISE EXCEPTION 'the view is still behind the table, missing: %', missing;
  END IF;

  IF NOT (SELECT c.reloptions::text LIKE '%security_invoker=true%'
            FROM pg_class c WHERE c.relname = 'patients_with_age') THEN
    RAISE EXCEPTION 'the view would read past row level security';
  END IF;
END $$;
