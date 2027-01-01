import { db } from "./client";

/**
 * The clinic's own staff, read and written.
 *
 * `listClinicians` in `staff.ts` answers a narrower question — who may be
 * a patient's clinician — and is kept separate because it is asked on
 * every patient screen and should stay cheap. This module is for the
 * clinicians module itself, which shows and edits the whole record.
 *
 * What the database does NOT hold, and which the fixture does: a title,
 * a biography, spoken languages, qualifications, a photograph, a default
 * appointment length, and a weekly rota. Those are left empty rather
 * than filled from the sample clinicians. A biography belonging to
 * somebody else, printed under a real dentist's name on a page patients
 * may be shown, is not a cosmetic problem.
 */

export interface Clinician {
  id: string;
  fullName: string;
  role: string;
  status: "active" | "leave" | "inactive";
  specialty: string | null;
  phone: string | null;
  email: string | null;
  registration: string | null;
  joinedOn: string | null;
  usualChairId: string | null;
  /** Service ids this clinician provides, from `staff_services`. */
  serviceIds: string[];
}

export interface ClinicianDraft {
  id?: string;
  fullName: string;
  role: string;
  status: "active" | "leave" | "inactive";
  specialty: string | null;
  phone: string | null;
  email: string | null;
  registration: string | null;
  joinedOn: string | null;
  serviceIds: string[];
}

type Row = {
  id: string;
  full_name: string;
  role: string;
  status: "active" | "leave" | "inactive";
  specialty: string | null;
  phone: string | null;
  email: string | null;
  registration: string | null;
  joined_on: string | null;
  usual_chair_id: string | null;
  staff_services: { service_id: string }[] | null;
};

function toClinician(r: Row): Clinician {
  return {
    id: r.id,
    fullName: r.full_name,
    role: r.role,
    status: r.status,
    specialty: r.specialty,
    phone: r.phone,
    email: r.email,
    registration: r.registration,
    joinedOn: r.joined_on,
    usualChairId: r.usual_chair_id,
    serviceIds: (r.staff_services ?? []).map((s) => s.service_id),
  };
}

/**
 * Everyone on the books, archived staff aside. Reception and the
 * accountant are included here: this is the clinic's staff list, not the
 * list of people who may treat a patient.
 */
export async function listStaff(): Promise<
  { ok: true; staff: Clinician[] } | { ok: false; error: string }
> {
  const { data, error } = await db()
    .from("staff")
    // Spelled out rather than held in a constant: supabase-js reads the
    // select string at the type level and only understands a literal, so
    // a variable here turns every column into `GenericStringError`.
    .select(
      "id, full_name, role, status, specialty, phone, email, registration, joined_on, usual_chair_id, staff_services(service_id)"
    )
    .is("archived_at", null)
    .order("full_name");

  if (error) return { ok: false, error: error.message };
  return { ok: true, staff: ((data ?? []) as Row[]).map(toClinician) };
}

/**
 * Replaces the rows in `staff_services` for one clinician.
 *
 * Done as a delete and an insert rather than a difference, because the
 * table is a plain pair with no other columns: there is nothing in a
 * surviving row worth preserving. It is not atomic with the staff row
 * above it, so a failure here leaves the clinician saved with their old
 * treatments, which is reported rather than hidden.
 */
async function setServices(staffId: string, serviceIds: string[]) {
  const { error: clearError } = await db()
    .from("staff_services")
    .delete()
    .eq("staff_id", staffId);
  if (clearError) return clearError.message;

  if (!serviceIds.length) return null;

  const { error } = await db()
    .from("staff_services")
    .insert(serviceIds.map((id) => ({ staff_id: staffId, service_id: id })));
  return error ? error.message : null;
}

export async function saveClinician(
  draft: ClinicianDraft
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const row = {
    full_name: draft.fullName,
    role: draft.role,
    status: draft.status,
    // An empty input means "not recorded", which is null. Writing "" would
    // make a blank look like an answer, and the next screen would print an
    // empty phone number as though the clinic held one.
    specialty: draft.specialty?.trim() || null,
    phone: draft.phone?.trim() || null,
    email: draft.email?.trim() || null,
    registration: draft.registration?.trim() || null,
    joined_on: draft.joinedOn || null,
  };

  const query = draft.id
    ? db().from("staff").update(row).eq("id", draft.id).select("id").single()
    : db().from("staff").insert(row).select("id").single();

  const { data, error } = await query;
  if (error) return { ok: false, error: error.message };

  const id = (data as { id: string }).id;
  const serviceError = await setServices(id, draft.serviceIds);
  if (serviceError) return { ok: false, error: serviceError };
  return { ok: true, id };
}
