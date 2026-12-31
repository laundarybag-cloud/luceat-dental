"use client";

/**
 * The sign-in screen, and the two things that can go wrong after it.
 *
 * The password is sent straight to Supabase and never touched here: it is
 * not stored, logged, or put in a URL. The field is a password field so a
 * screen reader and a shoulder both see dots.
 */

import * as React from "react";
import { Loader2, ShieldCheck } from "lucide-react";
import { useAuth } from "./auth-context";
import { useI18n } from "@/components/i18n/locale-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { Card } from "@/components/ui/card";

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh place-items-center bg-[var(--surface-sunken,#f6f7f6)] px-4">
      <Card className="w-full max-w-sm p-7">{children}</Card>
    </div>
  );
}

export function SignInScreen() {
  const { t } = useI18n();
  const { signIn } = useAuth();
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [failed, setFailed] = React.useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setFailed(false);
    const error = await signIn(email, password);
    // A wrong password and an unknown address are reported the same way, on
    // purpose: telling them apart tells a stranger which addresses exist.
    if (error) {
      setFailed(true);
      setBusy(false);
    }
  };

  return (
    <Frame>
      <div className="mb-6 flex items-center gap-2.5">
        <ShieldCheck className="size-5 text-forest-700" aria-hidden />
        <h1 className="text-lg font-semibold">{t("auth.title")}</h1>
      </div>
      <p className="mb-6 text-sm text-muted-foreground">{t("auth.subtitle")}</p>

      <form onSubmit={submit} className="space-y-4">
        <label className="block space-y-1.5">
          <span className="text-sm font-medium">{t("auth.email")}</span>
          <Input
            type="email"
            value={email}
            autoComplete="username"
            required
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label className="block space-y-1.5">
          <span className="text-sm font-medium">{t("auth.password")}</span>
          <Input
            type="password"
            value={password}
            autoComplete="current-password"
            required
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>

        {failed ? (
          <p role="alert" className="text-sm text-status-cancelled">
            {t("auth.failed")}
          </p>
        ) : null}

        <Button type="submit" className="w-full" disabled={busy}>
          {busy ? (
            <>
              <Loader2 className="size-4 animate-spin" aria-hidden />
              {t("auth.signingIn")}
            </>
          ) : (
            t("auth.signIn")
          )}
        </Button>
      </form>
    </Frame>
  );
}

/** The login is real but the clinic has not linked a staff record to it. */
export function NotStaffScreen() {
  const { t } = useI18n();
  const { signOut } = useAuth();
  return (
    <Frame>
      <h1 className="mb-2 text-base font-semibold">
        {t("auth.notStaff.title")}
      </h1>
      <p className="mb-6 text-sm text-muted-foreground">
        {t("auth.notStaff.body")}
      </p>
      <Button variant="secondary" className="w-full" onClick={() => void signOut()}>
        {t("auth.signOut")}
      </Button>
    </Frame>
  );
}

export function CheckingScreen() {
  const { t } = useI18n();
  return (
    <Frame>
      <div className="flex items-center gap-2.5 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" aria-hidden />
        {t("auth.loading")}
      </div>
    </Frame>
  );
}
