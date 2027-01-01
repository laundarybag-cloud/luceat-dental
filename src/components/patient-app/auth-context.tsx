"use client";

/**
 * Who is signed in to the patient app, and whether the clinic has a file
 * for them yet.
 *
 * The clinic side (components/auth/auth-context.tsx) answers one
 * question: is this login a member of staff? This answers two, because a
 * patient's account and a patient's file are separate things and the gap
 * between them is the whole sign-up flow:
 *
 *   signed-out    nobody is here.
 *   registering   the login exists -- Google, Apple or an e-mail address
 *                 -- and there is no patient row behind it yet. This is
 *                 not an error state. It is a person who has just made an
 *                 account and has not told us their name.
 *   signed-in     there is a file, and it is theirs.
 *
 * `current_patient()` is what answers the second question, and it is
 * asked rather than inferred. Reading `patients` directly would look
 * equivalent -- row level security returns a patient their own row -- but
 * it is not: a member of staff reading the same table gets the whole
 * register, and would be handed somebody else's file as "theirs".
 */

import * as React from "react";
import type { Session, User } from "@supabase/supabase-js";
import { db, dbConfigured, enabledProviders } from "@/lib/db/client";

export interface PatientIdentity {
  id: string;
  fullName: string;
  phone: string;
  email: string | null;
  dateOfBirth: string | null;
  gender: string | null;
  address: string | null;
  emergencyName: string | null;
  emergencyPhone: string | null;
  /** The clinic's own file number, once it has issued one. */
  reference: string | null;
  /** Set once somebody at the clinic has confirmed who this is. */
  verified: boolean;
}

export type PatientAuthStatus =
  | "unconfigured"
  | "loading"
  | "signed-out"
  | "registering"
  | "signed-in";

export type Provider = "google" | "apple";

export interface SignUpDetails {
  fullName: string;
  phone: string;
  dateOfBirth?: string;
  gender?: string;
}

interface Value {
  status: PatientAuthStatus;
  user: User | null;
  patient: PatientIdentity | null;
  /** Each resolves to an error message, or null when it worked. */
  signIn: (email: string, password: string) => Promise<string | null>;
  createAccount: (email: string, password: string) => Promise<string | null>;
  signInWith: (provider: Provider) => Promise<string | null>;
  completeRegistration: (details: SignUpDetails) => Promise<string | null>;
  updateDetails: (patch: Partial<SignUpDetails> & {
    email?: string; address?: string;
    emergencyName?: string; emergencyPhone?: string;
  }) => Promise<string | null>;
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
}

const Ctx = React.createContext<Value | null>(null);

export function usePatientAuth() {
  const ctx = React.useContext(Ctx);
  if (!ctx) throw new Error("usePatientAuth must be used inside <PatientAuthProvider>");
  return ctx;
}

/** The file behind the current login, or null when there is not one yet. */
async function loadPatient(): Promise<PatientIdentity | null> {
  const { data, error } = await db().rpc("current_patient");
  if (error) return null;
  const row = Array.isArray(data) ? data[0] : data;
  if (!row || !row.id) return null;
  return {
    id: row.id,
    fullName: row.full_name,
    phone: row.phone,
    email: row.email ?? null,
    dateOfBirth: row.date_of_birth ?? null,
    gender: row.gender ?? null,
    address: row.address ?? null,
    emergencyName: row.emergency_name ?? null,
    emergencyPhone: row.emergency_phone ?? null,
    reference: row.reference ?? null,
    verified: Boolean(row.verified_at),
  };
}

/**
 * Supabase answers in English prose, and the patient app is Arabic.
 *
 * Returning `error.message` straight to the screen was the fault that
 * showed a patient `Email address "…" is invalid` in the middle of an
 * Arabic form. Worse than the language: those sentences are written for
 * whoever is building the app, not for whoever is using it. "User
 * already registered" tells a developer what the API did and tells a
 * patient nothing about what to do next.
 *
 * Anything unrecognised becomes the generic key rather than being
 * passed through, so an unknown failure reads as a failure rather than
 * as English debugging output.
 */
function authErrorKey(message: string): string {
  const m = message.toLowerCase();
  if (/invalid login credentials|invalid email or password/.test(m)) return "pa.auth.failed";
  if (/email address .* is invalid|invalid email|unable to validate email/.test(m)) return "pa.auth.emailInvalid";
  if (/already registered|already exists|user already/.test(m)) return "pa.auth.emailTaken";
  if (/password should be|password is too short|weak password/.test(m)) return "pa.auth.weakPassword";
  if (/email not confirmed|not confirmed/.test(m)) return "pa.auth.notConfirmed";
  if (/rate limit|for security purposes|too many requests/.test(m)) return "pa.auth.rateLimited";
  if (/fetch|network|failed to fetch/.test(m)) return "pa.auth.offline";
  return "pa.auth.generic";
}

export function PatientAuthProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = React.useState<PatientAuthStatus>(
    dbConfigured ? "loading" : "unconfigured"
  );
  const [user, setUser] = React.useState<User | null>(null);
  const [patient, setPatient] = React.useState<PatientIdentity | null>(null);

  const adopt = React.useCallback(async (session: Session | null) => {
    if (!session) {
      setUser(null);
      setPatient(null);
      setStatus("signed-out");
      return;
    }
    setUser(session.user);
    const found = await loadPatient();
    setPatient(found);
    setStatus(found ? "signed-in" : "registering");
  }, []);

  React.useEffect(() => {
    if (!dbConfigured) return;
    let live = true;

    db().auth.getSession().then(({ data }) => {
      if (live) void adopt(data.session);
    });

    const { data: sub } = db().auth.onAuthStateChange((_event, session) => {
      if (live) void adopt(session);
    });

    return () => {
      live = false;
      sub.subscription.unsubscribe();
    };
  }, [adopt]);

  const refresh = React.useCallback(async () => {
    const found = await loadPatient();
    setPatient(found);
    setStatus(found ? "signed-in" : "registering");
  }, []);

  const signIn = React.useCallback(async (email: string, password: string) => {
    const { error } = await db().auth.signInWithPassword({ email, password });
    return error ? authErrorKey(error.message) : null;
  }, []);

  const createAccount = React.useCallback(async (email: string, password: string) => {
    const { error } = await db().auth.signUp({
      email,
      password,
      options: { emailRedirectTo: `${window.location.origin}/my` },
    });
    return error ? authErrorKey(error.message) : null;
  }, []);

  const signInWith = React.useCallback(async (provider: Provider) => {
    /*
      Asked before the redirect, not after: see enabledProviders. An
      empty set means the question could not be answered at all, so the
      attempt goes ahead rather than accusing the clinic of a setting it
      may well have.
    */
    const on = await enabledProviders();
    if (on.size > 0 && !on.has(provider)) {
      return `provider-not-configured:${provider}`;
    }
    const { error } = await db().auth.signInWithOAuth({
      provider,
      options: { redirectTo: `${window.location.origin}/my` },
    });
    if (!error) return null;
    /*
      A provider nobody has set up answers "Unsupported provider", which
      as a message to a patient means nothing at all. Apple in particular
      cannot be switched on without a paid Apple Developer account, so
      this is the likely reading rather than an edge case, and saying so
      is more use than repeating Supabase's sentence.
    */
    if (/unsupported provider|provider is not enabled/i.test(error.message)) {
      return `provider-not-configured:${provider}`;
    }
    return authErrorKey(error.message);
  }, []);

  const completeRegistration = React.useCallback(
    async (details: SignUpDetails) => {
      const { data: sess } = await db().auth.getUser();
      const uid = sess.user?.id;
      if (!uid) return "not-signed-in";

      const name = details.fullName.trim();
      const phone = details.phone.trim();
      if (!name) return "name-required";
      if (!phone) return "phone-required";

      /*
        A new row, never a match against one the clinic already holds.
        Finding the existing file by the telephone number typed on this
        form is the obvious thing to do here and it is the reason the
        database refuses to do it: a phone number is not a secret, and
        matching on one would hand anybody who knows it somebody else's
        medical record. Joining the two is a job for whoever is at the
        desk, looking at the person.
      */
      const { error } = await db().from("patients").insert({
        auth_user_id: uid,
        full_name: name,
        phone,
        email: sess.user?.email ?? null,
        date_of_birth: details.dateOfBirth?.trim() || null,
        gender: details.gender?.trim() || null,
      });
      if (error) return "pa.register.failed";
      await refresh();
      return null;
    },
    [refresh]
  );

  const updateDetails = React.useCallback(
    async (patch: Partial<SignUpDetails> & {
      email?: string; address?: string;
      emergencyName?: string; emergencyPhone?: string;
    }) => {
      if (!patient) return "not-signed-in";
      const clean = (v?: string) => (v === undefined ? undefined : v.trim() || null);
      const row: Record<string, string | null> = {};
      if (patch.fullName !== undefined) {
        const name = patch.fullName.trim();
        if (!name) return "name-required";
        row.full_name = name;
      }
      if (patch.phone !== undefined) {
        const phone = patch.phone.trim();
        if (!phone) return "phone-required";
        row.phone = phone;
      }
      if (patch.email !== undefined) row.email = clean(patch.email)!;
      if (patch.dateOfBirth !== undefined) row.date_of_birth = clean(patch.dateOfBirth)!;
      if (patch.gender !== undefined) row.gender = clean(patch.gender)!;
      if (patch.address !== undefined) row.address = clean(patch.address)!;
      if (patch.emergencyName !== undefined) row.emergency_name = clean(patch.emergencyName)!;
      if (patch.emergencyPhone !== undefined) row.emergency_phone = clean(patch.emergencyPhone)!;
      if (Object.keys(row).length === 0) return null;

      const { error } = await db().from("patients").update(row).eq("id", patient.id);
      if (error) return "save-failed";
      await refresh();
      return null;
    },
    [patient, refresh]
  );

  const signOut = React.useCallback(async () => {
    await db().auth.signOut();
  }, []);

  const value = React.useMemo(
    () => ({
      status, user, patient,
      signIn, createAccount, signInWith,
      completeRegistration, updateDetails, refresh, signOut,
    }),
    [status, user, patient, signIn, createAccount, signInWith,
     completeRegistration, updateDetails, refresh, signOut]
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
