"use client";

import * as React from "react";
import { dbConfigured } from "@/lib/db/client";
import { FIXTURE_SOURCE, type ReportSource } from "@/lib/analytics";
import { useAppointments } from "@/components/appointments/store";
import { usePatients } from "@/components/patients/store";
import { useBilling } from "@/components/payments/store";
import { usePlans } from "@/components/treatment-plans/store";
import {
  useDoctorsStore,
  useServicesStore,
} from "@/components/shell/admin-stores";

/**
 * What the reports screen reads the clinic from.
 *
 * All six reports took their figures from the fixtures, so a clinic
 * with a database saw a sample clinic's revenue, its cancellation rate
 * and its busiest treatments charted under its own name -- and nothing
 * on the page distinguished those from real ones.
 *
 * Two caveats are worth stating rather than smoothing over, and both
 * are in DATABASE.md.
 *
 * The range selector filters by date, which is honest, but the stores
 * hold everything the clinic has: "last 90 days" over a clinic two
 * months old is every record it owns. That is correct arithmetic and a
 * slightly odd label, and it stops being odd as the clinic accumulates
 * history.
 *
 * Revenue by clinician will be empty. The invoice does not name who
 * earned it -- the schema records who created it, which is a different
 * claim -- so there is nothing to attribute it by.
 */
export function useReportSource(): ReportSource {
  const { appointments } = useAppointments();
  const { patients } = usePatients();
  const { invoices } = useBilling();
  const { entries } = usePlans();
  const { items: clinicians } = useDoctorsStore();
  const { items: services } = useServicesStore();

  return React.useMemo(() => {
    if (!dbConfigured) return FIXTURE_SOURCE;

    return {
      invoices,
      appointments,
      patients,
      clinicians,
      services,
      plans: entries,
      today: new Date().toISOString().slice(0, 10),
    };
  }, [invoices, appointments, patients, clinicians, services, entries]);
}
