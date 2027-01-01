"use client";

/**
 * Reminders, such as they are.
 *
 * There is no notification table in this schema and no messaging
 * provider connected, so nothing is ever sent to a patient by SMS,
 * e-mail or push. What this screen shows is derived from the patient's
 * own appointments and invoices -- real facts, assembled here -- and it
 * says so at the top. The alternative was a bell icon with a badge on
 * it, which would have been a promise the clinic cannot keep.
 */

import * as React from "react";
import Link from "next/link";
import { Bell } from "lucide-react";
import { useI18n } from "@/components/i18n/locale-context";
import { useClinic } from "./clinic-provider";
import { Tile, SectionHeading, EmptyState, Skeleton, NotBuiltYet } from "./ui";
import {
  loadMyAppointments, loadMyInvoices,
  type MyAppointment, type MyInvoice,
} from "@/lib/db/patient";

export function NotificationsScreen() {
  const { t, fmt } = useI18n();
  const { zone, loading } = useClinic();
  const [appointments, setAppointments] = React.useState<MyAppointment[] | null>(null);
  const [invoices, setInvoices] = React.useState<MyInvoice[] | null>(null);

  React.useEffect(() => {
    if (loading) return;
    let live = true;
    void Promise.all([loadMyAppointments(zone), loadMyInvoices()]).then(([a, i]) => {
      if (!live) return;
      setAppointments(a);
      setInvoices(i);
    });
    return () => { live = false; };
  }, [zone, loading]);

  const items = React.useMemo(() => {
    if (!appointments || !invoices) return null;
    const now = Date.now();
    const out: { id: string; text: string; href: string }[] = [];

    for (const a of appointments) {
      if (Date.parse(a.instant) <= now) continue;
      if (a.status === "pending") {
        out.push({
          id: `p-${a.id}`,
          href: "/my/appointments",
          text: t("pa.notif.apptPending", { date: fmt.longDate(a.startsAt) }),
        });
      } else if (a.status === "confirmed") {
        out.push({
          id: `c-${a.id}`,
          href: "/my/appointments",
          text: t("pa.notif.apptSoon", { date: fmt.longDate(a.startsAt) }),
        });
      }
    }

    const owed = invoices
      .filter((i) => i.status !== "void" && i.status !== "draft")
      .reduce((sum, i) => sum + (i.total - i.paid), 0);
    if (owed > 0) {
      out.push({
        id: "owed",
        href: "/my/invoices",
        text: t("pa.notif.invoiceDue", { amount: fmt.moneyPrecise(owed) }),
      });
    }
    return out;
  }, [appointments, invoices, t, fmt]);

  return (
    <div className="space-y-6">
      <h1 className="text-display text-ink">{t("pa.notif.title")}</h1>

      <NotBuiltYet
        title={t("pa.notif.notBuilt")}
        body={t("pa.notif.notBuiltBody")}
      />

      <section>
        <SectionHeading>{t("pa.notif.title")}</SectionHeading>
        {items === null ? (
          <Skeleton className="h-20 w-full rounded-tile" />
        ) : items.length === 0 ? (
          <EmptyState icon={<Bell />} title={t("pa.notif.none")} />
        ) : (
          <ul className="space-y-2">
            {items.map((n) => (
              <li key={n.id}>
                <Link href={n.href}>
                  <Tile className="transition-colors hover:border-forest-200 hover:bg-forest-50">
                    <p className="text-body text-ink">{n.text}</p>
                  </Tile>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
