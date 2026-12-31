/**
 * The clinic's own people.
 *
 * The intake form offers a clinician to put the patient under, and that
 * list has to be the staff table rather than the fixture: the column added
 * in 010 is a foreign key, so a name from the fixture would be refused by
 * the database at the moment of saving — after the receptionist had filled
 * the form in and been told it looked fine.
 */
import { db } from "./client";

export interface StaffMember {
  id: string;
  fullName: string;
  role: string;
  specialty: string | null;
}

type Row = {
  id: string;
  full_name: string;
  role: string;
  specialty: string | null;
};

/**
 * Everyone who may be a patient's own clinician. In a small clinic the
 * owner treats patients too, so they are included; reception and the
 * accountant are not, because a patient is not under the front desk.
 */
export async function listClinicians(): Promise<
  { ok: true; staff: StaffMember[] } | { ok: false; error: string }
> {
  const { data, error } = await db()
    .from("staff")
    .select("id, full_name, role, specialty")
    .in("role", ["owner", "dentist"])
    .eq("status", "active")
    .is("archived_at", null)
    .order("full_name");

  if (error) return { ok: false, error: error.message };
  return {
    ok: true,
    staff: ((data ?? []) as Row[]).map((r) => ({
      id: r.id,
      fullName: r.full_name,
      role: r.role,
      specialty: r.specialty,
    })),
  };
}
