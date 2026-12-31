/**
 * Checks that the rules in db/001_core.sql are actually enforced.
 *
 * Runs a real Postgres in WebAssembly, so it needs no server, no install
 * and no credentials:
 *
 *     npm install --no-save @electric-sql/pglite
 *     node db/test/schema.test.mjs
 *
 * Every case asserts a rule the clinic cannot afford to have broken. A
 * schema that merely parses proves nothing — the point is that the wrong
 * row is refused.
 */
import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { readFileSync } from 'node:fs';

const db = await PGlite.create({ extensions: { btree_gist, pgcrypto } });
const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
await db.exec(read('001_core.sql'));
// 007 changes how the opening-hours trigger reads a time, so the rules
// this file checks are only the real ones with it applied.
await db.exec(read('007_branch_timezone.sql'));

let pass = 0, fail = 0;
const ok = (name, cond, extra='') => { cond ? pass++ : fail++; console.log(`${cond?'  ok  ':'  FAIL'}  ${name}${extra?' — '+extra:''}`); };
// expect the statement to be refused
const refuses = async (name, sql, wanted) => {
  try { await db.exec(sql); ok(name, false, 'it was ACCEPTED'); }
  catch (e) {
    const m = e.message.split('\n')[0];
    ok(name, !wanted || m.includes(wanted), m.slice(0, 90));
  }
};
const accepts = async (name, sql) => {
  try { await db.exec(sql); ok(name, true); }
  catch (e) { ok(name, false, e.message.split('\n')[0]); }
};

// ---- fixtures ----
await db.exec(`
  -- This branch is deliberately on UTC so that every case below can go on
  -- saying what it means: '13:45' is 13:45 at the clinic. The branch that
  -- is actually in Cairo is in the time zone section at the end, which is
  -- where the difference between the two is the point.
  INSERT INTO branches (id, name, timezone) VALUES
    ('11111111-1111-1111-1111-111111111111','Maadi','UTC');
  INSERT INTO chairs (id, branch_id, name) VALUES
    ('22222222-2222-2222-2222-222222222221','11111111-1111-1111-1111-111111111111','Operatory 1'),
    ('22222222-2222-2222-2222-222222222222','11111111-1111-1111-1111-111111111111','Operatory 2');
  INSERT INTO staff (id, full_name, role, branch_id) VALUES
    ('33333333-3333-3333-3333-333333333331','Dr Mariam','owner','11111111-1111-1111-1111-111111111111'),
    ('33333333-3333-3333-3333-333333333332','Dr Omar','dentist','11111111-1111-1111-1111-111111111111');
  -- 2026-11-16 is a Monday (dow = 1): split shift 10-14 and 18-22
  INSERT INTO opening_sessions (branch_id, weekday, opens_at, closes_at) VALUES
    ('11111111-1111-1111-1111-111111111111',1,'10:00','14:00'),
    ('11111111-1111-1111-1111-111111111111',1,'18:00','22:00');
  INSERT INTO patients (id, full_name, phone, date_of_birth) VALUES
    ('44444444-4444-4444-4444-444444444441','Hend Mostafa','+20 100 000 0001','1990-03-15'),
    ('44444444-4444-4444-4444-444444444442','Mona Paper','+20 100 000 0002', NULL);
`);
const B="'11111111-1111-1111-1111-111111111111'";
const C1="'22222222-2222-2222-2222-222222222221'", C2="'22222222-2222-2222-2222-222222222222'";
const D1="'33333333-3333-3333-3333-333333333331'", D2="'33333333-3333-3333-3333-333333333332'";
const P1="'44444444-4444-4444-4444-444444444441'", P2="'44444444-4444-4444-4444-444444444442'";
const appt=(id,p,d,c,from,to,extra='')=>`INSERT INTO appointments (id,patient_id,dentist_id,chair_id,branch_id,starts_at,ends_at${extra?','+Object.keys(JSON.parse(extra)).join(','):''}) VALUES ('${id}',${p},${d},${c},${B},'${from}','${to}'${extra?','+Object.values(JSON.parse(extra)).map(v=>typeof v==='string'?`'${v}'`:v).join(','):''})`;

console.log('\n== opening hours ==');
await accepts('11:00 inside the morning session', appt('a0000000-0000-0000-0000-000000000001',P1,D1,C1,'2026-11-16 11:00Z','2026-11-16 11:30Z'));
await accepts('19:00 inside the evening session', appt('a0000000-0000-0000-0000-000000000002',P1,D1,C1,'2026-11-16 19:00Z','2026-11-16 19:30Z'));
await refuses('15:00 in the gap between shifts', appt('a0000000-0000-0000-0000-000000000003',P1,D1,C1,'2026-11-16 15:00Z','2026-11-16 15:30Z'), 'outside opening hours');
await refuses('13:45 crossing the 14:00 close',  appt('a0000000-0000-0000-0000-000000000004',P1,D1,C1,'2026-11-16 13:45Z','2026-11-16 14:15Z'), 'outside opening hours');
await refuses('12:00 spanning the whole gap',    appt('a0000000-0000-0000-0000-000000000005',P1,D1,C1,'2026-11-16 12:00Z','2026-11-16 19:00Z'), 'outside opening hours');
await refuses('Sunday, which has no sessions',   appt('a0000000-0000-0000-0000-000000000006',P1,D1,C1,'2026-11-15 11:00Z','2026-11-15 11:30Z'), 'outside opening hours');

// Each case below gets its own hour in the evening session and its own
// patient, so a refusal can only come from the rule being tested. An
// earlier version of this file shared fixtures and two cases passed for
// the wrong reason.
await db.exec(`INSERT INTO patients (id, full_name, phone) VALUES
  ('44444444-4444-4444-4444-44444444444a','Case A','+20 111 000 0001'),
  ('44444444-4444-4444-4444-44444444444b','Case B','+20 111 000 0002'),
  ('44444444-4444-4444-4444-44444444444c','Case C','+20 111 000 0003'),
  ('44444444-4444-4444-4444-44444444444d','Case D','+20 111 000 0004')`);
const PA="'44444444-4444-4444-4444-44444444444a'", PB="'44444444-4444-4444-4444-44444444444b'";
const PC="'44444444-4444-4444-4444-44444444444c'", PD="'44444444-4444-4444-4444-44444444444d'";

console.log('\n== double booking ==');
// 18:00 — D1 in chair 1. D2 is free, chair 2 is free.
await accepts('the appointment this pair is tested against',
  appt('a0000000-0000-0000-0000-000000000010',PA,D1,C1,'2026-11-16 18:00Z','2026-11-16 18:30Z'));
await refuses('a DIFFERENT clinician into the same chair',
  appt('a0000000-0000-0000-0000-000000000011',PB,D2,C1,'2026-11-16 18:15Z','2026-11-16 18:45Z'), 'chair_is_not_double_booked');
await accepts('the same clinician and hour, another chair',
  appt('a0000000-0000-0000-0000-000000000012',PB,D2,C2,'2026-11-16 18:15Z','2026-11-16 18:45Z'));
// 21:00 — nothing else in this file touches that hour.
await accepts('a second appointment to test the clinician rule',
  appt('a0000000-0000-0000-0000-000000000013',PC,D1,C1,'2026-11-16 21:00Z','2026-11-16 21:30Z'));
await refuses('the SAME clinician in a free chair at that hour',
  appt('a0000000-0000-0000-0000-000000000014',PD,D1,C2,'2026-11-16 21:10Z','2026-11-16 21:20Z'), 'clinician_is_not_double_booked');
await refuses('the SAME patient in two chairs at once',
  appt('a0000000-0000-0000-0000-000000000015',PC,D2,C2,'2026-11-16 21:10Z','2026-11-16 21:20Z'), 'patient_is_not_double_booked');
await accepts('back to back in the same chair',
  appt('a0000000-0000-0000-0000-000000000016',PD,D1,C1,'2026-11-16 21:30Z','2026-11-16 22:00Z'));

console.log('\n== the emergency override ==');
await refuses('override with no reason', `INSERT INTO appointments (id,patient_id,dentist_id,chair_id,branch_id,starts_at,ends_at,is_override) VALUES ('a0000000-0000-0000-0000-00000000000b',${P2},${D2},${C1},${B},'2026-11-16 11:15Z','2026-11-16 11:45Z',true)`, 'override_has_a_reason');
await accepts('override with a reason and an approver', `INSERT INTO appointments (id,patient_id,dentist_id,chair_id,branch_id,starts_at,ends_at,is_override,override_reason,override_by) VALUES ('a0000000-0000-0000-0000-00000000000c',${P2},${D2},${C1},${B},'2026-11-16 15:15Z','2026-11-16 15:45Z',true,'acute pain, walked in',${D1})`);

console.log('\n== freeing resources ==');
// 20:30 in chair 1, booked to D1, then cancelled. D2 and the patient used
// for the retry are untouched elsewhere, so only the chair is in question.
await accepts('book it',
  appt('a0000000-0000-0000-0000-000000000020',PA,D1,C1,'2026-11-16 20:30Z','2026-11-16 21:00Z'));
await refuses('while it stands, the chair is taken',
  appt('a0000000-0000-0000-0000-000000000021',PB,D2,C1,'2026-11-16 20:30Z','2026-11-16 21:00Z'), 'chair_is_not_double_booked');
await db.exec(`UPDATE appointments SET status='cancelled' WHERE id='a0000000-0000-0000-0000-000000000020'`);
await accepts('once cancelled, the same slot is free',
  appt('a0000000-0000-0000-0000-000000000022',PB,D2,C1,'2026-11-16 20:30Z','2026-11-16 21:00Z'));

console.log('\n== chair must be at the branch ==');
await db.exec(`INSERT INTO branches (id,name) VALUES ('11111111-1111-1111-1111-111111111112','Nasr City')`);
await refuses('chair from another branch', `INSERT INTO appointments (id,patient_id,dentist_id,chair_id,branch_id,starts_at,ends_at) VALUES ('a0000000-0000-0000-0000-00000000000e',${P1},${D1},${C1},'11111111-1111-1111-1111-111111111112','2026-11-16 11:00Z','2026-11-16 11:30Z')`, 'not at that branch');

console.log('\n== patients ==');
await accepts('name and phone only',  `INSERT INTO patients (full_name,phone) VALUES ('Bare Minimum','+20 100 000 0003')`);
await refuses('no phone',             `INSERT INTO patients (full_name) VALUES ('No Phone')`, 'null value');
await refuses('a blank name',         `INSERT INTO patients (full_name,phone) VALUES ('   ','+20 100 000 0004')`, 'patients_name_not_blank');
await refuses('born in the future',   `INSERT INTO patients (full_name,phone,date_of_birth) VALUES ('Future','+20 100 000 0005','2040-01-01')`, 'future');
const age = await db.query(`SELECT age_years FROM patients_with_age WHERE id=${P1}`);
ok('age is derived from the birth date', typeof age.rows[0].age_years === 'number', `${age.rows[0].age_years} years`);
const noAge = await db.query(`SELECT age_years FROM patients_with_age WHERE id=${P2}`);
ok('no birth date gives no age, not zero', noAge.rows[0].age_years === null, String(noAge.rows[0].age_years));

console.log('\n== the tooth log ==');
await accepts('record a caries on 36', `INSERT INTO tooth_events (id,patient_id,fdi,condition,occurred_on) VALUES ('e0000000-0000-0000-0000-000000000001',${P1},36,'caries','2024-05-01')`);
await accepts('later, a crown on 36',  `INSERT INTO tooth_events (id,patient_id,fdi,condition,occurred_on) VALUES ('e0000000-0000-0000-0000-000000000002',${P1},36,'crown','2025-02-10')`);
await refuses('editing an event',      `UPDATE tooth_events SET condition='filled' WHERE id='e0000000-0000-0000-0000-000000000001'`, 'not edited');
await refuses('deleting an event',     `DELETE FROM tooth_events WHERE id='e0000000-0000-0000-0000-000000000001'`, 'never deleted');
await accepts('marking one superseded',`UPDATE tooth_events SET superseded_by='e0000000-0000-0000-0000-000000000002' WHERE id='e0000000-0000-0000-0000-000000000001'`);
await refuses('tooth 99 does not exist',`INSERT INTO tooth_events (patient_id,fdi,condition) VALUES (${P1},99,'caries')`, 'fdi_is_a_real_tooth');
const cur = await db.query(`SELECT fdi,condition FROM tooth_current_state WHERE patient_id=${P1}`);
ok('the chart shows the latest standing event', cur.rows.length===1 && cur.rows[0].condition==='crown', JSON.stringify(cur.rows));
const hist = await db.query(`SELECT count(*)::int n FROM tooth_events WHERE patient_id=${P1} AND fdi=36`);
ok('and the history is still both events', hist.rows[0].n===2, `${hist.rows[0].n} events`);

console.log('\n== opening sessions ==');
await refuses('two overlapping sessions on one day', `INSERT INTO opening_sessions (branch_id,weekday,opens_at,closes_at) VALUES (${B},1,'13:00','16:00')`, 'exclusion');
await accepts('a third, non-overlapping session',    `INSERT INTO opening_sessions (branch_id,weekday,opens_at,closes_at) VALUES (${B},1,'22:00','23:00')`);
await refuses('closing before opening',              `INSERT INTO opening_sessions (branch_id,weekday,opens_at,closes_at) VALUES (${B},2,'18:00','10:00')`, 'ends_after_it_starts');

console.log('\n== money ==');
await db.exec(`INSERT INTO services (id,name_ar,name_en,duration_min,price) VALUES ('55555555-5555-5555-5555-555555555551','فحص','Check-up',30,120)`);
await db.exec(`INSERT INTO invoices (id,number,patient_id,branch_id) VALUES ('66666666-6666-6666-6666-666666666661','LD-INV-0001',${P1},${B})`);
await db.exec(`INSERT INTO invoice_items (invoice_id,description,quantity,unit_price,discount) VALUES ('66666666-6666-6666-6666-666666666661','Check-up',2,120,40)`);
const line = await db.query(`SELECT line_total FROM invoice_items WHERE invoice_id='66666666-6666-6666-6666-666666666661'`);
ok('line total = qty x price - discount, tax 0', Number(line.rows[0].line_total)===200, String(line.rows[0].line_total));
await refuses('a duplicate invoice number', `INSERT INTO invoices (number,patient_id,branch_id) VALUES ('LD-INV-0001',${P1},${B})`, 'duplicate key');
await db.exec(`INSERT INTO payments (invoice_id,patient_id,amount,method) VALUES ('66666666-6666-6666-6666-666666666661',${P1},150,'cash')`);
await refuses('a refund recorded as positive', `INSERT INTO payments (invoice_id,patient_id,amount,method,is_refund) VALUES ('66666666-6666-6666-6666-666666666661',${P1},50,'cash',true)`, 'refunds_are_negative');
await accepts('a refund as a negative amount',  `INSERT INTO payments (invoice_id,patient_id,amount,method,is_refund) VALUES ('66666666-6666-6666-6666-666666666661',${P1},-50,'cash',true)`);
const bal = await db.query(`SELECT total,received,outstanding FROM invoice_balances WHERE invoice_id='66666666-6666-6666-6666-666666666661'`);
ok('the balance adds up', Number(bal.rows[0].outstanding)===100, JSON.stringify(bal.rows[0]));

// A branch in Cairo, opening 09:00–17:00 the way the receptionist says it.
// Every booking below is written in UTC, because that is what arrives from
// a browser, and the question each one asks is whether the database agrees
// about what time it is at the clinic.
//
// Before 007 this whole section would have been two hours out: the trigger
// compared a UTC clock against hours written in Cairo wall time, so it
// refused the morning and allowed the evening.
console.log('\n== what time it is at the branch ==');
await db.exec(`
  INSERT INTO branches (id, name, timezone) VALUES
    ('11111111-1111-1111-1111-11111111cafe','Heliopolis','Africa/Cairo');
  INSERT INTO chairs (id, branch_id, name) VALUES
    ('22222222-2222-2222-2222-22222222cafe','11111111-1111-1111-1111-11111111cafe','Cairo chair');
  -- Mondays, 09:00 to 17:00 local
  INSERT INTO opening_sessions (branch_id, weekday, opens_at, closes_at) VALUES
    ('11111111-1111-1111-1111-11111111cafe',1,'09:00','17:00');
`);
const CB = "'11111111-1111-1111-1111-11111111cafe'";
const CC = "'22222222-2222-2222-2222-22222222cafe'";
let cairoId = 0;
const cairo = (from, to) =>
  `INSERT INTO appointments (id,patient_id,dentist_id,chair_id,branch_id,starts_at,ends_at)
   VALUES ('88888888-0000-0000-0000-${String(++cairoId).padStart(12,'0')}',
           ${P1},${D1},${CC},${CB},'${from}','${to}')`;

// Winter: Cairo is UTC+2. 2027-01-04 is a Monday.
await accepts('10:00 Cairo in January (08:00Z), inside 09:00–17:00',
  cairo('2027-01-04 08:00Z','2027-01-04 08:30Z'));
await refuses('08:00 Cairo in January (06:00Z), before opening',
  cairo('2027-01-04 06:00Z','2027-01-04 06:30Z'), 'outside opening hours');
await refuses('18:00 Cairo in January (16:00Z), after closing',
  cairo('2027-01-04 16:00Z','2027-01-04 16:30Z'), 'outside opening hours');
// 16:00Z would have been accepted before 007, and 08:00Z refused. If this
// section ever passes with the old trigger, it is testing nothing.

// Summer: Cairo is UTC+3, so the same wall-clock hour is a different
// instant. This is the case a hard-coded '+02' would get wrong, which is
// why the column holds a zone name and not an offset. 2027-07-05 is a Monday.
await accepts('10:00 Cairo in July (07:00Z), summer time',
  cairo('2027-07-05 07:00Z','2027-07-05 07:30Z'));
await refuses('08:30 Cairo in July (05:30Z), still before opening',
  cairo('2027-07-05 05:30Z','2027-07-05 06:00Z'), 'outside opening hours');

// The two branches disagree about what time it is, in one database.
await accepts('the UTC branch still books its own 10:00 as 10:00Z',
  appt('88888888-0000-0000-0000-000000009001',P1,D2,C2,'2026-11-16 10:00Z','2026-11-16 10:30Z'));

// Two branches, two zones, one database. Run on the real server this case
// first came back refused as a clinician double-booking, because the same
// dentist was already booked at the Cairo branch for that very instant —
// which is correct, and a reminder that a dentist cannot be in two cities
// at once. Hence a dentist of their own here, so the case tests the hours
// and nothing else.
await db.exec(`
  INSERT INTO branches (id,name,timezone) VALUES
    ('11111111-1111-1111-1111-11111111dabe','Dubai','Asia/Dubai');
  INSERT INTO chairs (id,branch_id,name) VALUES
    ('22222222-2222-2222-2222-22222222dabe','11111111-1111-1111-1111-11111111dabe','Dubai chair');
  INSERT INTO staff (id,full_name,role) VALUES
    ('33333333-3333-3333-3333-33333333dabe','Dr Dubai','dentist');
  INSERT INTO opening_sessions (branch_id,weekday,opens_at,closes_at) VALUES
    ('11111111-1111-1111-1111-11111111dabe',1,'09:00','17:00');
`);
await accepts('Dubai reads the same 08:00Z as 12:00, which is inside its hours',
  `INSERT INTO appointments (patient_id,dentist_id,chair_id,branch_id,starts_at,ends_at)
   VALUES (${P1},'33333333-3333-3333-3333-33333333dabe',
           '22222222-2222-2222-2222-22222222dabe','11111111-1111-1111-1111-11111111dabe',
           '2027-01-11 08:00Z','2027-01-11 08:30Z')`);
await refuses('Dubai reads 14:00Z as 18:00, which is after it closed',
  `INSERT INTO appointments (patient_id,dentist_id,chair_id,branch_id,starts_at,ends_at)
   VALUES (${P1},'33333333-3333-3333-3333-33333333dabe',
           '22222222-2222-2222-2222-22222222dabe','11111111-1111-1111-1111-11111111dabe',
           '2027-01-11 14:00Z','2027-01-11 14:30Z')`, 'outside opening hours');

await refuses('a branch cannot be given a zone that does not exist',
  `UPDATE branches SET timezone='Africa/Qahira' WHERE id=${CB}`,
  'is not a time zone name');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
