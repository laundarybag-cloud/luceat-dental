import { db } from "./client";
import { staffRoleFor, uiRoleFor, isStaffRole } from "./roles";
import type { Role } from "@/lib/access";
import type { StaffUser, UserStatus } from "@/lib/mock/users";

/**
 * The clinic's staff, as the users screen sees them.
 *
 * This module does not create logins and cannot. A Supabase auth user is
 * made by the auth API with a password, and the publishable key in the
 * browser is not allowed to mint accounts for other people -- which is
 * the right answer, not a limitation to work around: a practice
 * management screen that could create sign-ins for arbitrary email
 * addresses is a way into every patient record in the clinic.
 *
 * So a person added here is a staff row with no `auth_user_id`: on the
 * rota, in the diary, billable against, and unable to sign in. 001
 * allows exactly that and says so. Giving them a login is a separate
 * act, done by the clinic's owner in Supabase, and the screen says as
 * much rather than implying an invitation was sent.
 */

/**
 * `staff_status` and the screen's own statuses are not the same list.
 *
 *   active   -> active
 *   leave    -> on leave, which the screen has no word for, so it is
 *               shown as suspended: the account is not in use now. That
 *               loses the reason, and it is the closest honest reading.
 *   inactive -> suspended
 *
 * `invited` is the screen's and has no stored counterpart, because
 * nothing here sends an invitation. It is never produced from a row.
 */
const STATUS_OUT: Record<string, UserStatus> = {
  active: "active",
  leave: "suspended",
  inactive: "suspended",
};

type StaffRow = {
  id: string;
  auth_user_id: string | null;
  full_name: string;
  role: string;
  status: string;
  email: string | null;
  phone: string | null;
  specialty: string | null;
  joined_on: string | null;
  branches: { name: string } | null;
};

export interface StaffAccount extends StaffUser {
  /** False when the person is on the rota but cannot sign in. */
  canSignIn: boolean;
  /** As stored, so the screen can show "on leave" rather than guess. */
  storedStatus: string;
}

export async function listAccounts(): Promise<
  { ok: true; accounts: StaffAccount[] } | { ok: false; error: string }
> {
  const { data, error } = await db()
    .from("staff")
    .select(
      "id, auth_user_id, full_name, role, status, email, phone, specialty, joined_on, branches(name)"
    )
    .order("full_name");

  if (error) return { ok: false, error: error.message };

  return {
    ok: true,
    accounts: ((data ?? []) as unknown as StaffRow[]).map((r) => ({
      id: r.id,
      name: r.full_name,
      email: r.email ?? "",
      // No avatars are stored. The screen falls back to initials.
      role: isStaffRole(r.role) ? uiRoleFor(r.role) : "assistant",
      status: STATUS_OUT[r.status] ?? "suspended",
      branch: r.branches?.name ?? "",
      createdOn: r.joined_on ?? "",
      // Nothing records when somebody last used the system -- the audit
      // log would, and nothing writes to it. A date here would be the
      // one thing on this screen that looks like evidence.
      // `lastActive` is therefore left off entirely.
      //
      // Two-factor is a property of the auth account, not of the staff
      // row, and this screen cannot see it. `false` is the safer of the
      // two wrong answers: it understates the clinic's security rather
      // than assuring somebody it is on.
      twoFactor: false,
      canSignIn: r.auth_user_id !== null,
      storedStatus: r.status,
    })),
  };
}

export async function saveAccount(account: {
  id?: string;
  name: string;
  role: Role;
  email?: string | null;
  phone?: string | null;
  specialty?: string | null;
  branchId?: string | null;
  status?: "active" | "leave" | "inactive";
}): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!account.name.trim())
    return { ok: false, error: "a member of staff needs a name" };

  const role = staffRoleFor(account.role);
  if (!role)
    return {
      ok: false,
      error:
        "that role is not one this clinic's database has: it belongs to the platform, not to the practice",
    };

  const row = {
    full_name: account.name.trim(),
    role,
    email: account.email?.trim() || null,
    phone: account.phone?.trim() || null,
    specialty: account.specialty?.trim() || null,
    ...(account.branchId ? { branch_id: account.branchId } : {}),
    ...(account.status ? { status: account.status } : {}),
  };

  const { error } = account.id
    ? await db().from("staff").update(row).eq("id", account.id)
    : await db().from("staff").insert(row);

  return error ? { ok: false, error: error.message } : { ok: true };
}

/**
 * Takes somebody out of use without deleting them.
 *
 * There is no DELETE on staff, by design: the row is named on every
 * appointment they ever treated, every note they ever wrote and every
 * payment they ever took. `inactive` is how somebody leaves.
 */
export async function suspendAccount(
  id: string,
  status: "active" | "leave" | "inactive"
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { error } = await db().from("staff").update({ status }).eq("id", id);
  return error ? { ok: false, error: error.message } : { ok: true };
}
