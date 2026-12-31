"use client";

/**
 * Who is signed in, and what the database says they are.
 *
 * Two modes, and the difference is visible rather than hidden:
 *
 *   demo   — no .env.local, so no database. Every module runs on the
 *            fixture and the role switcher in the topbar works, exactly as
 *            it did before any of this existed. The demo the clinic is
 *            already looking at keeps working.
 *   live   — a database is configured, so nothing is shown until someone
 *            signs in, and their role comes from their staff row. The role
 *            switcher is not theirs to use: a receptionist cannot decide to
 *            be the owner, and the database would refuse them anyway.
 *
 * The role is read through current_staff(), the one SECURITY DEFINER
 * function in 002. A login with no staff row is not a visitor with fewer
 * permissions, it is somebody the clinic has not added: they are signed
 * straight back out and told so.
 */

import * as React from "react";
import type { Session, User } from "@supabase/supabase-js";
import { db, dbConfigured } from "@/lib/db/client";
import { isStaffRole, uiRoleFor, type StaffRole } from "@/lib/db/roles";
import type { Role } from "@/lib/access";

export interface StaffIdentity {
  id: string;
  fullName: string;
  role: StaffRole;
  uiRole: Role;
  branchId: string | null;
}

type Status = "demo" | "loading" | "signed-out" | "signed-in" | "not-staff";

interface AuthValue {
  status: Status;
  user: User | null;
  staff: StaffIdentity | null;
  /** Resolves to an error message, or null when it worked. */
  signIn: (email: string, password: string) => Promise<string | null>;
  signOut: () => Promise<void>;
}

const AuthContext = React.createContext<AuthValue | null>(null);

export function useAuth() {
  const ctx = React.useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}

async function loadStaff(): Promise<
  { ok: true; staff: StaffIdentity } | { ok: false; reason: string }
> {
  const { data, error } = await db().rpc("current_staff");
  if (error) return { ok: false, reason: error.message };

  // The function returns one row or none. None means the login exists but
  // the clinic has no active staff record for it.
  const row = Array.isArray(data) ? data[0] : data;
  if (!row || !row.id) return { ok: false, reason: "not-staff" };

  if (!isStaffRole(row.role)) {
    // A role the database knows and this build does not. Guessing here
    // would mean guessing what somebody is allowed to do, so it refuses.
    return { ok: false, reason: `unknown role: ${String(row.role)}` };
  }

  return {
    ok: true,
    staff: {
      id: row.id,
      fullName: row.full_name,
      role: row.role,
      uiRole: uiRoleFor(row.role),
      branchId: row.branch_id ?? null,
    },
  };
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = React.useState<Status>(
    dbConfigured ? "loading" : "demo"
  );
  const [user, setUser] = React.useState<User | null>(null);
  const [staff, setStaff] = React.useState<StaffIdentity | null>(null);

  const adopt = React.useCallback(async (session: Session | null) => {
    if (!session) {
      setUser(null);
      setStaff(null);
      setStatus("signed-out");
      return;
    }
    setUser(session.user);
    const result = await loadStaff();
    if (result.ok) {
      setStaff(result.staff);
      setStatus("signed-in");
    } else {
      setStaff(null);
      setStatus("not-staff");
    }
  }, []);

  React.useEffect(() => {
    if (!dbConfigured) return;
    let live = true;

    db()
      .auth.getSession()
      .then(({ data }) => {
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

  const signIn = React.useCallback(async (email: string, password: string) => {
    const { error } = await db().auth.signInWithPassword({ email, password });
    // onAuthStateChange picks up the success; only the failure is returned.
    return error ? error.message : null;
  }, []);

  const signOut = React.useCallback(async () => {
    await db().auth.signOut();
  }, []);

  const value = React.useMemo(
    () => ({ status, user, staff, signIn, signOut }),
    [status, user, staff, signIn, signOut]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
