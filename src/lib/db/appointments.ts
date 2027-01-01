/**
 * The clinic's diary.
 *
 * Two things here are worth knowing before changing anything.
 *
 * First, time. The app's convention is the clinic's wall clock written as
 * though it were UTC; the database stores real instants and reads opening
 * hours in the branch's zone. branch-time.ts translates, and every
 * crossing in this file goes through it.
 *
 * Second, who decides. The rules that matter -- opening hours, and a
 * chair, a clinician or a patient being in two places at once -- are
 * enforced by the database, by the triggers and exclusion constraints in
 * 001 and 007. This module does not re-implement them. It sends the
 * booking and turns a refusal into a sentence, because a check done here
 * could pass while the database still says no, and telling a receptionist
 * a slot is free and then refusing it is worse than refusing it outright.
 */
import type { Appointment, AppointmentStatus } from "@/lib/types";
import { db } from "./client";
import { clinicClock, instantAt } from "./branch-time";

export interface DiaryDraft {
  id?: string;
  patientId: string;
  dentistId: string;
  serviceId: string;
  chairId: string;
  branchId: string;
  /** App convention: the clinic's wall clock, encoded as UTC. */
  start: string;
  durationMin: number;
  status?: AppointmentStatus;
  notes?: string;
}

/**
 * Why the database said no, in words.
 *
 * The constraint names come from 001 and are the clearest statement of
 * what went wrong that exists anywhere in the system -- they say which
 * of the three things was already busy. Mapping them by name rather than
 * showing the raw error is the difference between "move the patient or
 * pick another chair" and a receptionist reading Postgres.
 */
export type RefusalKind =
  | "chairBusy"
  | "clinicianBusy"
  | "patientBusy"
  | "closed"
  | "crossesMidnight"
  | "unknown";

export interface Refusal {
  kind: RefusalKind;
  /** The database's own words, for the log and for reporting a bug. */
  detail: string;
}

export function readRefusal(error: {
  message: string;
  code?: string;
  details?: string | null;
}): Refusal {
  const text = `${error.message} ${error.details ?? ""}`;
  const has = (s: string) => text.includes(s);

  if (has("chair_is_not_double_booked")) {
    return { kind: "chairBusy", detail: error.message };
  }
  if (has("clinician_is_not_double_booked")) {
    return { kind: "clinicianBusy", detail: error.message };
  }
  if (has("patient_is_not_double_booked")) {
    return { kind: "patientBusy", detail: error.message };
  }
  if (has("crosses midnight")) {
    return { kind: "crossesMidnight", detail: error.message };
  }
  if (has("outside opening hours")) {
    return { kind: "closed", detail: error.message };
  }
  return { kind: "unknown", detail: error.message };
}

export type DiaryResult =
  | { ok: true; appointment: Appointment }
  | { ok: false; refusal: Refusal };

type Row = {
  id: string;
  patient_id: string;
  dentist_id: string;
  chair_id: string;
  service_id: string | null;
  starts_at: string;
  ends_at: string;
  status: AppointmentStatus;
  notes: string | null;
  patients: { id: string; full_name: string; phone: string; date_of_birth: string | null } | null;
  services: { id: string; name_ar: string; name_en: string } | null;
  chairs: { id: string; name: string } | null;
};

const ROW_COLUMNS =
  "id, patient_id, dentist_id, chair_id, service_id, starts_at, ends_at, status, notes, " +
  "patients(id, full_name, phone, date_of_birth), " +
  "services(id, name_ar, name_en), " +
  "chairs(id, name)";

function toAppointment(
  row: Row,
  zone: string,
  locale: "ar" | "en"
): Appointment {
  const start = clinicClock(row.starts_at, zone);
  const durationMin = Math.round(
    (Date.parse(row.ends_at) - Date.parse(row.starts_at)) / 60000
  );

  return {
    id: row.id,
    patient: {
      id: row.patient_id,
      name: row.patients?.full_name ?? "",
      avatar: "",
      dateOfBirth: row.patients?.date_of_birth ?? undefined,
      phone: row.patients?.phone ?? "",
    },
    doctorId: row.dentist_id,
    chair: row.chairs?.name,
    service: row.services
      ? locale === "ar"
        ? row.services.name_ar
        : row.services.name_en
      : "",
    serviceId: row.service_id ?? undefined,
    start,
    durationMin,
    status: row.status,
    notes: row.notes ?? undefined,
  };
}

/** Every appointment in the window, as the clinic's clock reads them. */
export async function listAppointments(
  zone: string,
  locale: "ar" | "en",
  fromClinicTime: string,
  toClinicTime: string
): Promise<{ ok: true; appointments: Appointment[] } | { ok: false; error: string }> {
  const { data, error } = await db()
    .from("appointments")
    .select(
      "id, patient_id, dentist_id, chair_id, service_id, starts_at, ends_at, status, notes, patients(id, full_name, phone, date_of_birth), services(id, name_ar, name_en), chairs(id, name)"
    )
    .gte("starts_at", instantAt(fromClinicTime, zone))
    .lt("starts_at", instantAt(toClinicTime, zone))
    .order("starts_at");

  if (error) return { ok: false, error: error.message };
  return {
    ok: true,
    appointments: ((data ?? []) as unknown as Row[]).map((r) =>
      toAppointment(r, zone, locale)
    ),
  };
}

/** Book a new appointment, or move an existing one. */
export async function saveAppointment(
  draft: DiaryDraft,
  zone: string,
  locale: "ar" | "en"
): Promise<DiaryResult> {
  const startsAt = instantAt(draft.start, zone);
  const endsAt = new Date(
    Date.parse(startsAt) + draft.durationMin * 60000
  ).toISOString();

  const body = {
    patient_id: draft.patientId,
    dentist_id: draft.dentistId,
    chair_id: draft.chairId,
    service_id: draft.serviceId || null,
    branch_id: draft.branchId,
    starts_at: startsAt,
    ends_at: endsAt,
    status: draft.status ?? "pending",
    notes: draft.notes?.trim() ? draft.notes.trim() : null,
  };

  const client = db();
  const query = draft.id
    ? client.from("appointments").update(body).eq("id", draft.id)
    : client.from("appointments").insert(body);

  const { data, error } = await query.select(ROW_COLUMNS).single();

  if (error) return { ok: false, refusal: readRefusal(error) };
  return {
    ok: true,
    appointment: toAppointment(data as unknown as Row, zone, locale),
  };
}

/**
 * Change an appointment's status.
 *
 * Bringing a cancelled slot back is a booking again as far as the rules
 * go, so the database re-checks the chair. That is why this returns a
 * refusal rather than a bare boolean.
 */
export async function setAppointmentStatus(
  id: string,
  status: AppointmentStatus,
  zone: string,
  locale: "ar" | "en"
): Promise<DiaryResult> {
  const { data, error } = await db()
    .from("appointments")
    .update({ status, updated_at: new Date().toISOString() })
    .eq("id", id)
    .select(ROW_COLUMNS)
    .single();

  if (error) return { ok: false, refusal: readRefusal(error) };
  return {
    ok: true,
    appointment: toAppointment(data as unknown as Row, zone, locale),
  };
}
