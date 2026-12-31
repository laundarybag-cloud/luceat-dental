-- Paste this into the SQL editor after 001 and 002 have run. Every line
-- states what the answer should be, so a wrong number is visible without
-- knowing the schema.
SELECT 'tables (want 22)' AS check,
       count(*)::text AS result
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
 WHERE n.nspname = 'public' AND c.relkind = 'r'
UNION ALL
SELECT 'tables with RLS off (want 0 of the 16 protected)',
       coalesce(string_agg(c.relname, ', '), 'none')
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
 WHERE n.nspname = 'public' AND c.relkind = 'r' AND NOT c.relrowsecurity
   AND c.relname IN ('patients','patient_flags','patient_history','appointments',
     'tooth_events','treatment_plans','plan_steps','invoices','invoice_items',
     'payments','documents','clinical_notes','prescriptions','prescription_lines',
     'staff','audit_log')
UNION ALL
SELECT 'policies (want 50)', count(*)::text FROM pg_policies WHERE schemaname = 'public'
UNION ALL
SELECT 'exclusion constraints (want 4)', count(*)::text
  FROM pg_constraint WHERE contype = 'x'
UNION ALL
SELECT 'triggers on appointments (want 2)', count(*)::text
  FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
 WHERE c.relname = 'appointments' AND NOT t.tgisinternal
UNION ALL
SELECT 'tooth log is append-only (want 1)', count(*)::text
  FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
 WHERE c.relname = 'tooth_events' AND NOT t.tgisinternal
UNION ALL
-- The one that matters most: anon is the key shipped in the browser.
SELECT 'tables anon can read (want 0)', count(*)::text
  FROM information_schema.role_table_grants
 WHERE grantee = 'anon' AND table_schema = 'public' AND privilege_type = 'SELECT';
