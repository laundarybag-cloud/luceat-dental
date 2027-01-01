/**
 * Checks who can see and change what, by logging in as each role.
 *
 *     npm install --no-save @electric-sql/pglite
 *     node db/test/policies.test.mjs
 *
 * Every case runs as the `authenticated` role with a JWT subject set, the
 * way a request through the Supabase API does. Running these as the table
 * owner would pass no matter what the policies said, because the owner
 * bypasses row level security.
 */
import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { readFileSync } from 'node:fs';

const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
const db = await PGlite.create({ extensions: { btree_gist, pgcrypto } });
await db.exec(read('_supabase_stub.sql'));
await db.exec(read('../001_core.sql'));
await db.exec(read('../002_auth_and_policies.sql'));
await db.exec(read('../003_supabase_defaults.sql'));
await db.exec(read('../004_function_search_path.sql'));
await db.exec(read('../005_definer_function_access.sql'));
await db.exec(read('../006_rls_on_reference_tables.sql'));
await db.exec(read('../007_branch_timezone.sql'));
await db.exec(read('../010_primary_dentist.sql'));
// 011 rebuilds the age view. The view cases further down are what prove
// the rebuild put security_invoker back: a dropped view loses it, and
// without it the view reads straight past row level security again.
await db.exec(read('../011_age_view_follows_the_table.sql'));
// 012 lets the owner set up her own clinic. The cases near the end are
// what prove it did not hand the same power to reception.
await db.exec(read('../012_the_owner_can_run_the_clinic.sql'));
// 013 lets the settings screen save the clinic's name and its hours.
await db.exec(read('../013_the_clinic_can_change_its_own_hours.sql'));
// 014 gives an invoice its number and its due date.
await db.exec(read('../014_invoices_number_themselves.sql'));
// 015 gives the clinic somewhere to keep the currency it bills in.
await db.exec(read('../015_the_clinic_keeps_its_own_currency.sql'));
// 016 gives the clinic somewhere to keep the number patients ring.
await db.exec(read('../016_the_clinic_keeps_its_own_contact_details.sql'));

let pass = 0, fail = 0;
const ok = (n, c, x = '') => { c ? pass++ : fail++; console.log(`${c ? '  ok  ' : '  FAIL'}  ${n}${x ? ' — ' + x : ''}`); };

const B  = '11111111-1111-1111-1111-111111111111';
const CH = '22222222-2222-2222-2222-222222222221';
const P  = '44444444-4444-4444-4444-444444444441';
const ID = { owner:'aaaaaaaa-0000-0000-0000-000000000001',
             dentist:'aaaaaaaa-0000-0000-0000-000000000002',
             reception:'aaaaaaaa-0000-0000-0000-000000000003',
             accountant:'aaaaaaaa-0000-0000-0000-000000000004',
             dentist2:'aaaaaaaa-0000-0000-0000-000000000005',
             leaver:'aaaaaaaa-0000-0000-0000-000000000006' };

await db.exec(`
  -- Spelled out rather than left to the default, because the booking
  -- times below are written in UTC and read in Cairo: 10:00Z is 12:00 at
  -- the clinic. That is the whole point of 007 and not a thing to leave
  -- to a reader's assumption.
  INSERT INTO branches (id,name,timezone) VALUES ('${B}','Maadi','Africa/Cairo');
  INSERT INTO chairs (id,branch_id,name) VALUES ('${CH}','${B}','Operatory 1');
  INSERT INTO opening_sessions (branch_id,weekday,opens_at,closes_at)
    VALUES ('${B}',1,'09:00','21:00');
  INSERT INTO patients (id,full_name,phone) VALUES ('${P}','Hend Mostafa','+20 100 000 0001');
  INSERT INTO staff (full_name,role,branch_id,auth_user_id,status) VALUES
    ('Dr Mariam','owner','${B}','${ID.owner}','active'),
    ('Dr Omar','dentist','${B}','${ID.dentist}','active'),
    ('Dr Salma','dentist','${B}','${ID.dentist2}','active'),
    ('Nour','reception','${B}','${ID.reception}','active'),
    ('Tarek','accountant','${B}','${ID.accountant}','active'),
    ('Ex-employee','reception','${B}','${ID.leaver}','inactive');
  INSERT INTO services (id,name_ar,name_en,duration_min,price)
    VALUES ('55555555-5555-5555-5555-555555555551','فحص','Check-up',30,120);
`);

// Run a statement the way the API does: as `authenticated`, with a JWT
// subject. `who` of null is a login with no staff row behind it.
async function as(who, sql) {
  await db.exec('RESET ROLE');
  await db.query(`SELECT set_config('request.jwt.claim.sub', $1, false)`,
    [who ? ID[who] ?? who : '']);
  await db.exec('SET ROLE authenticated');
  try { return { rows: (await db.query(sql)).rows, error: null }; }
  catch (e) { return { rows: null, error: e.message.split('\n')[0] }; }
  finally { await db.exec('RESET ROLE'); }
}
const canSee = async (who, sql, n, want) => {
  const r = await as(who, sql);
  ok(n, r.error === null && (r.rows.length > 0) === want,
     r.error ?? `${r.rows.length} rows`);
};
const canDo = async (who, sql, n, want) => {
  const r = await as(who, sql);
  ok(n, (r.error === null) === want, r.error ?? 'accepted');
};
// A write that RLS forbids is not always an error. INSERT raises, but
// UPDATE and DELETE just match no rows and report success, so asking
// "did it throw?" asks the wrong question — ask what the row says now.
const unchanged = async (who, sql, n, check, expected) => {
  const r = await as(who, sql);
  await db.exec('RESET ROLE');
  const now = (await db.query(check)).rows[0];
  const got = Object.values(now)[0];
  ok(n, String(got) === String(expected), `error: ${r.error ?? 'none'} | value now: ${got}`);
};

console.log('\n== a login that is not staff ==');
await canSee(null, `SELECT * FROM patients`, 'no JWT at all sees no patient', false);
await canSee('99999999-9999-9999-9999-999999999999', `SELECT * FROM patients`,
  'a valid login with no staff row sees no patient', false);
await canSee('leaver', `SELECT * FROM patients`,
  'someone who left sees no patient', false);
await canDo('leaver', `INSERT INTO patients (full_name,phone) VALUES ('X','+20 1')`,
  'and cannot add one', false);

console.log('\n== patients ==');
for (const r of ['owner','dentist','reception']) {
  await canSee(r, `SELECT * FROM patients`, `${r} reads patients`, true);
}
await canSee('accountant', `SELECT * FROM patients`, 'accountant reads patients', true);
await canDo('reception', `INSERT INTO patients (full_name,phone) VALUES ('New','+20 2')`,
  'reception adds a patient', true);
await canDo('accountant', `INSERT INTO patients (full_name,phone) VALUES ('No','+20 3')`,
  'accountant cannot add a patient', false);
await canDo('owner', `DELETE FROM patients WHERE id='${P}'`,
  'not even the owner can delete a patient', false);

console.log('\n== the diary ==');
const BOOK = (p) => `INSERT INTO appointments (patient_id,dentist_id,chair_id,branch_id,starts_at,ends_at)
  SELECT '${P}', s.id, '${CH}', '${B}', '2026-11-16 ${p}Z', '2026-11-16 ${p.replace(':00',':30')}Z'
  FROM staff s WHERE s.auth_user_id='${ID.dentist}'`;
await canDo('reception', BOOK('10:00'), 'reception books', true);
await canDo('dentist',   BOOK('11:00'), 'a dentist books', true);
await canDo('accountant',BOOK('12:00'), 'the accountant cannot book', false);
await canSee('accountant', `SELECT * FROM appointments`, 'but can see the diary', true);

console.log('\n== the clinical record ==');
const TOOTH = `INSERT INTO tooth_events (patient_id,fdi,condition) VALUES ('${P}',36,'caries')`;
await canDo('dentist',   TOOTH, 'a dentist records a tooth', true);
await canDo('owner',     TOOTH, 'the owner records a tooth', true);
await canDo('reception', TOOTH, 'reception cannot record a tooth', false);
await canSee('reception', `SELECT * FROM tooth_events`, 'but reception can read the chart', true);

console.log('\n== clinical notes are narrower ==');
await canDo('dentist',
  `INSERT INTO clinical_notes (patient_id,body,author_id)
   SELECT '${P}','Patient anxious; slow approach', s.id FROM staff s WHERE s.auth_user_id='${ID.dentist}'`,
  'a dentist writes a note', true);
await canDo('dentist',
  `INSERT INTO clinical_notes (patient_id,body,author_id)
   SELECT '${P}','signed by someone else', s.id FROM staff s WHERE s.auth_user_id='${ID.owner}'`,
  'but cannot sign it with another name', false);
await canSee('owner',     `SELECT * FROM clinical_notes`, 'the owner reads notes', true);
await canSee('dentist2',  `SELECT * FROM clinical_notes`, 'another dentist reads notes', true);
await canSee('reception', `SELECT * FROM clinical_notes`, 'RECEPTION CANNOT READ NOTES', false);
await canSee('accountant',`SELECT * FROM clinical_notes`, 'nor the accountant', false);
await unchanged('dentist2',
  `UPDATE clinical_notes SET body='edited by someone else'`,
  'and one dentist cannot rewrite another’s note',
  `SELECT body FROM clinical_notes LIMIT 1`,
  'Patient anxious; slow approach');

console.log('\n== money ==');
const INV = `INSERT INTO invoices (number,patient_id,branch_id) VALUES ('LD-1','${P}','${B}')`;
await canDo('reception',  INV, 'reception issues an invoice', true);
await canDo('accountant', `INSERT INTO invoices (number,patient_id,branch_id) VALUES ('LD-2','${P}','${B}')`,
  'the accountant issues an invoice', true);
await canDo('dentist',    `INSERT INTO invoices (number,patient_id,branch_id) VALUES ('LD-3','${P}','${B}')`,
  'a dentist cannot issue one', false);
await canSee('dentist',   `SELECT * FROM invoices`, 'nor read them', false);
await canDo('reception',
  `INSERT INTO payments (patient_id,amount,method) VALUES ('${P}',100,'cash')`,
  'reception takes a payment', true);
await unchanged('reception', `UPDATE payments SET amount=1`,
  'but a taken payment cannot be edited',
  `SELECT amount FROM payments LIMIT 1`, '100.00');

console.log('\n== the audit log ==');
// Entries arrive from triggers, which are not subject to policy. One is
// planted here so that "the owner can read it" is a real question.
await db.exec(`RESET ROLE; INSERT INTO audit_log (action,table_name,row_id)
  VALUES ('read','patients','${P}')`);
await canSee('owner',     `SELECT * FROM audit_log`, 'the owner can read it', true);
await canSee('reception', `SELECT * FROM audit_log`, 'reception cannot', false);
await canDo('owner', `INSERT INTO audit_log (action,table_name) VALUES ('x','y')`,
  'and nobody can write to it through the API', false);

// A view runs as whoever owns it unless it is told otherwise, and these
// views are owned by the same role that owns the tables — so by default
// they read straight past row level security. On the live server this was
// not theory: `anon` saw 0 rows in `patients` and 1 in `patients_with_age`,
// which is every patient's name, phone and age through the browser key.
// Every section above tests a table. None of them tested a view, which is
// exactly why it went unseen.
console.log('\n== the views, which are a second door onto the same rows ==');
for (const v of ['patients_with_age', 'tooth_current_state', 'invoice_balances']) {
  await canSee('00000000-0000-0000-0000-000000000000', `SELECT * FROM ${v}`,
    `a login with no staff row sees nothing in ${v}`, false);
}
await canSee('owner', `SELECT * FROM patients_with_age`,
  'while the owner still sees the patient', true);
await canSee('dentist', `SELECT * FROM invoice_balances`,
  'and a dentist still cannot see money, through the view either', false);

console.log('\n== running the clinic: who may change its setup ==');

/**
 * An UPDATE that row level security refuses does not raise: no row
 * matches the USING clause, so it reports success having changed
 * nothing. Asserting on the absence of an error therefore passes
 * whether the policy works or not -- the first version of these cases
 * did exactly that and called reception's blocked write a failure to
 * block. So the value is read back afterwards and compared.
 */
async function changes(who, sql, read, name, want) {
  const before = (await as('owner', read)).rows?.[0];
  const attempt = await as(who, sql);
  if (want && attempt.error) console.log('      (refused:', attempt.error, ')');
  const after = (await as('owner', read)).rows?.[0];
  const moved = JSON.stringify(before) !== JSON.stringify(after);
  ok(name, moved === want,
     moved ? `changed to ${JSON.stringify(after)}` : 'unchanged');
}

// The seeded service, by id: it carries no code.
const SERVICE = "'55555555-5555-5555-5555-555555555551'";
const examPrice = `SELECT price FROM services WHERE id = ${SERVICE}`;

await changes('owner', `UPDATE services SET price = 250 WHERE id = ${SERVICE}`,
  examPrice, 'the owner can reprice a treatment', true);
await changes('reception', `UPDATE services SET price = 1 WHERE id = ${SERVICE}`,
  examPrice, 'reception cannot reprice a treatment', false);
await changes('dentist', `UPDATE services SET price = 2 WHERE id = ${SERVICE}`,
  examPrice, 'a dentist cannot reprice a treatment', false);

const ownerRoles = `SELECT count(*) FROM staff WHERE role = 'owner'`;
await changes('dentist', `UPDATE staff SET role = 'owner' WHERE role = 'dentist'`,
  ownerRoles, 'a dentist cannot promote herself', false);

await canDo('owner',
  `INSERT INTO services (code, name_ar, name_en, duration_min, price)
   VALUES ('NEWSV', 'خدمة', 'Service', 30, 100)`,
  'the owner can add a treatment', true);
await canDo('owner',
  `INSERT INTO staff (full_name, role) VALUES ('د. اختبار', 'dentist')`,
  'the owner can put a dentist on the books', true);
await canDo('reception',
  `INSERT INTO staff (full_name, role) VALUES ('x', 'dentist')`,
  'reception cannot add a clinician', false);
await canDo('reception',
  `INSERT INTO services (code, name_ar, name_en, duration_min, price)
   VALUES ('NOPE', 'لا', 'No', 30, 1)`,
  'reception cannot add a treatment', false);

// The treatments a clinician provides are a statement about now, so the
// link may be removed. Nothing else here may.
const links = `SELECT count(*) FROM staff_services`;
await as('owner', `INSERT INTO staff_services (staff_id, service_id)
  SELECT (SELECT id FROM staff WHERE role = 'owner' LIMIT 1),
         ${SERVICE}`);
await changes('reception', `DELETE FROM staff_services WHERE true`,
  links, 'reception cannot unlink a treatment', false);
await changes('owner', `DELETE FROM staff_services WHERE true`,
  links, 'the owner can unlink a treatment from a clinician', true);

await canDo('owner', `DELETE FROM services WHERE id = ${SERVICE}`,
  'not even the owner can delete a treatment', false);
await canDo('owner', `DELETE FROM staff WHERE role = 'dentist'`,
  'not even the owner can delete a clinician', false);

// The settings screen: renaming the clinic and rewriting a day's hours.
const clinicName = `SELECT name FROM branches LIMIT 1`;
await changes('owner', `UPDATE branches SET name = 'عيادة جديدة'`,
  clinicName, 'the owner can rename the clinic', true);
await changes('reception', `UPDATE branches SET name = 'x'`,
  clinicName, 'reception cannot rename the clinic', false);

const sessionCount = `SELECT count(*) FROM opening_sessions`;
await as('owner', `INSERT INTO opening_sessions (branch_id, weekday, opens_at, closes_at)
  SELECT id, 3, '18:00', '22:00' FROM branches LIMIT 1`);
await changes('reception', `DELETE FROM opening_sessions WHERE weekday = 3`,
  sessionCount, 'reception cannot drop a shift', false);
await changes('owner', `DELETE FROM opening_sessions WHERE weekday = 3`,
  sessionCount, 'the owner can drop an evening shift', true);

// A chair carries every appointment ever held in it.
await canDo('owner', `DELETE FROM chairs WHERE true`,
  'not even the owner can delete a chair', false);

console.log('\n== invoices: the number and the due date ==');

// Two invoices raised one after the other must not share a number. The
// application used to be expected to invent it, which two receptionists
// taking payment at once would have got wrong.
const raise = `INSERT INTO invoices (patient_id, branch_id)
  SELECT (SELECT id FROM patients LIMIT 1), (SELECT id FROM branches LIMIT 1)
  RETURNING number, issued_on, due_on`;
const one = await as('reception', raise);
const two = await as('reception', raise);
ok('an invoice numbers itself',
   one.rows?.[0]?.number != null, one.error ?? one.rows?.[0]?.number);
ok('two invoices cannot take the same number',
   one.rows?.[0]?.number !== two.rows?.[0]?.number,
   `${one.rows?.[0]?.number} vs ${two.rows?.[0]?.number}`);
ok('the number carries the year',
   /^INV-\d{4}-\d{5}$/.test(one.rows?.[0]?.number ?? ''),
   one.rows?.[0]?.number);
ok('an invoice is due the day it is issued unless told otherwise',
   String(one.rows?.[0]?.due_on) === String(one.rows?.[0]?.issued_on));

// Due before issued would make every ageing bucket meaningless. Read
// the value back: an UPDATE that matches no row reports success, so
// asserting on the error alone passes even when the target was missed.
const raised = one.rows?.[0]?.number;
const raisedDue = `SELECT due_on FROM invoices WHERE number = '` + raised + `'`;
await changes('reception',
  `UPDATE invoices SET due_on = issued_on - 1 WHERE number = '` + raised + `'`,
  raisedDue, 'an invoice cannot fall due before it was issued', false);
await changes('reception',
  `UPDATE invoices SET due_on = issued_on + 30 WHERE number = '` + raised + `'`,
  raisedDue, 'but it can be given terms', true);

// A refund has to say why, the way a voided invoice does.
await canDo('reception',
  `INSERT INTO payments (patient_id, amount, method, is_refund)
     SELECT id, -50, 'cash', true FROM patients LIMIT 1`,
  'a refund cannot be taken without a reason', false);
await canDo('reception',
  `INSERT INTO payments (patient_id, amount, method, is_refund, note)
     SELECT id, -50, 'cash', true, 'charged twice in error' FROM patients LIMIT 1`,
  'but it can with one', true);

// A dentist is not on the money.
await canSee('dentist', `SELECT * FROM invoices`,
  'a dentist cannot see invoices', false);

console.log('\n== the currency the clinic bills in (015) ==');

const currency = 'SELECT currency FROM branches ORDER BY name LIMIT 1';

await changes('owner', "UPDATE branches SET currency = 'SAR'",
  currency, 'the owner can change the clinic currency', true);
await changes('reception', "UPDATE branches SET currency = 'USD'",
  currency, 'reception cannot change the clinic currency', false);
// Lower case formats as a literal instead of a symbol, which is how
// "egp 1,200" ends up on a patient's receipt.
await changes('owner', "UPDATE branches SET currency = 'egp'",
  currency, 'a lower-case currency is refused', false);
await changes('owner', "UPDATE branches SET currency = 'EGPP'",
  currency, 'a four-letter currency is refused', false);
// Back to where it started, so later cases read a clinic in its own money.
await as('owner', "UPDATE branches SET currency = 'EGP'");

// An invoice records what it was billed in. If it followed the setting,
// changing the currency later would restate every invoice ever issued.
const billed = await as('owner',
  "SELECT column_default FROM information_schema.columns " +
  "WHERE table_name = 'invoices' AND column_name = 'currency'");
ok('an invoice keeps its own currency, not the clinic\'s current one',
   String(billed.rows?.[0]?.column_default || '').includes('EGP'));

console.log('\n== the number patients are told to ring (016) ==');

const phone = 'SELECT phone FROM branches ORDER BY name LIMIT 1';

await changes('owner', "UPDATE branches SET phone = '+20 2 1234 5678'",
  phone, 'the owner can set the clinic telephone number', true);
await changes('reception', "UPDATE branches SET phone = '+20 2 0000 0000'",
  phone, 'reception cannot set the clinic telephone number', false);
// Blank is not absent: '' prints a label with a void under it, where
// NULL lets a screen ask the clinic for the number.
await changes('owner', "UPDATE branches SET phone = '   '",
  phone, 'a blank telephone number is refused', false);
await changes('owner', 'UPDATE branches SET phone = NULL',
  phone, 'the clinic may say it has no telephone number', true);

console.log('\n== the anon key, which ships in the browser ==');
await db.exec('RESET ROLE');
for (const t of ['patients','appointments','clinical_notes','invoices','staff',
                 'patients_with_age','tooth_current_state','invoice_balances']) {
  await db.exec('SET ROLE anon');
  let blocked;
  try { await db.query(`SELECT * FROM ${t}`); blocked = false; }
  catch { blocked = true; }
  await db.exec('RESET ROLE');
  ok(`anon cannot touch ${t}`, blocked);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
