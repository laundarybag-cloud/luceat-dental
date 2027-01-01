import { dbConfigured } from "@/lib/db/client";

/**
 * The clinic "now" the fixtures are built around.
 *
 * Its own module so that date arithmetic can depend on it without
 * depending on the fixtures: lib/age needs today, the fixtures need
 * lib/age, and a shared constant is what keeps that from being a cycle.
 *
 * It is a frozen date on purpose. The demo that runs on fixtures has
 * its appointments arranged around this Friday, and a demo whose diary
 * opens on a day with nothing in it shows the clinic nothing.
 */
export const NOW = "2026-11-20T10:20:00.000Z";
export const TODAY = NOW.slice(0, 10);

/**
 * The day the staff screens should actually open on.
 *
 * On fixtures that is the frozen Friday above. On a real database it is
 * today, because the diary had been opening six weeks in the past over
 * live rows: an appointment a patient booked for January sat off the
 * end of a diary that believed it was still November, and the clinic
 * would have had no reason to go looking for it.
 *
 * The day boundary comes from the machine's own clock. For a clinic
 * whose staff sit in the same country as the clinic that is the same
 * date; the day a second branch opens in another timezone, this is the
 * line to revisit, and `branches.timezone` is what it should read.
 */
export function openingDay(): string {
  if (!dbConfigured) return TODAY;
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
