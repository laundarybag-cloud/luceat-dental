/**
 * Clinic settings.
 *
 * A settings page is where fake toggles go to die, so this holds only
 * settings that genuinely change how the application behaves. Each one is
 * read by real code: the opening hours drive booking validation and the
 * schedule grid, the slot length drives the list of free times the booking
 * form offers, the clinic's contact details appear in the messages patients
 * receive.
 *
 * It is a tiny external store rather than React context because the pure
 * scheduling functions in `schedule.ts` read it too, and those are called
 * from outside the component tree. `useSettings()` subscribes the UI.
 */

import { getLocale, LOCALE_META } from "./i18n/locale";

export interface DayHours {
  /** Hour of day, 0–23. */
  open: number;
  close: number;
}

/**
 * A day's opening sessions, in order.
 *
 * A list rather than one span because clinics in Egypt and the Gulf
 * commonly run a morning and an evening shift with the afternoon closed —
 * 10:00–14:00, then 18:00–22:00. A single open/close pair cannot say that
 * at all: it would have to claim the clinic is open straight through, and
 * every booking made in the gap would be accepted. The lunch break falls
 * out of the same shape for free, as the space between two sessions.
 *
 * An empty list means closed that day.
 */
export type DaySessions = DayHours[];

export interface ClinicSettings {
  name: string;
  phone: string;
  email: string;
  address: string;
  /** Keyed by `Date#getUTCDay()`. An empty list means closed. */
  hours: Record<number, DaySessions>;
  /** Granularity of offered appointment start times, in minutes. */
  slotMinutes: number;
  /**
   * ISO 4217 code. Drives every price the application prints, so a clinic
   * that bills in Egyptian pounds changes this one field rather than
   * waiting for the prices to be rewritten.
   */
  currency: string;
  /**
   * The branches the clinic runs.
   *
   * One entry is the common case, and the branch controls hide themselves
   * rather than asking the user to pick from a list of one. Adding a second
   * entry brings them back, so "we only have one branch, for now" needs no
   * code change when "for now" ends.
   */
  branches: string[];
  /**
   * The treatment chairs, which are what a booking actually consumes.
   *
   * The chair used to be a line of text on the clinician — "Operatory 1" —
   * which meant nothing stopped two clinicians being booked into the same
   * one at the same time. A clinic almost always has fewer chairs than
   * people who could be using them, so the chair, not the clinician, is the
   * real bottleneck, and it has to be something the schedule can see.
   */
  chairs: string[];
}

/**
 * Currencies offered in settings.
 *
 * Any ISO 4217 code would format correctly; this list is just the ones a
 * clinic using this build is likely to bill in, so the picker stays short.
 */
export const CURRENCY_OPTIONS = [
  "USD",
  "EGP",
  "SAR",
  "AED",
  "KWD",
  "EUR",
  "GBP",
];

export const DEFAULT_SETTINGS: ClinicSettings = {
  name: "Luceat Dental",
  phone: "+1 415 555 0100",
  email: "hello@luceatdental.com",
  address: "218 Ridgeway Street, Suite 400, San Francisco, CA 94107",
  hours: {
    0: [], // Sunday
    1: [{ open: 8, close: 18 }],
    2: [{ open: 8, close: 18 }],
    3: [{ open: 8, close: 18 }],
    4: [{ open: 8, close: 18 }],
    5: [{ open: 8, close: 18 }],
    6: [{ open: 9, close: 14 }], // Saturday
  },
  slotMinutes: 15,
  currency: "USD",
  branches: ["Harbour Street", "Lindendal Clinic"],
  chairs: [
    "Operatory 1",
    "Operatory 2",
    "Operatory 3",
    "Operatory 4",
    "Operatory 5",
    "Operatory 6",
  ],
};

/** Weekday names in the active language, Sunday-first. */
export const dayNames = () => {
  const f = new Intl.DateTimeFormat(LOCALE_META[getLocale()].intlTag, {
    timeZone: "UTC",
    weekday: "long",
  });
  // 2024-01-07 was a Sunday, so index 0 is Sunday.
  return Array.from({ length: 7 }, (_, i) =>
    f.format(new Date(Date.UTC(2024, 0, 7 + i)))
  );
};

export const SLOT_OPTIONS = [10, 15, 20, 30, 60];

const clone = (s: ClinicSettings): ClinicSettings => ({
  ...s,
  hours: Object.fromEntries(
    Object.entries(s.hours).map(([day, sessions]) => [day, sessions.map((h) => ({ ...h }))])
  ),
  branches: [...s.branches],
  chairs: [...s.chairs],
});

let current: ClinicSettings = clone(DEFAULT_SETTINGS);
const listeners = new Set<() => void>();

export const getSettings = () => current;

/** Stable snapshot for server rendering — the shipped defaults. */
export const getServerSettings = () => DEFAULT_SETTINGS;

export function subscribeSettings(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Where a settings change is sent to be kept.
 *
 * Registered by the application when there is a database, left unset
 * otherwise. It lives here rather than in the settings screen because
 * the screen is not the only thing that changes settings, and a screen
 * that saved while another path did not would be a worse bug than
 * neither saving.
 *
 * It is deliberately fire-and-forget from the store's point of view:
 * the screen's state changes either way, and the persister is the one
 * that reports a refusal. A settings store that awaited the network
 * would make every switch on the page wait for Cairo.
 */
type Persister = {
  settings: (patch: Partial<ClinicSettings>) => void;
  dayHours: (day: number, hours: DaySessions) => void;
};
let persister: Persister | null = null;

export function setSettingsPersister(next: Persister | null) {
  persister = next;
}

/**
 * Applies a change without sending it anywhere.
 *
 * This is how a clinic read *out* of the database is put into the
 * store. Going through `updateSettings` would hand it straight back to
 * the persister and write the database's own answer back to it on every
 * load -- harmless on a good day, and on a bad one a half-read clinic
 * overwriting a whole one.
 */
export function applySettings(patch: Partial<ClinicSettings>) {
  current = { ...current, ...patch, hours: { ...current.hours, ...patch.hours } };
  listeners.forEach((l) => l());
}

export function updateSettings(patch: Partial<ClinicSettings>) {
  applySettings(patch);
  persister?.settings(patch);
}

export function setDayHours(day: number, hours: DaySessions) {
  current = { ...current, hours: { ...current.hours, [day]: hours } };
  listeners.forEach((l) => l());
  persister?.dayHours(day, hours);
}

export function resetSettings() {
  current = clone(DEFAULT_SETTINGS);
  listeners.forEach((l) => l());
}

/** True while anything differs from the shipped defaults. */
export function settingsEdited() {
  const d = DEFAULT_SETTINGS;
  if (
    current.name !== d.name ||
    current.phone !== d.phone ||
    current.email !== d.email ||
    current.address !== d.address ||
    current.slotMinutes !== d.slotMinutes ||
    current.currency !== d.currency ||
    current.branches.length !== d.branches.length ||
    current.branches.some((b, i) => b !== d.branches[i]) ||
    current.chairs.length !== d.chairs.length ||
    current.chairs.some((c, i) => c !== d.chairs[i])
  )
    return true;
  return Object.keys(d.hours).some((k) => {
    const day = Number(k);
    const a = current.hours[day] ?? [];
    const b = d.hours[day] ?? [];
    if (a.length !== b.length) return true;
    return a.some((h, i) => h.open !== b[i].open || h.close !== b[i].close);
  });
}

/* ------------------------------------------------------------- derived */

/** The widest span the clinic is ever open, which the day grid must cover. */
export function gridSpan(settings: ClinicSettings = current) {
  // Every session of every day, so a grid drawn once covers the week.
  const sessions = Object.values(settings.hours).flat();
  if (!sessions.length) return { start: 8 * 60, end: 18 * 60 };
  return {
    start: Math.min(...sessions.map((h) => h.open)) * 60,
    end: Math.max(...sessions.map((h) => h.close)) * 60,
  };
}

export const formatHour = (hour: number) => `${String(hour).padStart(2, "0")}:00`;

/**
 * "Mon–Fri 08:00–18:00 · Sat 09:00–14:00 · Sun closed"
 *
 * `closedWord` is passed in because this is a plain function with no access
 * to the dictionary, and the word was previously hard-coded in English —
 * which printed "closed" in the middle of an otherwise Arabic line.
 */
export function describeHours(
  settings: ClinicSettings = current,
  closedWord = "closed"
) {
  const parts: string[] = [];
  let runStart: number | null = null;

  const sameAs = (a: number, b: number) => {
    const x = settings.hours[a] ?? [];
    const y = settings.hours[b] ?? [];
    return (
      x.length === y.length &&
      x.every((h, i) => h.open === y[i].open && h.close === y[i].close)
    );
  };

  const names = dayNames();
  const label = (day: number) => names[day].slice(0, 3);
  const describe = (day: number) => {
    const sessions = settings.hours[day] ?? [];
    if (!sessions.length) return closedWord;
    // Sessions joined with a comma, so a split shift reads as two spans
    // rather than one impossible one.
    return sessions
      .map((h) => `${formatHour(h.open)}–${formatHour(h.close)}`)
      .join(", ");
  };

  // Collapse only *consecutive* days with identical hours, so a midweek
  // closure can never hide inside a "Mon–Fri".
  for (let day = 0; day < 7; day++) {
    if (runStart === null) runStart = day;
    const last = day === 6 || !sameAs(day, day + 1);
    if (last) {
      parts.push(
        runStart === day
          ? `${label(day)} ${describe(day)}`
          : `${label(runStart)}–${label(day)} ${describe(day)}`
      );
      runStart = null;
    }
  }
  return parts.join(" · ");
}
