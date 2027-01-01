/**
 * Translating between the clinic's clock and real instants.
 *
 * This app has one convention for time and it is not the obvious one: a
 * time is the wall clock at the clinic, written as though it were UTC.
 * Every formatter passes `timeZone: "UTC"` and every calculation uses
 * getUTCHours, so `2026-11-20T09:30:00.000Z` means half past nine at the
 * clinic, in any viewer's browser, anywhere. That is a sound choice for a
 * single clinic -- it never shifts under whoever is looking at it.
 *
 * The database does not work that way, and 007 is the reason. It stores a
 * real instant and reads opening hours in the branch's own zone, so that
 * a clinic which says it opens at ten opens at ten through a daylight
 * saving change. The two conventions are both right and they disagree by
 * the branch's offset.
 *
 * So the translation happens here, at the boundary, and nowhere else. The
 * rest of the app keeps its convention and never learns about zones.
 * Getting this wrong does not throw: it books the patient two hours out.
 */

/** What the clock said at `zone` for this instant, encoded the app's way. */
export function clinicClock(instant: Date | string, zone: string): string {
  const d = typeof instant === "string" ? new Date(instant) : instant;
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    // h23 rather than hour12:false, which yields "24" at midnight in some
    // locales and silently moves the appointment to the previous day.
    hourCycle: "h23",
  }).formatToParts(d);

  const get = (type: string) =>
    parts.find((p) => p.type === type)?.value ?? "00";

  return (
    `${get("year")}-${get("month")}-${get("day")}` +
    `T${get("hour")}:${get("minute")}:${get("second")}.000Z`
  );
}

/** The real instant at which `zone`'s clock reads this app-convention time. */
export function instantAt(clinicTime: string, zone: string): string {
  const target = Date.parse(clinicTime);
  if (Number.isNaN(target)) throw new Error(`not a time: ${clinicTime}`);

  // Solve for the instant whose wall clock matches. One pass lands it
  // almost always; the second settles the hour either side of a daylight
  // saving change, where the first guess is off by exactly the shift.
  let guess = target;
  for (let i = 0; i < 2; i++) {
    const wallAtGuess = Date.parse(clinicClock(new Date(guess), zone));
    const drift = target - wallAtGuess;
    if (drift === 0) break;
    guess += drift;
  }
  return new Date(guess).toISOString();
}
