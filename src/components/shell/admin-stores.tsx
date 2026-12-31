"use client";

import * as React from "react";
import { doctorProfiles, type DoctorProfile } from "@/lib/mock/doctors";
import { catalogue, type CatalogueEntry } from "@/lib/mock/catalogue";
import { staffUsers, type StaffUser } from "@/lib/mock/users";
import { useSessionCollection, type Collection } from "./session-collection";

/**
 * Session state for the three admin modules.
 *
 * Each is the same fixture-plus-session-edits collection, held here so the
 * list survives moving between screens. Session only: nothing is persisted
 * and a reload restores the fixture.
 */

const DoctorsCtx = React.createContext<Collection<DoctorProfile> | null>(null);
const ServicesCtx = React.createContext<Collection<CatalogueEntry> | null>(null);
const UsersCtx = React.createContext<Collection<StaffUser> | null>(null);

function use<T>(ctx: React.Context<Collection<T> | null>, name: string) {
  const value = React.useContext(ctx);
  if (!value) throw new Error(`${name} must be used inside AdminStoresProvider`);
  return value;
}

export const useDoctorsStore = () => use(DoctorsCtx, "useDoctorsStore");
export const useServicesStore = () => use(ServicesCtx, "useServicesStore");
export const useUsersStore = () => use(UsersCtx, "useUsersStore");

export function AdminStoresProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const doctors = useSessionCollection<DoctorProfile>(doctorProfiles);
  const services = useSessionCollection<CatalogueEntry>(catalogue);
  const users = useSessionCollection<StaffUser>(staffUsers);

  return (
    <DoctorsCtx.Provider value={doctors}>
      <ServicesCtx.Provider value={services}>
        <UsersCtx.Provider value={users}>{children}</UsersCtx.Provider>
      </ServicesCtx.Provider>
    </DoctorsCtx.Provider>
  );
}
