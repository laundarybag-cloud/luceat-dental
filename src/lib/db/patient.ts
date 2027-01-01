/**
 * Everything the patient app reads and writes.
 *
 * Deliberately separate from lib/db/clinic.ts. The two could share a
 * loader -- they hit the same tables -- but what each is *allowed* to
 * see is different, and a shared query written for the clinic asks for
 * columns a patient is refused and rows a patient has none of. The
 * result would not be an error; it would be a screen quietly missing
 * half its data, which is the worst way for a permission boundary to
 * show up. So the patient app asks for exactly what it may have.
 *
 * Three things here go through database functions rather than tables,
 * and each for the same reason: the answer depends on rows the asker
 * cannot read. `free_slots` knows which hours are taken without saying
 * whose they are; `request_appointment` picks a chair; `current_patient`
 * finds the file behind a login.
 */

import { db } from "./client";
import { clinicClock } from "./branch-time";

export interface Session {
  /** 0 = Sunday, matching the database and the app's weekday index. */
  weekday: number;
  opensAt: string;
  closesAt: string;
}

export interface ClinicBasics {
  branchId: string;
  name: string;
  timezone: string;
  currency: string;
  slotMinutes: number;
  phone: string | null;
  email: string | null;
  address: string | null;
  sessions: Session[];
}

export interface Treatment {
  id: string;
  nameAr: string;
  nameEn: string;
  category: string | null;
  durationMin: number;
  price: number;
}

export interface Clinician {
  id: string;
  fullName: string;
  specialty: string | null;
  /**
   * Always null until migration 019 adds `staff.photo_url` and puts it
   * in `clinicians_public`. The field is here because the screens that
   * show a clinician should be written once, for the clinic that has
   * photographs, rather than rewritten when it gets them; `Avatar`
   * draws initials while this is null and changes nothing when it is
   * not. Selecting a column the database does not have would fail the
   * whole query, so the loader does not ask for it yet.
   */
  photo: string | null;
}

export interface MyAppointment {
  id: string;
  /** App convention: the clinic's wall clock, written as though UTC. */
  startsAt: string;
  endsAt: string;
  /** The real instant, kept so a cancel or a compare needs no round trip. */
  instant: string;
  status: string;
  serviceId: string | null;
  serviceName: string | null;
  dentistId: string;
  dentistName: string | null;
}

export interface MyInvoice {
  id: string;
  number: string | null;
  issuedOn: string;
  dueOn: string | null;
  status: string;
  currency: string;
  total: number;
  paid: number;
  items: { id: string; description: string; quantity: number; lineTotal: number }[];
}

export interface MyPlanStep {
  id: string;
  description: string;
  status: string;
  position: number;
  /** The clinic's figure for this step, where it has given one. */
  price: number | null;
  fdi: number | null;
}

export interface MyPlan {
  id: string;
  title: string;
  status: string;
  createdAt: string;
  steps: MyPlanStep[];
}

export interface MyRecord {
  teeth: { id: string; fdi: number; condition: string; surfaces: string | null; occurredOn: string }[];
  prescriptions: {
    id: string; issuedOn: string;
    lines: { id: string; drug: string; dose: string | null; instructions: string | null }[];
  }[];
  documents: { id: string; kind: string; title: string; takenOn: string | null }[];
  history: { id: string; kind: string; label: string }[];
  flags: { flag: string; note: string | null }[];
}

export interface Slot {
  /** The real instant, passed straight back when booking. */
  instant: string;
  /** The same moment on the clinic's clock, for display. */
  clinicTime: string;
  dentistId: string;
}

/* ------------------------------------------------------------------ */
/* The clinic, as a patient may see it                                 */
/* ------------------------------------------------------------------ */

export async function loadClinicBasics(): Promise<ClinicBasics | null> {
  const { data, error } = await db()
    .from("branches")
    .select("id, name, timezone, currency, slot_minutes, phone, email, address")
    .order("name")
    .limit(1);
  if (error || !data?.[0]) return null;
  const b = data[0];

  const { data: sess } = await db()
    .from("opening_sessions")
    .select("weekday, opens_at, closes_at")
    .eq("branch_id", b.id)
    .order("weekday");

  return {
    branchId: b.id,
    name: b.name,
    timezone: b.timezone,
    currency: b.currency,
    slotMinutes: b.slot_minutes,
    phone: b.phone ?? null,
    email: b.email ?? null,
    address: b.address ?? null,
    sessions: (sess ?? []).map((s) => ({
      weekday: s.weekday,
      opensAt: String(s.opens_at).slice(0, 5),
      closesAt: String(s.closes_at).slice(0, 5),
    })),
  };
}

export async function loadTreatments(): Promise<Treatment[]> {
  const { data, error } = await db()
    .from("services")
    .select("id, name_ar, name_en, category, duration_min, price")
    .order("name_en");
  if (error || !data) return [];
  return data.map((s) => ({
    id: s.id,
    nameAr: s.name_ar,
    nameEn: s.name_en,
    category: s.category ?? null,
    durationMin: s.duration_min,
    price: Number(s.price),
  }));
}

/**
 * The clinicians, from the view rather than the table.
 *
 * `staff` carries home telephone numbers, personal e-mail addresses and
 * syndicate registration numbers. A row policy can withhold a row; it
 * cannot withhold a column. 017 builds `clinicians_public` with the
 * public half in it, and this is the only thing the patient app asks.
 */
export async function loadClinicians(): Promise<Clinician[]> {
  const { data, error } = await db()
    .from("clinicians_public")
    .select("id, full_name, specialty")
    .order("full_name");
  if (error || !data) return [];
  return data.map((s) => ({
    id: s.id,
    fullName: s.full_name,
    specialty: s.specialty ?? null,
    photo: null, // see Clinician.photo -- waiting on 019
  }));
}

/* ------------------------------------------------------------------ */
/* My appointments                                                     */
/* ------------------------------------------------------------------ */

export async function loadMyAppointments(zone: string): Promise<MyAppointment[]> {
  const { data, error } = await db()
    .from("appointments")
    .select("id, starts_at, ends_at, status, service_id, dentist_id")
    .order("starts_at", { ascending: false });
  if (error || !data) return [];

  /*
    The service and clinician names come from two more reads rather than
    a join. PostgREST would embed them -- `services(name_ar)` -- but an
    embed is a join, and a join through a table the caller may not read
    returns null for the whole embedded object rather than an error. The
    screen would then show an appointment with no treatment on it and no
    hint as to why.
  */
  const [treatments, clinicians] = await Promise.all([
    loadTreatments(),
    loadClinicians(),
  ]);
  const svc = new Map(treatments.map((s) => [s.id, s]));
  const doc = new Map(clinicians.map((c) => [c.id, c]));

  return data.map((a) => ({
    id: a.id,
    startsAt: clinicClock(a.starts_at, zone),
    endsAt: clinicClock(a.ends_at, zone),
    instant: a.starts_at,
    status: a.status,
    serviceId: a.service_id ?? null,
    serviceName: a.service_id ? svc.get(a.service_id)?.nameAr ?? null : null,
    dentistId: a.dentist_id,
    dentistName: doc.get(a.dentist_id)?.fullName ?? null,
  }));
}

export interface BookResult {
  ok: boolean;
  /** A tag the UI translates, never a raw database sentence. */
  reason?: string;
}

/** The tags `request_appointment` raises, mapped to message keys. */
export function bookingErrorKey(message: string): string {
  if (message.includes("time-is-in-the-past")) return "pa.book.err.past";
  if (message.includes("clinic-is-closed-then")) return "pa.book.err.closed";
  if (message.includes("no-chair-free")) return "pa.book.err.noChair";
  if (message.includes("slot-taken")) return "pa.book.err.taken";
  if (message.includes("clinician-does-not-offer-this")) return "pa.book.err.notOffered";
  return "pa.book.err.generic";
}

export async function requestAppointment(
  serviceId: string,
  dentistId: string,
  instant: string
): Promise<BookResult> {
  const { error } = await db().rpc("request_appointment", {
    p_service_id: serviceId,
    p_dentist_id: dentistId,
    p_starts_at: instant,
  });
  return error ? { ok: false, reason: bookingErrorKey(error.message) } : { ok: true };
}

export async function cancelAppointment(id: string): Promise<BookResult> {
  const { error } = await db().rpc("cancel_my_appointment", {
    p_appointment_id: id,
  });
  return error ? { ok: false, reason: "pa.appts.cancelFailed" } : { ok: true };
}

/**
 * The hours a patient may ask for on a given day.
 *
 * `day` is a plain calendar date at the clinic -- "2027-01-04" -- and
 * the instants that come back are real. They are handed straight to
 * `requestAppointment` without being rebuilt from the displayed time,
 * which is the one step where a time zone could go wrong twice and
 * cancel itself out on the developer's machine.
 */
export async function loadFreeSlots(
  serviceId: string,
  day: string,
  zone: string,
  dentistId?: string | null
): Promise<Slot[]> {
  const { data, error } = await db().rpc("free_slots", {
    p_service_id: serviceId,
    p_day: day,
    p_dentist_id: dentistId ?? null,
  });
  if (error || !data) return [];
  return (data as { starts_at: string; dentist_id: string }[]).map((r) => ({
    instant: r.starts_at,
    clinicTime: clinicClock(r.starts_at, zone),
    dentistId: r.dentist_id,
  }));
}

/* ------------------------------------------------------------------ */
/* My money                                                            */
/* ------------------------------------------------------------------ */

export async function loadMyInvoices(): Promise<MyInvoice[]> {
  const { data, error } = await db()
    .from("invoices")
    .select("id, number, issued_on, due_on, status, currency")
    .order("issued_on", { ascending: false });
  if (error || !data) return [];

  const ids = data.map((i) => i.id);
  if (ids.length === 0) return [];

  const [{ data: items }, { data: pays }] = await Promise.all([
    db().from("invoice_items")
      .select("id, invoice_id, description, quantity, line_total").in("invoice_id", ids),
    db().from("payments").select("invoice_id, amount").in("invoice_id", ids),
  ]);

  const byInvoice = new Map<string, MyInvoice["items"]>();
  for (const it of items ?? []) {
    const list = byInvoice.get(it.invoice_id) ?? [];
    list.push({
      id: it.id,
      description: it.description,
      quantity: Number(it.quantity),
      // `line_total` is generated by the database as
      // (quantity x unit_price - discount) x (1 + tax). Multiplying it
      // by the quantity again here -- which the first draft did -- bills
      // a patient for two fillings squared.
      lineTotal: Number(it.line_total),
    });
    byInvoice.set(it.invoice_id, list);
  }

  const paidBy = new Map<string, number>();
  for (const p of pays ?? []) {
    /*
      Summed as stored, sign and all. 001 keeps a refund as a payment
      with a negative amount -- there is a constraint saying exactly
      that -- so the balance is one sum that cannot disagree with
      itself. The version of this loop that flipped the sign by hand
      turned every refund into a second payment, and reported a patient
      who had been refunded as having paid twice over.
    */
    paidBy.set(p.invoice_id, (paidBy.get(p.invoice_id) ?? 0) + Number(p.amount));
  }

  return data.map((i) => {
    const lines = byInvoice.get(i.id) ?? [];
    return {
      id: i.id,
      number: i.number ?? null,
      issuedOn: i.issued_on,
      dueOn: i.due_on ?? null,
      status: i.status,
      currency: i.currency,
      total: lines.reduce((sum, l) => sum + l.lineTotal, 0),
      paid: paidBy.get(i.id) ?? 0,
      items: lines,
    };
  });
}

/* ------------------------------------------------------------------ */
/* My plan                                                             */
/* ------------------------------------------------------------------ */

export async function loadMyPlans(): Promise<MyPlan[]> {
  const { data, error } = await db()
    .from("treatment_plans")
    .select("id, title, status, created_at")
    .order("created_at", { ascending: false });
  if (error || !data) return [];

  const ids = data.map((p) => p.id);
  if (ids.length === 0) return [];

  const { data: steps } = await db()
    .from("plan_steps")
    .select("id, plan_id, description, status, position, price, fdi")
    .in("plan_id", ids)
    .order("position");

  const byPlan = new Map<string, MyPlanStep[]>();
  for (const s of steps ?? []) {
    const list = byPlan.get(s.plan_id) ?? [];
    list.push({
      id: s.id,
      description: s.description,
      status: s.status,
      position: s.position,
      price: s.price === null ? null : Number(s.price),
      fdi: s.fdi ?? null,
    });
    byPlan.set(s.plan_id, list);
  }

  return data.map((p) => ({
    id: p.id,
    title: p.title,
    status: p.status,
    createdAt: p.created_at,
    steps: byPlan.get(p.id) ?? [],
  }));
}

/* ------------------------------------------------------------------ */
/* My record                                                           */
/* ------------------------------------------------------------------ */

/**
 * Everything clinical a patient may see -- which is everything about
 * their own treatment except the clinician's own notes.
 *
 * `clinical_notes` is not read here and 017 gives no policy that would
 * let it be. That is the deliberate part: a note is where a dentist
 * writes what they actually think, and one written knowing the patient
 * will read it is a different note. The patient's record of their care
 * is the tooth chart, the plan, the prescription and the invoice, and
 * all four are here.
 */
export async function loadMyRecord(): Promise<MyRecord> {
  const [teeth, rx, docs, history, flags] = await Promise.all([
    db().from("tooth_events")
      .select("id, fdi, condition, surfaces, occurred_on")
      .order("occurred_on", { ascending: false }),
    db().from("prescriptions").select("id, issued_on").order("issued_on", { ascending: false }),
    db().from("documents")
      .select("id, kind, title, taken_on").order("taken_on", { ascending: false }),
    db().from("patient_history").select("id, kind, label"),
    db().from("patient_flags").select("flag, note"),
  ]);

  const rxIds = (rx.data ?? []).map((r) => r.id);
  const { data: lines } = rxIds.length
    ? await db().from("prescription_lines")
        .select("id, prescription_id, drug, dose, instructions").in("prescription_id", rxIds)
    : { data: [] as { id: string; prescription_id: string; drug: string; dose: string | null; instructions: string | null }[] };

  const byRx = new Map<string, MyRecord["prescriptions"][number]["lines"]>();
  for (const l of lines ?? []) {
    const list = byRx.get(l.prescription_id) ?? [];
    list.push({ id: l.id, drug: l.drug, dose: l.dose ?? null, instructions: l.instructions ?? null });
    byRx.set(l.prescription_id, list);
  }

  return {
    teeth: (teeth.data ?? []).map((t) => ({
      id: t.id, fdi: t.fdi, condition: t.condition,
      surfaces: t.surfaces ?? null, occurredOn: t.occurred_on,
    })),
    prescriptions: (rx.data ?? []).map((r) => ({
      id: r.id, issuedOn: r.issued_on, lines: byRx.get(r.id) ?? [],
    })),
    documents: (docs.data ?? []).map((d) => ({
      id: d.id, kind: d.kind, title: d.title, takenOn: d.taken_on ?? null,
    })),
    history: (history.data ?? []).map((h) => ({ id: h.id, kind: h.kind, label: h.label })),
    flags: (flags.data ?? []).map((f) => ({ flag: f.flag, note: f.note ?? null })),
  };
}
