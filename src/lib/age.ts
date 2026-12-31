/**
 * Age is arithmetic, not a stored fact.
 *
 * This build used to keep `age: 29` on the patient. A record written today
 * then claimed 29 forever: a year on it was quietly wrong, and the number
 * it should have held — the date of birth — had never been captured, so
 * nothing could repair it. Storing the birth date and computing the age is
 * the only version that stays true, and it is true of any medical record
 * anywhere, which is why it needed no asking.
 *
 * Everything here is pure and takes the reference date explicitly, so the
 * fixtures, the UI and any future server all agree on what "now" means.
 */

import { TODAY } from "./now";

/** Whole years completed by `asOf`. Both dates are ISO `YYYY-MM-DD`. */
export function ageOn(dateOfBirth: string, asOf: string): number {
  const [by, bm, bd] = dateOfBirth.slice(0, 10).split("-").map(Number);
  const [ay, am, ad] = asOf.slice(0, 10).split("-").map(Number);
  let years = ay - by;
  // The birthday has not come round yet this year.
  if (am < bm || (am === bm && ad < bd)) years -= 1;
  return years;
}

/**
 * Age against the clinic's today.
 *
 * Returns undefined when the birth date is unknown, which is deliberate:
 * patients migrated from paper often arrive with a name and a phone number
 * and nothing else, and a screen showing "0 years old" would be worse than
 * one showing nothing.
 */
export const ageOf = (p: { dateOfBirth?: string }): number | undefined =>
  p.dateOfBirth ? ageOn(p.dateOfBirth, TODAY) : undefined;

/**
 * A birth date that yields the given age on the reference date.
 *
 * Only the fixtures use this — they were written with ages, and this keeps
 * the people in them the age they were always meant to be. The offset
 * spreads birthdays across the year so the demo does not look like everyone
 * was born on the same day.
 */
export function birthDateForAge(age: number, dayOffset: number, asOf = TODAY): string {
  const [y, m, d] = asOf.slice(0, 10).split("-").map(Number);
  const base = Date.UTC(y - age, m - 1, d);
  // Step back at least a day so the birthday has already passed this year.
  const dob = new Date(base - (1 + (dayOffset % 330)) * 86_400_000);
  return dob.toISOString().slice(0, 10);
}
