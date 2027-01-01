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
import { CalendarPlus, Stethoscope, Receipt, ClipboardList } from "lucide-react";
import { useI18n } from "@/components/i18n/locale-context";
import { usePatientAuth } from "./auth-context";
import { useClinic } from "./clinic-provider";
import { Tile, SectionHeading, EmptyState, Skeleton, StatusPill, Tap } from "./ui";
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
  const { zone, loading: clinicLoading } = useClinic();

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

  return (
    <div className="space-y-7">
      <h1 className="text-display text-ink">
        {t("pa.home.greeting", { name: firstName })}
      </h1>

      <section>
        <SectionHeading>{t("pa.home.next")}</SectionHeading>
        {appointments === null ? (
          <Skeleton className="h-32 w-full rounded-tile" />
        ) : next ? (
          <NextAppointment appointment={next} />
        ) : (
          <EmptyState
            icon={<CalendarPlus />}
            title={t("pa.home.none")}
            body={t("pa.home.noneBody")}
            action={
              <Link href="/my/book" className="mt-1 w-full max-w-[16rem]">
                <Tap size="md">{t("pa.home.bookNow")}</Tap>
              </Link>
            }
          />
        )}
      </section>

      <section>
        <div className="grid grid-cols-2 gap-3">
          <QuickLink href="/my/book" icon={<CalendarPlus />} labelKey="pa.home.bookNow" />
          <QuickLink href="/my/record" icon={<Stethoscope />} labelKey="pa.home.quickRecord" />
          <QuickLink href="/my/plan" icon={<ClipboardList />} labelKey="pa.home.quickPlan" />
          <QuickLink href="/my/invoices" icon={<Receipt />} labelKey="pa.home.quickInvoices" />
        </div>
      </section>

      <section>
        <SectionHeading>{t("pa.home.outstanding")}</SectionHeading>
        {invoices === null ? (
          <Skeleton className="h-20 w-full rounded-tile" />
        ) : (
          <Tile className="flex items-center justify-between">
            <span className="text-metric text-ink">
              {/* Rounded to the piastre and never below nought: an
                  overpayment is the clinic's business to refund, not a
                  negative number printed at a patient. */}
              {fmt.moneyPrecise(Math.max(0, outstanding))}
            </span>
            {outstanding <= 0 ? (
              <span className="text-small text-ink-muted">{t("pa.home.settled")}</span>
            ) : (
              <Link
                href="/my/invoices"
                className="text-small font-semibold text-forest-700 underline underline-offset-4"
              >
                {t("pa.common.seeAll")}
              </Link>
            )}
          </Tile>
        )}
      </section>
    </div>
  );
}

function NextAppointment({ appointment }: { appointment: MyAppointment }) {
  const { t, fmt } = useI18n();
  const away = daysAway(appointment.startsAt);
  const when =
    away === 0 ? t("pa.home.today")
    : away === 1 ? t("pa.home.tomorrow")
    : t("pa.home.inDays", { n: String(away) });

  return (
    <Tile className="space-y-3 border-forest-200 bg-gradient-to-br from-forest-50 to-warm-50">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-card text-forest-900">
            {appointment.serviceName ?? t("pa.nav.appointments")}
          </p>
          {appointment.dentistName ? (
            <p className="mt-0.5 text-small text-ink-muted">
              {t("pa.appts.with", { name: appointment.dentistName })}
            </p>
          ) : null}
        </div>
        <StatusPill
          status={appointment.status}
          label={t(`status.${appointment.status}` as MessageKey)}
        />
      </div>
      <div className="flex items-baseline gap-2">
        <span className="text-title text-forest-900">{fmt.time(appointment.startsAt)}</span>
        <span className="text-body text-ink-soft">{fmt.longDate(appointment.startsAt)}</span>
        <span className="ms-auto text-small font-semibold text-forest-700">{when}</span>
      </div>
      <Link
        href="/my/appointments"
        className="inline-block text-small font-semibold text-forest-700 underline underline-offset-4"
      >
        {t("pa.common.seeAll")}
      </Link>
    </Tile>
  );
}

function QuickLink({
  href, icon, labelKey,
}: { href: string; icon: React.ReactNode; labelKey: MessageKey }) {
  const { t } = useI18n();
  return (
    <Link
      href={href}
      className="flex flex-col gap-2 rounded-tile border border-line bg-surface p-4 shadow-card transition-colors hover:border-forest-200 hover:bg-forest-50"
    >
      <span className="text-forest-700 [&_svg]:size-5">{icon}</span>
      <span className="text-card text-ink">{t(labelKey)}</span>
    </Link>
  );
}
