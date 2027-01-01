"use client";

/**
 * Booking, in four questions asked one at a time.
 *
 * The clinic's own booking form is a single dense dialog, which is right
 * for a receptionist who fills one in forty times a day. A patient books
 * twice a year, so each decision gets the screen to itself and the one
 * before it stays visible as a line of text.
 *
 * The free times come from `free_slots` (018) rather than being worked
 * out here, and the instants it returns are handed straight back to
 * `request_appointment` without being rebuilt from what was displayed.
 * That is the one step where a time zone could go wrong twice and cancel
 * itself out on the developer's machine, and be two hours off in Cairo.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronLeft, ChevronRight, Users } from "lucide-react";
import { motion } from "motion/react";
import { useI18n } from "@/components/i18n/locale-context";
import { useClinic } from "./clinic-provider";
import {
  Tile, SectionHeading, Chip, Tap, Stepper, EmptyState, Skeleton, Avatar, ServiceIcon,
  ScreenTitle,
} from "./ui";
import {
  loadFreeSlots, requestAppointment,
  type Slot, type Treatment, type Clinician,
} from "@/lib/db/patient";
import type { MessageKey } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const HORIZON_DAYS = 21;

/** Calendar dates at the clinic, starting today. */
function daysAhead(zone: string, count: number): string[] {
  const out: string[] = [];
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit",
  });
  for (let i = 0; i < count; i++) {
    out.push(fmt.format(new Date(Date.now() + i * 86_400_000)));
  }
  return out;
}

export function BookingFlow() {
  const { t, fmt, isRtl } = useI18n();
  const router = useRouter();
  const { clinic, treatments, clinicians, zone, loading } = useClinic();

  const [step, setStep] = React.useState(0);
  const [service, setService] = React.useState<Treatment | null>(null);
  const [clinician, setClinician] = React.useState<Clinician | null>(null);
  const [day, setDay] = React.useState<string | null>(null);
  const [slot, setSlot] = React.useState<Slot | null>(null);

  const [slots, setSlots] = React.useState<Slot[] | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<MessageKey | null>(null);
  const [done, setDone] = React.useState(false);

  const days = React.useMemo(() => daysAhead(zone, HORIZON_DAYS), [zone]);

  // Reload the day's free times whenever any input to them changes.
  React.useEffect(() => {
    if (!service || !day) { setSlots(null); return; }
    let live = true;
    setSlots(null);
    void loadFreeSlots(service.id, day, zone, clinician?.id ?? null).then((s) => {
      if (live) setSlots(s);
    });
    return () => { live = false; };
  }, [service, day, clinician, zone]);

  const steps = [
    t("pa.book.step1"), t("pa.book.step2"), t("pa.book.step3"), t("pa.book.step4"),
  ];

  const submit = async () => {
    if (!service || !slot) return;
    setBusy(true);
    setError(null);
    const r = await requestAppointment(service.id, slot.dentistId, slot.instant);
    setBusy(false);
    if (!r.ok) {
      setError((r.reason ?? "pa.book.err.generic") as MessageKey);
      // The slot list is stale the moment a booking is refused for being
      // taken, so it is dropped rather than left showing an hour that
      // has just gone.
      setSlot(null);
      setSlots(null);
      setStep(2);
      if (service && day) {
        void loadFreeSlots(service.id, day, zone, clinician?.id ?? null).then(setSlots);
      }
      return;
    }
    setDone(true);
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-9 w-40" />
        <Skeleton className="h-2 w-full rounded-pill" />
        <Skeleton className="h-20 w-full rounded-[1.25rem]" />
        <Skeleton className="h-20 w-full rounded-[1.25rem]" />
        <Skeleton className="h-20 w-full rounded-[1.25rem]" />
      </div>
    );
  }

  if (done) {
    return (
      /*
        The tick is drawn once, growing, and then left alone. A
        confirmation that keeps animating reads as something still
        working; this one has finished, and the screen should look
        finished with it.
      */
      <div className="flex flex-col items-center gap-7 py-10 text-center">
        <motion.span
          initial={{ scale: 0.5, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: "spring", stiffness: 260, damping: 18 }}
          className="relative flex size-24 items-center justify-center"
        >
          <span aria-hidden className="absolute inset-0 rounded-pill bg-forest-100" />
          <span aria-hidden className="absolute -inset-4 rounded-pill border border-forest-100" />
          <span aria-hidden className="absolute -inset-8 rounded-pill border border-forest-50" />
          <Check className="relative size-11 text-forest-700" strokeWidth={2.4} />
        </motion.span>
        <div>
          <h1 className="text-pa-display text-ink">{t("pa.book.done")}</h1>
          <p className="mx-auto mt-2.5 max-w-[34ch] text-pa-body leading-relaxed text-ink-muted">
            {t("pa.book.doneBody")}
          </p>
        </div>
        <Tap onClick={() => router.push("/my/appointments")} size="lg" className="max-w-[18rem]">
          {t("pa.nav.appointments")}
        </Tap>
      </div>
    );
  }

  const Back = isRtl ? ChevronRight : ChevronLeft;

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-3">
        {step > 0 ? (
          <button
            type="button"
            onClick={() => { setStep(step - 1); setError(null); }}
            aria-label={t("pa.book.back")}
            className="mt-1 inline-flex size-11 shrink-0 items-center justify-center rounded-pill bg-surface text-ink-soft shadow-lift transition-transform active:scale-95"
          >
            <Back className="size-5" />
          </button>
        ) : null}
        <div className="min-w-0 flex-1">
          <ScreenTitle
            eyebrow={t("pa.book.stepOf", { n: String(step + 1), total: String(steps.length) })}
          >
            {steps[step]}
          </ScreenTitle>
        </div>
      </div>

      <Stepper steps={steps} current={step} />

      <Chosen
        service={service}
        clinician={clinician}
        day={day}
        slot={slot}
        step={step}
      />

      {error ? (
        <p className="rounded-[1.25rem] bg-status-cancelled-bg px-4 py-3.5 text-pa-small text-status-cancelled">
          {t(error)}
        </p>
      ) : null}

      {step === 0 ? (
        <section>
          {/* The screen's own title is the step's name, so repeating it
              here was the same four words twice, 40px apart. */}
          {treatments.length === 0 ? (
            <EmptyState title={t("pa.record.empty")} />
          ) : (
            <ul className="space-y-2">
              {treatments.map((s) => (
                <li key={s.id}>
                  <button
                    type="button"
                    onClick={() => { setService(s); setSlot(null); setStep(1); }}
                    className="flex w-full items-center gap-3.5 rounded-[1.25rem] bg-surface p-3.5 text-start shadow-lift transition-all duration-200 ease-[var(--ease-out-soft)] hover:shadow-float active:scale-[0.98]"
                  >
                    <ServiceIcon category={s.category} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-pa-card text-ink">{s.nameAr}</span>
                      <span className="mt-0.5 block truncate text-pa-small text-ink-muted">
                        {t("pa.book.minutes", { n: String(s.durationMin) })}
                      </span>
                    </span>
                    <span className="shrink-0 text-pa-small font-semibold text-forest-700">
                      {s.price > 0 ? fmt.money(s.price) : t("pa.book.noPrice")}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}

      {step === 1 ? (
        <section>
          <ul className="space-y-2.5">
            <li>
              <ClinicianRow
                label={t("pa.book.anyClinician")}
                icon={<Users />}
                onClick={() => { setClinician(null); setSlot(null); setStep(2); }}
                selected={clinician === null}
              />
            </li>
            {clinicians.map((c) => (
              <li key={c.id}>
                <ClinicianRow
                  label={c.fullName}
                  avatar={{ name: c.fullName, photo: c.photo }}
                  sub={c.specialty ?? undefined}
                  onClick={() => { setClinician(c); setSlot(null); setStep(2); }}
                  selected={clinician?.id === c.id}
                />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {step === 2 ? (
        <section className="space-y-5">
          <div>
            <SectionHeading>{t("pa.book.pickDay")}</SectionHeading>
            <DayStrip days={days} value={day} onPick={(d) => { setDay(d); setSlot(null); }} />
          </div>

          {day ? (
            <div>
              <SectionHeading>{t("pa.book.pickTime")}</SectionHeading>
              {slots === null ? (
                <div className="flex flex-wrap gap-2">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <Skeleton key={i} className="h-12 w-[4.75rem] rounded-pill" />
                  ))}
                </div>
              ) : slots.length === 0 ? (
                <EmptyState
                  title={
                    clinic && isClosedOn(clinic.sessions, day)
                      ? t("pa.book.closed")
                      : t("pa.book.noSlots")
                  }
                />
              ) : (
                <div className="flex flex-wrap gap-2">
                  {uniqueByTime(slots).map((s) => (
                    <Chip
                      key={s.instant}
                      selected={slot?.instant === s.instant}
                      onClick={() => setSlot(s)}
                    >
                      {fmt.time(s.clinicTime)}
                    </Chip>
                  ))}
                </div>
              )}
            </div>
          ) : null}

          {slot ? <Tap size="lg" onClick={() => setStep(3)}>{t("pa.book.next")}</Tap> : null}
        </section>
      ) : null}

      {step === 3 && service && slot ? (
        <section className="space-y-4">
          <SectionHeading>{t("pa.book.summary")}</SectionHeading>
          <Tile className="space-y-3 p-5">
            <Row label={t("pa.book.step1")} value={service.nameAr} />
            <Row
              label={t("pa.book.step2")}
              value={
                clinicians.find((c) => c.id === slot.dentistId)?.fullName ??
                t("pa.book.anyClinician")
              }
            />
            <Row label={t("pa.book.step3")} value={`${fmt.longDate(slot.clinicTime)} · ${fmt.time(slot.clinicTime)}`} />
            <Row
              label={t("pa.inv.total")}
              value={service.price > 0 ? fmt.money(service.price) : t("pa.book.noPrice")}
            />
          </Tile>
          <p className="rounded-[1.25rem] bg-warm-50 px-4 py-3.5 text-pa-small leading-relaxed text-ink-muted">
            {t("pa.book.priceNote")}
          </p>
          <Tap size="lg" onClick={() => void submit()} disabled={busy}>
            {busy ? t("pa.book.sending") : t("pa.book.confirm")}
          </Tap>
        </section>
      ) : null}
    </div>
  );
}

/**
 * Several clinicians can be free at the same minute, and `free_slots`
 * returns a row for each so the app knows who to book. The patient is
 * choosing an hour, not a row, so the list is collapsed -- and the first
 * one wins, which is stable because the function orders by clinician.
 */
function uniqueByTime(slots: Slot[]): Slot[] {
  const seen = new Set<string>();
  return slots.filter((s) => {
    if (seen.has(s.instant)) return false;
    seen.add(s.instant);
    return true;
  });
}

function isClosedOn(sessions: { weekday: number }[], day: string): boolean {
  // `day` is a plain calendar date, so it is read as UTC deliberately:
  // there is no time of day in it to shift.
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  return !sessions.some((s) => s.weekday === weekday);
}

function Chosen({
  service, clinician, day, slot, step,
}: {
  service: Treatment | null;
  clinician: Clinician | null;
  day: string | null;
  slot: Slot | null;
  step: number;
}) {
  const { t, fmt } = useI18n();
  const lines: string[] = [];
  if (step > 0 && service) lines.push(service.nameAr);
  if (step > 1) lines.push(clinician?.fullName ?? t("pa.book.anyClinician"));
  if (step > 2 && slot) lines.push(`${fmt.longDate(slot.clinicTime)} · ${fmt.time(slot.clinicTime)}`);
  else if (step > 2 && day) lines.push(fmt.longDate(`${day}T00:00:00.000Z`));
  if (lines.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {lines.map((line, i) => (
        <span
          key={line + i}
          className="rounded-pill bg-warm-100 px-3 py-1.5 text-pa-small text-ink-soft"
        >
          {line}
        </span>
      ))}
    </div>
  );
}

function ClinicianRow({
  label, sub, onClick, selected, avatar, icon,
}: {
  label: string;
  sub?: string;
  onClick: () => void;
  selected?: boolean;
  /** The clinician this row is for, when it is for one. */
  avatar?: { name: string; photo: string | null };
  /** Used instead, for the row that is not a person. */
  icon?: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-3.5 rounded-[1.25rem] p-3.5 text-start shadow-lift transition-all duration-200 ease-[var(--ease-out-soft)] active:scale-[0.98]",
        selected
          ? "bg-forest-50 ring-2 ring-forest-400"
          : "bg-surface hover:shadow-float"
      )}
    >
      {avatar ? (
        <Avatar name={avatar.name} photo={avatar.photo} />
      ) : icon ? (
        <span className="inline-flex size-[3.25rem] shrink-0 items-center justify-center rounded-pill bg-warm-200 text-warm-700 [&_svg]:size-6">
          {icon}
        </span>
      ) : null}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-pa-card text-ink">{label}</span>
        {sub ? <span className="mt-0.5 block truncate text-pa-small text-ink-muted">{sub}</span> : null}
      </span>
      <Check
        className={cn(
          "size-5 shrink-0 transition-opacity",
          selected ? "text-forest-700 opacity-100" : "opacity-0"
        )}
      />
    </button>
  );
}

function DayStrip({
  days, value, onPick,
}: { days: string[]; value: string | null; onPick: (d: string) => void }) {
  const { locale } = useI18n();
  const weekday = new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" });
  const dayNum = new Intl.DateTimeFormat(locale, { day: "numeric", timeZone: "UTC" });

  return (
    <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
      {days.map((d) => {
        const at = new Date(`${d}T00:00:00Z`);
        const on = value === d;
        return (
          <button
            key={d}
            type="button"
            onClick={() => onPick(d)}
            aria-pressed={on}
            className={cn(
              "flex h-[4.75rem] w-[3.75rem] shrink-0 flex-col items-center justify-center gap-1.5 rounded-[1.125rem] transition-all duration-200 ease-[var(--ease-out-soft)] active:scale-[0.96]",
              on
                ? "bg-forest-800 text-white shadow-[0_4px_10px_rgba(18,60,53,0.18),0_12px_26px_-10px_rgba(18,60,53,0.5)]"
                : "bg-surface text-ink-soft shadow-lift"
            )}
          >
            <span className={cn("text-pa-label uppercase", on ? "text-forest-200" : "text-ink-faint")}>
              {weekday.format(at)}
            </span>
            <span className="text-pa-section tabular-nums">{dayNum.format(at)}</span>
          </button>
        );
      })}
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <span className="shrink-0 text-pa-small text-ink-muted">{label}</span>
      <span className="text-end text-pa-card text-ink">{value}</span>
    </div>
  );
}
