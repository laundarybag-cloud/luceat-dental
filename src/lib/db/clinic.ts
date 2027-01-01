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
  branch: Branch;
  chairs: Chair[];
  services: Service[];
  opening: OpeningSession[];
}

type BranchRow = { id: string; name: string; timezone: string };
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
      .select("id, name, timezone")
      .order("name")
      .limit(1),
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
      },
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
    // The only currency the schema names for this clinic's money is the
    // default on `invoices`, which is EGP. Leaving the shipped USD would
    // print dollar signs on an Egyptian clinic's own prices. There is no
    // clinic-level currency column yet, so this follows that default
    // rather than guessing from the clinic's name or language.
    currency: "EGP",
  });
}
