"use client";

/**
 * The details the patient may change about themselves.
 *
 * Four columns that look editable here are not, and the database is why
 * rather than this form: 017 puts a trigger on `patients` that restores
 * `reference`, `status`, `verified_at` and `auth_user_id` for anybody
 * who is not staff. So the file number below is shown as a fact, not a
 * field -- and if a later edit ever turned it into one, the value would
 * simply refuse to change rather than quietly succeed.
 */

import * as React from "react";
import { useI18n } from "@/components/i18n/locale-context";
import { setLocale, type Locale } from "@/lib/i18n/locale";
import { usePatientAuth } from "./auth-context";
import {
  Tile, SectionHeading, PatientField, PatientInput, Tap, ScreenTitle, Avatar,
} from "./ui";

export function ProfileScreen() {
  const { t, locale } = useI18n();
  const { patient, updateDetails, signOut } = usePatientAuth();

  const [draft, setDraft] = React.useState({
    fullName: "", phone: "", email: "", dateOfBirth: "",
    address: "", emergencyName: "", emergencyPhone: "",
  });
  const [touched, setTouched] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [note, setNote] = React.useState<string | null>(null);

  /*
    Follow the store until somebody types. `useState` takes its value
    once, at mount, and the file arrives from the database a moment
    later -- the same fault that kept the clinic's settings screen
    showing a San Francisco address over a real practice, and that would
    have written it back on the first save.
  */
  React.useEffect(() => {
    if (touched || !patient) return;
    setDraft({
      fullName: patient.fullName,
      phone: patient.phone,
      email: patient.email ?? "",
      dateOfBirth: patient.dateOfBirth ?? "",
      address: patient.address ?? "",
      emergencyName: patient.emergencyName ?? "",
      emergencyPhone: patient.emergencyPhone ?? "",
    });
  }, [touched, patient]);

  const set = (k: keyof typeof draft) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setTouched(true);
    setNote(null);
    setDraft((d) => ({ ...d, [k]: e.target.value }));
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const err = await updateDetails(draft);
    setBusy(false);
    setTouched(false);
    setNote(
      err === null ? t("pa.profile.saved")
      : err === "name-required" ? t("pa.register.nameRequired")
      : err === "phone-required" ? t("pa.register.phoneRequired")
      : err === "save-failed" ? t("pa.profile.saveFailed")
      : t("pa.profile.saveFailed")
    );
  };

  const other: Locale = locale === "ar" ? "en" : "ar";

  return (
    <div className="space-y-7">
      <ScreenTitle eyebrow={t("pa.profile.eyebrow")}>{t("pa.profile.title")}</ScreenTitle>

      {patient ? (
        <Tile className="flex items-center gap-3.5 p-5">
          <Avatar name={patient.fullName} size="lg" />
          <div className="min-w-0">
            <p className="truncate text-pa-title text-ink">{patient.fullName}</p>
            {patient.email ? (
              <p className="mt-1 truncate text-pa-small text-ink-muted" dir="ltr">
                {patient.email}
              </p>
            ) : null}
          </div>
        </Tile>
      ) : null}

      <form onSubmit={save} className="space-y-4">
        <SectionHeading>{t("pa.profile.details")}</SectionHeading>

        <PatientField id="p-name" label={t("pa.register.fullName")}>
          <PatientInput id="p-name" value={draft.fullName} onChange={set("fullName")} />
        </PatientField>
        <PatientField id="p-phone" label={t("pa.register.phone")}>
          <PatientInput id="p-phone" type="tel" dir="ltr" value={draft.phone} onChange={set("phone")} />
        </PatientField>
        <PatientField id="p-email" label={t("pa.auth.email")}>
          <PatientInput id="p-email" type="email" dir="ltr" value={draft.email} onChange={set("email")} />
        </PatientField>
        <PatientField id="p-dob" label={t("pa.register.dob")}>
          <PatientInput
            id="p-dob" type="date" dir="ltr"
            max={new Date().toISOString().slice(0, 10)}
            value={draft.dateOfBirth} onChange={set("dateOfBirth")}
          />
        </PatientField>
        <PatientField id="p-address" label={t("pa.profile.address")}>
          <PatientInput id="p-address" value={draft.address} onChange={set("address")} />
        </PatientField>

        <SectionHeading>{t("pa.profile.emergency")}</SectionHeading>
        <PatientField id="p-en" label={t("pa.profile.emergencyName")}>
          <PatientInput id="p-en" value={draft.emergencyName} onChange={set("emergencyName")} />
        </PatientField>
        <PatientField id="p-ep" label={t("pa.profile.emergencyPhone")}>
          <PatientInput id="p-ep" type="tel" dir="ltr" value={draft.emergencyPhone} onChange={set("emergencyPhone")} />
        </PatientField>

        {note ? (
          <p className="rounded-[1rem] bg-forest-50 px-4 py-3 text-pa-small text-forest-700">
            {note}
          </p>
        ) : null}

        <Tap type="submit" size="lg" disabled={busy} className="!mt-6">
          {busy ? t("pa.common.saving") : t("pa.common.save")}
        </Tap>
      </form>

      <section>
        <SectionHeading>{t("pa.profile.fileNumber")}</SectionHeading>
        <Tile className="flex items-center justify-between gap-3 p-5">
          <span className="text-pa-small text-ink-muted">{t("pa.profile.fileNumber")}</span>
          <span className="text-pa-section text-ink" dir="ltr">
            {patient?.reference ?? t("pa.profile.noFileNumber")}
          </span>
        </Tile>
      </section>

      <section>
        <SectionHeading>{t("pa.profile.language")}</SectionHeading>
        <Tap variant="secondary" onClick={() => setLocale(other)}>
          {other === "ar" ? "العربية" : "English"}
        </Tap>
      </section>

      <Tap variant="ghost" onClick={() => void signOut()} className="text-status-cancelled">
        {t("pa.auth.signOut")}
      </Tap>
    </div>
  );
}
