"use client";

/**
 * The treatment the dentist has proposed, step by step.
 *
 * The figure at the bottom is called an estimate and labelled as one,
 * because `plan_steps.price` is what the clinic expects a step to cost
 * and `invoices` is what it actually charged. Printing the first as
 * though it were the second is how a patient arrives expecting one
 * number and is handed another.
 */

import * as React from "react";
import { ClipboardList, Check, Circle, CalendarCheck, Minus } from "lucide-react";
import { useI18n } from "@/components/i18n/locale-context";
import { Tile, SectionHeading, EmptyState, Skeleton } from "./ui";
import { loadMyPlans, type MyPlan } from "@/lib/db/patient";
import type { MessageKey } from "@/lib/i18n";

const stepIcon: Record<string, React.ComponentType<{ className?: string }>> = {
  completed: Check,
  scheduled: CalendarCheck,
  skipped: Minus,
  pending: Circle,
};

export function MyPlanScreen() {
  const { t, fmt } = useI18n();
  const [plans, setPlans] = React.useState<MyPlan[] | null>(null);

  React.useEffect(() => {
    let live = true;
    void loadMyPlans().then((p) => { if (live) setPlans(p); });
    return () => { live = false; };
  }, []);

  return (
    <div className="space-y-6">
      <h1 className="text-display text-ink">{t("pa.plan.title")}</h1>

      {plans === null ? (
        <Skeleton className="h-40 w-full rounded-tile" />
      ) : plans.length === 0 ? (
        <EmptyState
          icon={<ClipboardList />}
          title={t("pa.plan.none")}
          body={t("pa.plan.noneBody")}
        />
      ) : (
        plans.map((plan) => {
          const done = plan.steps.filter((s) => s.status === "completed").length;
          // Steps the clinic has priced. A plan with three priced steps
          // and two it has not costed yet is not a plan that costs the
          // sum of three -- so the total says how many it covers.
          const priced = plan.steps.filter((s) => s.price !== null);
          const estimate = priced.reduce((sum, s) => sum + (s.price ?? 0), 0);

          return (
            <section key={plan.id} className="space-y-3">
              <SectionHeading>
                {plan.title}
              </SectionHeading>

              <div className="flex flex-wrap items-center gap-3 text-small text-ink-muted">
                <span className="rounded-pill bg-warm-100 px-3 py-1 font-semibold text-warm-700">
                  {t(`pa.planStatus.${plan.status}` as MessageKey)}
                </span>
                <span>
                  {t("pa.plan.steps", {
                    done: String(done), total: String(plan.steps.length),
                  })}
                </span>
              </div>

              <ol className="space-y-2">
                {plan.steps.map((s) => {
                  const Icon = stepIcon[s.status] ?? Circle;
                  return (
                    <li key={s.id}>
                      <Tile className="flex items-start gap-3">
                        <span
                          className={
                            "mt-0.5 shrink-0 [&_svg]:size-[1.125rem] " +
                            (s.status === "completed" ? "text-status-completed" : "text-ink-faint")
                          }
                        >
                          <Icon />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-card text-ink">{s.description}</span>
                          <span className="mt-0.5 block text-small text-ink-muted">
                            {t(`pa.stepStatus.${s.status}` as MessageKey)}
                          </span>
                        </span>
                        {s.price !== null ? (
                          <span className="shrink-0 text-small font-semibold text-forest-700">
                            {fmt.money(s.price)}
                          </span>
                        ) : null}
                      </Tile>
                    </li>
                  );
                })}
              </ol>

              {priced.length > 0 ? (
                <Tile className="space-y-1 bg-warm-50">
                  <div className="flex items-baseline justify-between">
                    <span className="text-small text-ink-muted">{t("pa.plan.estimate")}</span>
                    <span className="text-title text-ink">{fmt.money(estimate)}</span>
                  </div>
                  <p className="text-small leading-relaxed text-ink-faint">
                    {t("pa.plan.estimateNote")}
                  </p>
                </Tile>
              ) : null}
            </section>
          );
        })
      )}
    </div>
  );
}
