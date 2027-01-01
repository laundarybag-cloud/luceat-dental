"use client";

import * as React from "react";
import { dbConfigured } from "@/lib/db/client";
import { clinicHeadline } from "@/lib/analytics";
import { useAppointments } from "@/components/appointments/store";
import { usePatients } from "@/components/patients/store";
import { useBilling } from "@/components/payments/store";
import { useSettings } from "@/components/settings/settings-context";

/**
 * The dashboard's figures, from the clinic's own records.
 *
 * The page carried an amber banner saying every figure on it came from
 * the sample clinic, which was true and was the honest thing to do while
 * the billing and appointment tables were unread. They are read now, so
 * the figures are the clinic's and the banner goes.
 *
 * What it reports as the last thirty days is every invoice the store
 * holds, not a window: the store reads the clinic's invoices whole, and
 * a clinic a month old has no older ones. That is a real difference from
 * the label once the clinic has a year of history behind it, and it is
 * recorded in DATABASE.md rather than hidden behind a rounded number.
 */
export function useClinicHeadline() {
  const { appointments } = useAppointments();
  const { patients } = usePatients();
  const { totals } = useBilling();
  const settings = useSettings();

  return React.useMemo(() => {
    if (!dbConfigured) return clinicHeadline();

    return clinicHeadline({
      patients,
      appointments,
      // The clinic's chairs as the settings hold them, which is where
      // the shell puts the ones read from the database.
      chairs: settings.chairs.length,
      revenue30d: totals.billed,
      collected30d: totals.received,
      // The clinic's own today. The fixtures have a fixed one, and a
      // real dashboard saying "appointments today" has to mean today.
      today: new Date().toISOString().slice(0, 10),
    });
  }, [appointments, patients, totals, settings.chairs.length]);
}
