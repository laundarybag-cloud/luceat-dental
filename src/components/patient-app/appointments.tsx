"use client";

/**
 * What the patient has booked, and what they have had.
 *
 * Cancelling is here and rescheduling is not, and that is a decision
 * rather than an omission: moving a confirmed booking means taking an
 * hour the clinic has already planned around, which the clinic has not
 * agreed to. Cancel and book again is the same two taps and leaves the
 * freed hour where everybody can see it.
 */

import * as React from "react";
import Link from "next/link";
import { CalendarPlus } from "lucide-react";
import { motion } from "motion/react";
import { useI18n } from "@/components/i18n/locale-context";
import { useClinic } from "./clinic-provider";
import {
  Tile, EmptyState, Skeleton, StatusPill, Tap, ScreenTitle, SegmentedControl,
} from "./ui";
import {
  loadMyAppointments, cancelAppointment, type MyAppointment,
} from "@/lib/db/patient";
import type { MessageKey } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** The stripe down the side of a card, by what the booking is doing. */
const EDGE: Record<string, string> = {
  pending: "bg-status-pending",
  confirmed: "bg-status-confirmed",
  checked_in: "bg-status-checkedin",
  in_progress: "bg-status-progress",
  completed: "bg-status-completed",
  cancelled: "bg-status-cancelled",
  no_show: "bg-status-noshow",
};

export function MyAppointments() {
  const { t, fmt } = useI18n();
  const { zone, loading } = useClinic();

  const [all, setAll] = React.useState<MyAppointment[] | null>(null);
  const [tab, setTab] = React.useState<"upcoming" | "past">("upcoming");
  const [confirming, setConfirming] = React.useState<MyAppointment | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const reload = React.useCallback(() => {
    void loadMyAppointments(zone).then(setAll);
  }, [zone]);

  React.useEffect(() => {
    if (loading) return;
    let live = true;
    void loadMyAppointments(zone).then((a) => { if (live) setAll(a); });
    return () => { live = false; };
  }, [zone, loading]);

  const { upcoming, past } = React.useMemo(() => {
    const now = Date.now();
    const list = all ?? [];
    return {
      // "Coming up" means still going to happen, so a cancelled booking
      // next week belongs in the history rather than the plan.
      upcoming: list
        .filter((a) => Date.parse(a.instant) > now && !["cancelled", "no_show"].includes(a.status))
        .sort((x, y) => Date.parse(x.instant) - Date.parse(y.instant)),
      past: list
        .filter((a) => Date.parse(a.instant) <= now || ["cancelled", "no_show"].includes(a.status))
        .sort((x, y) => Date.parse(y.instant) - Date.parse(x.instant)),
    };
  }, [all]);

  const doCancel = async () => {
    if (!confirming) return;
    setBusy(true);
    setError(null);
    const r = await cancelAppointment(confirming.id);
    setBusy(false);
    setConfirming(null);
    if (!r.ok) { setError(t((r.reason ?? "pa.appts.cancelFailed") as MessageKey)); return; }
    reload();
  };

  const shown = tab === "upcoming" ? upcoming : past;

  return (
    <div className="space-y-6">
      <ScreenTitle eyebrow={t("pa.appts.eyebrow")}>{t("pa.appts.title")}</ScreenTitle>

      <SegmentedControl
        label={t("pa.appts.title")}
        value={tab}
        onChange={setTab}
        options={[
          { value: "upcoming", label: t("pa.appts.upcoming") },
          { value: "past", label: t("pa.appts.past") },
        ]}
      />

      {error ? (
        <p className="rounded-[1.25rem] bg-status-cancelled-bg px-4 py-3 text-pa-small text-status-cancelled">
          {error}
        </p>
      ) : null}

      {all === null ? (
        <div className="space-y-3">
          <Skeleton className="h-36 w-full rounded-[1.25rem]" />
          <Skeleton className="h-36 w-full rounded-[1.25rem]" />
        </div>
      ) : shown.length === 0 ? (
        <EmptyState
          icon={<CalendarPlus />}
          tone="forest"
          title={t(tab === "upcoming" ? "pa.appts.none" : "pa.appts.nonePast")}
          body={tab === "upcoming" ? t("pa.home.noneBody") : undefined}
          action={
            tab === "upcoming" ? (
              <Link href="/my/book" className="block">
                <Tap size="md">{t("pa.home.bookNow")}</Tap>
              </Link>
            ) : undefined
          }
        />
      ) : (
        <ul className="space-y-3">
          {shown.map((a, i) => (
            <motion.li
              key={a.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, delay: Math.min(i, 5) * 0.05, ease: [0.22, 1, 0.36, 1] }}
            >
              {/*
                The stripe carries the status as a colour down the whole
                card, so a list is readable as a shape before a word of
                it is read. The pill still spells it out -- colour alone
                is not a label, and two of these seven greens differ by
                less than somebody glancing at a phone will catch.
              */}
              <Tile className="relative overflow-hidden ps-5">
                <span
                  aria-hidden
                  className={cn(
                    "absolute inset-y-0 start-0 w-1.5",
                    EDGE[a.status] ?? "bg-warm-300"
                  )}
                />
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-pa-card text-ink">
                      {a.serviceName ?? t("pa.nav.appointments")}
                    </p>
                    {a.dentistName ? (
                      <p className="mt-0.5 truncate text-pa-small text-ink-muted">
                        {t("pa.appts.with", { name: a.dentistName })}
                      </p>
                    ) : null}
                  </div>
                  <StatusPill status={a.status} label={t(`status.${a.status}` as MessageKey)} />
                </div>

                <div className="mt-3.5 flex items-end gap-3">
                  <span className="text-pa-figure tabular-nums text-forest-800" data-metric>
                    {fmt.time(a.startsAt)}
                  </span>
                  <span className="pb-1 text-pa-small text-ink-muted">
                    {fmt.longDate(a.startsAt)}
                  </span>
                </div>

                {a.status === "pending" ? (
                  <p className="mt-2 text-pa-small text-status-pending">{t("pa.appts.awaiting")}</p>
                ) : null}

                {tab === "upcoming" && ["pending", "confirmed"].includes(a.status) ? (
                  <div className="mt-4 space-y-2.5 border-t border-line pt-3.5">
                    <p className="text-pa-small text-ink-faint">{t("pa.appts.reschedule")}</p>
                    <Tap variant="danger" size="inline" onClick={() => setConfirming(a)}>
                      {t("pa.appts.cancel")}
                    </Tap>
                  </div>
                ) : null}
              </Tile>
            </motion.li>
          ))}
        </ul>
      )}

      {confirming ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-forest-950/40 p-0 backdrop-blur-sm sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          {/*
            A sheet that comes up from the bottom edge on a phone, which
            is where a thumb already is, and a centred card once there
            is room for one.
          */}
          <motion.div
            initial={{ y: 40, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
            className="w-full max-w-[26rem] space-y-4 rounded-t-sheet bg-surface p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-overlay sm:rounded-sheet sm:pb-6"
          >
            <span aria-hidden className="mx-auto block h-1 w-10 rounded-pill bg-warm-300 sm:hidden" />
            <h2 className="text-pa-title text-ink">{t("pa.appts.cancelConfirm")}</h2>
            <p className="text-pa-body leading-relaxed text-ink-muted">{t("pa.appts.cancelBody")}</p>
            <p className="rounded-[0.875rem] bg-warm-50 px-4 py-3 text-pa-small text-ink-soft">
              {fmt.longDate(confirming.startsAt)} · {fmt.time(confirming.startsAt)}
            </p>
            <div className="flex gap-2.5 pt-1">
              <Tap variant="secondary" onClick={() => setConfirming(null)} disabled={busy}>
                {t("pa.appts.cancelKeep")}
              </Tap>
              <Tap variant="danger" onClick={() => void doCancel()} disabled={busy}>
                {busy ? t("pa.appts.cancelling") : t("pa.appts.cancel")}
              </Tap>
            </div>
          </motion.div>
        </div>
      ) : null}
    </div>
  );
}
