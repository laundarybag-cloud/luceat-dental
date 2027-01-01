"use client";

/**
 * The clinic's own details, read once for the whole patient app.
 *
 * One provider rather than one read per screen. The booking screen, the
 * home screen and the clinic page all need the branch's timezone, and
 * three reads would mean three answers that could differ by a reload --
 * which, for a timezone, means three different opinions about when an
 * appointment is.
 */

import * as React from "react";
import {
  loadClinicBasics, loadClinicians, loadTreatments,
  type ClinicBasics, type Clinician, type Treatment,
} from "@/lib/db/patient";
import { applySettings } from "@/lib/settings";

interface Value {
  loading: boolean;
  clinic: ClinicBasics | null;
  treatments: Treatment[];
  clinicians: Clinician[];
  /** The branch's zone, or UTC until the clinic has answered. */
  zone: string;
  reload: () => void;
}

const Ctx = React.createContext<Value | null>(null);

export function useClinic() {
  const ctx = React.useContext(Ctx);
  if (!ctx) throw new Error("useClinic must be used inside <ClinicProvider>");
  return ctx;
}

export function ClinicProvider({ children }: { children: React.ReactNode }) {
  const [loading, setLoading] = React.useState(true);
  const [clinic, setClinic] = React.useState<ClinicBasics | null>(null);
  const [treatments, setTreatments] = React.useState<Treatment[]>([]);
  const [clinicians, setClinicians] = React.useState<Clinician[]>([]);
  const [tick, setTick] = React.useState(0);

  React.useEffect(() => {
    let live = true;
    setLoading(true);
    void Promise.all([loadClinicBasics(), loadTreatments(), loadClinicians()])
      .then(([b, t, c]) => {
        if (!live) return;
        setClinic(b);
        setTreatments(t);
        setClinicians(c);
        setLoading(false);
        /*
          Hand the clinic's name and currency to the settings store, which
          is what `useI18n().fmt.money` and the brand lockup read. Without
          this the patient app prints the fixture's name and dollars over
          a real Egyptian practice -- the same fault 015 fixed on the
          clinic side, which would otherwise have been reintroduced here
          in full.
        */
        if (b) applySettings({ name: b.name, currency: b.currency });
      });
    return () => { live = false; };
  }, [tick]);

  const value = React.useMemo<Value>(
    () => ({
      loading, clinic, treatments, clinicians,
      zone: clinic?.timezone ?? "UTC",
      reload: () => setTick((n) => n + 1),
    }),
    [loading, clinic, treatments, clinicians]
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
