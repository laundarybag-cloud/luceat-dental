"use client";

import * as React from "react";
import type { Appointment, AppointmentStatus } from "@/lib/types";
import { weekAppointments } from "@/lib/mock/schedule";
import { findAvailabilityProblem, findConflict, findHoursProblem } from "@/lib/schedule";
import { useDoctorLookup } from "@/components/shell/admin-stores";
import { useI18n } from "@/components/i18n/locale-context";
import { dbConfigured } from "@/lib/db/client";
import { loadClinic, type ClinicShape } from "@/lib/db/clinic";
import {
  listAppointments,
  saveAppointment,
  setAppointmentStatus,
  type Refusal,
} from "@/lib/db/appointments";
import { TODAY } from "@/lib/now";
import { updateSettings, type DaySessions } from "@/lib/settings";

/**
 * In-memory appointment book.
 *
 * With no database configured this is session state only: nothing is
 * persisted, and a reload restores the fixture.
 *
 * With one configured it is the clinic's real diary, and the division of
 * labour changes. The rules -- opening hours, and a chair, a clinician or a
 * patient being in two places at once -- are enforced by the database, by
 * the constraints and triggers in 001 and 007. This store does not check
 * them again in live mode, deliberately. The local checks read the fixture's
 * opening hours and the fixture's rota, so they would be answering about a
 * different clinic: they could say a slot is free and the database then
 * refuse it, which is the one outcome worse than refusing it up front.
 *
 * Every mutation returns a result the caller must handle, so the UI can
 * never report a save that did not happen.
 */

export type MutationResult =
  | { ok: true; appointment: Appointment }
  | { ok: false; error: string };

export interface Draft {
  id?: string;
  patientId: string;
  doctorId: string;
  serviceId: string;
  /** The chair; defaults to the clinician's usual one when unset. */
  chair?: string;
  start: string;
  durationMin: number;
  notes?: string;
  status?: AppointmentStatus;
}

interface Store {
  appointments: Appointment[];
  save: (draft: Draft) => Promise<MutationResult>;
  setStatus: (
    id: string,
    status: AppointmentStatus
  ) => Promise<MutationResult>;
  reschedule: (
    id: string,
    start: string,
    doctorId?: string
  ) => Promise<MutationResult>;
  /**
   * Put an appointment back as it was, for Undo. In live mode this is a
   * real write: an undo that only repainted the screen would tell the
   * clinic a cancellation had been reversed while the database still had
   * it cancelled.
   */
  restore: (appointment: Appointment) => Promise<MutationResult>;
  /** True when this diary is the clinic's own, not the fixture. */
  live: boolean;
  loading: boolean;
  /** Set when a read was refused. An empty day and a refused read look
   *  identical on screen, and one of them is a lie. */
  error: string | null;
  /** The chairs the clinic actually has, for the pickers. */
  chairs: string[];
  /**
   * The clinic's own services when live. A service id is a foreign key,
   * so offering one from the fixture means the database refuses the
   * booking after reception has filled the whole form in.
   */
  liveServices: { id: string; name: string; durationMin: number; price: number }[];
}

const Ctx = React.createContext<Store | null>(null);

export function useAppointments() {
  const ctx = React.useContext(Ctx);
  if (!ctx) throw new Error("useAppointments must be used inside the provider");
  return ctx;
}

export function AppointmentsProvider({
  children,
  patients,
  services,
}: {
  children: React.ReactNode;
  patients: {
    id: string;
    name: string;
    avatar: string;
    dateOfBirth?: string;
    phone: string;
  }[];
  services: { id: string; name: string; durationMin: number }[];
}) {
  const { t, locale } = useI18n();
  const lookupDoctor = useDoctorLookup();
  const [appointments, setAppointments] = React.useState<Appointment[]>(
    dbConfigured ? [] : weekAppointments
  );
  const [clinic, setClinic] = React.useState<ClinicShape | null>(null);
  const [loading, setLoading] = React.useState(dbConfigured);
  const [error, setError] = React.useState<string | null>(null);

  const say = React.useCallback(
    (r: Refusal) => t(`diary.refused.${r.kind}` as Parameters<typeof t>[0]),
    [t]
  );

  React.useEffect(() => {
    if (!dbConfigured) return;
    let on = true;
    void (async () => {
      const shape = await loadClinic(locale === "ar" ? "ar" : "en");
      if (!on) return;
      if (!shape.ok) {
        setError(shape.error);
        setLoading(false);
        return;
      }
      setClinic(shape.clinic);

      // The hours strip, the grid's bounds and the chair pickers all read
      // the clinic settings, so pushing the real ones in here makes every
      // one of them true at once. Without this the diary draws the
      // fixture's 08:00-18:00 over a clinic the database opens at ten,
      // and offers chairs it does not own.
      const hours: Record<number, DaySessions> = {
        0: [], 1: [], 2: [], 3: [], 4: [], 5: [], 6: [],
      };
      for (const session of shape.clinic.opening) {
        // The grid works in whole hours. Rounding the close time up keeps
        // a clinic that shuts at 22:30 from losing its last half hour.
        hours[session.weekday] = [
          ...(hours[session.weekday] ?? []),
          {
            open: Math.floor(Number(session.opensAt.slice(0, 2))),
            close: Math.ceil(
              Number(session.closesAt.slice(0, 2)) +
                (Number(session.closesAt.slice(3, 5)) > 0 ? 1 : 0)
            ),
          },
        ];
      }
      updateSettings({
        name: shape.clinic.branch.name,
        hours,
        chairs: shape.clinic.chairs.map((c) => c.name),
      });

      // A generous window either side of the clinic's today: enough for
      // the month view to be whole, without dragging in years of history.
      const from = new Date(`${TODAY}T00:00:00.000Z`);
      from.setUTCDate(from.getUTCDate() - 45);
      const to = new Date(`${TODAY}T00:00:00.000Z`);
      to.setUTCDate(to.getUTCDate() + 120);

      const book = await listAppointments(
        shape.clinic.branch.timezone,
        locale === "ar" ? "ar" : "en",
        from.toISOString(),
        to.toISOString()
      );
      if (!on) return;
      if (book.ok) {
        setAppointments(book.appointments);
        setError(null);
      } else {
        setError(book.error);
      }
      setLoading(false);
    })();
    return () => {
      on = false;
    };
  }, [locale]);

  const chairNames = React.useMemo(
    () => (clinic ? clinic.chairs.map((c) => c.name) : []),
    [clinic]
  );

  /** A chair's id from the name the interface carries around. */
  const chairIdFor = React.useCallback(
    (name?: string) => clinic?.chairs.find((c) => c.name === name)?.id,
    [clinic]
  );

  const validate = React.useCallback(
    (
      list: Appointment[],
      candidate: {
        id?: string;
        doctorId: string;
        chair?: string;
        start: string;
        durationMin: number;
      }
    ): string | null => {
      const hours = findHoursProblem(candidate);
      if (hours) return t(hours.reason.key, hours.reason.vars);

      // The clinician's own rota: working days, hours and break.
      const doctor = lookupDoctor(candidate.doctorId);
      if (doctor && doctor.status !== "active") {
        return t(
          doctor.status === "leave" ? "v.doctorOnLeave" : "v.doctorInactive",
          { doctor: doctor.name }
        );
      }
      const rota = findAvailabilityProblem(
        doctor?.schedule,
        doctor?.name ?? t("common.thisClinician"),
        candidate
      );
      if (rota) return t(rota.reason.key, rota.reason.vars);

      const clash = findConflict(list, candidate);
      if (clash) return t(clash.reason.key, clash.reason.vars);
      return null;
    },
    [lookupDoctor, t]
  );

  const save = React.useCallback<Store["save"]>(
    async (draft) => {
      const catalogue =
        dbConfigured && clinic ? clinic.services : services;
      const service = catalogue.find((s) => s.id === draft.serviceId);
      const patient = patients.find((p) => p.id === draft.patientId);
      if (!service) return { ok: false, error: t("v.pickService") };
      if (!patient) return { ok: false, error: t("v.pickPatient") };

      if (dbConfigured) {
        if (!clinic) return { ok: false, error: t("diary.refused.unknown") };
        const chairId =
          chairIdFor(draft.chair) ??
          chairIdFor(lookupDoctor(draft.doctorId)?.room) ??
          clinic.chairs[0]?.id;
        if (!chairId) return { ok: false, error: t("diary.refused.unknown") };

        const result = await saveAppointment(
          {
            id: draft.id,
            patientId: draft.patientId,
            dentistId: draft.doctorId,
            serviceId: draft.serviceId,
            chairId,
            branchId: clinic.branch.id,
            start: draft.start,
            durationMin: draft.durationMin || service.durationMin,
            status: draft.status,
            notes: draft.notes,
          },
          clinic.branch.timezone,
          locale === "ar" ? "ar" : "en"
        );
        if (!result.ok) return { ok: false, error: say(result.refusal) };

        const saved = result.appointment;
        setAppointments((all) =>
          [...all.filter((a) => a.id !== saved.id), saved].sort((a, b) =>
            a.start.localeCompare(b.start)
          )
        );
        return { ok: true, appointment: saved };
      }


      // Falls back to the clinician's usual chair, so a booking made from a
      // screen that does not ask still occupies something real.
      const chair = draft.chair ?? lookupDoctor(draft.doctorId)?.room;

      const candidate = {
        id: draft.id,
        doctorId: draft.doctorId,
        chair,
        start: draft.start,
        durationMin: draft.durationMin || service.durationMin,
      };
      const error = validate(appointments, candidate);
      if (error) return { ok: false, error };

      const next: Appointment = {
        id: draft.id ?? `ap-new-${Date.now()}`,
        patient,
        doctorId: draft.doctorId,
        chair,
        service: service.name,
        serviceId: service.id,
        start: draft.start,
        durationMin: candidate.durationMin,
        status: draft.status ?? "pending",
        notes: draft.notes,
      };

      setAppointments((all) => {
        const without = draft.id ? all.filter((a) => a.id !== draft.id) : all;
        return [...without, next].sort((a, b) => a.start.localeCompare(b.start));
      });

      return { ok: true, appointment: next };
    },
    [
      appointments,
      lookupDoctor,
      patients,
      services,
      validate,
      t,
      clinic,
      chairIdFor,
      locale,
      say,
    ]
  );

  const setStatus = React.useCallback<Store["setStatus"]>(
    async (id, status) => {
      if (dbConfigured) {
        if (!clinic) return { ok: false, error: t("diary.refused.unknown") };
        const result = await setAppointmentStatus(
          id,
          status,
          clinic.branch.timezone,
          locale === "ar" ? "ar" : "en"
        );
        if (!result.ok) return { ok: false, error: say(result.refusal) };
        const saved = result.appointment;
        setAppointments((all) => all.map((a) => (a.id === id ? saved : a)));
        return { ok: true, appointment: saved };
      }

      const current = appointments.find((a) => a.id === id);
      if (!current) return { ok: false, error: t("v.apptNotFound") };

      // Re-activating a cancelled slot must re-check the chair.
      if (current.status === "cancelled" && status !== "cancelled") {
        const error = validate(appointments, { ...current, id });
        if (error) return { ok: false, error };
      }

      const next = { ...current, status };
      setAppointments((all) => all.map((a) => (a.id === id ? next : a)));
      return { ok: true, appointment: next };
    },
    [appointments, validate, t, clinic, locale, say]
  );

  const reschedule = React.useCallback<Store["reschedule"]>(
    async (id, start, doctorId) => {
      if (dbConfigured) {
        const current = appointments.find((a) => a.id === id);
        if (!current) return { ok: false, error: t("v.apptNotFound") };
        // A move is a booking again as far as the rules go, so it goes back
        // through the same path and the database checks it afresh.
        return save({
          id,
          patientId: current.patient.id,
          doctorId: doctorId ?? current.doctorId,
          serviceId: current.serviceId ?? "",
          chair: current.chair,
          start,
          durationMin: current.durationMin,
          status: current.status === "cancelled" ? "pending" : current.status,
          notes: current.notes,
        });
      }

      const current = appointments.find((a) => a.id === id);
      if (!current) return { ok: false, error: t("v.apptNotFound") };

      const candidate = {
        id,
        doctorId: doctorId ?? current.doctorId,
        start,
        durationMin: current.durationMin,
      };
      const error = validate(appointments, candidate);
      if (error) return { ok: false, error };

      const next: Appointment = {
        ...current,
        start,
        doctorId: candidate.doctorId,
        status: current.status === "cancelled" ? "pending" : current.status,
      };
      setAppointments((all) =>
        all
          .map((a) => (a.id === id ? next : a))
          .sort((x, y) => x.start.localeCompare(y.start))
      );
      return { ok: true, appointment: next };
    },
    [appointments, validate, t, save]
  );

  const restore = React.useCallback<Store["restore"]>(
    async (appointment) => {
      if (dbConfigured) {
        return save({
          id: appointment.id,
          patientId: appointment.patient.id,
          doctorId: appointment.doctorId,
          serviceId: appointment.serviceId ?? "",
          chair: appointment.chair,
          start: appointment.start,
          durationMin: appointment.durationMin,
          status: appointment.status,
          notes: appointment.notes,
        });
      }
      setAppointments((all) =>
        all
          .map((a) => (a.id === appointment.id ? appointment : a))
          .sort((x, y) => x.start.localeCompare(y.start))
      );
      return { ok: true, appointment };
    },
    [save]
  );

  const value = React.useMemo(
    () => ({
      appointments,
      save,
      setStatus,
      reschedule,
      restore,
      live: dbConfigured,
      loading,
      error,
      chairs: chairNames,
      liveServices: clinic?.services ?? [],
    }),
    [
      appointments,
      save,
      setStatus,
      reschedule,
      restore,
      loading,
      error,
      chairNames,
      clinic,
    ]
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
