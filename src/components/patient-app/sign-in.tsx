"use client";

/**
 * The first screen anybody sees, and the only one that has to earn trust
 * before it has shown anything.
 *
 * It is built around the clinic's own photograph of Dr. Mariam rather
 * than an illustration or a stock model, which is the one decision here
 * that cannot be substituted: a dental practice asking for a person's
 * name, telephone number and medical history should show them whose
 * clinic they are handing it to. The studio grey behind her is masked
 * into the warm panel so the photograph reads as part of the page rather
 * than a picture pasted onto it.
 */

import * as React from "react";
import Image from "next/image";
import { useI18n } from "@/components/i18n/locale-context";
import type { MessageKey } from "@/lib/i18n";
import { setLocale, type Locale } from "@/lib/i18n/locale";
import { usePatientAuth, type Provider } from "./auth-context";
import {
  ProviderButton, Tap, PatientField, PatientInput, PatientLogo,
} from "./ui";

type Mode = "signIn" | "signUp";

export function PatientSignIn() {
  const { t, locale } = useI18n();
  const { signIn, createAccount, signInWith } = usePatientAuth();

  const [mode, setMode] = React.useState<Mode>("signIn");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [sent, setSent] = React.useState(false);

  const provider = React.useCallback(
    async (p: Provider) => {
      setError(null);
      setBusy(true);
      const err = await signInWith(p);
      // On success the browser leaves for the provider, so `busy` is
      // never cleared -- which is correct: re-enabling the button under
      // a navigating page invites a second tap and a second round trip.
      if (err) {
        setBusy(false);
        setError(
          err.startsWith("provider-not-configured:")
            ? t("pa.auth.providerMissing", {
                provider: p === "google" ? "Google" : "Apple",
              })
            : err
        );
      }
    },
    [signInWith, t]
  );

  const submit = React.useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      setError(null);
      setBusy(true);
      const err =
        mode === "signIn"
          ? await signIn(email.trim(), password)
          : await createAccount(email.trim(), password);
      setBusy(false);
      if (err) {
        /*
          Both branches translate the key the context hands back. Signing
          in used to print "that did not match" whatever went wrong,
          which told somebody whose address was simply unconfirmed to go
          and doubt a password that was right all along.
        */
        setError(t(err as MessageKey));
        return;
      }
      // Signing in flips the session and this screen unmounts. Creating
      // an account may not, when the project asks for e-mail
      // confirmation, so that case needs something to say.
      if (mode === "signUp") setSent(true);
    },
    [mode, email, password, signIn, createAccount, t]
  );

  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      <BrandPanel />

      <div className="flex flex-col justify-center px-6 py-10 sm:px-10 lg:px-14">
        <div className="mx-auto w-full max-w-[25rem]">
          <div className="mb-8 flex items-center justify-between lg:hidden">
            <PatientLogo />
            <LanguageToggle locale={locale} />
          </div>
          <div className="mb-8 hidden justify-end lg:flex">
            <LanguageToggle locale={locale} />
          </div>

          <h1 className="text-display text-ink">
            {t(mode === "signIn" ? "pa.signIn.title" : "pa.signUp.title")}
          </h1>
          <p className="mt-2 text-body text-ink-muted">
            {t(mode === "signIn" ? "pa.signIn.subtitle" : "pa.signUp.subtitle")}
          </p>

          <div className="mt-8 space-y-3">
            <ProviderButton
              provider="google"
              label={t("pa.auth.continueGoogle")}
              onClick={() => void provider("google")}
              busy={busy}
            />
            <ProviderButton
              provider="apple"
              label={t("pa.auth.continueApple")}
              onClick={() => void provider("apple")}
              busy={busy}
            />
          </div>

          <div className="my-7 flex items-center gap-4">
            <span className="h-px flex-1 bg-line" />
            <span className="text-small text-ink-faint">{t("pa.auth.or")}</span>
            <span className="h-px flex-1 bg-line" />
          </div>

          {sent ? (
            <div className="rounded-tile border border-forest-200 bg-forest-50 px-5 py-4 text-body text-forest-800">
              {t("pa.auth.checkEmail")}
            </div>
          ) : (
            <form onSubmit={submit} className="space-y-4" noValidate>
              <PatientField id="pa-email" label={t("pa.auth.email")}>
                <PatientInput
                  id="pa-email"
                  type="email"
                  autoComplete="email"
                  inputMode="email"
                  dir="ltr"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </PatientField>

              <PatientField
                id="pa-password"
                label={t("pa.auth.password")}
                hint={mode === "signUp" ? t("pa.auth.passwordHint") : undefined}
                error={error}
              >
                <PatientInput
                  id="pa-password"
                  type="password"
                  dir="ltr"
                  autoComplete={mode === "signIn" ? "current-password" : "new-password"}
                  minLength={8}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  invalid={Boolean(error)}
                />
              </PatientField>

              <Tap type="submit" size="lg" disabled={busy}>
                {busy
                  ? t(mode === "signIn" ? "pa.auth.signingIn" : "pa.auth.creating")
                  : t(mode === "signIn" ? "pa.auth.signIn" : "pa.auth.create")}
              </Tap>
            </form>
          )}

          <p className="mt-6 text-center text-small text-ink-muted">
            {t(mode === "signIn" ? "pa.auth.noAccount" : "pa.auth.haveAccount")}{" "}
            <button
              type="button"
              className="font-semibold text-forest-700 underline underline-offset-4 hover:text-forest-800"
              onClick={() => {
                setMode(mode === "signIn" ? "signUp" : "signIn");
                setError(null);
                setSent(false);
              }}
            >
              {t(mode === "signIn" ? "pa.auth.switchToSignUp" : "pa.auth.switchToSignIn")}
            </button>
          </p>

          <p className="mt-8 border-t border-line pt-6 text-center text-small leading-relaxed text-ink-faint">
            {t("pa.auth.privacy")}
          </p>
        </div>
      </div>
    </div>
  );
}

/**
 * The half of the screen that is the clinic rather than the form.
 *
 * Hidden below `lg` on purpose. A phone has room for the photograph or
 * the fields, not both, and a patient who opened the app to book is
 * better served by landing on the thing they came to do.
 */
function BrandPanel() {
  const { t } = useI18n();
  return (
    <div className="relative hidden overflow-hidden bg-gradient-to-b from-warm-100 via-warm-50 to-mauve-100 lg:block">
      <Image
        src="/brand/dr-mariam.webp"
        alt=""
        aria-hidden="true"
        width={936}
        height={1596}
        priority
        className="pointer-events-none absolute inset-0 size-full object-cover object-top [mask-image:radial-gradient(ellipse_78%_80%_at_50%_38%,#000_58%,transparent_100%)]"
      />

      {/*
        A scrim, not a text shadow. The copy sits at the foot of the
        panel and the photograph runs the full height behind it, so
        without this the headline landed on the lapel of her coat and
        had to be read off a patterned background. The gradient is the
        panel's own colour fading up, so the photograph appears to end
        in the page rather than behind a box.
      */}
      <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-warm-100 via-warm-100/85 to-transparent" />

      <div className="relative z-10 flex h-full flex-col p-12">
        <PatientLogo />
        <div className="mt-auto max-w-[26rem]">
          <h2 className="text-display leading-tight text-forest-900">
            {t("pa.welcome.title")}
          </h2>
          <p className="mt-3 text-body leading-relaxed text-warm-700">
            {t("pa.welcome.body")}
          </p>
          <p className="mt-6 text-label uppercase tracking-widest text-gold-600">
            {t("pa.brandLine")}
          </p>
        </div>
      </div>
    </div>
  );
}

function LanguageToggle({ locale }: { locale: Locale }) {
  const next: Locale = locale === "ar" ? "en" : "ar";
  return (
    <button
      type="button"
      onClick={() => setLocale(next)}
      className="rounded-pill border border-line-strong px-3 py-1.5 text-small font-semibold text-ink-soft transition-colors hover:border-forest-300 hover:text-forest-700"
    >
      {next === "ar" ? "العربية" : "English"}
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* Step two: the login exists, the file does not                       */
/* ------------------------------------------------------------------ */

/**
 * Asked once, after the account is made and before anything else.
 *
 * Google and Apple hand over an e-mail address and sometimes a display
 * name. Neither is enough to open a file at a dental clinic, which needs
 * a name somebody can be called by and a number somebody can be reached
 * on -- so this is asked rather than guessed, even when the provider
 * offered something that looked like an answer.
 */
export function CompleteRegistration() {
  const { t } = useI18n();
  const { completeRegistration, user, signOut } = usePatientAuth();

  const [fullName, setFullName] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [dob, setDob] = React.useState("");
  const [gender, setGender] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  // A provider that gave us a display name is offered as a starting
  // point, not treated as the answer: the patient can correct it before
  // it becomes the name on their clinical record.
  React.useEffect(() => {
    const given = user?.user_metadata?.full_name ?? user?.user_metadata?.name;
    if (typeof given === "string" && given.trim()) setFullName(given.trim());
  }, [user]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const err = await completeRegistration({ fullName, phone, dateOfBirth: dob, gender });
    setBusy(false);
    if (!err) return;
    setError(
      err === "name-required" ? t("pa.register.nameRequired")
      : err === "phone-required" ? t("pa.register.phoneRequired")
      : err === "not-signed-in" ? t("pa.auth.failed")
      : t("pa.register.failed")
    );
  };

  return (
    <div className="mx-auto w-full max-w-[28rem] px-6 py-12">
      <PatientLogo className="mb-8" />
      <h1 className="text-display text-ink">{t("pa.register.title")}</h1>
      <p className="mt-2 text-body text-ink-muted">{t("pa.register.subtitle")}</p>

      <form onSubmit={submit} className="mt-8 space-y-4" noValidate>
        <PatientField id="reg-name" label={t("pa.register.fullName")}>
          <PatientInput
            id="reg-name"
            autoComplete="name"
            placeholder={t("pa.register.fullNamePh")}
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
          />
        </PatientField>

        <PatientField id="reg-phone" label={t("pa.register.phone")}>
          <PatientInput
            id="reg-phone"
            type="tel"
            inputMode="tel"
            dir="ltr"
            autoComplete="tel"
            placeholder={t("pa.register.phonePh")}
            required
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
        </PatientField>

        <PatientField id="reg-dob" label={t("pa.register.dob")} hint={t("pa.register.dobWhy")}>
          <PatientInput
            id="reg-dob"
            type="date"
            dir="ltr"
            max={new Date().toISOString().slice(0, 10)}
            value={dob}
            onChange={(e) => setDob(e.target.value)}
          />
        </PatientField>

        <fieldset className="space-y-1.5">
          <legend className="text-small font-semibold text-ink-soft">
            {t("pa.register.gender")}{" "}
            <span className="font-normal text-ink-faint">({t("pa.common.optional")})</span>
          </legend>
          <div className="flex gap-2">
            {(["female", "male"] as const).map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setGender(gender === g ? "" : g)}
                aria-pressed={gender === g}
                className={
                  "h-11 flex-1 rounded-pill border text-small font-semibold transition-colors " +
                  (gender === g
                    ? "border-forest-800 bg-forest-800 text-white"
                    : "border-line-strong bg-white text-ink-soft hover:border-forest-300")
                }
              >
                {t(g === "female" ? "pa.register.female" : "pa.register.male")}
              </button>
            ))}
          </div>
        </fieldset>

        {error ? <p className="text-small text-status-cancelled">{error}</p> : null}

        <Tap type="submit" size="lg" disabled={busy}>
          {busy ? t("pa.register.submitting") : t("pa.register.submit")}
        </Tap>
      </form>

      <p className="mt-6 rounded-tile bg-warm-50 px-4 py-3 text-small leading-relaxed text-ink-muted">
        {t("pa.register.existingFile")}
      </p>

      <button
        type="button"
        onClick={() => void signOut()}
        className="mt-6 w-full text-center text-small text-ink-faint underline underline-offset-4 hover:text-ink-soft"
      >
        {t("pa.auth.signOut")}
      </button>
    </div>
  );
}
