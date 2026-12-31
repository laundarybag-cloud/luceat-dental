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

/**
 * Session-aware id lookups.
 *
 * The fixture's own `doctorProfileById` / `catalogueById` cannot see a record
 * added this session, so anything that resolves an id — the appointment grid,
 * the detail drawer, an invoice line — would get `undefined` for a booking
 * made against one. Several of those call sites assert non-null, so this is
 * the difference between a new clinician working and the page throwing.
 */
export function useDoctorLookup() {
  const { items } = useDoctorsStore();
  return React.useCallback(
    (id: string) => items.find((d) => d.id === id),
    [items]
  );
}

export function useServiceLookup() {
  const { items } = useServicesStore();
  return React.useCallback(
    (id: string) => items.find((s) => s.id === id),
    [items]
  );
}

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
