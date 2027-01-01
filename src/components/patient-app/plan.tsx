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
import { Tile, SectionHeading, EmptyState, Skeleton, ScreenTitle, Figure } from "./ui";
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
      <ScreenTitle eyebrow={t("pa.plan.eyebrow")}>{t("pa.plan.title")}</ScreenTitle>

      {plans === null ? (
        <Skeleton className="h-44 w-full rounded-sheet" />
      ) : plans.length === 0 ? (
        <EmptyState
          icon={<ClipboardList />}
          tone="gold"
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
            <section key={plan.id} className="space-y-3.5">
              <div className="relative overflow-hidden rounded-sheet bg-forest-800 p-5 shadow-[0_4px_12px_rgba(18,60,53,0.12),0_24px_48px_-20px_rgba(18,60,53,0.45)]">
                <span
                  aria-hidden
                  className="pointer-events-none absolute -top-20 end-[-12%] size-60 rounded-pill bg-forest-500/30 blur-3xl"
                />
                <div className="relative flex items-end justify-between gap-4">
                  <div className="min-w-0">
                    <p className="truncate text-pa-label uppercase text-forest-200">{plan.title}</p>
                    {priced.length > 0 ? (
                      <Figure tone="white" label={t("pa.plan.estimate")} className="mt-2">
                        {fmt.money(estimate)}
                      </Figure>
                    ) : (
                      <p className="mt-2 text-pa-section text-white">
                        {t(`pa.planStatus.${plan.status}` as MessageKey)}
                      </p>
                    )}
                    <p className="mt-2 text-pa-small text-forest-200">
                      {t("pa.plan.steps", {
                        done: String(done), total: String(plan.steps.length),
                      })}
                    </p>
                  </div>
                  <ProgressRing done={done} total={plan.steps.length} />
                </div>
              </div>

              <ol className="space-y-2">
                {plan.steps.map((s) => {
                  const Icon = stepIcon[s.status] ?? Circle;
                  return (
                    <li key={s.id}>
                      <Tile className="flex items-center gap-3.5">
                        <span
                          className={
                            "inline-flex size-9 shrink-0 items-center justify-center rounded-pill [&_svg]:size-[1.125rem] " +
                            (s.status === "completed"
                              ? "bg-status-completed-bg text-status-completed"
                              : s.status === "scheduled"
                                ? "bg-status-confirmed-bg text-status-confirmed"
                                : "bg-warm-100 text-warm-600")
                          }
                        >
                          <Icon />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-pa-card text-ink">{s.description}</span>
                          <span className="mt-0.5 block text-pa-small text-ink-muted">
                            {t(`pa.stepStatus.${s.status}` as MessageKey)}
                          </span>
                        </span>
                        {s.price !== null ? (
                          <span className="shrink-0 text-pa-card text-forest-700">
                            {fmt.money(s.price)}
                          </span>
                        ) : null}
                      </Tile>
                    </li>
                  );
                })}
              </ol>

              {priced.length > 0 ? (
                <p className="rounded-[1.25rem] bg-warm-50 px-5 py-4 text-pa-small leading-relaxed text-ink-muted">
                  {t("pa.plan.estimateNote")}
                </p>
              ) : null}
            </section>
          );
        })
      )}
    </div>
  );
}

/**
 * How much of a plan is behind the patient.
 *
 * Drawn from the step counts the screen already has rather than from a
 * percentage the database stores, because the database stores no such
 * figure -- and a progress ring that is not derived from the steps
 * beneath it is a decoration that can disagree with them.
 */
function ProgressRing({ done, total }: { done: number; total: number }) {
  const pct = total === 0 ? 0 : Math.round((done / total) * 100);
  const r = 22;
  const c = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 56 56" className="size-14 shrink-0" role="img" aria-label={`${pct}%`}>
      <circle cx="28" cy="28" r={r} fill="none" stroke="var(--color-forest-600)" strokeWidth="6" />
      <circle
        cx="28" cy="28" r={r} fill="none"
        stroke="var(--color-forest-300)" strokeWidth="6" strokeLinecap="round"
        strokeDasharray={c} strokeDashoffset={c * (1 - pct / 100)}
        transform="rotate(-90 28 28)"
      />
      <text
        x="28" y="32" textAnchor="middle"
        className="fill-white text-[0.75rem] font-semibold"
      >
        {pct}%
      </text>
    </svg>
  );
}
