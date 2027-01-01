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
import { useI18n } from "@/components/i18n/locale-context";
import { useClinic } from "./clinic-provider";
import { Tile, SectionHeading, EmptyState, Skeleton, StatusPill, Tap } from "./ui";
import {
  loadMyAppointments, cancelAppointment, type MyAppointment,
} from "@/lib/db/patient";
import type { MessageKey } from "@/lib/i18n";
import { cn } from "@/lib/utils";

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
      <h1 className="text-display text-ink">{t("pa.appts.title")}</h1>

      <div role="tablist" className="flex gap-1 rounded-pill bg-warm-100 p-1">
        {(["upcoming", "past"] as const).map((key) => (
          <button
            key={key}
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={cn(
              "h-10 flex-1 rounded-pill text-small font-semibold transition-colors",
              tab === key ? "bg-surface text-ink shadow-card" : "text-ink-muted"
            )}
          >
            {t(key === "upcoming" ? "pa.appts.upcoming" : "pa.appts.past")}
          </button>
        ))}
      </div>

      {error ? (
        <p className="rounded-field border border-status-cancelled/30 bg-status-cancelled-bg px-4 py-3 text-small text-status-cancelled">
          {error}
        </p>
      ) : null}

      {all === null ? (
        <div className="space-y-3">
          <Skeleton className="h-28 w-full rounded-tile" />
          <Skeleton className="h-28 w-full rounded-tile" />
        </div>
      ) : shown.length === 0 ? (
        <EmptyState
          icon={<CalendarPlus />}
          title={t(tab === "upcoming" ? "pa.appts.none" : "pa.appts.nonePast")}
          action={
            tab === "upcoming" ? (
              <Link href="/my/book" className="mt-1 w-full max-w-[16rem]">
                <Tap size="md">{t("pa.home.bookNow")}</Tap>
              </Link>
            ) : undefined
          }
        />
      ) : (
        <ul className="space-y-3">
          {shown.map((a) => (
            <li key={a.id}>
              <Tile className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-card text-ink">
                      {a.serviceName ?? t("pa.nav.appointments")}
                    </p>
                    {a.dentistName ? (
                      <p className="mt-0.5 text-small text-ink-muted">
                        {t("pa.appts.with", { name: a.dentistName })}
                      </p>
                    ) : null}
                  </div>
                  <StatusPill status={a.status} label={t(`status.${a.status}` as MessageKey)} />
                </div>

                <p className="text-body text-ink-soft">
                  {fmt.longDate(a.startsAt)} · {fmt.time(a.startsAt)}
                </p>

                {a.status === "pending" ? (
                  <p className="text-small text-status-pending">{t("pa.appts.awaiting")}</p>
                ) : null}

                {tab === "upcoming" && ["pending", "confirmed"].includes(a.status) ? (
                  <div className="space-y-2 border-t border-line pt-3">
                    <p className="text-small text-ink-faint">{t("pa.appts.reschedule")}</p>
                    <Tap variant="danger" size="inline" onClick={() => setConfirming(a)}>
                      {t("pa.appts.cancel")}
                    </Tap>
                  </div>
                ) : null}
              </Tile>
            </li>
          ))}
        </ul>
      )}

      {confirming ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 p-4 sm:items-center"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-[26rem] space-y-4 rounded-sheet bg-surface p-6 shadow-overlay">
            <h2 className="text-title text-ink">{t("pa.appts.cancelConfirm")}</h2>
            <p className="text-body leading-relaxed text-ink-muted">{t("pa.appts.cancelBody")}</p>
            <p className="text-small text-ink-soft">
              {fmt.longDate(confirming.startsAt)} · {fmt.time(confirming.startsAt)}
            </p>
            <div className="flex gap-2">
              <Tap variant="secondary" onClick={() => setConfirming(null)} disabled={busy}>
                {t("pa.appts.cancelKeep")}
              </Tap>
              <Tap variant="danger" onClick={() => void doCancel()} disabled={busy}>
                {busy ? t("pa.appts.cancelling") : t("pa.appts.cancel")}
              </Tap>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
