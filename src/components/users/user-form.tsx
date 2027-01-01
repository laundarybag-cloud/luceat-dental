"use client";

import * as React from "react";
import { dbConfigured } from "@/lib/db/client";
import { suspendAccount } from "@/lib/db/staff-accounts";
import {
  AlertTriangle,
  Check,
  Lock,
  Save,
  ShieldCheck,
  UserRoundX,
} from "lucide-react";
import {
  ALL_PERMISSIONS,
  PERMISSION_LABEL,
  ROLES,
  ROLE_META,
  type Role,
} from "@/lib/access";
import type { StaffUser } from "@/lib/mock/users";
import { cn } from "@/lib/utils";
import { Dialog, DialogContent } from "@/components/ui/overlay";
import { Field, Input, Select } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { useRole } from "@/components/access/role-context";
import { useI18n } from "@/components/i18n/locale-context";
import { useUsersStore } from "@/components/shell/admin-stores";
import { changedFields } from "@/components/shell/session-collection";
import { pickText } from "@/lib/mock/localize";
import { BRANCH_AR } from "@/lib/mock/content-ar";

export function UserFormDialog({
  open,
  onOpenChange,
  user,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  user?: StaffUser;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const [saving, setSaving] = React.useState(false);
  const live = dbConfigured;
  const { matrix } = useRole();
  const { items, create, update, nextId } = useUsersStore();
  const [name, setName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [role, setRole] = React.useState<Role>("receptionist");
  const [branch, setBranch] = React.useState("Harbour Street");
  const [touched, setTouched] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    setName(user?.name ?? "");
    setEmail(user?.email ?? "");
    setRole(user?.role ?? "receptionist");
    setBranch(user?.branch ?? "Harbour Street");
    setTouched(false);
  }, [open, user]);

  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  // Two accounts on one address cannot both be signed in to, so this is a
  // real conflict rather than a formatting complaint.
  const emailTaken = items.some(
    (u) => u.id !== user?.id && u.email.toLowerCase() === email.trim().toLowerCase()
  );
  const missing = { name: !name.trim(), email: !emailValid || emailTaken };
  const blocked = Object.values(missing).some(Boolean);
  const granted = matrix[role];

  const submit = async () => {
    setTouched(true);
    if (blocked || saving) return;
    const fields = { name: name.trim(), email: email.trim(), role, branch };

    setSaving(true);
    const result = user
      ? await update(user.id, changedFields(user, fields))
      : await create({
          ...fields,
          id: nextId("u"),
          /*
            In the demo an account is invited and becomes active when
            they accept. Live, nothing invites: this screen cannot mint
            a Supabase login, and it should not be able to -- a practice
            management screen that could create sign-ins for arbitrary
            email addresses is a way into every patient record here. So
            a person added live is a staff row that cannot sign in, and
            `active` is the truthful status: they are on the rota and in
            the diary from today.
          */
          status: live ? "active" : "invited",
          twoFactor: false,
          createdOn: new Date().toISOString().slice(0, 10),
        });
    setSaving(false);

    if (!result.ok) {
      toast({ tone: "warning", title: t("users.couldNotSave") });
      return;
    }

    toast({
      tone: "success",
      title: user
        ? t("users.saved", { name: fields.name })
        : live
          ? t("users.addedToRota", { name: fields.name })
          : t("users.invited", { name: fields.name }),
      detail: live ? t("users.noLoginYet") : t("common.sessionOnly"),
    });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        size="lg"
        title={user ? t("form.editNamed", { name: user.name }) : t("users.inviteMember2")}
        description={
          user
            ? t("hint.roleChangesNow")
            : t("users.emailInvite")
        }
        footer={
          <>
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              {t("common.cancel")}
            </Button>
            <Button variant="primary" onClick={() => void submit()} disabled={saving}>
              <Save />
              {user ? t("common.saveChanges") : t("users.sendInvitation")}
            </Button>
          </>
        }
      >
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label={t("userForm.fullName")}
              required
              htmlFor="u-name"
              error={touched && missing.name ? t("v.enterName") : undefined}
            >
              <Input
                id="u-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t("userForm.namePlaceholder")}
                invalid={touched && missing.name}
              />
            </Field>
            <Field
              label={t("userForm.workEmail")}
              required
              htmlFor="u-email"
              hint={user ? undefined : t("hint.invitationSentHere")}
              error={
                touched && missing.email
                  ? !email.trim()
                    ? t("v.workEmail")
                    : emailTaken
                      ? t("v.accountEmailTaken")
                      : t("v.notAnEmail")
                  : undefined
              }
            >
              <Input
                id="u-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@luceatdental.com"
                invalid={touched && missing.email}
              />
            </Field>
            <Field label={t("userForm.role")} required>
              <Select
                value={role}
                onValueChange={(v) => setRole(v as Role)}
                ariaLabel={t("userForm.role")}
                options={ROLES.map((r) => ({
                  value: r,
                  label: t(ROLE_META[r].labelKey),
                  hint: t(ROLE_META[r].descriptionKey),
                }))}
              />
            </Field>
            <Field label={t("userForm.branch")}>
              <Select
                value={branch}
                onValueChange={setBranch}
                ariaLabel={t("userForm.branch")}
                options={[
                  {
                    value: "Harbour Street",
                    label: pickText("Harbour Street", BRANCH_AR),
                  },
                  {
                    value: "Lindendal Clinic",
                    label: pickText("Lindendal Clinic", BRANCH_AR),
                  },
                  { value: "Platform", label: t("userForm.platform") },
                ]}
              />
            </Field>
          </div>

          {/* What this role can actually do — read from the live matrix. */}
          <div className="rounded-field border border-line bg-canvas p-3.5">
            <p className="flex items-center gap-2 text-small font-medium text-ink">
              <ShieldCheck className="size-4 text-forest-500" />
              {t("users.roleCan", { role: t(ROLE_META[role].labelKey) })}
            </p>
            <p className="mt-0.5 text-[0.75rem] text-ink-muted">
              {t(ROLE_META[role].descriptionKey)}
            </p>
            <ul className="mt-3 grid gap-1.5 sm:grid-cols-2">
              {ALL_PERMISSIONS.map((p) => {
                const allowed = granted.includes(p);
                return (
                  <li
                    key={p}
                    className="flex items-center gap-2 text-[0.75rem]"
                  >
                    <span
                      className={cn(
                        "flex size-4 shrink-0 items-center justify-center rounded-full",
                        allowed
                          ? "bg-status-completed-bg text-status-completed"
                          : "bg-surface-sunken text-ink-faint"
                      )}
                    >
                      {allowed ? (
                        <Check className="size-2.5" />
                      ) : (
                        <Lock className="size-2.5" />
                      )}
                    </span>
                    <span className={allowed ? "text-ink-soft" : "text-ink-faint"}>
                      {t(PERMISSION_LABEL[p])}
                    </span>
                  </li>
                );
              })}
            </ul>
            <p className="mt-3 border-t border-line pt-2.5 text-[0.6875rem] text-ink-faint">
              {t("users.editInMatrixTab")}
            </p>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Confirmation for suspending or restoring an account. */
export function SuspendUserDialog({
  user,
  onOpenChange,
}: {
  user: StaffUser | null;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const suspending = user?.status !== "suspended";

  const [changing, setChanging] = React.useState(false);

  /**
   * Suspends or restores somebody.
   *
   * There is no DELETE on staff, deliberately: the row is named on
   * every appointment they treated, every note they wrote and every
   * payment they took. `inactive` is how somebody leaves, and the
   * dialog already tells the clinic their clinical entries stay.
   *
   * What this does NOT do is end their sessions or revoke their login.
   * The title says "signed out everywhere" and that is the demo's
   * claim, not this one's: the staff row is what changes, and a login
   * is revoked in Supabase. Saying otherwise would be a security
   * assurance nothing here delivers.
   */
  const apply = async () => {
    if (!user || changing) return;
    if (!dbConfigured) {
      toast({
        tone: "info",
        title: t("common.nothingChanged"),
        detail: t("userForm.statusServerSide"),
      });
      onOpenChange(false);
      return;
    }
    setChanging(true);
    const result = await suspendAccount(
      user.id,
      suspending ? "inactive" : "active"
    );
    setChanging(false);
    if (!result.ok) {
      toast({ tone: "warning", title: t("users.couldNotSave") });
      return;
    }
    toast({
      tone: suspending ? "info" : "success",
      title: suspending
        ? t("users.suspendedNamed", { name: user.name })
        : t("users.restoredNamed", { name: user.name }),
      detail: t("users.loginSeparate"),
    });
    onOpenChange(false);
  };

  return (
    <Dialog open={!!user} onOpenChange={onOpenChange}>
      {user && (
        <DialogContent
          title={
            suspending
              ? t("users.suspendNamed", { name: user.name })
              : t("users.restoreNamed", { name: user.name })
          }
          description={
            suspending
              ? t("users.signedOutEverywhere")
              : t("users.regainAccess")
          }
          footer={
            <>
              <Button variant="ghost" onClick={() => onOpenChange(false)}>
                {t("common.cancel")}
              </Button>
              <Button
                variant={suspending ? "danger" : "primary"}
                disabled={changing}
                onClick={() => void apply()}
              >
                {suspending ? <UserRoundX /> : <Check />}
                {suspending ? t("users.suspendAccount") : t("users.restoreAccount")}
              </Button>
            </>
          }
        >
          <div className="space-y-3 text-small text-ink-soft">
            {suspending ? (
              <>
                <p className="flex items-start gap-2.5 rounded-field border border-status-pending/30 bg-status-pending-bg/60 px-3 py-2.5 text-status-pending">
                  <AlertTriangle className="mt-px size-4 shrink-0" />
                  <span>
                    {t("users.clinicalEntriesStay")}
                  </span>
                </p>
                {user.doctorId && (
                  <p>
                    {t("users.suspendClinicianNote")}
                  </p>
                )}
              </>
            ) : (
              <p>
                {t("users.willSignInAgain", {
                  name: user.name,
                  role: t(ROLE_META[user.role].labelKey),
                })}
              </p>
            )}
          </div>
        </DialogContent>
      )}
    </Dialog>
  );
}
