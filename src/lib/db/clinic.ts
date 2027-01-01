/**
 * The clinic's own shape: its branch, its chairs, its services.
 *
 * The diary needs all three before it can book anything. A chair is a
 * foreign key now, not a label, so a booking made against a fixture room
 * name would be refused by the database after the receptionist had
 * already been told the slot was free.
 */
import { db } from "./client";
import { applySettings } from "@/lib/settings";

export interface Branch {
  id: string;
  name: string;
  /** IANA zone. Every time the diary shows is read in it. */
  timezone: string;
  /** ISO code the clinic bills in (015). */
  currency: string;
  /** How patients reach this branch (016). Null where not given. */
  phone: string | null;
  email: string | null;
  address: string | null;
}

export interface Chair {
  id: string;
  branchId: string;
  name: string;
}

export interface Service {
  id: string;
  code: string;
  name: string;
  durationMin: number;
  price: number;
}

export interface OpeningSession {
  /** 0 = Sunday, matching the database and the app's weekday index. */
  weekday: number;
  opensAt: string;
  closesAt: string;
}

export interface ClinicShape {
  /**
   * The branch the diary, chairs and times belong to: the first by name.
   * A second branch is a change to the screens above this, not to the
   * tables underneath -- every row already carries a branch_id.
   */
  branch: Branch;
  /** Every branch the clinic runs, so the settings screen can list them. */
  branches: Branch[];
  chairs: Chair[];
  services: Service[];
  opening: OpeningSession[];
}

type BranchRow = {
  id: string;
  name: string;
  timezone: string;
  currency: string;
  phone: string | null;
  email: string | null;
  address: string | null;
};
type ChairRow = { id: string; branch_id: string; name: string };
type ServiceRow = {
  id: string;
  code: string;
  name_ar: string;
  name_en: string;
  duration_min: number;
  price: string | number;
};
type OpeningRow = { weekday: number; opens_at: string; closes_at: string };

/**
 * Everything the diary needs to draw a day.
 *
 * `locale` picks which of the two service names to show. The database
 * keeps both, so the clinic is not forced to run in one language.
 *
 * One branch for now: the schema carries branch_id everywhere, so adding
 * the second is a change to this function and the screens above it, not
 * to the tables underneath.
 */
export async function loadClinic(
  locale: "ar" | "en"
): Promise<{ ok: true; clinic: ClinicShape } | { ok: false; error: string }> {
  const client = db();

  const [branchRes, chairRes, serviceRes] = await Promise.all([
    client
      .from("branches")
      .select("id, name, timezone, currency, phone, email, address")
      .order("name"),
    client.from("chairs").select("id, branch_id, name").order("name"),
    client
      .from("services")
      .select("id, code, name_ar, name_en, duration_min, price")
      .is("archived_at", null)
      .order("name_en"),
  ]);

  const failed = [branchRes, chairRes, serviceRes].find((r) => r.error);
  if (failed?.error) return { ok: false, error: failed.error.message };

  const branchRow = (branchRes.data as BranchRow[] | null)?.[0];
  if (!branchRow) {
    // Not an empty result to shrug at: without a branch there is no zone
    // to read an appointment's time in and no place to put a chair.
    return { ok: false, error: "the clinic has no branch configured" };
  }

  const openingRes = await client
    .from("opening_sessions")
    .select("weekday, opens_at, closes_at")
    .eq("branch_id", branchRow.id)
    .order("weekday");
  if (openingRes.error) return { ok: false, error: openingRes.error.message };

  return {
    ok: true,
    clinic: {
      branch: {
        id: branchRow.id,
        name: branchRow.name,
        timezone: branchRow.timezone,
        currency: branchRow.currency,
        phone: branchRow.phone,
        email: branchRow.email,
        address: branchRow.address,
      },
      branches: ((branchRes.data ?? []) as BranchRow[]).map((b) => ({
        id: b.id,
        name: b.name,
        timezone: b.timezone,
        currency: b.currency,
        phone: b.phone,
        email: b.email,
        address: b.address,
      })),
      chairs: ((chairRes.data ?? []) as ChairRow[]).map((c) => ({
        id: c.id,
        branchId: c.branch_id,
        name: c.name,
      })),
      services: ((serviceRes.data ?? []) as ServiceRow[]).map((s) => ({
        id: s.id,
        code: s.code,
        name: locale === "ar" ? s.name_ar : s.name_en,
        durationMin: s.duration_min,
        price: Number(s.price),
      })),
      opening: ((openingRes.data ?? []) as OpeningRow[]).map((o) => ({
        weekday: o.weekday,
        opensAt: o.opens_at,
        closesAt: o.closes_at,
      })),
    },
  };
}


/**
 * Teaches the application's settings what the clinic actually is.
 *
 * The opening hours strip, the diary's bounds, the chair pickers and
 * every printed price read the settings store, so writing the real
 * clinic in here once makes all of them true at the same moment.
 * Called from the shell rather than from one module, because a clinic
 * whose hours were right on the diary and wrong on the settings page
 * would just be a slower way of being wrong.
 */
export function applyClinicSettings(clinic: ClinicShape) {
  const hours: Record<number, { open: number; close: number }[]> = {
    0: [], 1: [], 2: [], 3: [], 4: [], 5: [], 6: [],
  };
  for (const session of clinic.opening) {
    hours[session.weekday] = [
      ...(hours[session.weekday] ?? []),
      {
        open: Math.floor(Number(session.opensAt.slice(0, 2))),
        // Rounded up so a clinic shutting at 22:30 keeps its last half
        // hour: the grid works in whole hours.
        close: Math.ceil(
          Number(session.closesAt.slice(0, 2)) +
            (Number(session.closesAt.slice(3, 5)) > 0 ? 1 : 0)
        ),
      },
    ];
  }

  // Applied, not updated: this IS the database's answer, and handing
  // it to the persister would write it straight back.
  applySettings({
    name: clinic.branch.name,
    hours,
    chairs: clinic.chairs.map((c) => c.name),
    // The clinic's own currency, from its own row (015). This used to
    // be hard-coded EGP, following the default on `invoices`, because
    // there was no column to read -- right for this clinic and not an
    // answer the clinic had given.
    currency: clinic.branch.currency,
    /*
      The clinic's own contact details (016). A detail the clinic has
      not given comes through as empty, never as the fixture's: leaving
      the shipped value standing would put a San Francisco street and a
      +1 415 number on an Egyptian practice, and the screen tells
      patients to ring that number when an appointment is cancelled. An
      empty field asks the owner to fill it in. A wrong one does not.
    */
    phone: clinic.branch.phone ?? "",
    email: clinic.branch.email ?? "",
    address: clinic.branch.address ?? "",
    // Every branch the clinic runs, by name. Without this the settings
    // screen kept the fixture's two -- "Harbour Street", "Lindendal
    // Clinic" -- above a clinic with one, and offered to rename them.
    branches: clinic.branches.map((b) => b.name),
  });
}
