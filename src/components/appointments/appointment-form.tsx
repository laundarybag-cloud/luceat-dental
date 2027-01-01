"use client";

import * as React from "react";
import { AlertTriangle, CalendarCheck, Clock } from "lucide-react";
import type { Appointment } from "@/lib/types";
import { doctors } from "@/lib/mock/clinic";

import {
  availableSlots,
  dayKey,
  findAvailabilityProblem,
  findConflict,
  findHoursProblem,
  formatTime,
} from "@/lib/schedule";
import type { DoctorProfile } from "@/lib/mock/doctors";
import type { CatalogueEntry } from "@/lib/mock/catalogue";
import type { PatientRecord } from "@/lib/mock/patients";
import {
  useDoctorLookup,
  useDoctorsStore,
  useServiceLookup,
  useServicesStore,
} from "@/components/shell/admin-stores";
import { usePatients } from "@/components/patients/store";
import { cn } from "@/lib/utils";
import { Dialog, DialogContent } from "@/components/ui/overlay";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { useAppointments, type Draft } from "./store";
import { useLiveClinicians } from "@/components/patients/clinicians";
import { fmt as i18nFmt } from "@/lib/i18n";
import { useI18n, type Translator } from "@/components/i18n/locale-context";
import { ageOf } from "@/lib/age";
import { useSettings } from "@/components/settings/settings-context";
import { pickText } from "@/lib/mock/localize";
import { CHAIR_AR } from "@/lib/mock/content-ar";

/**
 * Built per render: the hints are translated, and the lists come from the
 * session stores so a clinician, service or patient added elsewhere in this
 * session can be booked here.
 */
const doctorOptions = (t: Translator, doctors: DoctorProfile[]) =>
  doctors.map((d) => ({
    value: d.id,
    label: d.name,
    hint: t("h.specialtyRoom", {
      specialty: d.specialty,
      room: pickText(d.room, CHAIR_AR),
    }),
  }));

/** Options narrow to what this clinician actually provides. */
/** Needs the translator passed in: it runs outside the component. */
/**
 * Only the fields this actually reads, so the clinic's own services --
 * which carry no image, category or fixture clinician list -- can be
 * offered through the same picker.
 */
type ServiceChoice = Pick<
  CatalogueEntry,
  "id" | "name" | "durationMin" | "price" | "active"
>;

function serviceOptionsFor(
  doctorId: string,
  t: Translator,
  services: ServiceChoice[],
  profile: DoctorProfile | undefined
) {
  return services.map((s) => {
    const offered = !profile || profile.serviceIds.includes(s.id);
    const withdrawn = !s.active;
    return {
      value: s.id,
      label: s.name,
      hint: withdrawn
        ? t("svc.withdrawn")
        : !offered
          ? t("svc.notProvidedBy", { doctor: profile!.name.replace("Dr. ", "Dr ") })
          : `${i18nFmt.duration(s.durationMin)} · ${i18nFmt.money(s.price)}`,
      disabled: withdrawn || !offered,
    };
  });
}

const patientOptions = (t: Translator, patients: PatientRecord[]) =>
  patients.map((p) => ({
    value: p.id,
    label: p.name,
    hint: (() => {
      const age = ageOf(p);
      return age === undefined
        ? p.phone
        : t("h.ageAndPhone", { age: String(age), phone: p.phone });
    })(),
  }));

export interface FormSeed {
  appointment?: Appointment;
  doctorId?: string;
  start?: string;
}

export function AppointmentFormDialog({
  open,
  onOpenChange,
  seed,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  seed: FormSeed;
}) {
  const { t, fmt } = useI18n();
  const { items: sessionDoctors } = useDoctorsStore();
  const { items: sessionServices } = useServicesStore();
  const { patients: sessionPatients } = usePatients();
  const lookupDoctor = useDoctorLookup();
  const lookupService = useServiceLookup();
  const {
    appointments,
    save,
    chairs: liveChairs,
    liveServices,
  } = useAppointments();
  const liveClinicians = useLiveClinicians();
  const toast = useToast();
  const editing = seed.appointment;

  const [patientId, setPatientId] = React.useState("");
  const [doctorId, setDoctorId] = React.useState("");
  const [serviceId, setServiceId] = React.useState("");
  const [date, setDate] = React.useState("");
  const [time, setTime] = React.useState("");
  const settings = useSettings();
  const [chair, setChair] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  // The chairs the clinic really has when there is a database, and the
  // configured ones otherwise. A picker offering a chair the clinic does
  // not own sends a booking the database will refuse, after reception has
  // already told the patient which chair they are in.
  const chairChoices = liveChairs.length ? liveChairs : settings.chairs;

  // Same reasoning for the catalogue: the clinic's own services when there
  // is a database, so every id in the picker is one it will accept.
  const serviceChoices = liveServices.length
    ? liveServices.map((s) => ({
        id: s.id,
        name: s.name,
        durationMin: s.durationMin,
        price: s.price,
        active: true,
      }))
    : sessionServices;
  const [notes, setNotes] = React.useState("");
  const [touched, setTouched] = React.useState(false);

  // Reset the form each time the dialog opens.
  React.useEffect(() => {
    if (!open) return;
    const a = seed.appointment;
    setPatientId(a?.patient.id ?? "");
    setDoctorId(a?.doctorId ?? seed.doctorId ?? "");
    setServiceId(a?.serviceId ?? "");
    const iso = a?.start ?? seed.start ?? "";
    setDate(iso ? dayKey(iso) : "");
    setTime(iso ? iso.slice(11, 16) : "");
    setChair(a?.chair ?? "");
    setNotes(a?.notes ?? "");
    setTouched(false);
  }, [open, seed]);

  /**
   * Follow the clinician's usual chair until the user picks one.
   *
   * Reception almost always wants the chair that clinician works at; the
   * point of the control is to let them override it for the day the
   * operatory is already in use, not to make them choose every time.
   */
  const usualChair = lookupDoctor(doctorId)?.room ?? "";
  const effectiveChair = chair || usualChair;

  const service = lookupService(serviceId);
  const durationMin = service?.durationMin ?? 30;
  const start = date && time ? `${date}T${time}:00.000Z` : "";

  const missing = {
    patientId: !patientId,
    doctorId: !doctorId,
    serviceId: !serviceId,
    date: !date,
    time: !time,
  };
  const hasMissing = Object.values(missing).some(Boolean);

  // Live availability check — the same rules the store enforces on save.
  const availability = React.useMemo(() => {
    if (hasMissing || !start) return null;
    const candidate = {
      id: editing?.id,
      doctorId,
      chair: effectiveChair || undefined,
      start,
      durationMin,
    };
    const hours = findHoursProblem(candidate);
    if (hours)
      return {
        ok: false as const,
        kind: "hours" as const,
        message: t(hours.reason.key, hours.reason.vars),
      };
    const profile = lookupDoctor(doctorId);
    if (profile && profile.status !== "active") {
      return {
        ok: false as const,
        kind: "unavailable" as const,
        message: t(
          profile.status === "leave" ? "v.doctorOnLeave" : "v.doctorInactive",
          { doctor: profile.name }
        ),
      };
    }
    const rota = findAvailabilityProblem(
      profile?.schedule,
      profile?.name ?? t("common.thisClinician"),
      candidate
    );
    if (rota)
      return {
        ok: false as const,
        kind: "unavailable" as const,
        message: t(rota.reason.key, rota.reason.vars),
      };
    const clash = findConflict(appointments, candidate);
    if (clash)
      return { ok: false as const, kind: "clash" as const, message: t(clash.reason.key, clash.reason.vars) };
    return { ok: true as const, kind: "free" as const, message: t("hint.chairFree") };
  }, [
    appointments,
    doctorId,
    effectiveChair,
    durationMin,
    editing?.id,
    hasMissing,
    lookupDoctor,
    start,
    t,
  ]);

  // Suggestions when the chosen time will not work.
  const suggestions = React.useMemo(() => {
    if (!doctorId || !date || !service || availability?.ok !== false) return [];
    const profile = lookupDoctor(doctorId);
    return availableSlots(
      appointments,
      doctorId,
      date,
      durationMin,
      editing?.id,
      profile?.schedule,
      profile?.name,
      effectiveChair || undefined
    ).slice(0, 6);
  }, [
    appointments,
    effectiveChair,
    availability?.ok,
    date,
    doctorId,
    durationMin,
    editing?.id,
    lookupDoctor,
    service,
  ]);

  const submit = async () => {
    setTouched(true);
    if (hasMissing) return;
    // Saving is a round trip now, and a second click would be a second
    // booking -- for the same patient, which the database would then
    // refuse, leaving reception staring at a refusal for a slot they did
    // in fact just get.
    if (saving) return;
    setSaving(true);

    const draft: Draft = {
      id: editing?.id,
      patientId,
      doctorId,
      serviceId,
      chair: effectiveChair || undefined,
      start,
      durationMin,
      notes: notes.trim() || undefined,
      status: editing?.status ?? "pending",
    };

    const result = await save(draft);
    setSaving(false);
    if (!result.ok) {
      toast({
        tone: "warning",
        title: t("appt.form.slotTaken"),
        detail: result.error,
      });
      return;
    }

    toast({
      tone: "success",
      title: editing ? t("appt.updated") : t("appt.booked"),
      detail: t("toast.apptSavedDetail", {
        patient: result.appointment.patient.name,
        time: formatTime(result.appointment.start),
        doctor: doctors.find((d) => d.id === doctorId)?.name ?? "",
      }),
    });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        size="lg"
        title={editing ? t("appt.editTitle") : t("appt.newTitle")}
        description={
          editing
            ? t("hint.changesChecked")
            : t("hint.pickAndCheck")
        }
        footer={
          <>
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              {t("common.cancel")}
            </Button>
            <Button
              variant="primary"
              onClick={() => void submit()}
              disabled={availability?.ok === false || saving}
            >
              <CalendarCheck />
              {editing ? t("common.saveChanges") : t("appt.book")}
            </Button>
          </>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label={t("appt.form.patient")}
            required
            className="sm:col-span-2"
            error={touched && missing.patientId ? t("v.choosePatient") : undefined}
          >
            <Select
              value={patientId}
              onValueChange={setPatientId}
              options={patientOptions(t, sessionPatients)}
              placeholder={t("appt.form.patientPlaceholder")}
              invalid={touched && missing.patientId}
              ariaLabel={t("col.patient")}
            />
          </Field>

          <Field
            label={t("appt.form.clinician")}
            required
            error={touched && missing.doctorId ? t("v.chooseClinician") : undefined}
          >
            <Select
              value={doctorId}
              onValueChange={setDoctorId}
              options={
                // The clinic's own clinicians where there is a database.
                // A dentist id is a foreign key: offering one of the
                // fixture's six means the database refuses the booking
                // once the whole form has been filled in and the time
                // agreed with the patient.
                liveClinicians.length
                  ? liveClinicians.map((c) => ({
                      value: c.id,
                      label: c.name,
                      hint: undefined,
                    }))
                  : doctorOptions(t, sessionDoctors)
              }
              placeholder={t("appt.form.clinicianPlaceholder")}
              invalid={touched && missing.doctorId}
              ariaLabel={t("col.clinician")}
            />
          </Field>

          {/* Only worth showing once a clinician makes a default possible. */}
          {doctorId && chairChoices.length > 1 && (
            <Field label={t("appt.chair")}>
              <Select
                value={effectiveChair}
                onValueChange={setChair}
                options={chairChoices.map((name: string) => ({
                  value: name,
                  label: pickText(name, CHAIR_AR),
                }))}
                ariaLabel={t("appt.chair")}
                // Without this the field falls back to the component's
                // English "Select…", which is the one stray English word
                // on an otherwise Arabic form.
                placeholder={t("appt.chooseChair")}
              />
            </Field>
          )}

          <Field
            label={t("appt.form.service")}
            required
            hint={
              service
                ? `${fmt.duration(service.durationMin)} · ${fmt.money(service.price)}`
                : t("hint.durationFollows")
            }
            error={touched && missing.serviceId ? t("v.chooseService") : undefined}
          >
            <Select
              value={serviceId}
              onValueChange={setServiceId}
              options={serviceOptionsFor(
                doctorId,
                t,
                serviceChoices,
                // A clinician's service list is part of the fixture's
                // profile, and the clinic's own staff have none yet, so
                // nothing is filtered out rather than everything being.
                liveServices.length ? undefined : lookupDoctor(doctorId)
              )}
              placeholder={t("appt.form.servicePlaceholder")}
              invalid={touched && missing.serviceId}
              ariaLabel={t("col.service")}
            />
          </Field>

          <Field
            label={t("appt.form.date")}
            required
            htmlFor="appt-date"
            error={touched && missing.date ? t("v.pickDate") : undefined}
          >
            <Input
              id="appt-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              invalid={touched && missing.date}
            />
          </Field>

          <Field
            label={t("appt.form.startTime")}
            required
            htmlFor="appt-time"
            hint={
              service
                ? t("appt.endsAfter", { duration: fmt.duration(durationMin) })
                : undefined
            }
            error={touched && missing.time ? t("v.pickStartTime") : undefined}
          >
            <Input
              id="appt-time"
              type="time"
              step={900}
              value={time}
              onChange={(e) => setTime(e.target.value)}
              invalid={touched && missing.time}
            />
          </Field>

          {availability ? (
            <div
              className={cn(
                "sm:col-span-2 rounded-field border px-3 py-2.5 text-small",
                availability.ok
                  ? "border-status-completed/25 bg-status-completed-bg/60 text-status-completed"
                  : "border-status-pending/30 bg-status-pending-bg/70 text-status-pending"
              )}
            >
              <p className="flex items-start gap-2 font-medium">
                {availability.ok ? (
                  <CalendarCheck className="mt-px size-4 shrink-0" />
                ) : (
                  <AlertTriangle className="mt-px size-4 shrink-0" />
                )}
                {availability.message}
              </p>

              {/*
                Only where the fixture supplies a rota. With a database
                there is none -- the schema keeps the branch's opening
                hours but not each clinician's -- so `availableSlots`
                returns nothing whatever the day looks like. Printing
                this then tells the receptionist the clinician's day is
                full when it may be almost empty, and sends her away
                from a time the clinic would have accepted.
              */}
              {availability.ok === false &&
                availability.kind === "clash" &&
                suggestions.length === 0 &&
                !liveClinicians.length && (
                <p className="mt-2 text-[0.75rem] leading-[1.15rem] text-ink-muted">
                  {t("appt.noGapLeft", {
                    duration: fmt.duration(durationMin),
                  })}
                </p>
                )}

              {suggestions.length > 0 && (
                <div className="mt-2.5">
                  <p className="text-[0.75rem] text-ink-muted">
                    {t("appt.nextFreeThatDay")}
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {suggestions.map((s) => (
                      <button
                        key={s}
                        onClick={() => setTime(s.slice(11, 16))}
                        className="inline-flex items-center gap-1 rounded-full border border-line bg-surface px-2 py-0.5 text-[0.75rem] font-medium tabular-nums text-ink-soft transition-colors hover:border-forest-300 hover:text-forest-700"
                      >
                        <Clock className="size-3" />
                        {formatTime(s)}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : null}

          <Field
            label={t("appt.form.note")}
            className="sm:col-span-2"
            hint={t("appt.form.noteHint")}
          >
            <Textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={t("appt.form.notePlaceholder")}
            />
          </Field>
        </div>
      </DialogContent>
    </Dialog>
  );
}
