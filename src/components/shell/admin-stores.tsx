"use client";

import * as React from "react";
import { doctorProfiles, type DoctorProfile } from "@/lib/mock/doctors";
import { catalogue, type CatalogueEntry } from "@/lib/mock/catalogue";
import { staffUsers, type StaffUser } from "@/lib/mock/users";
import { useSessionCollection, type Collection } from "./session-collection";
import { useLiveCollection } from "./live-collection";
import { dbConfigured } from "@/lib/db/client";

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

/**
 * How the live read went, for the screens that show these lists.
 *
 * Without this a refused read and an empty clinic look the same: both
 * draw an empty page. One of them means the clinic has no services
 * recorded; the other means the list on screen is not the clinic's.
 */
const LoadCtx = React.createContext<{
  live: boolean;
  loading: boolean;
  error: string | null;
}>({ live: false, loading: false, error: null });

export const useAdminLoad = () => React.useContext(LoadCtx);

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
  // Both collections are built either way, because a hook cannot be
  // called conditionally. The live pair makes no request when there is
  // no database, so the demo costs nothing.
  const sessionDoctors = useSessionCollection<DoctorProfile>(doctorProfiles);
  const sessionServices = useSessionCollection<CatalogueEntry>(catalogue);
  const live = useLiveCollection();
  const sessionUsers = useSessionCollection<StaffUser>(staffUsers);

  const doctors = dbConfigured ? live.doctors : sessionDoctors;
  const services = dbConfigured ? live.services : sessionServices;
  const users = dbConfigured ? live.users : sessionUsers;

  const load = React.useMemo(
    () => ({ live: dbConfigured, loading: live.loading, error: live.error }),
    [live.loading, live.error]
  );

  return (
    <LoadCtx.Provider value={load}>
    <DoctorsCtx.Provider value={doctors}>
      <ServicesCtx.Provider value={services}>
        <UsersCtx.Provider value={users}>{children}</UsersCtx.Provider>
      </ServicesCtx.Provider>
    </DoctorsCtx.Provider>
    </LoadCtx.Provider>
  );
}
