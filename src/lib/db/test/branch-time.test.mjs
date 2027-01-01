/**
 * The clinic's clock against real instants.
 *
 * This guards a fault that does not announce itself. If the boundary in
 * branch-time.ts drifts, nothing throws and no test elsewhere turns red:
 * the clinic simply books every patient an hour or two away from when it
 * meant to, and only notices when somebody arrives to an empty chair.
 *
 * Run: node src/lib/db/test/branch-time.test.mjs
 */

// Node strips the type annotations itself, so the module under test is the
// very file the app imports rather than a compiled copy of it.
import { clinicClock, instantAt } from "../branch-time.ts";

let pass = 0;
let fail = 0;
const is = (name, got, want) => {
  if (got === want) {
    pass++;
    console.log("  ok   ", name);
  } else {
    fail++;
    console.log("  FAIL ", name, "\n         got ", got, "\n         want", want);
  }
};

const Z = "Africa/Cairo";

console.log("== the clinic's clock, winter and summer ==");
// Cairo is UTC+2 in winter and, since Egypt brought daylight saving back,
// UTC+3 in summer. A fixed offset would get one of these two wrong.
is("winter 09:30 at the clinic is 07:30 UTC", instantAt("2026-01-15T09:30:00.000Z", Z), "2026-01-15T07:30:00.000Z");
is("and reads back as 09:30", clinicClock("2026-01-15T07:30:00.000Z", Z), "2026-01-15T09:30:00.000Z");
is("summer 09:30 at the clinic is 06:30 UTC", instantAt("2026-07-15T09:30:00.000Z", Z), "2026-07-15T06:30:00.000Z");
is("and reads back as 09:30", clinicClock("2026-07-15T06:30:00.000Z", Z), "2026-07-15T09:30:00.000Z");

console.log("== a round trip never moves the clock ==");
for (const t of [
  "2026-01-15T09:30:00.000Z",
  "2026-07-15T09:30:00.000Z",
  "2026-11-20T22:00:00.000Z",
  // The morning the clocks go forward, where a single pass is not enough.
  "2026-04-24T02:30:00.000Z",
]) {
  is(t, clinicClock(instantAt(t, Z), Z), t);
}

console.log("== the branch's own zone decides ==");
is("the same clock in Dubai is a different instant", instantAt("2026-01-15T09:30:00.000Z", "Asia/Dubai"), "2026-01-15T05:30:00.000Z");
// h23 rather than hour12:false: the latter renders midnight as "24" in
// some locales, which moves the appointment to the day before.
is("midnight stays on its own date", clinicClock(instantAt("2026-01-15T00:00:00.000Z", Z), Z), "2026-01-15T00:00:00.000Z");

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
