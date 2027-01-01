"use client";

/**
 * What the clinic has billed, and what is still owed.
 *
 * Paying from here is not offered, and the screen says so rather than
 * showing a disabled button: no payment provider is connected, and a
 * greyed-out "Pay now" reads as a temporary fault the patient should
 * wait out.
 */

import * as React from "react";
import { Receipt } from "lucide-react";
import { useI18n } from "@/components/i18n/locale-context";
import { Tile, SectionHeading, EmptyState, Skeleton, ScreenTitle, Figure } from "./ui";
import { loadMyInvoices, type MyInvoice } from "@/lib/db/patient";
import { cn } from "@/lib/utils";

export function MyInvoices() {
  const { t, fmt } = useI18n();
  const [invoices, setInvoices] = React.useState<MyInvoice[] | null>(null);

  React.useEffect(() => {
    let live = true;
    void loadMyInvoices().then((i) => { if (live) setInvoices(i); });
    return () => { live = false; };
  }, []);

  const outstanding = (invoices ?? [])
    .filter((i) => i.status !== "void" && i.status !== "draft")
    .reduce((sum, i) => sum + (i.total - i.paid), 0);

  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="space-y-6">
      <ScreenTitle eyebrow={t("pa.inv.eyebrow")}>{t("pa.inv.title")}</ScreenTitle>

      {invoices === null ? (
        <Skeleton className="h-40 w-full rounded-sheet" />
      ) : invoices.length === 0 ? (
        <EmptyState icon={<Receipt />} tone="warm" title={t("pa.inv.none")} body={t("pa.inv.noneBody")} />
      ) : (
        <>
          <Tile className="flex flex-col items-center gap-1 p-6 text-center">
            <Figure label={t("pa.inv.outstanding")} tone={outstanding > 0 ? "ink" : "forest"}>
              {fmt.moneyPrecise(Math.max(0, outstanding))}
            </Figure>
            {outstanding <= 0 ? (
              <span className="mt-3 rounded-pill bg-status-completed-bg px-3.5 py-1.5 text-pa-small font-semibold text-status-completed">
                {t("pa.home.settled")}
              </span>
            ) : null}
          </Tile>

          <section>
            <SectionHeading>{t("pa.inv.title")}</SectionHeading>
            <ul className="space-y-3">
              {invoices.map((inv) => {
                const owed = inv.total - inv.paid;
                const overdue =
                  owed > 0 && inv.dueOn !== null && inv.dueOn < today;
                return (
                  <li key={inv.id}>
                    <Tile className="space-y-3.5 p-5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-pa-card text-ink" dir="ltr">
                            {inv.number ?? inv.id.slice(0, 8)}
                          </p>
                          <p className="mt-0.5 text-pa-small text-ink-muted">
                            {fmt.longDate(`${inv.issuedOn}T00:00:00.000Z`)}
                          </p>
                        </div>
                        <span
                          className={cn(
                            "inline-flex shrink-0 items-center rounded-pill px-2.5 py-1 text-pa-label font-semibold",
                            owed <= 0
                              ? "bg-status-completed-bg text-status-completed"
                              : overdue
                                ? "bg-status-cancelled-bg text-status-cancelled"
                                : "bg-status-pending-bg text-status-pending"
                          )}
                        >
                          {owed <= 0
                            ? t("pa.inv.paid")
                            : overdue
                              ? t("pa.inv.overdue")
                              : t("pa.inv.outstanding")}
                        </span>
                      </div>

                      <ul className="space-y-1">
                        {inv.items.map((line) => (
                          <li key={line.id} className="flex items-baseline justify-between gap-3">
                            <span className="min-w-0 truncate text-pa-small text-ink-soft">
                              {line.description}
                              {line.quantity !== 1 ? ` ×${fmt.number(line.quantity)}` : ""}
                            </span>
                            <span className="shrink-0 text-pa-small tabular-nums text-ink">
                              {fmt.money(line.lineTotal)}
                            </span>
                          </li>
                        ))}
                      </ul>

                      <div className="space-y-1 border-t border-line pt-3">
                        <Line label={t("pa.inv.total")} value={fmt.moneyPrecise(inv.total)} />
                        <Line label={t("pa.inv.paid")} value={fmt.moneyPrecise(inv.paid)} />
                        {owed > 0 ? (
                          <Line
                            label={t("pa.inv.outstanding")}
                            value={fmt.moneyPrecise(owed)}
                            strong
                          />
                        ) : null}
                        {owed > 0 && inv.dueOn ? (
                          <p className="pt-1 text-pa-small text-ink-faint">
                            {t("pa.inv.due", {
                              date: fmt.dayMonth(`${inv.dueOn}T00:00:00.000Z`),
                            })}
                          </p>
                        ) : null}
                      </div>
                    </Tile>
                  </li>
                );
              })}
            </ul>
          </section>
        </>
      )}

      <p className="rounded-[1.25rem] bg-warm-50 px-5 py-4 text-center text-pa-small leading-relaxed text-ink-muted">
        {t("pa.inv.payAtClinic")} {t("pa.inv.payOnline")}
      </p>
    </div>
  );
}

function Line({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="text-pa-small text-ink-muted">{label}</span>
      <span className={cn("text-pa-small tabular-nums", strong ? "font-semibold text-ink" : "text-ink-soft")}>
        {value}
      </span>
    </div>
  );
}
