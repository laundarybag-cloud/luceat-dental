"use client";

import * as React from "react";
import { dbConfigured } from "@/lib/db/client";
import { useAuth } from "@/components/auth/auth-context";
import {
  createPlan,
  listPlans,
  recordConsent,
  setPlanStatus,
  setStepStatus,
} from "@/lib/db/plans";
import { summarise } from "@/lib/treatment";
import { planIndex, type PlanIndexEntry } from "@/lib/mock/treatment-plans";
import { patientRecords, type TreatmentStep } from "@/lib/mock/patients";
import { usePatients } from "@/components/patients/store";

/**
 * Every treatment plan in the clinic.
 *
 * The plans screen indexed the fixtures at import, so with a database
 * connected it listed a sample clinic's plans, their value and their
 * stalled count above a clinic that may have none at all. The index is
 * now built from whichever set is real.
 *
 * A plan is shown with its patient, and a plan read from the database
 * belongs to a patient read from the database: pairing a real plan with
 * the fixture patient that happens to share its position would put a
 * stranger's name on somebody's treatment.
 */

type Result = { ok: true } | { ok: false; error: string };

export interface PlansStore {
  entries: PlanIndexEntry[];
  live: boolean;
  loading: boolean;
  error: string | null;
  add: (draft: {
    patientId: string;
    title: string;
    steps: {
      description: string;
      serviceId?: string | null;
      fdi?: number | null;
      price?: number | null;
    }[];
  }) => Promise<Result>;
  markStep: (
    planId: string,
    stepId: string,
    status: TreatmentStep["status"]
  ) => Promise<Result>;
  consent: (planId: string) => Promise<Result>;
  abandon: (planId: string) => Promise<Result>;
}

const Ctx = React.createContext<PlansStore | null>(null);

export function usePlans() {
  const value = React.useContext(Ctx);
  if (!value) throw new Error("usePlans must be used inside PlansProvider");
  return value;
}

const notLive: Result = { ok: false, error: "there is no database connected" };

export function PlansProvider({ children }: { children: React.ReactNode }) {
  const { staff } = useAuth();
  const { patients } = usePatients();
  const [entries, setEntries] = React.useState<PlanIndexEntry[]>(
    dbConfigured ? [] : planIndex
  );
  const [loading, setLoading] = React.useState(dbConfigured);
  const [error, setError] = React.useState<string | null>(null);

  const reload = React.useCallback(async () => {
    if (!dbConfigured) return;
    const result = await listPlans();
    if (!result.ok) {
      setError(result.error);
      setLoading(false);
      return;
    }
    setError(null);
    setEntries(
      result.plans.flatMap(({ plan, patientId }) => {
        const patient = patients.find((p) => p.id === patientId);
        // A plan whose patient has not been read yet is held back
        // rather than shown against nobody. The next read brings both.
        if (!patient) return [];
        return [
          {
            plan,
            patient,
            summary: summarise(plan),
            // The database records who created the plan, not who is
            // treating it. Neither is shown as the treating dentist.
            doctorName: "",
          },
        ];
      })
    );
    setLoading(false);
  }, [patients]);

  React.useEffect(() => {
    void reload();
  }, [reload]);

  const after = React.useCallback(
    async (result: Result): Promise<Result> => {
      if (result.ok) await reload();
      return result;
    },
    [reload]
  );

  const value = React.useMemo<PlansStore>(
    () => ({
      entries,
      live: dbConfigured,
      loading,
      error,
      add: async (draft) => {
        if (!dbConfigured) return notLive;
        const result = await createPlan({ ...draft, createdBy: staff?.id });
        return after(result.ok ? { ok: true } : result);
      },
      markStep: async (planId, stepId, status) => {
        if (!dbConfigured) return notLive;
        return after(await setStepStatus(planId, stepId, status));
      },
      consent: async (planId) => {
        if (!dbConfigured) return notLive;
        return after(await recordConsent(planId));
      },
      abandon: async (planId) => {
        if (!dbConfigured) return notLive;
        return after(await setPlanStatus(planId, "abandoned"));
      },
    }),
    [entries, loading, error, after, staff?.id]
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** The fixture patients, for the demo's own plan screens. */
export const demoPatients = patientRecords;
