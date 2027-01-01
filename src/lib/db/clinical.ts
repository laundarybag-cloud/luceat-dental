import { db } from "./client";
import type { ToothCondition, ToothRecord } from "@/lib/dental";
import { ALL_TEETH } from "@/lib/dental";

/**
 * The clinical record: notes, and what has happened to each tooth.
 *
 * Two things here are not what the screens were built against.
 *
 * A tooth's state is not stored. `tooth_events` records what happened
 * and when -- a filling in March, a crown over it in June -- and the
 * chart's single condition per tooth is the latest of those. 001 is
 * explicit that nothing is deleted and a mistake is corrected by a
 * later event, so reducing the history to a state is this module's job
 * and not the database's, and the history stays whole behind it.
 *
 * There is no diagnoses table. The records screen shows diagnoses with
 * a status of active, monitoring or resolved; the database has free
 * clinical notes and per-tooth events and nothing that carries a
 * status. Those are not filled in from anywhere -- a diagnosis of
 * "irreversible pulpitis, monitoring" invented for a real patient is a
 * clinical claim no clinician made.
 */

export interface ClinicalNote {
  id: string;
  patientId: string;
  appointmentId: string | null;
  body: string;
  authorId: string | null;
  authorName: string;
  createdAt: string;
}

export interface ToothEvent {
  id: string;
  fdi: number;
  condition: ToothCondition;
  surfaces: string | null;
  note: string | null;
  occurredOn: string;
  recordedBy: string | null;
}

type NoteRow = {
  id: string;
  patient_id: string;
  appointment_id: string | null;
  body: string;
  author_id: string | null;
  staff: { full_name: string } | null;
  created_at: string;
};

type EventRow = {
  id: string;
  fdi: number;
  condition: ToothCondition;
  surfaces: string | null;
  note: string | null;
  occurred_on: string;
  recorded_by: string | null;
};

export async function listNotes(
  patientId: string
): Promise<{ ok: true; notes: ClinicalNote[] } | { ok: false; error: string }> {
  const { data, error } = await db()
    .from("clinical_notes")
    .select(
      "id, patient_id, appointment_id, body, author_id, staff(full_name), created_at"
    )
    .eq("patient_id", patientId)
    .order("created_at", { ascending: false });

  if (error) return { ok: false, error: error.message };

  return {
    ok: true,
    notes: ((data ?? []) as unknown as NoteRow[]).map((r) => ({
      id: r.id,
      patientId: r.patient_id,
      appointmentId: r.appointment_id,
      body: r.body,
      authorId: r.author_id,
      authorName: r.staff?.full_name ?? "",
      createdAt: r.created_at,
    })),
  };
}

export async function addNote(note: {
  patientId: string;
  body: string;
  appointmentId?: string | null;
  authorId?: string | null;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!note.body.trim()) return { ok: false, error: "an empty note" };

  const { error } = await db().from("clinical_notes").insert({
    patient_id: note.patientId,
    body: note.body.trim(),
    appointment_id: note.appointmentId ?? null,
    author_id: note.authorId ?? null,
  });

  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function listToothEvents(
  patientId: string
): Promise<{ ok: true; events: ToothEvent[] } | { ok: false; error: string }> {
  const { data, error } = await db()
    .from("tooth_events")
    .select("id, fdi, condition, surfaces, note, occurred_on, recorded_by")
    .eq("patient_id", patientId)
    .order("occurred_on", { ascending: true });

  if (error) return { ok: false, error: error.message };

  return {
    ok: true,
    events: ((data ?? []) as EventRow[]).map((r) => ({
      id: r.id,
      fdi: r.fdi,
      condition: r.condition,
      surfaces: r.surfaces,
      note: r.note,
      occurredOn: r.occurred_on,
      recordedBy: r.recorded_by,
    })),
  };
}

/**
 * The chart: one condition per tooth, from the last event on it.
 *
 * A tooth with no events is `healthy` and carries no date. That is the
 * honest reading of an absence -- nothing has been recorded about it --
 * and it is also why the chart cannot prove a mouth was examined. A
 * clinic that has never charted a patient sees 32 sound teeth, and so
 * does a clinic whose patient genuinely has them.
 */
export function chartFromEvents(events: ToothEvent[]): ToothRecord[] {
  const latest = new Map<number, ToothEvent>();
  for (const event of events) {
    const current = latest.get(event.fdi);
    // Events arrive oldest first, so a later date wins; where two share
    // a date the one read later does, which is the order they were
    // recorded in.
    if (!current || event.occurredOn >= current.occurredOn)
      latest.set(event.fdi, event);
  }

  return ALL_TEETH.map((fdi) => {
    const event = latest.get(fdi);
    if (!event) return { fdi, condition: "healthy" as const };
    return {
      fdi,
      condition: event.condition,
      ...(event.note ? { note: event.note } : {}),
      updated: event.occurredOn,
    };
  });
}

export async function recordToothEvent(event: {
  patientId: string;
  fdi: number;
  condition: ToothCondition;
  surfaces?: string | null;
  note?: string | null;
  occurredOn?: string;
  recordedBy?: string | null;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  // `planned` is a treatment plan, not something that happened to the
  // tooth, and the enum has no room for it. Sending it would be
  // rejected by the database with a message about an invalid input
  // value, which says nothing about what was actually wrong.
  if (event.condition === "planned")
    return {
      ok: false,
      error: "a planned treatment belongs to a treatment plan, not the chart",
    };

  const { error } = await db().from("tooth_events").insert({
    patient_id: event.patientId,
    fdi: event.fdi,
    condition: event.condition,
    surfaces: event.surfaces?.trim() || null,
    note: event.note?.trim() || null,
    ...(event.occurredOn ? { occurred_on: event.occurredOn } : {}),
    recorded_by: event.recordedBy ?? null,
  });

  return error ? { ok: false, error: error.message } : { ok: true };
}
