import { db } from "./client";
import type { ClinicShape } from "./clinic";

/**
 * Saving what the settings screen changes.
 *
 * The screen edits a shape of its own -- a clinic name, a list of chair
 * names, and opening hours as whole numbers -- which is not how any of
 * it is stored. Chairs are rows with ids and a history of appointments
 * behind them; hours are a row per session, not a row per day. So this
 * module's job is to turn an edit of the screen's shape back into the
 * smallest change to the database that means the same thing.
 *
 * It matters that it is the smallest change. Rewriting every chair on
 * every save would give each one a new id, and every appointment ever
 * held in "كرسي ١" would point at a chair that no longer exists.
 */

export type WriteResult = { ok: true } | { ok: false; error: string };

export async function saveClinicName(
  branchId: string,
  name: string
): Promise<WriteResult> {
  const trimmed = name.trim();
  if (!trimmed) return { ok: false, error: "the clinic needs a name" };

  const { error } = await db()
    .from("branches")
    .update({ name: trimmed })
    .eq("id", branchId);
  return error ? { ok: false, error: error.message } : { ok: true };
}

/**
 * Matches the screen's list of chair names back to the clinic's chairs.
 *
 * Position is what identifies a chair here, because that is all the
 * screen has: it renames `chairs[2]` without knowing the row behind it.
 * So a name at a position that already has a chair is a rename, a name
 * past the end is a new chair, and a chair whose position is gone is
 * archived rather than deleted -- it is named on every appointment ever
 * booked into it, and those have to keep meaning something.
 */
export async function saveChairs(
  branchId: string,
  current: ClinicShape["chairs"],
  names: string[]
): Promise<WriteResult> {
  const wanted = names.map((n) => n.trim()).filter(Boolean);

  for (let i = 0; i < wanted.length; i++) {
    const chair = current[i];
    if (chair) {
      if (chair.name === wanted[i]) continue;
      const { error } = await db()
        .from("chairs")
        .update({ name: wanted[i] })
        .eq("id", chair.id);
      if (error) return { ok: false, error: error.message };
    } else {
      const { error } = await db()
        .from("chairs")
        .insert({ branch_id: branchId, name: wanted[i] });
      if (error) return { ok: false, error: error.message };
    }
  }

  for (const chair of current.slice(wanted.length)) {
    const { error } = await db()
      .from("chairs")
      .update({ archived_at: new Date().toISOString() })
      .eq("id", chair.id);
    if (error) return { ok: false, error: error.message };
  }

  return { ok: true };
}

/**
 * Replaces one weekday's sessions.
 *
 * A day at a time, not the whole week, because that is how the screen
 * edits them and because a failure then loses one day rather than
 * leaving the clinic with no hours at all. The delete and the inserts
 * are not one transaction -- PostgREST has no way to make them one --
 * so the order is chosen for the better failure: the day is emptied and
 * then filled, and a crash in between leaves that day closed, which is
 * visibly wrong, rather than doubled, which is not.
 */
export async function saveDayHours(
  branchId: string,
  weekday: number,
  sessions: { open: number; close: number }[]
): Promise<WriteResult> {
  const { error: clearError } = await db()
    .from("opening_sessions")
    .delete()
    .eq("branch_id", branchId)
    .eq("weekday", weekday);
  if (clearError) return { ok: false, error: clearError.message };

  const rows = sessions
    .filter((s) => s.close > s.open)
    .map((s) => ({
      branch_id: branchId,
      weekday,
      opens_at: `${String(s.open).padStart(2, "0")}:00:00`,
      // A day that runs to midnight is stored as 24:00, which `time`
      // rejects. 23:59 keeps the session inside the day and inside the
      // check that it ends after it starts.
      closes_at:
        s.close >= 24 ? "23:59:00" : `${String(s.close).padStart(2, "0")}:00:00`,
    }));

  if (!rows.length) return { ok: true };

  const { error } = await db().from("opening_sessions").insert(rows);
  return error ? { ok: false, error: error.message } : { ok: true };
}
