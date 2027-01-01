import type { MessageKey } from "./i18n";
/**
 * Treatment plan domain logic.
 *
 * Pure functions over a plan, so totals and progress are computed in one
 * place rather than recalculated differently in each view.
 */
import type { TreatmentPlan, TreatmentStep } from "@/lib/mock/patients";

export type PlanStatus =
  | "not_started"
  | "in_progress"
  | "completed"
  | "stalled"
  // Stored on the plan, not derived from its steps.
  | "draft"
  | "proposed"
  | "abandoned";

export interface PlanSummary {
  total: number;
  invoiced: number;
  remaining: number;
  sessions: number;
  completed: number;
  scheduled: number;
  unscheduled: number;
  progress: number;
  status: PlanStatus;
  /** The next step that still needs an appointment. */
  nextUnscheduled?: TreatmentStep;
}

export function summarise(plan: TreatmentPlan): PlanSummary {
  const steps = plan.steps;
  const completed = steps.filter((s) => s.status === "done");
  // A skipped step is not coming, so it is not waiting to be booked and
  // it is not a gap in the plan's progress either. Counting it as
  // unscheduled would put it on the list of work still to arrange.
  const live = steps.filter((s) => s.status !== "skipped");
  const scheduled = live.filter((s) => s.status !== "done" && s.date);
  const unscheduled = live.filter((s) => s.status !== "done" && !s.date);

  // Cost follows the same rule: work the clinic decided against is not
  // money the patient owes.
  const total = live.reduce((sum, s) => sum + s.cost, 0);
  const invoiced = completed.reduce((sum, s) => sum + s.cost, 0);

  const derived: PlanStatus =
    completed.length === live.length
      ? "completed"
      : completed.length === 0
        ? "not_started"
        : // Work has started but nothing is booked to continue it.
          scheduled.length === 0
          ? "stalled"
          : "in_progress";

  /*
    A stored status wins where it says something the steps cannot. A
    draft or a proposal has not been agreed, and an abandoned plan is
    over however many of its steps were finished; the rest -- accepted,
    in progress, completed -- are the step pattern said twice, and the
    derived one is the more informative of the two.
  */
  const status: PlanStatus =
    plan.storedStatus === "draft" ||
    plan.storedStatus === "proposed" ||
    plan.storedStatus === "abandoned"
      ? plan.storedStatus
      : derived;

  return {
    total,
    invoiced,
    remaining: total - invoiced,
    sessions: live.length,
    completed: completed.length,
    scheduled: scheduled.length,
    unscheduled: unscheduled.length,
    progress: live.length ? (completed.length / live.length) * 100 : 0,
    status,
    nextUnscheduled: unscheduled[0],
  };
}

export const PLAN_STATUS_META: Record<
  PlanStatus,
  { labelKey: MessageKey; chip: string; hintKey: MessageKey }
> = {
  not_started: {
    labelKey: "plans.notStarted",
    chip: "bg-surface-sunken text-ink-soft",
    hintKey: "planStatus.not_started.hint",
  },
  in_progress: {
    labelKey: "plans.inProgress",
    chip: "bg-status-progress-bg text-status-progress",
    hintKey: "planStatus.in_progress.hint",
  },
  stalled: {
    labelKey: "plans.needsScheduling",
    chip: "bg-status-pending-bg text-status-pending",
    hintKey: "planStatus.stalled.hint",
  },
  completed: {
    labelKey: "status.completed",
    chip: "bg-status-completed-bg text-status-completed",
    hintKey: "planStatus.completed.hint",
  },
  draft: {
    labelKey: "plans.draft",
    chip: "bg-surface-sunken text-ink-muted",
    hintKey: "planStatus.draft.hint",
  },
  proposed: {
    labelKey: "plans.proposed",
    chip: "bg-status-pending-bg text-status-pending",
    hintKey: "planStatus.proposed.hint",
  },
  abandoned: {
    labelKey: "plans.abandoned",
    chip: "bg-surface-sunken text-ink-faint",
    hintKey: "planStatus.abandoned.hint",
  },
};

export const STEP_STATUS_META = {
  done: {
    labelKey: "stepStatus.done",
    chip: "bg-status-completed-bg text-status-completed",
  },
  active: {
    labelKey: "stepStatus.active",
    chip: "bg-status-checkedin-bg text-status-checkedin",
  },
  planned: {
    labelKey: "stepStatus.planned",
    chip: "bg-surface-sunken text-ink-soft",
  },
  skipped: {
    labelKey: "stepStatus.skipped",
    chip: "bg-surface-sunken text-ink-faint line-through",
  },
} as const;
