"use client";

import { Lock, ShieldAlert } from "lucide-react";
import { ROLE_META, type Permission } from "@/lib/access";
import { useRole, RoleSwitcher } from "@/components/access/role-context";
import { Card } from "@/components/ui/card";
import { useI18n } from "@/components/i18n/locale-context";
import { dbConfigured } from "@/lib/db/client";

/**
 * Blocks a clinical surface for roles without the permission, and says what
 * is missing rather than pretending the page is empty.
 */
export function AccessGate({
  permission,
  what,
  children,
}: {
  permission: Permission;
  what: string;
  children: React.ReactNode;
}) {
  const { t } = useI18n();
  const { role, can } = useRole();
  if (can(permission)) return <>{children}</>;

  return (
    <Card className="mx-auto max-w-xl p-8 text-center">
      <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-status-pending-bg">
        <Lock className="size-5 text-status-pending" />
      </span>
      <h2 className="mt-4 text-section text-ink">
        {t("records.restrictedTitle", { what })}
      </h2>
      <p className="mx-auto mt-2 max-w-sm text-small text-ink-muted">
        {t("records.restrictedBody", {
          role: t(ROLE_META[role].labelKey),
          description: t(ROLE_META[role].descriptionKey),
        })}
      </p>
      <p className="mx-auto mt-4 max-w-sm text-[0.75rem] text-ink-faint">
        {t("records.askOwnerToChangeRole")}
      </p>
      <div className="mt-4 flex justify-center">
        <RoleSwitcher />
      </div>
    </Card>
  );
}

/**
 * Banner stating plainly what this boundary does and does not protect.
 *
 * It used to say one thing always: that permissions here were not a
 * security boundary "until the backend enforces the same rules", and
 * that nothing on this screen was stored or transmitted. Both halves
 * are now false against a real clinic -- the database enforces its own
 * row-level rules per signed-in role, and clinical notes and tooth
 * charts are written to it. A privacy claim that understates what is
 * kept is worse than none, so the notice follows the build.
 */
export function EnforcementNotice() {
  const { t } = useI18n();
  return (
    <p className="flex items-start gap-2 rounded-field border border-line bg-surface px-3 py-2 text-[0.75rem] text-ink-muted">
      <ShieldAlert className="mt-px size-3.5 shrink-0 text-forest-500" />
      <span>
        {t(dbConfigured ? "access.enforced" : "access.notSecurityBoundary")}
      </span>
    </p>
  );
}
