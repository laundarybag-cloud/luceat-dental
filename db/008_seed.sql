-- =====================================================================
-- 008 — Enough of a clinic to open the door
--
-- Structure only: a branch, its hours, its chairs, and the service list.
-- No patients, no appointments, no invoices.
--
-- Inventing a patient in a real clinical database is not test data, it is
-- a person who does not exist sitting in a medical record. The fixture in
-- src/lib/mock is where made-up people belong, and it stays there.
--
-- The demo fixture describes a clinic on Harbour Street charging dollars,
-- because it was written before anyone knew whose clinic this is. None of
-- that is copied here. What is here is what the clinic told us: Cairo,
-- Egyptian pounds, one branch for now.
--
-- Hours and the branch name are a starting point, not a finding: the
-- clinic has not answered those questions yet (DISCOVERY-QUESTIONS.md),
-- and all of it is editable from the Settings module once it has. Prices
-- are deliberately 0 for the same reason — a wrong price on an invoice is
-- worse than an obviously unset one.
--
-- Safe to run more than once: every insert names a key and does nothing
-- if the row is already there.
-- =====================================================================

INSERT INTO branches (id, name, timezone, phone, address)
VALUES (
  '00000000-0000-4000-8000-000000000001',
  'العيادة الرئيسية',
  'Africa/Cairo',
  NULL,
  NULL
)
ON CONFLICT (id) DO NOTHING;

-- Saturday through Thursday, 10:00 to 22:00, Friday closed. A split shift
-- is common here and the schema supports two sessions in a day; this is
-- one, because guessing a lunch break helps nobody.
INSERT INTO opening_sessions (branch_id, weekday, opens_at, closes_at)
SELECT '00000000-0000-4000-8000-000000000001', d, '10:00', '22:00'
  FROM unnest(ARRAY[0,1,2,3,4,6]) AS d   -- 0=Sun .. 5=Fri closed .. 6=Sat
 WHERE NOT EXISTS (
   SELECT 1 FROM opening_sessions
    WHERE branch_id = '00000000-0000-4000-8000-000000000001'
      AND weekday = d
 );

INSERT INTO chairs (id, branch_id, name) VALUES
  ('00000000-0000-4000-8000-00000000c001',
   '00000000-0000-4000-8000-000000000001', 'كرسي ١'),
  ('00000000-0000-4000-8000-00000000c002',
   '00000000-0000-4000-8000-000000000001', 'كرسي ٢')
ON CONFLICT (id) DO NOTHING;

-- The service list is clinically generic, so it is the one part of the
-- fixture worth keeping. Durations are realistic; prices are not set.
INSERT INTO services (code, name_ar, name_en, category, duration_min, price) VALUES
  ('EXAM',    'كشف وفحص',              'Examination',          'Diagnostics',     30, 0),
  ('CLEAN',   'تنظيف وتلميع',          'Scale and polish',     'Preventive',      45, 0),
  ('FILL',    'حشو',                   'Filling',              'Restorative',     45, 0),
  ('RCT',     'علاج عصب',              'Root canal',           'Endodontics',     90, 0),
  ('CROWN',   'تركيب تاج',             'Crown',                'Prosthodontics',  60, 0),
  ('EXTRACT', 'خلع',                   'Extraction',           'Oral Surgery',    30, 0),
  ('IMPLANT', 'زرع سنة',               'Implant',              'Oral Surgery',    90, 0),
  ('WHITEN',  'تبييض',                 'Whitening',            'Cosmetic',        60, 0),
  ('ORTHO',   'متابعة تقويم',          'Orthodontic review',   'Orthodontics',    30, 0),
  ('PERIO',   'علاج لثة',              'Periodontal therapy',  'Periodontics',    60, 0),
  ('PAED',    'كشف أطفال',             'Paediatric visit',     'Paediatric',      30, 0),
  ('XRAY',    'أشعة',                  'Radiograph',           'Diagnostics',     15, 0)
ON CONFLICT (code) DO NOTHING;

DO $$
DECLARE b int; s int; c int; svc int;
BEGIN
  SELECT count(*) INTO b   FROM branches;
  SELECT count(*) INTO s   FROM opening_sessions;
  SELECT count(*) INTO c   FROM chairs;
  SELECT count(*) INTO svc FROM services;
  RAISE NOTICE 'branches %, opening sessions %, chairs %, services %', b, s, c, svc;
  IF s <> 6 THEN
    RAISE EXCEPTION 'expected six opening days, found %', s;
  END IF;
END $$;
