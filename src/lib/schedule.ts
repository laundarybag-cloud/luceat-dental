/**
 * Scheduling domain logic.
 *
 * Pure functions, no React, no data source — so the slot and conflict rules
 * can move to the server unchanged when the API arrives. Everything works in
 * UTC: the clinic has one timezone, and fixing it keeps server and client
 * rendering byte-identical.
 */
import { getSettings } from "./settings";
import type { Appointment, AppointmentStatus } from "@/lib/types";
import { getLocale, LOCALE_META } from "./i18n/locale";
import type { MessageKey } from "./i18n";

/**
 * Why a slot was refused, as a message key plus its values.
 *
 * These functions stay pure and locale-free: they say *what* is wrong, and
 * the caller — which has the translator — turns it into a sentence. Returning
 * a formatted English string here is what put English text in the Arabic UI.
 */
export interface Reason {
  key: MessageKey;
  vars?: Record<string, string>;
}

/**
 * Opening hours and slot granularity now live in clinic settings, so Module
 * 14 can change them and booking validation, the free-slot list and the
 * schedule grid all follow. These read the live store on every call rather
 * than capturing it once at import.
 */
/** The day's opening sessions, in order. Empty means closed. */
export const clinicHoursFor = (date: string) =>
  getSettings().hours[weekdayIndex(date)] ?? [];

export const slotMinutes = () => getSettings().slotMinutes;
/** Pixels per minute in the day/week grids. */
export const PX_PER_MIN = 1.5;

/** Statuses that still occupy a chair — a cancelled slot is free again. */
export const BLOCKING_STATUSES: AppointmentStatus[] = [
  "pending",
  "confirmed",
  "checked_in",
  "in_progress",
  "completed",
];

export const isBlocking = (a: Appointment) =>
  BLOCKING_STATUSES.includes(a.status);

/* ------------------------------------------------------------ date utils */

export const dayKey = (iso: string) => iso.slice(0, 10);

export const startOfWeek = (isoDate: string) => {
  const d = new Date(`${isoDate}T00:00:00.000Z`);
  // Week starts Monday.
  const shift = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - shift);
  return d.toISOString().slice(0, 10);
};

export const addDays = (isoDate: string, days: number) => {
  const d = new Date(`${isoDate}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

export const addMonths = (isoDate: string, months: number) => {
  const d = new Date(`${isoDate}T00:00:00.000Z`);
  const target = d.getUTCMonth() + months;
  d.setUTCDate(1);
  d.setUTCMonth(target);
  return d.toISOString().slice(0, 10);
};

export const weekDays = (isoDate: string) =>
  Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(isoDate), i));

/** Six-row month grid, Monday-first, including leading/trailing days. */
export const monthGrid = (isoDate: string) => {
  const first = `${isoDate.slice(0, 7)}-01`;
  const start = startOfWeek(first);
  return Array.from({ length: 42 }, (_, i) => addDays(start, i));
};

export const weekdayIndex = (isoDate: string) =>
  new Date(`${isoDate}T00:00:00.000Z`).getUTCDay();

export const minutesSinceMidnight = (iso: string) => {
  const d = new Date(iso);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
};

export const atMinutes = (isoDate: string, minutes: number) => {
  const d = new Date(`${isoDate}T00:00:00.000Z`);
  d.setUTCMinutes(minutes);
  return d.toISOString();
};

export const endOf = (a: Appointment) =>
  new Date(new Date(a.start).getTime() + a.durationMin * 60_000).toISOString();

/* ------------------------------------------------------------ formatting */

/**
 * These labels are read by staff, so they follow the active language. The
 * formatter is built per call rather than cached at module load, because the
 * locale can change while the page is open.
 */
const fmt = (opts: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(LOCALE_META[getLocale()].intlTag, {
    timeZone: "UTC",
    ...opts,
  });

/** Always 24-hour: these sit in tabular columns beside the clinic hours. */
const timeFmt = () =>
  fmt({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const dayNameFmt = () => fmt({ weekday: "short" });
const dayNameLongFmt = () => fmt({ weekday: "long" });
const dayNumFmt = () => fmt({ day: "numeric" });
const longDateFmt = () =>
  fmt({ weekday: "long", day: "numeric", month: "long", year: "numeric" });
const monthYearFmt = () => fmt({ month: "long", year: "numeric" });
const rangeFmt = () => fmt({ day: "numeric", month: "short" });

export const formatTime = (iso: string) => timeFmt().format(new Date(iso));
export const formatDayName = (isoDate: string) =>
  dayNameFmt().format(new Date(`${isoDate}T00:00:00.000Z`));
export const formatDayNameLong = (isoDate: string) =>
  dayNameLongFmt().format(new Date(`${isoDate}T00:00:00.000Z`));
export const formatDayNumber = (isoDate: string) =>
  dayNumFmt().format(new Date(`${isoDate}T00:00:00.000Z`));
export const formatLongDate = (isoDate: string) =>
  longDateFmt().format(new Date(`${isoDate}T00:00:00.000Z`));
export const formatMonthYear = (isoDate: string) =>
  monthYearFmt().format(new Date(`${isoDate}T00:00:00.000Z`));
export const formatWeekRange = (isoDate: string) => {
  const days = weekDays(isoDate);
  return `${rangeFmt().format(new Date(`${days[0]}T00:00:00.000Z`))} – ${rangeFmt().format(
    new Date(`${days[6]}T00:00:00.000Z`)
  )}`;
};
export const formatDuration = (min: number) =>
  min >= 60
    ? `${Math.floor(min / 60)}h${min % 60 ? ` ${min % 60}m` : ""}`
    : `${min} min`;

/* ------------------------------------------------------- conflict rules */

export interface Conflict {
  with: Appointment;
  reason: Reason;
}

const overlaps = (
  startA: number,
  endA: number,
  startB: number,
  endB: number
) => startA < endB && startB < endA;

/**
 * The single source of truth for double-booking.
 *
 * Two separate resources can be taken, and conflating them was the bug this
 * replaces: the clinician, who can only be in one place, and the chair,
 * which only one patient can be in. The old version compared clinicians
 * alone while calling the result a taken chair, so two clinicians could be
 * booked into the same operatory at the same hour and nothing objected.
 *
 * The clinician is checked first, because "you are already with someone
 * else" is the more useful thing to be told.
 */
export function findConflict(
  appointments: Appointment[],
  candidate: {
    id?: string;
    doctorId: string;
    chair?: string;
    start: string;
    durationMin: number;
  }
): Conflict | null {
  const s = new Date(candidate.start).getTime();
  const e = s + candidate.durationMin * 60_000;

  const clash = (a: Appointment) => {
    const as = new Date(a.start).getTime();
    return overlaps(s, e, as, as + a.durationMin * 60_000);
  };

  const live = appointments.filter(
    (a) => a.id !== candidate.id && isBlocking(a)
  );

  for (const a of live) {
    if (a.doctorId !== candidate.doctorId) continue;
    if (!clash(a)) continue;
    return {
      with: a,
      reason: {
        key: "v.clinicianBusy",
        vars: {
          patient: a.patient.name,
          from: formatTime(a.start),
          to: formatTime(endOf(a)),
        },
      },
    };
  }

  // The chair, whoever is standing at it.
  if (candidate.chair) {
    for (const a of live) {
      if (a.chair !== candidate.chair) continue;
      if (!clash(a)) continue;
      return {
        with: a,
        reason: {
          key: "v.chairBusy",
          vars: {
            chair: candidate.chair,
            patient: a.patient.name,
            from: formatTime(a.start),
            to: formatTime(endOf(a)),
          },
        },
      };
    }
  }

  return null;
}

export interface HoursProblem {
  reason: Reason;
}

/** Validates the window against clinic opening hours. */
export function findHoursProblem(candidate: {
  start: string;
  durationMin: number;
}): HoursProblem | null {
  const date = dayKey(candidate.start);
  const sessions = clinicHoursFor(date);
  if (!sessions.length) {
    return {
      reason: { key: "v.clinicClosedOn", vars: { day: formatDayName(date) } },
    };
  }
  const startMin = minutesSinceMidnight(candidate.start);
  const endMin = startMin + candidate.durationMin;

  // The appointment has to sit inside a single session. Spanning the gap
  // between the morning and the evening shift is not a long appointment,
  // it is one that runs through hours the clinic is shut.
  const fits = sessions.some(
    (h) => startMin >= h.open * 60 && endMin <= h.close * 60
  );
  if (fits) return null;

  return {
    reason: {
      key: "v.outsideHours",
      vars: {
        day: formatDayName(date),
        hours: sessions
          .map(
            (h) =>
              `${String(h.open).padStart(2, "0")}:00–${String(h.close).padStart(2, "0")}:00`
          )
          .join(" · "),
      },
    },
  };
}

/* ------------------------------------------------- clinician availability */

export interface WorkingDay {
  start: number;
  end: number;
  breakStart?: number;
  breakEnd?: number;
}
export type WorkingWeek = Record<number, WorkingDay | null>;

/**
 * Validates the window against the clinician's own rota — their working days,
 * their hours and their lunch break — on top of the clinic's opening hours.
 */
export function findAvailabilityProblem(
  week: WorkingWeek | undefined,
  doctorName: string,
  candidate: { start: string; durationMin: number }
): { reason: Reason } | null {
  if (!week) return null;
  const date = dayKey(candidate.start);
  const day = week[weekdayIndex(date)];
  if (!day) {
    // Long form: "Wed" + "s" reads as "Weds".
    return {
      reason: {
        key: "v.doctorDoesNotWork",
        vars: { doctor: doctorName, day: formatDayNameLong(date) },
      },
    };
  }
  const startMin = minutesSinceMidnight(candidate.start);
  const endMin = startMin + candidate.durationMin;
  const hhmm = (m: number) =>
    `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

  if (startMin < day.start || endMin > day.end) {
    return {
      reason: {
        key: "v.doctorWorksHours",
        vars: { doctor: doctorName, from: hhmm(day.start), to: hhmm(day.end) },
      },
    };
  }
  if (
    day.breakStart != null &&
    day.breakEnd != null &&
    startMin < day.breakEnd &&
    day.breakStart < endMin
  ) {
    return {
      reason: {
        key: "v.doctorBreak",
        vars: {
          doctor: doctorName,
          from: hhmm(day.breakStart),
          to: hhmm(day.breakEnd),
        },
      },
    };
  }
  return null;
}

/**
 * Free start times for a doctor on a date, at the configured granularity.
 * Respects the clinic's hours, the clinician's rota and existing bookings.
 *
 * `chair` matters: without it this would happily suggest a time the chair
 * is already taken, and the booking would then be refused on the click.
 * A suggestion that gets rejected when you accept it is worse than no
 * suggestion, so the chair is filtered here on the same rule that will
 * judge the save.
 */
export function availableSlots(
  appointments: Appointment[],
  doctorId: string,
  date: string,
  durationMin: number,
  ignoreId?: string,
  week?: WorkingWeek,
  doctorName = "This clinician",
  chair?: string
): string[] {
  const sessions = clinicHoursFor(date);
  if (!sessions.length) return [];

  const slots: string[] = [];
  // Each session is walked separately, so no offered slot ever straddles
  // the gap between them.
  for (const h of sessions)
  for (
    let m = h.open * 60;
    m + durationMin <= h.close * 60;
    m += slotMinutes()
  ) {
    const start = atMinutes(date, m);
    if (findAvailabilityProblem(week, doctorName, { start, durationMin })) continue;
    if (
      !findConflict(appointments, {
        id: ignoreId,
        doctorId,
        chair,
        start,
        durationMin,
      })
    ) {
      slots.push(start);
    }
  }
  return slots;
}
