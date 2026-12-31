/**
 * Translating between the database's roles and the interface's.
 *
 * The two lists were designed apart and do not match. The database is the
 * one that decides, because its policies are what actually refuse a write,
 * so a login is mapped from `staff.role` onto the nearest interface role
 * and never the other way round.
 *
 *   owner      -> clinic_owner
 *   dentist    -> doctor
 *   assistant  -> assistant      (read-only, added to match 002)
 *   reception  -> receptionist
 *   accountant -> accountant
 *
 * `super_admin` and `ai_manager` have no counterpart: staff_role in 001 has
 * no value for either, so nobody can sign in as one. They remain in the
 * interface for the permission matrix in module 12, which is a demo of what
 * a platform operator would see, not a role this clinic can hold.
 */
import type { Role } from "@/lib/access";

export type StaffRole =
  | "owner"
  | "dentist"
  | "assistant"
  | "reception"
  | "accountant";

const TO_UI: Record<StaffRole, Role> = {
  owner: "clinic_owner",
  dentist: "doctor",
  assistant: "assistant",
  reception: "receptionist",
  accountant: "accountant",
};

export function uiRoleFor(role: StaffRole): Role {
  return TO_UI[role];
}

/**
 * Guards the edge of the system. A value the database grows later and this
 * file has not been taught is not quietly treated as some other role — the
 * caller is told it does not know, and can refuse the login rather than
 * guess at what the person is allowed to do.
 */
export function isStaffRole(value: unknown): value is StaffRole {
  return typeof value === "string" && value in TO_UI;
}
