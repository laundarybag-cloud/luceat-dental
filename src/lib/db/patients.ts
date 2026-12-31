/**
 * Reading and writing the patient register.
 *
 * Deliberately narrow. `PatientRecord` in the fixture bundles the chart,
 * the treatment plans, the prescriptions, the documents and the ledger into
 * one object, which was reasonable when all of it came from one file. In
 * the database those are six more tables, and fetching them to draw a list
 * of names would be six queries per row.
 *
 * So the register reads a summary and nothing else. The deep collections
 * belong to the patient's own page, which asks for them when it is opened.
 *
 * Nothing here checks permissions. That is not an oversight: the policies
 * in 002 are what decide, and a check here could only ever be a second,
 * weaker opinion that drifts. If a read returns nothing, it is because the
 * database said so.
 */
import { db } from "./client";

export interface PatientSummary {
  id: string;
  reference: string | null;
  fullName: string;
  phone: string;
  email: string | null;
  gender: string | null;
  address: string | null;
  insurer: string | null;
  status: string;
  registeredOn: string;
  dateOfBirth: string | null;
  /** Computed by the database from the date of birth, never stored. */
  ageYears: number | null;
  primaryDentistId: string | null;
}

/**
 * The columns the register draws. Written out at each call rather than
 * shared in a constant: the client parses this string at the type level to
 * work out the shape of what comes back, and it can only read a literal.
 */
type ListRow = {
  id: string;
  reference: string | null;
  full_name: string;
  phone: string;
  email: string | null;
  gender: string | null;
  address: string | null;
  insurer: string | null;
  status: string;
  registered_on: string;
  date_of_birth: string | null;
  age_years: number | null;
  primary_dentist_id: string | null;
};

function toSummary(row: ListRow): PatientSummary {
  return {
    id: String(row.id),
    reference: (row.reference as string) ?? null,
    fullName: String(row.full_name),
    phone: String(row.phone),
    email: (row.email as string) ?? null,
    gender: (row.gender as string) ?? null,
    address: (row.address as string) ?? null,
    insurer: (row.insurer as string) ?? null,
    status: String(row.status),
    registeredOn: String(row.registered_on),
    dateOfBirth: (row.date_of_birth as string) ?? null,
    ageYears: row.age_years == null ? null : Number(row.age_years),
    primaryDentistId: row.primary_dentist_id ?? null,
  };
}

export async function listPatients(): Promise<
  { ok: true; patients: PatientSummary[] } | { ok: false; error: string }
> {
  // Read through the view, so age comes from the database rather than being
  // worked out again in the browser from a date it already holds.
  const { data, error } = await db()
    .from("patients_with_age")
    .select(
      "id, reference, full_name, phone, email, gender, address, insurer, status, registered_on, date_of_birth, age_years, primary_dentist_id"
    )
    .is("archived_at", null)
    .order("full_name");

  if (error) return { ok: false, error: error.message };
  return { ok: true, patients: ((data ?? []) as ListRow[]).map(toSummary) };
}

export interface NewPatient {
  fullName: string;
  phone: string;
  dateOfBirth: string | null;
  gender: string | null;
  email: string | null;
  address: string | null;
  insurer: string | null;
  primaryDentistId: string | null;
}

export async function createPatient(
  patient: NewPatient
): Promise<{ ok: true; patient: PatientSummary } | { ok: false; error: string }> {
  const { data, error } = await db()
    .from("patients")
    .insert({
      full_name: patient.fullName,
      phone: patient.phone,
      date_of_birth: patient.dateOfBirth,
      gender: patient.gender,
      email: patient.email,
      address: patient.address,
      insurer: patient.insurer,
      primary_dentist_id: patient.primaryDentistId,
    })
    .select("id")
    .single();

  if (error) return { ok: false, error: error.message };

  // Read it back through the view rather than assembling the row here: the
  // reference, the status and the age are the database's to decide, and a
  // guess at them would be a row the register shows but the clinic does
  // not have.
  const { data: fresh, error: readError } = await db()
    .from("patients_with_age")
    .select(
      "id, reference, full_name, phone, email, gender, address, insurer, status, registered_on, date_of_birth, age_years, primary_dentist_id"
    )
    .eq("id", data.id)
    .single();

  if (readError) {
    // The patient was created. Saying it failed here is the worst thing
    // this function could do: the receptionist types them in again and
    // the clinic has one person under two records. Report the success
    // that happened, and let the register pick up the full row when it
    // next reads the list.
    return {
      ok: true,
      patient: {
        id: data.id,
        reference: null,
        fullName: patient.fullName,
        phone: patient.phone,
        email: patient.email,
        gender: patient.gender,
        address: patient.address,
        insurer: patient.insurer,
        status: "new",
        registeredOn: new Date().toISOString().slice(0, 10),
        dateOfBirth: patient.dateOfBirth,
        ageYears: null,
        primaryDentistId: patient.primaryDentistId,
      },
    };
  }
  return { ok: true, patient: toSummary(fresh as ListRow) };
}
