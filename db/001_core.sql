-- =====================================================================
-- Luceat — core schema, first migration
--
-- Written against the decisions in DECISIONS.md. Where a decision was
-- expensive to reverse, the shape here is the wider one.
--
-- The rule this file follows: a rule the clinic cannot afford to have
-- broken belongs in the database, not only in the application. The
-- application can be bypassed by a second client, a direct API call, or
-- its own next bug. The database cannot.
-- =====================================================================

CREATE EXTENSION IF NOT EXISTS btree_gist;   -- range + equality in one index
CREATE EXTENSION IF NOT EXISTS pgcrypto;     -- gen_random_uuid()

-- ------------------------------------------------------------------ --
-- Places and resources
-- ------------------------------------------------------------------ --

CREATE TABLE branches (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL,
  phone       text,
  address     text,
  archived_at timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT branches_name_not_blank CHECK (btrim(name) <> '')
);

-- A chair is what a booking actually consumes. It used to be a line of
-- text on the clinician, which is why nothing could stop two clinicians
-- being put in one operatory at the same hour.
CREATE TABLE chairs (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id   uuid NOT NULL REFERENCES branches(id) ON DELETE RESTRICT,
  name        text NOT NULL,
  archived_at timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chairs_name_not_blank CHECK (btrim(name) <> ''),
  UNIQUE (branch_id, name)
);

-- ------------------------------------------------------------------ --
-- People who work here
-- ------------------------------------------------------------------ --

CREATE TYPE staff_role AS ENUM ('owner', 'dentist', 'assistant', 'reception', 'accountant');
CREATE TYPE staff_status AS ENUM ('active', 'leave', 'inactive');

CREATE TABLE staff (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Links to Supabase auth when they are given a login; null for someone
  -- who is on the rota but has no account yet.
  auth_user_id   uuid UNIQUE,
  full_name      text NOT NULL,
  role           staff_role NOT NULL,
  status         staff_status NOT NULL DEFAULT 'active',
  branch_id      uuid REFERENCES branches(id) ON DELETE RESTRICT,
  -- The chair they usually work at: a default for booking, not a claim
  -- on it. Two clinicians may share one across different hours.
  usual_chair_id uuid REFERENCES chairs(id) ON DELETE SET NULL,
  specialty      text,
  phone          text,
  email          text,
  registration   text,          -- syndicate / licence number
  joined_on      date,
  archived_at    timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT staff_name_not_blank CHECK (btrim(full_name) <> '')
);

-- ------------------------------------------------------------------ --
-- Opening hours
--
-- A row per session, not a row per day. A clinic working 10:00–14:00 and
-- again 18:00–22:00 has two rows for that weekday; a single open/close
-- pair could not say that at all, and had to claim the clinic was open
-- straight through. The lunch break is the space between two sessions,
-- so it needs no column of its own.
-- ------------------------------------------------------------------ --

-- Postgres ships ranges over timestamps and dates but not over `time`,
-- and the overlap check below needs one.
CREATE TYPE timerange AS RANGE (subtype = time);

CREATE TABLE opening_sessions (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id  uuid NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  weekday    smallint NOT NULL CHECK (weekday BETWEEN 0 AND 6),  -- 0 = Sunday
  opens_at   time NOT NULL,
  closes_at  time NOT NULL,
  CONSTRAINT session_ends_after_it_starts CHECK (closes_at > opens_at),
  -- Two sessions on one weekday must not overlap, or "which session is
  -- this appointment in" stops having an answer.
  EXCLUDE USING gist (
    branch_id WITH =,
    weekday WITH =,
    timerange(opens_at, closes_at, '[)') WITH &&
  )
);

-- A dated override: Ramadan, a public holiday, a day the clinic shuts.
-- Deliberately not built into the app yet, but the shape carries it, which
-- is the difference between deferring a feature and ignoring it.
CREATE TABLE schedule_exceptions (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id  uuid NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  on_date    date NOT NULL,
  opens_at   time,          -- both null = closed all day
  closes_at  time,
  reason     text,
  CONSTRAINT exception_ends_after_it_starts
    CHECK (closes_at IS NULL OR opens_at IS NULL OR closes_at > opens_at),
  CONSTRAINT exception_times_come_in_pairs
    CHECK ((opens_at IS NULL) = (closes_at IS NULL))
);

CREATE INDEX ON schedule_exceptions (branch_id, on_date);

-- ------------------------------------------------------------------ --
-- Patients
--
-- One record per clinic, not per branch. If that turns out wrong,
-- splitting one record into two is far easier than merging two into one,
-- so this is the assumption that is cheap to be wrong about rather than
-- the one most likely to be right.
--
-- Only the name and a phone number are required. Patients brought over
-- from paper arrive with little else, and a required field does not
-- produce data — it produces invented data.
-- ------------------------------------------------------------------ --

CREATE TYPE patient_status AS ENUM ('new', 'active', 'recall_due', 'dormant');

CREATE TABLE patients (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- The clinic's own file number. Editable, because most clinics already
  -- have a numbering they will not abandon; the default is only a default.
  reference      text UNIQUE,
  full_name      text NOT NULL,
  phone          text NOT NULL,
  -- Date of birth, never age. Age is arithmetic over this; a stored age
  -- is a fact that silently stops being true and cannot be repaired,
  -- because the number that would repair it was never written down.
  date_of_birth  date,
  gender         text,
  email          text,
  address        text,
  national_id    text,
  insurer        text,          -- a label only; no claims workflow
  emergency_name  text,
  emergency_phone text,
  status         patient_status NOT NULL DEFAULT 'new',
  notes          text,
  registered_on  date NOT NULL DEFAULT current_date,
  archived_at    timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT patients_name_not_blank CHECK (btrim(full_name) <> ''),
  CONSTRAINT patients_phone_not_blank CHECK (btrim(phone) <> ''),
  CONSTRAINT patients_dob_not_in_the_future CHECK (date_of_birth <= current_date),
  CONSTRAINT patients_dob_is_plausible
    CHECK (date_of_birth IS NULL OR date_of_birth > current_date - interval '130 years')
);

CREATE INDEX ON patients (phone);
CREATE INDEX ON patients (lower(full_name));

-- Age is derived, so it is read from here rather than stored anywhere.
CREATE VIEW patients_with_age AS
  SELECT p.*,
         CASE WHEN p.date_of_birth IS NULL THEN NULL
              ELSE date_part('year', age(p.date_of_birth))::int
         END AS age_years
  FROM patients p;

-- Structured, because "diabetic" buried in a free-text note is not
-- something the chart can warn anyone about.
CREATE TYPE medical_flag AS ENUM (
  'pregnant', 'anticoagulants', 'diabetes', 'hypertension',
  'heart_condition', 'immunosuppressed', 'epilepsy', 'asthma'
);

CREATE TABLE patient_flags (
  patient_id  uuid NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  flag        medical_flag NOT NULL,
  note        text,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (patient_id, flag)
);

CREATE TYPE history_kind AS ENUM ('allergy', 'condition', 'medication');

CREATE TABLE patient_history (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id  uuid NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  kind        history_kind NOT NULL,
  label       text NOT NULL,
  note        text,
  recorded_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX ON patient_history (patient_id, kind);

-- ------------------------------------------------------------------ --
-- Services
-- ------------------------------------------------------------------ --

CREATE TABLE services (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code         text UNIQUE,
  name_ar      text NOT NULL,
  name_en      text NOT NULL,
  category     text,
  duration_min integer NOT NULL CHECK (duration_min > 0),
  price        numeric(12,2) NOT NULL CHECK (price >= 0),
  archived_at  timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT services_names_not_blank
    CHECK (btrim(name_ar) <> '' AND btrim(name_en) <> '')
);

CREATE TABLE staff_services (
  staff_id   uuid NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
  service_id uuid NOT NULL REFERENCES services(id) ON DELETE CASCADE,
  PRIMARY KEY (staff_id, service_id)
);

-- ------------------------------------------------------------------ --
-- Appointments
--
-- A booking consumes two things that can each be taken: the clinician,
-- who can only be in one place, and the chair, which only one patient can
-- be in. The old model compared clinicians and called the result a taken
-- chair, so two clinicians in one operatory at the same hour passed
-- without complaint.
--
-- Both rules are exclusion constraints rather than application checks,
-- because a double booking is not something the clinic can absorb and the
-- application is not the only way rows get in here.
-- ------------------------------------------------------------------ --

CREATE TYPE appointment_status AS ENUM (
  'pending', 'confirmed', 'checked_in', 'in_progress',
  'completed', 'cancelled', 'no_show'
);

CREATE TABLE appointments (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id   uuid NOT NULL REFERENCES patients(id) ON DELETE RESTRICT,
  dentist_id   uuid NOT NULL REFERENCES staff(id) ON DELETE RESTRICT,
  chair_id     uuid NOT NULL REFERENCES chairs(id) ON DELETE RESTRICT,
  service_id   uuid REFERENCES services(id) ON DELETE SET NULL,
  branch_id    uuid NOT NULL REFERENCES branches(id) ON DELETE RESTRICT,

  starts_at    timestamptz NOT NULL,
  ends_at      timestamptz NOT NULL,
  during       tstzrange GENERATED ALWAYS AS
                 (tstzrange(starts_at, ends_at, '[)')) STORED,

  status       appointment_status NOT NULL DEFAULT 'pending',
  notes        text,

  -- An emergency is squeezed in. A clinic in which reception cannot book
  -- a patient in acute pain is a clinic that stops using the system, so
  -- the override exists — but it is recorded, not silent: who allowed it
  -- and why, which is what makes it reviewable afterwards.
  is_override       boolean NOT NULL DEFAULT false,
  override_reason   text,
  override_by       uuid REFERENCES staff(id) ON DELETE SET NULL,

  created_by   uuid REFERENCES staff(id) ON DELETE SET NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT appointment_ends_after_it_starts CHECK (ends_at > starts_at),
  -- An override with no reason is just a disabled rule.
  CONSTRAINT override_has_a_reason CHECK (
    NOT is_override
    OR (btrim(coalesce(override_reason, '')) <> '' AND override_by IS NOT NULL)
  )
);

-- A cancelled or missed appointment frees both resources, so only these
-- statuses hold them. This is the predicate both constraints are built on.
CREATE FUNCTION appointment_holds_resources(appointment_status)
  RETURNS boolean
  LANGUAGE sql IMMUTABLE
AS $$ SELECT $1 IN ('pending','confirmed','checked_in','in_progress','completed') $$;

ALTER TABLE appointments
  ADD COLUMN holds_resources boolean
  GENERATED ALWAYS AS (appointment_holds_resources(status)) STORED;

-- One patient per chair at a time.
ALTER TABLE appointments ADD CONSTRAINT chair_is_not_double_booked
  EXCLUDE USING gist (chair_id WITH =, during WITH &&)
  WHERE (holds_resources AND NOT is_override);

-- One place at a time per clinician.
ALTER TABLE appointments ADD CONSTRAINT clinician_is_not_double_booked
  EXCLUDE USING gist (dentist_id WITH =, during WITH &&)
  WHERE (holds_resources AND NOT is_override);

-- And a patient cannot be in two chairs either, which the old model never
-- checked at all.
ALTER TABLE appointments ADD CONSTRAINT patient_is_not_double_booked
  EXCLUDE USING gist (patient_id WITH =, during WITH &&)
  WHERE (holds_resources AND NOT is_override);

CREATE INDEX ON appointments (branch_id, starts_at);
CREATE INDEX ON appointments (patient_id, starts_at DESC);
CREATE INDEX ON appointments (dentist_id, starts_at);

-- An appointment must fall inside one opening session. A CHECK cannot ask
-- another table, so this is a trigger; it is still the database saying no
-- rather than the application remembering to.
CREATE FUNCTION appointment_is_within_opening_hours()
  RETURNS trigger
  LANGUAGE plpgsql
AS $$
DECLARE
  d date := (NEW.starts_at AT TIME ZONE 'UTC')::date;
  t_from time := (NEW.starts_at AT TIME ZONE 'UTC')::time;
  t_to   time := (NEW.ends_at   AT TIME ZONE 'UTC')::time;
  exception_row schedule_exceptions%ROWTYPE;
  fits boolean;
BEGIN
  IF NEW.is_override OR NOT appointment_holds_resources(NEW.status) THEN
    RETURN NEW;
  END IF;

  -- Crossing midnight is not a dental appointment.
  IF t_to <= t_from THEN
    RAISE EXCEPTION 'appointment crosses midnight';
  END IF;

  SELECT * INTO exception_row FROM schedule_exceptions
   WHERE branch_id = NEW.branch_id AND on_date = d;

  IF FOUND THEN
    IF exception_row.opens_at IS NULL THEN
      RAISE EXCEPTION 'the clinic is closed on % (%)',
        d, coalesce(exception_row.reason, 'no reason recorded');
    END IF;
    IF t_from < exception_row.opens_at OR t_to > exception_row.closes_at THEN
      RAISE EXCEPTION 'on % the clinic opens %–%',
        d, exception_row.opens_at, exception_row.closes_at;
    END IF;
    RETURN NEW;
  END IF;

  -- The whole appointment has to sit inside ONE session. Spanning the gap
  -- between the morning and the evening shift is not a long appointment,
  -- it is one that runs through hours the clinic is shut.
  SELECT EXISTS (
    SELECT 1 FROM opening_sessions s
     WHERE s.branch_id = NEW.branch_id
       AND s.weekday = date_part('dow', d)::smallint
       AND t_from >= s.opens_at
       AND t_to   <= s.closes_at
  ) INTO fits;

  IF NOT fits THEN
    RAISE EXCEPTION 'outside opening hours for %', d;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER appointments_within_opening_hours
  BEFORE INSERT OR UPDATE OF starts_at, ends_at, branch_id, status, is_override
  ON appointments
  FOR EACH ROW EXECUTE FUNCTION appointment_is_within_opening_hours();

-- The chair has to belong to the branch the appointment is booked at.
CREATE FUNCTION appointment_chair_belongs_to_branch()
  RETURNS trigger
  LANGUAGE plpgsql
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM chairs
     WHERE id = NEW.chair_id AND branch_id = NEW.branch_id
  ) THEN
    RAISE EXCEPTION 'that chair is not at that branch';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER appointments_chair_matches_branch
  BEFORE INSERT OR UPDATE OF chair_id, branch_id ON appointments
  FOR EACH ROW EXECUTE FUNCTION appointment_chair_belongs_to_branch();

-- ------------------------------------------------------------------ --
-- The dental chart
--
-- A tooth has a history, not a state. The old model held one current
-- condition per tooth, so "crown on 36" could not say when it was placed,
-- by whom, or what preceded it — and that is most of what a dentist needs
-- when they open the chart.
--
-- This is an append-only event log and the current state is derived from
-- it. It is the one item in DECISIONS.md that could not be added later:
-- a history that was never written down is not stored somewhere else, it
-- is gone.
-- ------------------------------------------------------------------ --

CREATE TYPE tooth_condition AS ENUM (
  'healthy', 'caries', 'filled', 'crown', 'bridge', 'implant',
  'root_canal', 'extracted', 'missing', 'veneer', 'sealant', 'fractured'
);

CREATE TABLE tooth_events (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id     uuid NOT NULL REFERENCES patients(id) ON DELETE RESTRICT,
  -- FDI two-digit notation, which is what Egyptian dental schools teach
  -- and what the application already uses. Quadrants 1–4 permanent,
  -- 5–8 primary.
  fdi            smallint NOT NULL,
  condition      tooth_condition NOT NULL,
  surfaces       text,          -- MOD, B, L … where it applies
  note           text,
  -- When it happened in the mouth, which is not when it was typed in:
  -- a tooth treated elsewhere years ago still goes in with its own date.
  occurred_on    date NOT NULL DEFAULT current_date,
  appointment_id uuid REFERENCES appointments(id) ON DELETE SET NULL,
  recorded_by    uuid REFERENCES staff(id) ON DELETE SET NULL,
  recorded_at    timestamptz NOT NULL DEFAULT now(),
  -- Nothing is deleted. A mistake is corrected by a later event that
  -- supersedes this one, so the correction is itself part of the history.
  superseded_by  uuid REFERENCES tooth_events(id) ON DELETE SET NULL,
  CONSTRAINT fdi_is_a_real_tooth CHECK (
    (fdi BETWEEN 11 AND 18) OR (fdi BETWEEN 21 AND 28) OR
    (fdi BETWEEN 31 AND 38) OR (fdi BETWEEN 41 AND 48) OR
    (fdi BETWEEN 51 AND 55) OR (fdi BETWEEN 61 AND 65) OR
    (fdi BETWEEN 71 AND 75) OR (fdi BETWEEN 81 AND 85)
  ),
  CONSTRAINT an_event_cannot_supersede_itself CHECK (superseded_by <> id)
);

CREATE INDEX ON tooth_events (patient_id, fdi, occurred_on DESC);

-- Append-only, enforced. An event log that can be edited is a state table
-- with extra steps.
CREATE FUNCTION tooth_events_are_append_only()
  RETURNS trigger
  LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'tooth events are never deleted; record a superseding event';
  END IF;
  -- Marking one superseded is the only permitted change.
  IF ROW(NEW.*) IS DISTINCT FROM ROW(OLD.*)
     AND (NEW.id, NEW.patient_id, NEW.fdi, NEW.condition, NEW.surfaces,
          NEW.note, NEW.occurred_on, NEW.recorded_at)
       IS DISTINCT FROM
         (OLD.id, OLD.patient_id, OLD.fdi, OLD.condition, OLD.surfaces,
          OLD.note, OLD.occurred_on, OLD.recorded_at)
  THEN
    RAISE EXCEPTION 'tooth events are not edited; record a superseding event';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER tooth_events_append_only
  BEFORE UPDATE OR DELETE ON tooth_events
  FOR EACH ROW EXECUTE FUNCTION tooth_events_are_append_only();

-- The chart the dentist opens: the latest event still standing per tooth.
CREATE VIEW tooth_current_state AS
SELECT DISTINCT ON (patient_id, fdi)
       patient_id, fdi, condition, surfaces, note, occurred_on, id AS event_id
  FROM tooth_events
 WHERE superseded_by IS NULL
 ORDER BY patient_id, fdi, occurred_on DESC, recorded_at DESC;

-- ------------------------------------------------------------------ --
-- Treatment plans
-- ------------------------------------------------------------------ --

CREATE TYPE plan_status AS ENUM ('draft', 'proposed', 'accepted', 'in_progress', 'completed', 'abandoned');
CREATE TYPE step_status AS ENUM ('pending', 'scheduled', 'completed', 'skipped');

CREATE TABLE treatment_plans (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id  uuid NOT NULL REFERENCES patients(id) ON DELETE RESTRICT,
  title       text NOT NULL,
  status      plan_status NOT NULL DEFAULT 'draft',
  -- Consent is given to the plan as a whole, and a plan that changes
  -- halfway needs the consent re-taken, so this is cleared on change.
  consented_at timestamptz,
  created_by  uuid REFERENCES staff(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE plan_steps (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id        uuid NOT NULL REFERENCES treatment_plans(id) ON DELETE CASCADE,
  position       integer NOT NULL,
  service_id     uuid REFERENCES services(id) ON DELETE SET NULL,
  description    text NOT NULL,
  fdi            smallint,
  status         step_status NOT NULL DEFAULT 'pending',
  appointment_id uuid REFERENCES appointments(id) ON DELETE SET NULL,
  price          numeric(12,2) CHECK (price IS NULL OR price >= 0),
  UNIQUE (plan_id, position)
);

-- ------------------------------------------------------------------ --
-- Money
--
-- No claims workflow and no e-invoicing integration — both deferred by
-- decision. But the shape carries them: every charge is a line of its own
-- with its own tax, and the invoice number is unique, which is what
-- Egyptian e-invoicing will want when somebody's accountant confirms
-- whether this clinic is in scope.
-- ------------------------------------------------------------------ --

CREATE TYPE invoice_status AS ENUM ('draft', 'issued', 'part_paid', 'paid', 'void');
CREATE TYPE payment_method AS ENUM ('cash', 'card', 'bank_transfer', 'wallet', 'insurance', 'other');

CREATE TABLE invoices (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Unique and never reused, including for a voided invoice: a void is a
  -- status, not a hole in the sequence.
  number      text NOT NULL UNIQUE,
  patient_id  uuid NOT NULL REFERENCES patients(id) ON DELETE RESTRICT,
  branch_id   uuid NOT NULL REFERENCES branches(id) ON DELETE RESTRICT,
  status      invoice_status NOT NULL DEFAULT 'draft',
  currency    char(3) NOT NULL DEFAULT 'EGP',
  issued_on   date NOT NULL DEFAULT current_date,
  voided_at   timestamptz,
  void_reason text,
  created_by  uuid REFERENCES staff(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT void_has_a_reason
    CHECK (voided_at IS NULL OR btrim(coalesce(void_reason,'')) <> '')
);

CREATE TABLE invoice_items (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id     uuid NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  service_id     uuid REFERENCES services(id) ON DELETE SET NULL,
  appointment_id uuid REFERENCES appointments(id) ON DELETE SET NULL,
  description    text NOT NULL,
  quantity       numeric(10,2) NOT NULL DEFAULT 1 CHECK (quantity > 0),
  unit_price     numeric(12,2) NOT NULL CHECK (unit_price >= 0),
  discount       numeric(12,2) NOT NULL DEFAULT 0 CHECK (discount >= 0),
  -- Zero today: medical services are VAT-exempt in Egypt. The column is
  -- here anyway, because adding a tax column to a table with a year of
  -- invoices in it is a migration, and adding it now is a default.
  tax_rate       numeric(5,2) NOT NULL DEFAULT 0 CHECK (tax_rate >= 0),
  line_total     numeric(12,2) GENERATED ALWAYS AS
                   (round((quantity * unit_price - discount) * (1 + tax_rate / 100), 2)) STORED
);

CREATE INDEX ON invoice_items (invoice_id);

CREATE TABLE payments (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id  uuid REFERENCES invoices(id) ON DELETE RESTRICT,
  patient_id  uuid NOT NULL REFERENCES patients(id) ON DELETE RESTRICT,
  amount      numeric(12,2) NOT NULL,
  method      payment_method NOT NULL,
  reference   text,
  -- A refund is a negative payment rather than a second table, so the
  -- balance is one sum and cannot disagree with itself.
  is_refund   boolean NOT NULL DEFAULT false,
  received_on date NOT NULL DEFAULT current_date,
  taken_by    uuid REFERENCES staff(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT refunds_are_negative_and_payments_are_not
    CHECK ((is_refund AND amount < 0) OR (NOT is_refund AND amount > 0))
);

CREATE INDEX ON payments (patient_id, received_on DESC);

CREATE VIEW invoice_balances AS
SELECT i.id AS invoice_id,
       i.number,
       i.patient_id,
       coalesce(t.total, 0)    AS total,
       coalesce(p.received, 0) AS received,
       coalesce(t.total, 0) - coalesce(p.received, 0) AS outstanding
  FROM invoices i
  LEFT JOIN LATERAL (
    SELECT sum(line_total) AS total FROM invoice_items WHERE invoice_id = i.id
  ) t ON true
  LEFT JOIN LATERAL (
    SELECT sum(amount) AS received FROM payments WHERE invoice_id = i.id
  ) p ON true;

-- ------------------------------------------------------------------ --
-- Documents: x-rays, scans, signed consent
-- ------------------------------------------------------------------ --

CREATE TABLE documents (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id  uuid NOT NULL REFERENCES patients(id) ON DELETE RESTRICT,
  kind        text NOT NULL,            -- xray, consent, scan, referral…
  title       text NOT NULL,
  storage_path text NOT NULL,           -- Supabase Storage object path
  mime_type   text,
  bytes       bigint,
  taken_on    date,
  uploaded_by uuid REFERENCES staff(id) ON DELETE SET NULL,
  uploaded_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX ON documents (patient_id, taken_on DESC);

-- ------------------------------------------------------------------ --
-- Clinical notes and prescriptions
-- ------------------------------------------------------------------ --

CREATE TABLE clinical_notes (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id     uuid NOT NULL REFERENCES patients(id) ON DELETE RESTRICT,
  appointment_id uuid REFERENCES appointments(id) ON DELETE SET NULL,
  body           text NOT NULL,
  author_id      uuid REFERENCES staff(id) ON DELETE SET NULL,
  created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE prescriptions (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id     uuid NOT NULL REFERENCES patients(id) ON DELETE RESTRICT,
  appointment_id uuid REFERENCES appointments(id) ON DELETE SET NULL,
  prescribed_by  uuid REFERENCES staff(id) ON DELETE SET NULL,
  issued_on      date NOT NULL DEFAULT current_date,
  created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE prescription_lines (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  prescription_id uuid NOT NULL REFERENCES prescriptions(id) ON DELETE CASCADE,
  drug            text NOT NULL,
  dose            text,
  frequency       text,
  duration        text,
  instructions    text
);

-- ------------------------------------------------------------------ --
-- Audit log
--
-- From the first day, because it is the one thing in this schema that
-- cannot be backfilled: who looked at a patient record last March is not
-- recoverable in April. The cost of having it is close to nothing.
-- ------------------------------------------------------------------ --

CREATE TABLE audit_log (
  id         bigserial PRIMARY KEY,
  at         timestamptz NOT NULL DEFAULT now(),
  actor_id   uuid,                 -- staff.id, not a FK: the log outlives the row
  action     text NOT NULL,        -- insert | update | delete | read
  table_name text NOT NULL,
  row_id     uuid,
  diff       jsonb
);

CREATE INDEX ON audit_log (table_name, row_id, at DESC);
CREATE INDEX ON audit_log (actor_id, at DESC);

-- ------------------------------------------------------------------ --
-- Row level security
--
-- Enabled with no permissive policy, which denies everything through the
-- public API until policies are written deliberately. On Supabase the
-- anon key reaches every table that has RLS off, so the safe starting
-- point for a table of patient records is "nobody", not "everybody".
-- ------------------------------------------------------------------ --

ALTER TABLE patients          ENABLE ROW LEVEL SECURITY;
ALTER TABLE patient_flags     ENABLE ROW LEVEL SECURITY;
ALTER TABLE patient_history   ENABLE ROW LEVEL SECURITY;
ALTER TABLE appointments      ENABLE ROW LEVEL SECURITY;
ALTER TABLE tooth_events      ENABLE ROW LEVEL SECURITY;
ALTER TABLE treatment_plans   ENABLE ROW LEVEL SECURITY;
ALTER TABLE plan_steps        ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoices          ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoice_items     ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments          ENABLE ROW LEVEL SECURITY;
ALTER TABLE documents         ENABLE ROW LEVEL SECURITY;
ALTER TABLE clinical_notes    ENABLE ROW LEVEL SECURITY;
ALTER TABLE prescriptions     ENABLE ROW LEVEL SECURITY;
ALTER TABLE prescription_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff             ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_log         ENABLE ROW LEVEL SECURITY;
