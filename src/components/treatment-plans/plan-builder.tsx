"use client";

import * as React from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Clock,
  Plus,
  Save,
  Trash2,
} from "lucide-react";
import { patientRecords } from "@/lib/mock/patients";
import { doctorProfiles } from "@/lib/mock/doctors";
import { isBookable } from "@/lib/mock/catalogue";
import { useServicesStore } from "@/components/shell/admin-stores";
import { cn } from "@/lib/utils";
import { Dialog, DialogContent } from "@/components/ui/overlay";
import { Field, Input, Select } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { usePlans } from "@/components/treatment-plans/store";
import { useI18n } from "@/components/i18n/locale-context";

interface DraftStep {
  key: number;
  serviceId: string;
}

export function PlanBuilderDialog({
  open,
  onOpenChange,
  patientId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  patientId?: string;
}) {
  const { t, fmt } = useI18n();
  const toast = useToast();
  const { add, live } = usePlans();
  const [saving, setSaving] = React.useState(false);
  const [title, setTitle] = React.useState("");
  const [patient, setPatient] = React.useState(patientId ?? "");
  const [doctorId, setDoctorId] = React.useState("");
  const [steps, setSteps] = React.useState<DraftStep[]>([]);
  const [touched, setTouched] = React.useState(false);
  const nextKey = React.useRef(1);

  React.useEffect(() => {
    if (!open) return;
    setTitle("");
    setPatient(patientId ?? "");
    setDoctorId("");
    setSteps([]);
    setTouched(false);
  }, [open, patientId]);

  const doctor = doctorProfiles.find((d) => d.id === doctorId);
  // The clinic's own catalogue when there is a database, the fixture's
  // otherwise. A plan built from sample services would name treatments
  // this clinic does not offer and price them at a sample clinic's
  // rates -- and the service ids would belong to no row, so the steps
  // would point at nothing.
  const { items: catalogue } = useServicesStore();

  // Only services this clinician provides can be sequenced into their
  // plan -- in the demo. Live, `staff_services` is read by nothing here
  // and a clinician's service list is empty, so restricting by it would
  // offer no services at all.
  const available = React.useMemo(
    () =>
      catalogue.filter(
        (s) =>
          isBookable(s) &&
          (!doctor ||
            !doctor.serviceIds.length ||
            doctor.serviceIds.includes(s.id))
      ),
    [catalogue, doctor]
  );

  const resolved = steps.map((s) => ({
    ...s,
    service: catalogue.find((c) => c.id === s.serviceId)!,
  }));
  const total = resolved.reduce((sum, s) => sum + (s.service?.price ?? 0), 0);
  const chairTime = resolved.reduce(
    (sum, s) => sum + (s.service?.durationMin ?? 0),
    0
  );

  const missing = {
    title: !title.trim(),
    patient: !patient,
    doctor: !doctorId,
    steps: steps.length === 0,
  };
  const blocked = Object.values(missing).some(Boolean);

  // Changing clinician can strand services they do not provide.
  const stranded = doctor
    ? steps.filter((s) => !doctor.serviceIds.includes(s.serviceId))
    : [];

  const addStep = (serviceId: string) =>
    setSteps((all) => [...all, { key: nextKey.current++, serviceId }]);

  const move = (index: number, dir: -1 | 1) =>
    setSteps((all) => {
      const next = [...all];
      const target = index + dir;
      if (target < 0 || target >= next.length) return all;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });

  const submit = async () => {
    setTouched(true);
    if (blocked || saving) return;

    if (!live) {
      toast({
        tone: "info",
        title: t("plans.notSaved"),
        detail: t("plans.notSavedBody"),
      });
      onOpenChange(false);
      return;
    }

    setSaving(true);
    const result = await add({
      // `patient` is the chosen one; the `patientId` prop only seeds it.
      patientId: patient,
      title,
      steps: steps.map((st) => {
        const service = catalogue.find((c) => c.id === st.serviceId);
        return {
          // A step is stored by its description, and the description is
          // the service's name: the builder offers nothing else to type.
          description: service?.name ?? "",
          serviceId: st.serviceId || null,
          // The catalogue price is the plan's price. Sending null would
          // make the step free, which is not the same statement.
          price: service?.price ?? null,
        };
      }),
    });
    setSaving(false);

    if (!result.ok) {
      // The dialog stays open with the plan still in it. A plan is a
      // sequence somebody worked out; losing it to a failed write is
      // worse than a second attempt.
      toast({ tone: "warning", title: t("plans.couldNotSave") });
      return;
    }
    toast({ tone: "success", title: t("plans.saved") });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        size="lg"
        title={t("plans.newTitle")}
        description={t("plans.sequenceHint")}
        footer={
          <>
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              {t("common.cancel")}
            </Button>
            <Button variant="primary" onClick={submit}>
              <Save />
              {t("plans.create")}
            </Button>
          </>
        }
      >
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label={t("plans.planTitle")}
              required
              htmlFor="tp-title"
              className="sm:col-span-2"
              error={touched && missing.title ? t("v.planTitle") : undefined}
            >
              <Input
                id="tp-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={t("plans.titlePlaceholder")}
                invalid={touched && missing.title}
              />
            </Field>
            <Field
              label={t("col.patient")}
              required
              error={touched && missing.patient ? t("v.choosePatient") : undefined}
            >
              <Select
                value={patient}
                onValueChange={setPatient}
                ariaLabel={t("col.patient")}
                placeholder={t("plans.selectPatient")}
                invalid={touched && missing.patient}
                options={patientRecords.map((p) => ({
                  value: p.id,
                  label: p.name,
                  hint: p.ref,
                }))}
              />
            </Field>
            <Field
              label={t("plans.treatingClinician")}
              required
              hint={
                doctor
                  ? t("plans.providesServices", { count: fmt.number(doctor.serviceIds.length) })
                  : t("hint.limitsProcedures")
              }
              error={touched && missing.doctor ? t("v.chooseClinician") : undefined}
            >
              <Select
                value={doctorId}
                onValueChange={setDoctorId}
                ariaLabel={t("plans.treatingClinician")}
                placeholder={t("plans.selectClinician")}
                invalid={touched && missing.doctor}
                options={doctorProfiles.map((d) => ({
                  value: d.id,
                  label: d.name,
                  hint:
                    d.status === "active"
                      ? d.specialty
                      : `${d.specialty} · on leave`,
                  disabled: d.status !== "active",
                }))}
              />
            </Field>
          </div>

          {/* Sequence */}
          <div>
            <div className="flex items-center justify-between gap-3">
              <p className="text-label uppercase text-ink-faint">
                {t("plans.sequence")}
              </p>
              <span className="text-[0.75rem] tabular-nums text-ink-muted">
                {steps.length === 1
              ? t("plans.sessionsOne")
              : t("plans.sessionsMany", { count: fmt.number(steps.length) })}
              </span>
            </div>

            {steps.length === 0 ? (
              <p
                className={cn(
                  "mt-2 rounded-field border border-dashed px-3 py-4 text-center text-small",
                  touched && missing.steps
                    ? "border-status-cancelled/50 text-status-cancelled"
                    : "border-line text-ink-muted"
                )}
              >
                {touched && missing.steps
                  ? "Add at least one procedure."
                  : t("empty.addProcedures")}
              </p>
            ) : (
              <ol className="mt-2 space-y-1.5">
                {resolved.map((s, i) => (
                  <li
                    key={s.key}
                    className={cn(
                      "flex items-center gap-2.5 rounded-field border bg-surface px-2.5 py-2",
                      doctor && !doctor.serviceIds.includes(s.serviceId)
                        ? "border-status-pending/40"
                        : "border-line"
                    )}
                  >
                    <span className="w-5 shrink-0 text-center text-[0.75rem] font-semibold tabular-nums text-ink-faint">
                      {i + 1}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-small font-medium text-ink">
                        {s.service?.name}
                      </span>
                      <span className="block truncate text-[0.6875rem] text-ink-muted">
                        {s.service?.category} ·{" "}
                        {fmt.duration(s.service?.durationMin ?? 0)}
                      </span>
                    </span>
                    <span className="shrink-0 text-small font-semibold tabular-nums text-ink">
                      {fmt.money(s.service?.price ?? 0)}
                    </span>
                    <span className="flex shrink-0 items-center">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={t("plans.moveEarlier")}
                        disabled={i === 0}
                        onClick={() => move(i, -1)}
                      >
                        <ArrowUp />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={t("plans.moveLater")}
                        disabled={i === steps.length - 1}
                        onClick={() => move(i, 1)}
                      >
                        <ArrowDown />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Remove ${s.service?.name}`}
                        onClick={() =>
                          setSteps((all) => all.filter((x) => x.key !== s.key))
                        }
                      >
                        <Trash2 />
                      </Button>
                    </span>
                  </li>
                ))}
              </ol>
            )}

            {stranded.length > 0 && (
              <p className="mt-2 flex items-start gap-1.5 rounded-field border border-status-pending/30 bg-status-pending-bg/70 px-2.5 py-2 text-[0.75rem] text-status-pending">
                <AlertTriangle className="mt-px size-3.5 shrink-0" />
                {t("plans.doctorDoesNotProvide", {
                  doctor: doctor?.name ?? t("common.thisClinician"),
                  services: stranded
                    .map(
                      (s) => catalogue.find((c) => c.id === s.serviceId)?.name
                    )
                    .join(", "),
                })}
              </p>
            )}
          </div>

          {/* Add procedures */}
          <div>
            <p className="text-label uppercase text-ink-faint">
              {t("plans.addProcedure")}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {available.map((s) => (
                <button
                  key={s.id}
                  onClick={() => addStep(s.id)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-1 text-[0.75rem] font-medium text-ink-soft transition-colors hover:border-forest-300 hover:bg-forest-50 hover:text-forest-700"
                  title={`${fmt.duration(s.durationMin)} · ${fmt.money(s.price)}`}
                >
                  <Plus className="size-3" />
                  {s.name}
                </button>
              ))}
            </div>
            {doctor && available.length === 0 && (
              <p className="mt-2 text-[0.75rem] text-ink-muted">
                {t("plans.noBookableServices", { doctor: doctor.name })}
              </p>
            )}
          </div>

          {/* Live total */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-field border border-line bg-canvas px-3.5 py-3">
            <span className="flex items-center gap-2 text-[0.75rem] text-ink-muted">
              <Clock className="size-3.5" />
              {t("plans.chairTimeAcross", {
                duration: fmt.duration(chairTime),
                count: fmt.number(steps.length),
              })}
            </span>
            <span className="text-section tabular-nums text-ink">
              {fmt.money(total)}
            </span>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
