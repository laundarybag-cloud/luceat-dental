"use client";

/**
 * The first screen after signing in.
 *
 * It answers the three questions a patient actually opens this app to
 * ask -- when am I next in, what do I owe, where is my record -- and
 * nothing else. The clinic suite's dashboard is a wall of figures
 * because somebody sits in front of it all day; this is looked at for
 * eight seconds in a lift.
 */

import * as React from "react";
import Link from "next/link";
import { CalendarPlus, Stethoscope, Receipt, ClipboardList, ArrowLeft } from "lucide-react";
import { motion } from "motion/react";
import { useI18n } from "@/components/i18n/locale-context";
import { usePatientAuth } from "./auth-context";
import { useClinic } from "./clinic-provider";
import { Tile, SectionHeading, Skeleton, StatusPill, Tap, Figure, TINTS } from "./ui";
import {
  loadMyAppointments, loadMyInvoices,
  type MyAppointment, type MyInvoice,
} from "@/lib/db/patient";
import type { MessageKey } from "@/lib/i18n";

/** Days between today and a date, on the clinic's clock. */
function daysAway(clinicTime: string): number {
  const then = new Date(clinicTime);
  const now = new Date();
  const a = Date.UTC(then.getUTCFullYear(), then.getUTCMonth(), then.getUTCDate());
  const b = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.round((a - b) / 86_400_000);
}

export function PatientHome() {
  const { t, fmt } = useI18n();
  const { patient } = usePatientAuth();
  const { zone, clinic, loading: clinicLoading } = useClinic();

  const [appointments, setAppointments] = React.useState<MyAppointment[] | null>(null);
  const [invoices, setInvoices] = React.useState<MyInvoice[] | null>(null);

  React.useEffect(() => {
    if (clinicLoading) return;
    let live = true;
    void Promise.all([loadMyAppointments(zone), loadMyInvoices()]).then(([a, i]) => {
      if (!live) return;
      setAppointments(a);
      setInvoices(i);
    });
    return () => { live = false; };
  }, [zone, clinicLoading]);

  const next = React.useMemo(() => {
    if (!appointments) return null;
    const now = Date.now();
    return (
      appointments
        .filter((a) => ["pending", "confirmed"].includes(a.status))
        .filter((a) => Date.parse(a.instant) > now)
        .sort((x, y) => Date.parse(x.instant) - Date.parse(y.instant))[0] ?? null
    );
  }, [appointments]);

  // What is still owed, across every invoice that is not void. A refund
  // is already a negative payment in the data, so this is one sum.
  const outstanding = React.useMemo(() => {
    if (!invoices) return 0;
    return invoices
      .filter((i) => i.status !== "void" && i.status !== "draft")
      .reduce((sum, i) => sum + (i.total - i.paid), 0);
  }, [invoices]);

  const firstName = (patient?.fullName ?? "").split(" ")[0] ?? "";
  // The clinic's own name, never the shipped one. Until it answers the
  // line is simply absent, which is better than a placeholder clinic.
  const clinicName = clinic?.name ?? "";

  return (
    <motion.div
      className="space-y-8"
      initial="hidden"
      animate="shown"
      variants={{ shown: { transition: { staggerChildren: 0.07 } } }}
    >
      {/*
        The greeting and the next visit are one block, not two. They are
        the same thought -- hello, here is where you stand -- and when
        they were separate cards the screen opened on a bare line of text
        over an empty white box, which is the part that felt like a form
        rather than an app.
      */}
      <Rise>
        <section className="relative overflow-hidden rounded-sheet bg-forest-800 p-5 shadow-[0_4px_12px_rgba(18,60,53,0.12),0_24px_48px_-20px_rgba(18,60,53,0.45)]">
          {/*
            Light falling across the panel from the top corner, drawn
            rather than photographed. A flat block of green at this size
            is a painted wall; one that is a shade lighter where the
            light lands has a surface.
          */}
          <span
            aria-hidden
            className="pointer-events-none absolute -top-24 end-[-15%] size-72 rounded-pill bg-forest-500/35 blur-3xl"
          />
          <span
            aria-hidden
            className="pointer-events-none absolute -bottom-20 start-[-20%] size-64 rounded-pill bg-forest-900/50 blur-3xl"
          />

          <div className="relative">
            <p className="text-pa-label uppercase text-forest-200">{clinicName}</p>
            <h1 className="mt-2 text-pa-hero text-white">
              {t("pa.home.greeting", { name: firstName })}
            </h1>

            <div className="mt-6">
              <p className="mb-2 text-pa-label uppercase text-forest-200">{t("pa.home.next")}</p>
              {appointments === null ? (
                <Skeleton className="h-32 w-full rounded-[1.25rem] bg-forest-700" />
              ) : next ? (
                <NextAppointment appointment={next} />
              ) : (
                /* Still the honest line -- the clinic has nothing
                   booked. It is only dressed for the panel it sits in. */
                <div className="rounded-[1.25rem] bg-forest-900/40 p-5 text-center ring-1 ring-inset ring-forest-400/30">
                  <p className="text-pa-section text-white">{t("pa.home.none")}</p>
                  <p className="mx-auto mt-1.5 max-w-[32ch] text-pa-small leading-relaxed text-forest-200">
                    {t("pa.home.noneBody")}
                  </p>
                  <Link href="/my/book" className="mt-5 inline-block w-full max-w-[17rem]">
                    <Tap variant="onDark">{t("pa.home.bookNow")}</Tap>
                  </Link>
                </div>
              )}
            </div>
          </div>
        </section>
      </Rise>

      <Rise>
        <div className="grid grid-cols-2 gap-3">
          <QuickLink href="/my/book" icon={<CalendarPlus />} labelKey="pa.home.bookNow" tone="forest" />
          <QuickLink href="/my/record" icon={<Stethoscope />} labelKey="pa.home.quickRecord" tone="mauve" />
          <QuickLink href="/my/plan" icon={<ClipboardList />} labelKey="pa.home.quickPlan" tone="gold" />
          <QuickLink href="/my/invoices" icon={<Receipt />} labelKey="pa.home.quickInvoices" tone="warm" />
        </div>
      </Rise>

      <Rise>
        <section>
          <SectionHeading>{t("pa.home.outstanding")}</SectionHeading>
          {invoices === null ? (
            <Skeleton className="h-28 w-full rounded-[1.25rem]" />
          ) : (
            <Tile className="flex items-end justify-between gap-4 p-5">
              {/* Rounded to the piastre and never below nought: an
                  overpayment is the clinic's business to refund, not a
                  negative number printed at a patient. */}
              <Figure label={t("pa.home.outstanding")}>
                {fmt.moneyPrecise(Math.max(0, outstanding))}
              </Figure>
              {outstanding <= 0 ? (
                <span className="rounded-pill bg-forest-50 px-3.5 py-1.5 text-pa-small font-semibold text-forest-700">
                  {t("pa.home.settled")}
                </span>
              ) : (
                <Link
                  href="/my/invoices"
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-pill bg-forest-800 px-4 py-2.5 text-pa-small font-semibold text-white shadow-[0_8px_20px_-8px_rgba(18,60,53,0.45)] transition-transform active:scale-95"
                >
                  {t("pa.common.seeAll")}
                  <ArrowLeft className="size-4 rtl:rotate-180" />
                </Link>
              )}
            </Tile>
          )}
        </section>
      </Rise>
    </motion.div>
  );
}

/** One block of the page, arriving a beat after the one above it. */
function Rise({ children }: { children: React.ReactNode }) {
  return (
    <motion.div
      variants={{
        hidden: { opacity: 0, y: 14 },
        shown: { opacity: 1, y: 0, transition: { duration: 0.45, ease: [0.22, 1, 0.36, 1] } },
      }}
    >
      {children}
    </motion.div>
  );
}

function NextAppointment({ appointment }: { appointment: MyAppointment }) {
  const { t, fmt } = useI18n();
  const away = daysAway(appointment.startsAt);
  const when =
    away === 0 ? t("pa.home.today")
    : away === 1 ? t("pa.home.tomorrow")
    : t("pa.home.inDays", { n: String(away) });

  /*
    A white card inside the green panel rather than more green on green.
    The time is the largest thing on the screen because it is the one
    fact a patient opens this app to check, and everything else on the
    card is placed around it.
  */
  return (
    <div className="rounded-[1.25rem] bg-white p-4 shadow-[0_8px_24px_-8px_rgba(8,32,28,0.4)]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-pa-card text-ink">
            {appointment.serviceName ?? t("pa.nav.appointments")}
          </p>
          {appointment.dentistName ? (
            <p className="mt-0.5 truncate text-pa-small text-ink-muted">
              {t("pa.appts.with", { name: appointment.dentistName })}
            </p>
          ) : null}
        </div>
        <StatusPill
          status={appointment.status}
          label={t(`status.${appointment.status}` as MessageKey)}
        />
      </div>

      <div className="mt-4 flex items-end gap-3 border-t border-line pt-4">
        <span className="text-pa-figure tabular-nums text-forest-800" data-metric>
          {fmt.time(appointment.startsAt)}
        </span>
        <span className="pb-1 text-pa-small text-ink-muted">
          {fmt.longDate(appointment.startsAt)}
        </span>
        <span className="ms-auto shrink-0 rounded-pill bg-forest-50 px-3 py-1.5 text-pa-small font-semibold text-forest-700">
          {when}
        </span>
      </div>

      <Link
        href="/my/appointments"
        className="mt-3 inline-flex items-center gap-1.5 text-pa-small font-semibold text-forest-700"
      >
        {t("pa.common.seeAll")}
        <ArrowLeft className="size-3.5 rtl:rotate-180" />
      </Link>
    </div>
  );
}

/**
 * One of the four places a patient goes from the home screen.
 *
 * Each gets a tint of its own, taken from the palette the clinic
 * already has. Four outlined boxes with identical grey icons told the
 * eye nothing about which was which; four colours mean the third one is
 * found without reading.
 */
function QuickLink({
  href, icon, labelKey, tone,
}: {
  href: string;
  icon: React.ReactNode;
  labelKey: MessageKey;
  tone: keyof typeof TINTS;
}) {
  const { t } = useI18n();
  return (
    <Link
      href={href}
      className="group flex flex-col gap-3.5 rounded-[1.25rem] bg-surface p-4 shadow-lift transition-transform duration-200 ease-[var(--ease-out-soft)] active:scale-[0.97]"
    >
      <span
        className={`inline-flex size-[3.25rem] items-center justify-center rounded-[1.125rem] transition-transform duration-300 group-hover:-rotate-3 group-hover:scale-105 [&_svg]:size-6 ${TINTS[tone]}`}
      >
        {icon}
      </span>
      <span className="text-pa-card text-ink">{t(labelKey)}</span>
    </Link>
  );
}
