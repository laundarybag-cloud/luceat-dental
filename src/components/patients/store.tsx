"use client";

import * as React from "react";
import { ALL_TEETH } from "@/lib/dental";
import { patientRecords, type PatientRecord } from "@/lib/mock/patients";
import { useI18n } from "@/components/i18n/locale-context";
import type { MessageKey } from "@/lib/i18n";
import { ageOn } from "@/lib/age";
import { TODAY } from "@/lib/now";

/**
 * In-memory patient register.
 *
 * Session state only, exactly like the appointment book: nothing is persisted
 * and no request is made, so a reload restores the fixture. `register` returns
 * a result the caller must handle rather than throwing, so the UI can never
 * report a save that did not happen.
 *
 * A patient added here has no profile page. The route is server-rendered from
 * the fixture, so `/patients/<new id>` would 404 — the register links only the
 * patients the backend would already know about, and says so for the rest.
 */

export interface Intake {
  name: string;
  dateOfBirth: string;
  gender: PatientRecord["gender"];
  phone: string;
  email: string;
  address: string;
  insurer: string;
  primaryDoctorId: string;
  allergies: string;
  conditions: string;
  medications: string;
}

export type RegisterResult =
  | { ok: true; patient: PatientRecord }
  | { ok: false; errors: Partial<Record<keyof Intake, MessageKey>> };

interface Store {
  /** The fixture plus anything added this session, newest first. */
  patients: PatientRecord[];
  /** Ids added this session — the register marks these and does not link them. */
  addedThisSession: Set<string>;
  register: (intake: Intake) => RegisterResult;
}

const Ctx = React.createContext<Store | null>(null);

export function usePatients() {
  const ctx = React.useContext(Ctx);
  if (!ctx) throw new Error("usePatients must be used inside PatientsProvider");
  return ctx;
}

/** Digits only, so "+20 100 123 4567" and "+201001234567" count as one number. */
const digits = (s: string) => s.replace(/\D/g, "");

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Free-text lines into a list. The intake sheet is typed by a receptionist,
 * so accept both a comma-separated line and one item per line.
 */
const splitList = (raw: string) =>
  raw
    .split(/[\n,]/)
    .map((s) => s.trim())
    .filter(Boolean);

/** Session-aware patient lookup — see the note on useDoctorLookup. */
export function usePatientLookup() {
  const { patients } = usePatients();
  return React.useCallback(
    (id: string) => patients.find((p) => p.id === id),
    [patients]
  );
}

export function PatientsProvider({ children }: { children: React.ReactNode }) {
  const { locale } = useI18n();
  const [added, setAdded] = React.useState<PatientRecord[]>([]);

  const patients = React.useMemo(
    () => [...added, ...patientRecords],
    [added]
  );

  const register = React.useCallback(
    (intake: Intake): RegisterResult => {
      const errors: Partial<Record<keyof Intake, MessageKey>> = {};

      const name = intake.name.trim();
      if (!name) errors.name = "v.patientName";

      // Optional on purpose: patients brought over from paper often have
      // only a name and a number, and a required field would be filled in
      // with something invented just to get past it.
      const dateOfBirth = intake.dateOfBirth.trim();
      if (dateOfBirth) {
        if (dateOfBirth > TODAY) errors.dateOfBirth = "v.dobFuture";
        else if (ageOn(dateOfBirth, TODAY) > 120)
          errors.dateOfBirth = "v.dobTooOld";
      }

      const phone = intake.phone.trim();
      if (!phone) errors.phone = "v.phoneRequired";
      else if (digits(phone).length < 7) errors.phone = "v.phoneShort";
      else if (
        patients.some((p) => digits(p.phone) === digits(phone))
      )
        errors.phone = "v.phoneTaken";

      const email = intake.email.trim();
      // Optional — plenty of patients give only a phone — but if it is there it
      // has to be reachable, and it has to be theirs alone.
      if (email && !EMAIL.test(email)) errors.email = "v.emailInvalid";
      else if (
        email &&
        patients.some((p) => p.email.toLowerCase() === email.toLowerCase())
      )
        errors.email = "v.emailTaken";

      if (!intake.primaryDoctorId) errors.primaryDoctorId = "v.clinicianRequired";

      if (Object.keys(errors).length) return { ok: false, errors };

      const seq = added.length + 1;
      const today = new Date().toISOString().slice(0, 10);

      const patient: PatientRecord = {
        id: `pt-new-${seq}`,
        // Same shape as the fixture refs so the column stays tabular.
        ref: `LD-${String(patientRecords.length + seq).padStart(4, "0")}`,
        name,
        // No photo on file: Avatar falls back to their initials.
        avatar: "",
        dateOfBirth: dateOfBirth || undefined,
        phone,
        email,
        gender: intake.gender,
        address: intake.address.trim(),
        insurer: intake.insurer.trim(),
        registered: today,
        // Nobody has treated them yet, whatever the receptionist typed.
        status: "new",
        primaryDoctorId: intake.primaryDoctorId,
        balance: 0,
        allergies: splitList(intake.allergies).map((substance) => ({
          substance,
          // The intake sheet records the substance; a clinician grades it.
          severity: "moderate",
          reaction: "",
        })),
        conditions: splitList(intake.conditions).map((condition) => ({
          name: condition,
          since: "",
        })),
        medications: splitList(intake.medications).map((med) => ({
          name: med,
          dose: "",
          reason: "",
        })),
        // A full healthy chart: every tooth present, nothing recorded.
        chart: ALL_TEETH.map((fdi) => ({ fdi, condition: "healthy" as const })),
        plans: [],
        prescriptions: [],
        documents: [],
        ledger: [],
        notes: [],
      };

      setAdded((all) => [patient, ...all]);
      return { ok: true, patient };
    },
    [added.length, patients]
  );

  const addedThisSession = React.useMemo(
    () => new Set(added.map((p) => p.id)),
    [added]
  );

  const value = React.useMemo(
    () => ({ patients, addedThisSession, register }),
    [patients, addedThisSession, register]
  );

  // `locale` is read so the provider re-renders on a language change; the
  // records themselves hold no copy.
  void locale;

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
