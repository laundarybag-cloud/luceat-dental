import { db } from "./client";
import type { TreatmentPlan, TreatmentStep } from "@/lib/mock/patients";

/**
 * Treatment plans.
 *
 * A plan's steps are ordered by `position`, which is unique per plan in
 * the database. That uniqueness is why a step is never inserted at a
 * guessed position: two clinicians adding a step to the same plan would
 * both compute the same next number and one insert would fail. The
 * position is taken from what is already there, read immediately before
 * the insert, which narrows the window without closing it -- a genuine
 * fix needs the renumbering done in the database, and is noted in
 * DATABASE.md rather than pretended away here.
 *
 * Consent is cleared when the plan changes. 001 says why: consent is
 * given to the plan as a whole, so a plan that gains a step halfway is
 * not the plan that was consented to. This module enforces it on every
 * step change rather than leaving it to whichever screen remembers.
 */

type StoredStatus = NonNullable<TreatmentPlan["storedStatus"]>;
type StoredStepStatus = "pending" | "scheduled" | "completed" | "skipped";

const STEP_IN: Record<TreatmentStep["status"], StoredStepStatus> = {
  done: "completed",
  active: "scheduled",
  planned: "pending",
  skipped: "skipped",
};

const STEP_OUT: Record<StoredStepStatus, TreatmentStep["status"]> = {
  completed: "done",
  scheduled: "active",
  pending: "planned",
  skipped: "skipped",
};

type PlanRow = {
  id: string;
  patient_id: string;
  title: string;
  status: StoredStatus;
  consented_at: string | null;
  created_by: string | null;
  created_at: string;
  plan_steps:
    | {
        id: string;
        position: number;
        service_id: string | null;
        description: string;
        fdi: number | null;
        status: StoredStepStatus;
        appointment_id: string | null;
        price: string | number | null;
      }[]
    | null;
};

export interface LoadedPlan {
  plan: TreatmentPlan;
  patientId: string;
}

export async function listPlans(
  patientId?: string
): Promise<{ ok: true; plans: LoadedPlan[] } | { ok: false; error: string }> {
  let query = db()
    .from("treatment_plans")
    .select(
      "id, patient_id, title, status, consented_at, created_by, created_at, plan_steps(id, position, service_id, description, fdi, status, appointment_id, price)"
    )
    .order("created_at", { ascending: false });

  if (patientId) query = query.eq("patient_id", patientId);

  const { data, error } = await query;
  if (error) return { ok: false, error: error.message };

  return {
    ok: true,
    plans: ((data ?? []) as unknown as PlanRow[]).map((r) => ({
      patientId: r.patient_id,
      plan: {
        id: r.id,
        title: r.title,
        // The database does not say which clinician owns a plan; it
        // records who created it, which is not the same claim. Left
        // empty rather than presented as the treating dentist.
        doctorId: "",
        created: r.created_at.slice(0, 10),
        storedStatus: r.status,
        ...(r.consented_at ? { consentedAt: r.consented_at } : {}),
        steps: [...(r.plan_steps ?? [])]
          .sort((a, b) => a.position - b.position)
          .map(
            (st): TreatmentStep => ({
              id: st.id,
              name: st.description,
              serviceId: st.service_id ?? "",
              status: STEP_OUT[st.status],
              ...(st.appointment_id
                ? { appointmentId: st.appointment_id }
                : {}),
              // A step with no price is not a free step. The plan
              // builder reads the catalogue price when one is set; zero
              // here is what the database holds and nothing more.
              cost: st.price === null ? 0 : Number(st.price),
            })
          ),
      },
    })),
  };
}

export async function createPlan(draft: {
  patientId: string;
  title: string;
  createdBy?: string | null;
  steps: {
    description: string;
    serviceId?: string | null;
    fdi?: number | null;
    price?: number | null;
  }[];
}): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  if (!draft.title.trim()) return { ok: false, error: "a plan needs a title" };
  if (!draft.steps.length)
    return { ok: false, error: "a plan needs at least one step" };

  const { data, error } = await db()
    .from("treatment_plans")
    .insert({
      patient_id: draft.patientId,
      title: draft.title.trim(),
      created_by: draft.createdBy ?? null,
    })
    .select("id")
    .single();

  if (error) return { ok: false, error: error.message };
  const plan = data as { id: string };

  const { error: stepError } = await db()
    .from("plan_steps")
    .insert(
      draft.steps.map((st, i) => ({
        plan_id: plan.id,
        position: i + 1,
        description: st.description,
        service_id: st.serviceId ?? null,
        fdi: st.fdi ?? null,
        price: st.price ?? null,
      }))
    );

  if (stepError)
    return {
      ok: false,
      error: `the plan was created but its steps were refused: ${stepError.message}`,
    };

  return { ok: true, id: plan.id };
}

export async function setStepStatus(
  planId: string,
  stepId: string,
  status: TreatmentStep["status"]
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { error } = await db()
    .from("plan_steps")
    .update({ status: STEP_IN[status] })
    .eq("id", stepId);
  if (error) return { ok: false, error: error.message };

  // The plan the patient agreed to is no longer the plan in front of
  // them once a step's outcome changes, so the consent is cleared and
  // has to be taken again. Done here rather than in the screen, so a
  // screen that forgets cannot leave a stale consent standing.
  const { error: consentError } = await db()
    .from("treatment_plans")
    .update({ consented_at: null })
    .eq("id", planId);

  return consentError
    ? { ok: false, error: consentError.message }
    : { ok: true };
}

export async function setPlanStatus(
  planId: string,
  status: StoredStatus
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { error } = await db()
    .from("treatment_plans")
    .update({ status })
    .eq("id", planId);
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function recordConsent(
  planId: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { error } = await db()
    .from("treatment_plans")
    .update({ consented_at: new Date().toISOString(), status: "accepted" })
    .eq("id", planId);
  return error ? { ok: false, error: error.message } : { ok: true };
}
