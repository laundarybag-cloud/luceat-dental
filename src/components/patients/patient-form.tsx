"use client";

import * as React from "react";
import { UserPlus } from "lucide-react";
import { Dialog, DialogContent } from "@/components/ui/overlay";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { useI18n } from "@/components/i18n/locale-context";
import { useDoctorsStore } from "@/components/shell/admin-stores";
import { pickText } from "@/lib/mock/localize";
import { SPECIALTY_AR } from "@/lib/mock/content-ar";
import { dbConfigured } from "@/lib/db/client";
import { listClinicians, type StaffMember } from "@/lib/db/staff";
import { usePatients, type Intake } from "./store";

const EMPTY: Intake = {
  name: "",
  dateOfBirth: "",
  gender: "Female",
  phone: "",
  email: "",
  address: "",
  insurer: "",
  primaryDoctorId: "",
  allergies: "",
  conditions: "",
  medications: "",
};

export function PatientFormDialog({
  open,
  onOpenChange,
  onRegistered,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRegistered?: (id: string) => void;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const { register } = usePatients();
  const { items: doctorProfiles } = useDoctorsStore();
  const [form, setForm] = React.useState<Intake>(EMPTY);
  const [errors, setErrors] = React.useState<
    Partial<Record<keyof Intake, string>>
  >({});

  React.useEffect(() => {
    if (!open) return;
    setForm(EMPTY);
    setErrors({});
  }, [open]);

  const set = <K extends keyof Intake>(key: K, value: Intake[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    // Clear the field's own error as soon as they start fixing it; leave the
    // others, so correcting one field does not hide the rest.
    setErrors((e) => (e[key] ? { ...e, [key]: undefined } : e));
  };

  const [saving, setSaving] = React.useState(false);

  const submit = async () => {
    // Guarded, because saving now means a round trip and a second click
    // would be a second patient.
    if (saving) return;
    setSaving(true);
    const result = await register(form);
    setSaving(false);
    if (!result.ok) {
      const shown: Partial<Record<keyof Intake, string>> = {};
      for (const [field, key] of Object.entries(result.errors)) {
        shown[field as keyof Intake] = t(key);
      }
      setErrors(shown);
      return;
    }
    setErrors({});
    toast({
      tone: "success",
      title: t("patients.registered", { name: result.patient.name }),
      detail: t("patients.registeredBody", { ref: result.patient.ref }),
    });
    onRegistered?.(result.patient.id);
    onOpenChange(false);
  };

  // Who the patient can be put under.
  //
  // With a database this has to be the staff table, not the fixture: the
  // column is a foreign key, so a fixture name would be accepted by the
  // form, validated, and then refused by the server on save. A dropdown
  // that offers somebody the database has never heard of is a trap.
  const [liveClinicians, setLiveClinicians] = React.useState<StaffMember[]>([]);

  React.useEffect(() => {
    if (!dbConfigured) return;
    let on = true;
    void listClinicians().then((r) => {
      if (on && r.ok) setLiveClinicians(r.staff);
    });
    return () => {
      on = false;
    };
  }, []);

  const clinicians = dbConfigured
    ? liveClinicians.map((d) => ({
        value: d.id,
        label: d.fullName,
        hint: d.specialty ?? "",
      }))
    : doctorProfiles
        .filter((d) => d.status === "active")
        .map((d) => ({
          value: d.id,
          label: d.name,
          hint: pickText(d.specialty, SPECIALTY_AR),
        }));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        size="lg"
        title={t("patients.add")}
        description={t(dbConfigured ? "patientForm.live" : "patientForm.sessionOnly")}
        footer={
          <>
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              {t("common.cancel")}
            </Button>
            <Button variant="primary" onClick={() => void submit()} disabled={saving}>
              <UserPlus />
              {t("patients.register")}
            </Button>
          </>
        }
      >
        <div className="space-y-5">
          <section className="grid gap-4 sm:grid-cols-2">
            <Field
              label={t("patientForm.fullName")}
              required
              htmlFor="pt-name"
              error={errors.name}
              className="sm:col-span-2"
            >
              <Input
                id="pt-name"
                value={form.name}
                onChange={(e) => set("name", e.target.value)}
                placeholder={t("patientForm.namePlaceholder")}
                invalid={!!errors.name}
              />
            </Field>

            <Field
              label={t("patients.dateOfBirth")}
              hint={t("patientForm.dobHint")}
              htmlFor="pt-dob"
              error={errors.dateOfBirth}
            >
              <Input
                id="pt-dob"
                type="date"
                value={form.dateOfBirth}
                onChange={(e) => set("dateOfBirth", e.target.value)}
                invalid={!!errors.dateOfBirth}
              />
            </Field>

            <Field label={t("patientForm.gender")} htmlFor="pt-gender">
              <Select
                id="pt-gender"
                value={form.gender}
                onValueChange={(v) => set("gender", v as Intake["gender"])}
                ariaLabel={t("patientForm.gender")}
                options={[
                  { value: "Female", label: t("gender.female") },
                  { value: "Male", label: t("gender.male") },
                ]}
              />
            </Field>

            <Field
              label={t("patientForm.phone")}
              required
              htmlFor="pt-phone"
              error={errors.phone}
            >
              <Input
                id="pt-phone"
                dir="ltr"
                value={form.phone}
                onChange={(e) => set("phone", e.target.value)}
                inputMode="tel"
                placeholder="+20 100 123 4567"
                invalid={!!errors.phone}
              />
            </Field>

            <Field
              label={t("patientForm.email")}
              htmlFor="pt-email"
              hint={t("patientForm.emailOptional")}
              error={errors.email}
            >
              <Input
                id="pt-email"
                dir="ltr"
                value={form.email}
                onChange={(e) => set("email", e.target.value)}
                inputMode="email"
                placeholder="name@example.com"
                invalid={!!errors.email}
              />
            </Field>

            <Field
              label={t("patientForm.address")}
              htmlFor="pt-address"
              className="sm:col-span-2"
            >
              <Input
                id="pt-address"
                value={form.address}
                onChange={(e) => set("address", e.target.value)}
                placeholder={t("patientForm.addressPlaceholder")}
              />
            </Field>

            <Field label={t("patientForm.insurer")} htmlFor="pt-insurer">
              <Input
                id="pt-insurer"
                value={form.insurer}
                onChange={(e) => set("insurer", e.target.value)}
                placeholder={t("patientForm.insurerPlaceholder")}
              />
            </Field>

            <Field
              label={t("patientForm.primaryClinician")}
              required
              htmlFor="pt-doctor"
              error={errors.primaryDoctorId}
            >
              <Select
                id="pt-doctor"
                value={form.primaryDoctorId}
                onValueChange={(v) => set("primaryDoctorId", v)}
                placeholder={t("patientForm.assignClinician")}
                ariaLabel={t("patientForm.primaryClinician")}
                invalid={!!errors.primaryDoctorId}
                options={clinicians}
              />
            </Field>
          </section>

          <section className="space-y-4 border-t border-line pt-5">
            <div>
              <h3 className="text-[0.875rem] font-medium text-ink">
                {t("patientForm.medicalHistory")}
              </h3>
              <p className="text-[0.75rem] text-ink-muted">
                {t("patientForm.historyHint")}
              </p>
            </div>

            <Field label={t("patientForm.allergies")} htmlFor="pt-allergies">
              <Textarea
                id="pt-allergies"
                rows={2}
                value={form.allergies}
                onChange={(e) => set("allergies", e.target.value)}
                placeholder={t("patientForm.allergiesPlaceholder")}
              />
            </Field>

            <Field label={t("patientForm.conditions")} htmlFor="pt-conditions">
              <Textarea
                id="pt-conditions"
                rows={2}
                value={form.conditions}
                onChange={(e) => set("conditions", e.target.value)}
                placeholder={t("patientForm.conditionsPlaceholder")}
              />
            </Field>

            <Field
              label={t("patientForm.medications")}
              htmlFor="pt-medications"
            >
              <Textarea
                id="pt-medications"
                rows={2}
                value={form.medications}
                onChange={(e) => set("medications", e.target.value)}
                placeholder={t("patientForm.medicationsPlaceholder")}
              />
            </Field>
          </section>
        </div>
      </DialogContent>
    </Dialog>
  );
}
