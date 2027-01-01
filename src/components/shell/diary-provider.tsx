"use client";

import * as React from "react";
import { AppointmentsProvider } from "@/components/appointments/store";
import { usePatients } from "@/components/patients/store";
import { useServicesStore } from "./admin-stores";

/**
 * The clinic's diary, mounted once for the whole app.
 *
 * `AppointmentsProvider` needs the patient register and the catalogue,
 * which are both above it in the shell, so this only exists to hand
 * them over -- the provider itself cannot call those hooks, because it
 * is what the diary screen used to be wrapped in and would then have
 * required them to be mounted in a particular order.
 *
 * One provider, not one per screen: the dashboard, the reports and the
 * diary all read the same appointments, and three providers would mean
 * three reads of the same table and three answers that could differ.
 */
export function DiaryProvider({ children }: { children: React.ReactNode }) {
  const { patients } = usePatients();
  const { items: services } = useServicesStore();
  return (
    <AppointmentsProvider patients={patients} services={services}>
      {children}
    </AppointmentsProvider>
  );
}
