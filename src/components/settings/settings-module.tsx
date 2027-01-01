"use client";

import * as React from "react";
import { dbConfigured } from "@/lib/db/client";
import Link from "next/link";
import {
  ArrowRight,
  Building2,
  CalendarClock,
  Check,
  CircleAlert,
  Clock,
  Coins,
  Globe,
  Info,
  Languages,
  RotateCcw,
  MapPin,
  Armchair,
  Plus,
  ShieldCheck,
  Trash2,
  Sparkles,
} from "lucide-react";
import {
  dayNames,
  DEFAULT_SETTINGS,
  CURRENCY_OPTIONS,
  SLOT_OPTIONS,
  describeHours,
  formatHour,
  resetSettings,
  setDayHours,
  settingsEdited,
  updateSettings,
  type DayHours,
} from "@/lib/settings";
import { PERMISSION_LABEL, permissionsFor } from "@/lib/access";
import { cn } from "@/lib/utils";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { Badge } from "@/components/ui/badge";
import {
  Separator,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { useRole } from "@/components/access/role-context";
import {
  useDoctorsStore,
  useUsersStore,
} from "@/components/shell/admin-stores";
import { useSettings } from "./settings-context";
import { useI18n } from "@/components/i18n/locale-context";
import { moneyIn } from "@/lib/i18n";
import { roleKey, roleDescriptionKey, permissionKey, dayKey } from "@/lib/i18n/domain";
import { LanguageSwitcher } from "@/components/i18n/language-switcher";

const HOUR_OPTIONS = Array.from({ length: 25 }, (_, h) => ({
  value: String(h),
  label: h === 24 ? "24:00" : formatHour(h),
}));

/* ------------------------------------------------------------- helpers */

function Row({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 sm:pe-6">
        <p className="text-small font-medium text-ink">{title}</p>
        <p className="mt-0.5 text-[0.75rem] leading-5 text-ink-muted">
          {description}
        </p>
      </div>
      {children && <div className="shrink-0">{children}</div>}
    </div>
  );
}

/** Marks a control that really changes behaviour, and names what it changes. */
function Live({ children }: { children: React.ReactNode }) {
  return (
    <span className="mt-1.5 flex items-start gap-1.5 text-[0.75rem] text-forest-700">
      <Check className="mt-px size-3.5 shrink-0" />
      {children}
    </span>
  );
}

/* -------------------------------------------------------------- module */

export function SettingsModule() {
  const toast = useToast();
  const settings = useSettings();
  const { t, fmt, locale } = useI18n();
  const { role, matrix, matrixEdited } = useRole();
  const { items: doctors, update: updateDoctor } = useDoctorsStore();
  const { items: staff, update: updateUser } = useUsersStore();

  /**
   * What one price looks like in a currency, so the picker shows the real
   * symbol and grouping rather than a bare code. Goes through the shared
   * formatter so the preview cannot drift from the prices it previews.
   */
  const sample = (code: string) => moneyIn(1200, code, locale);

  const [branchErrors, setBranchErrors] = React.useState<
    Record<number, string | undefined>
  >({});

  /** People still attached to a branch, which is what blocks removing it. */
  const headcount = (branch: string) =>
    doctors.filter((d) => d.branch === branch).length +
    staff.filter((u) => u.branch === branch).length;

  /**
   * Renaming a branch carries the clinicians and staff with it. Leaving
   * their records pointing at a name that no longer exists would quietly
   * drop them out of every branch filter, which is worse than refusing the
   * rename outright.
   */
  const renameBranch = (index: number, value: string) => {
    const previous = settings.branches[index];
    const next = [...settings.branches];
    next[index] = value;
    updateSettings({ branches: next });

    const trimmed = value.trim();
    const clash = settings.branches.some(
      (b, i) => i !== index && b.trim() === trimmed
    );
    setBranchErrors((e) => ({
      ...e,
      [index]: !trimmed
        ? t("settings.branches.emptyName")
        : clash
          ? t("settings.branches.duplicate")
          : undefined,
    }));
    if (!trimmed || clash) return;

    for (const d of doctors)
      if (d.branch === previous) updateDoctor(d.id, { branch: value });
    for (const u of staff)
      if (u.branch === previous) updateUser(u.id, { branch: value });
  };

  const addBranch = () => {
    const base = t("settings.branches.newName");
    let name = base;
    for (let n = 2; settings.branches.includes(name); n++) name = `${base} ${n}`;
    updateSettings({ branches: [...settings.branches, name] });
  };

  const removeBranch = (index: number) => {
    const next = settings.branches.filter((_, i) => i !== index);
    updateSettings({ branches: next });
    setBranchErrors({});
  };


  const [draft, setDraft] = React.useState({
    name: settings.name,
    phone: settings.phone,
    email: settings.email,
    address: settings.address,
  });
  const [errors, setErrors] = React.useState<Record<string, string>>({});

  /*
    Resync when the clinic's own details land.

    `useState` takes its initial value once, at mount, and the clinic is
    read from the database a moment later -- so this form kept showing
    the fixture's San Francisco address and +1 415 number over a real
    practice, reported itself as edited when nobody had typed, and would
    have written that number back over the clinic's own on the first
    save. It follows the store until somebody edits a field; after that
    their typing is theirs and is left alone.
  */
  const [touched, setTouched] = React.useState(false);
  React.useEffect(() => {
    if (touched) return;
    setDraft({
      name: settings.name,
      phone: settings.phone,
      email: settings.email,
      address: settings.address,
    });
  }, [touched, settings.name, settings.phone, settings.email, settings.address]);

  const profileDirty =
    draft.name !== settings.name ||
    draft.phone !== settings.phone ||
    draft.email !== settings.email ||
    draft.address !== settings.address;

  const saveProfile = () => {
    const next: Record<string, string> = {};
    if (!draft.name.trim()) next.name = t("settings.profile.errName");
    if (!/^\+?[\d\s()-]{7,}$/.test(draft.phone.trim()))
      next.phone = t("settings.profile.errPhone");
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(draft.email.trim()))
      next.email = t("settings.profile.errEmail");
    if (!draft.address.trim()) next.address = t("settings.profile.errAddress");
    setErrors(next);
    if (Object.keys(next).length) return;

    updateSettings({
      name: draft.name.trim(),
      phone: draft.phone.trim(),
      email: draft.email.trim(),
      address: draft.address.trim(),
    });
    toast({
      tone: "success",
      title: t("settings.profile.savedTitle"),
      // Live, the details are written to the clinic's own row and a
      // reload reads them back. Telling the owner her clinic's
      // telephone number is session state, after it has been stored,
      // invites her to type it again every visit.
      detail: t(dbConfigured ? "hint.identityKept" : "hint.identityNote"),
    });
  };

  /** Edit one session of a day. */
  const changeSession = (day: number, index: number, patch: Partial<DayHours>) => {
    const sessions = [...(settings.hours[day] ?? [])];
    const merged = { ...sessions[index], ...patch };
    // Closing before opening would make every booking that day invalid with
    // no way to see why, so the pair is kept in order here.
    if (merged.close <= merged.open) {
      merged.close = Math.min(24, merged.open + 1);
    }
    sessions[index] = merged;
    setDayHours(day, sessions);
  };

  const closeDay = (day: number) => setDayHours(day, []);

  /**
   * Open a closed day, or add a second session to an open one.
   *
   * A new session starts after the last one ends, because the only reason
   * to add one is to describe a shift that comes later in the day.
   */
  const addSession = (day: number) => {
    const sessions = settings.hours[day] ?? [];
    if (!sessions.length) {
      setDayHours(day, [{ open: 9, close: 17 }]);
      return;
    }
    const last = sessions[sessions.length - 1];
    if (last.close >= 23) return;
    const open = Math.min(23, last.close + 1);
    setDayHours(day, [...sessions, { open, close: Math.min(24, open + 4) }]);
  };

  const [chairErrors, setChairErrors] = React.useState<
    Record<number, string | undefined>
  >({});

  /** Clinicians whose usual chair this is, which is what blocks removing it. */
  const chairUsers = (chair: string) =>
    doctors.filter((d) => d.room === chair).length;

  const renameChair = (index: number, value: string) => {
    const previous = settings.chairs[index];
    const next = [...settings.chairs];
    next[index] = value;
    updateSettings({ chairs: next });

    const clash = settings.chairs.some((c, i) => i !== index && c === value);
    setChairErrors((prev) => ({
      ...prev,
      [index]: !value.trim()
        ? t("settings.chairs.empty")
        : clash
          ? t("settings.chairs.duplicate")
          : undefined,
    }));

    // A clinician's usual chair is a reference to this name, so it moves
    // with it rather than silently pointing at a chair that is gone.
    if (value.trim() && !clash) {
      for (const d of doctors) {
        if (d.room === previous) updateDoctor(d.id, { room: value });
      }
    }
  };

  const addChair = () => {
    const base = t("settings.chairs.newName");
    let name = base;
    let n = 2;
    while (settings.chairs.includes(name)) name = `${base} ${n++}`;
    updateSettings({ chairs: [...settings.chairs, name] });
  };

  const removeChair = (index: number) => {
    updateSettings({ chairs: settings.chairs.filter((_, i) => i !== index) });
    setChairErrors({});
  };

  const removeSession = (day: number, index: number) =>
    setDayHours(
      day,
      (settings.hours[day] ?? []).filter((_, i) => i !== index)
    );

  const edited = settingsEdited();

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 basis-full sm:flex-1 sm:basis-auto">
          <h1 className="text-title text-ink">{t("settings.title")}</h1>
          <p className="text-[0.75rem] text-ink-muted">
{t("settings.subtitle")}
          </p>
        </div>
        {/*
          Restoring "the defaults" means the clinic the fixtures ship
          with, which is nobody's clinic. Against a real database that
          would replace this clinic's name, hours and chairs with a
          sample one's and save the lot. The button is for the demo.
        */}
        {edited && !dbConfigured && (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              resetSettings();
              setDraft({
                name: DEFAULT_SETTINGS.name,
                phone: DEFAULT_SETTINGS.phone,
                email: DEFAULT_SETTINGS.email,
                address: DEFAULT_SETTINGS.address,
              });
              setErrors({});
              toast({ tone: "info", title: t("settings.restoredToast") });
            }}
          >
            <RotateCcw />
            {t("common.restoreDefaults")}
          </Button>
        )}
      </div>

      <Tabs defaultValue="clinic" className="min-w-0">
        <div className="scrollbar-slim -mx-1 overflow-x-auto px-1 pb-1">
          <TabsList className="w-max">
            <TabsTrigger value="clinic">{t("settings.tab.clinic")}</TabsTrigger>
            <TabsTrigger value="scheduling">{t("settings.tab.scheduling")}</TabsTrigger>
            <TabsTrigger value="language">{t("settings.tab.language")}</TabsTrigger>
            <TabsTrigger value="access">{t("settings.tab.access")}</TabsTrigger>
            <TabsTrigger value="about">{t("settings.tab.about")}</TabsTrigger>
          </TabsList>
        </div>

        <div className="mt-4 space-y-4">
          {/* ----------------------------------------------------- clinic */}
          <TabsContent value="clinic" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle hint={t("settings.profile.hint")}>
                  {t("settings.profile.title")}
                </CardTitle>
                <Building2 className="size-4 text-ink-faint" />
              </CardHeader>
              <CardBody className="space-y-4">
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <Field
                    label={t("settings.profile.name")}
                    required
                    htmlFor="st-name"
                    error={errors.name}
                  >
                    <Input
                      id="st-name"
                      value={draft.name}
                      onChange={(e) =>
                        {
                        setTouched(true);
                        setDraft((d) => ({ ...d, name: e.target.value }));
                      }
                      }
                      invalid={!!errors.name}
                    />
                  </Field>
                  <Field
                    label={t("settings.profile.phone")}
                    required
                    htmlFor="st-phone"
                    error={errors.phone}
                    hint={t("settings.profile.phoneHint")}
                  >
                    <Input
                      id="st-phone"
                      dir="ltr"
                      value={draft.phone}
                      onChange={(e) =>
                        {
                        setTouched(true);
                        setDraft((d) => ({ ...d, phone: e.target.value }));
                      }
                      }
                      invalid={!!errors.phone}
                    />
                  </Field>
                  <Field
                    label={t("settings.profile.email")}
                    required
                    htmlFor="st-email"
                    error={errors.email}
                  >
                    <Input
                      id="st-email"
                      dir="ltr"
                      value={draft.email}
                      onChange={(e) =>
                        {
                        setTouched(true);
                        setDraft((d) => ({ ...d, email: e.target.value }));
                      }
                      }
                      invalid={!!errors.email}
                    />
                  </Field>
                  <Field
                    label={t("settings.profile.address")}
                    required
                    htmlFor="st-address"
                    error={errors.address}
                  >
                    <Input
                      id="st-address"
                      value={draft.address}
                      onChange={(e) =>
                        {
                        setTouched(true);
                        setDraft((d) => ({ ...d, address: e.target.value }));
                      }
                      }
                      invalid={!!errors.address}
                    />
                  </Field>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={saveProfile}
                    disabled={!profileDirty}
                  >
                    {t("settings.profile.save")}
                  </Button>
                  {profileDirty && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setDraft({
                          name: settings.name,
                          phone: settings.phone,
                          email: settings.email,
                          address: settings.address,
                        });
                        setErrors({});
                      }}
                    >
                      {t("common.discard")}
                    </Button>
                  )}
                </div>
                <Live>{t("settings.profile.live")}</Live>
              </CardBody>
            </Card>

            {/* ------------------------------------------------- currency */}
            <Card>
              <CardHeader>
                <CardTitle hint={t("settings.currency.hint")}>
                  {t("settings.currency.title")}
                </CardTitle>
                <Coins className="size-4 text-ink-faint" />
              </CardHeader>
              <CardBody className="divide-y divide-line">
                <Row
                  title={t("settings.currency.label")}
                  description={t("settings.currency.live")}
                >
                  <Select
                    value={settings.currency}
                    onValueChange={(v) => updateSettings({ currency: v })}
                    ariaLabel={t("settings.currency.label")}
                    className="w-40"
                    options={CURRENCY_OPTIONS.map((code) => ({
                      value: code,
                      // The sample keeps the picker honest: the clinic sees
                      // the symbol and digit grouping it will actually get,
                      // in the language it is reading right now.
                      label: `${code} · ${sample(code)}`,
                    }))}
                  />
                </Row>
              </CardBody>
            </Card>

            {/* ------------------------------------------------- branches */}
            <Card>
              <CardHeader>
                <CardTitle hint={t("settings.branches.hint")}>
                  {t("settings.branches.title")}
                </CardTitle>
                <MapPin className="size-4 text-ink-faint" />
              </CardHeader>
              <CardBody className="space-y-3">
                {settings.branches.map((branch, i) => {
                  const assigned = headcount(branch);
                  const blocked = settings.branches.length === 1 || assigned > 0;
                  return (
                    <div key={i} className="flex items-end gap-2">
                      <Field
                        label={t("settings.branches.label", { n: i + 1 })}
                        className="flex-1"
                        error={branchErrors[i]}
                      >
                        <Input
                          value={branch}
                          onChange={(e) => renameBranch(i, e.target.value)}
                          aria-label={t("settings.branches.label", { n: i + 1 })}
                        />
                      </Field>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="mb-1 shrink-0"
                        disabled={blocked}
                        aria-label={t("settings.branches.remove", { name: branch })}
                        title={
                          assigned > 0
                            ? t("settings.branches.inUse", {
                                name: branch,
                                count: fmt.number(assigned),
                              })
                            : undefined
                        }
                        onClick={() => removeBranch(i)}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  );
                })}
                <div className="flex items-center justify-between gap-3 pt-1">
                  <Button variant="secondary" size="sm" onClick={addBranch}>
                    <Plus className="size-4" />
                    {t("settings.branches.add")}
                  </Button>
                  <Live>{t("settings.branches.live")}</Live>
                </div>
                {settings.branches.length === 1 && (
                  <p className="text-[0.75rem] leading-5 text-ink-faint">
                    {t("settings.branches.single")}
                  </p>
                )}
              </CardBody>
            </Card>

            {/* --------------------------------------------------- chairs */}
            <Card>
              <CardHeader>
                <CardTitle hint={t("settings.chairs.body")}>
                  {t("settings.chairs.title")}
                </CardTitle>
                <Armchair className="size-4 text-ink-faint" />
              </CardHeader>
              <CardBody className="space-y-3">
                {settings.chairs.map((chair, i) => {
                  const users = chairUsers(chair);
                  const blocked = settings.chairs.length === 1 || users > 0;
                  return (
                    <div key={i} className="flex items-end gap-2">
                      <Field
                        label={t("settings.chairs.label", { n: i + 1 })}
                        className="flex-1"
                        error={chairErrors[i]}
                      >
                        <Input
                          value={chair}
                          onChange={(e) => renameChair(i, e.target.value)}
                          aria-label={t("settings.chairs.label", { n: i + 1 })}
                        />
                      </Field>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="mb-1 shrink-0"
                        disabled={blocked}
                        aria-label={t("settings.chairs.remove", { name: chair })}
                        title={
                          users > 0
                            ? t("settings.chairs.inUse", {
                                name: chair,
                                n: fmt.number(users),
                              })
                            : settings.chairs.length === 1
                              ? t("settings.chairs.last")
                              : undefined
                        }
                        onClick={() => removeChair(i)}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  );
                })}
                <Button variant="secondary" size="sm" onClick={addChair}>
                  <Plus className="size-4" />
                  {t("settings.chairs.add")}
                </Button>
              </CardBody>
            </Card>
          </TabsContent>

          {/* ------------------------------------------------- scheduling */}
          <TabsContent value="scheduling" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle hint={describeHours(settings, t("settings.hours.closedWord"))}>
                  {t("settings.hours.title")}
                </CardTitle>
                <Clock className="size-4 text-ink-faint" />
              </CardHeader>
              <CardBody className="space-y-1 divide-y divide-line">
                {dayNames().map((name, day) => {
                  const hours = settings.hours[day];
                  return (
                    <div
                      key={name}
                      className="flex flex-wrap items-center gap-3 py-2.5"
                    >
                      <span className="w-24 shrink-0 text-small text-ink">
                        {t(dayKey(day))}
                      </span>

                      <Button
                        variant={hours.length ? "secondary" : "primary"}
                        size="sm"
                        onClick={() =>
                          hours.length ? closeDay(day) : addSession(day)
                        }
                        className="w-24 justify-center"
                      >
                        {hours.length
                          ? t("settings.hours.open")
                          : t("settings.hours.closed")}
                      </Button>

                      {hours.length ? (
                        <span className="flex flex-wrap items-center gap-2">
                          {hours.map((session, i) => (
                            <span key={i} className="flex items-center gap-2">
                              {i > 0 && (
                                <span className="text-small text-ink-faint">·</span>
                              )}
                              <Select
                                value={String(session.open)}
                                onValueChange={(v) =>
                                  changeSession(day, i, { open: Number(v) })
                                }
                                ariaLabel={t("settings.hours.openingTime", {
                                  day: t(dayKey(day)),
                                })}
                                className="w-28"
                                options={HOUR_OPTIONS.slice(0, 24)}
                              />
                              <span className="text-small text-ink-faint">
                                {t("settings.hours.to")}
                              </span>
                              <Select
                                value={String(session.close)}
                                onValueChange={(v) =>
                                  changeSession(day, i, { close: Number(v) })
                                }
                                ariaLabel={t("settings.hours.closingTime", {
                                  day: t(dayKey(day)),
                                })}
                                className="w-28"
                                options={HOUR_OPTIONS.slice(1)}
                              />
                              {/* The first session is the day itself; only a
                                  second one can be taken away on its own. */}
                              {i > 0 && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  aria-label={t("settings.hours.removeSession", {
                                    from: formatHour(session.open),
                                    to: formatHour(session.close),
                                  })}
                                  onClick={() => removeSession(day, i)}
                                >
                                  <Trash2 className="size-4" />
                                </Button>
                              )}
                            </span>
                          ))}
                          {hours.length < 2 && hours[hours.length - 1].close < 23 && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => addSession(day)}
                            >
                              <Plus className="size-4" />
                              {t("settings.hours.addSession")}
                            </Button>
                          )}
                        </span>
                      ) : (
                        <span className="text-[0.75rem] text-ink-faint">
                          {t("settings.hours.noBooking")}
                        </span>
                      )}
                    </div>
                  );
                })}
              </CardBody>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle hint={t("settings.slots.hint")}>
                  {t("settings.slots.title")}
                </CardTitle>
                <CalendarClock className="size-4 text-ink-faint" />
              </CardHeader>
              <CardBody className="divide-y divide-line">
                <Row
                  title={t("settings.slots.label")}
                  description={t("hint.slotInterval")}
                >
                  <Select
                    value={String(settings.slotMinutes)}
                    onValueChange={(v) =>
                      updateSettings({ slotMinutes: Number(v) })
                    }
                    ariaLabel={t("settings.slots.label")}
                    className="w-40"
                    options={SLOT_OPTIONS.map((m) => ({
                      value: String(m),
                      label: t("settings.slots.minutes", { count: m }),
                    }))}
                  />
                </Row>
              </CardBody>
            </Card>

            <div className="rounded-card border border-forest-200/70 bg-forest-50/50 px-4 py-3.5">
              <p className="flex items-start gap-2 text-[0.75rem] leading-5 text-forest-900">
                <Sparkles className="mt-px size-3.5 shrink-0 text-forest-600" />
                <span>
                  <strong className="font-semibold">
                    {t("settings.scheduling.liveTitle")}
                  </strong>{" "}
                  {t("settings.scheduling.liveBody")}
                </span>
              </p>
            </div>
          </TabsContent>

          {/* --------------------------------------------------- language */}
          <TabsContent value="language" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle hint={t("settings.language.hint")}>
                  {t("settings.language.title")}
                </CardTitle>
                <Languages className="size-4 text-ink-faint" />
              </CardHeader>
              <CardBody className="divide-y divide-line">
                <Row
                  title={t("settings.language.interface")}
                  description={t("settings.language.interfaceDescription")}
                >
                  <LanguageSwitcher />
                </Row>
                <Row
                  title={t("settings.language.direction")}
                  description={t("settings.language.directionDescription")}
                >
                  {/* Direction is not independently settable: it follows the
                      language, so showing it as a toggle would invite a
                      combination the interface does not support. */}
                  <Badge tone="neutral">
                    {locale === "ar"
                      ? t("settings.language.rtl")
                      : t("settings.language.ltr")}
                  </Badge>
                </Row>
                <Row
                  title={t("settings.language.numerals")}
                  description={t("settings.language.numeralsDescription")}
                >
                  <Badge tone="neutral">
                    {t("settings.language.numeralsValue")}
                  </Badge>
                </Row>
              </CardBody>
            </Card>

            <p className="flex items-start gap-2 text-[0.75rem] leading-5 text-ink-muted">
              <CircleAlert className="mt-px size-3.5 shrink-0" />
              {t("settings.language.contentNote")}
            </p>
          </TabsContent>

          {/* ----------------------------------------------------- access */}
          <TabsContent value="access" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle hint={t("settings.access.hint")}>
                  {t("settings.access.title")}
                </CardTitle>
                <ShieldCheck className="size-4 text-ink-faint" />
              </CardHeader>
              <CardBody className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-small text-ink">
                    {t(roleKey(role))}
                  </span>
                  {matrixEdited && (
                    <Badge tone="gold">{t("settings.access.edited")}</Badge>
                  )}
                </div>
                <p className="text-[0.75rem] leading-5 text-ink-muted">
                  {t(roleDescriptionKey(role))}
                </p>

                <Separator />

                <ul className="grid grid-cols-1 gap-x-6 gap-y-1.5 sm:grid-cols-2">
                  {(
                    Object.keys(PERMISSION_LABEL) as (keyof typeof PERMISSION_LABEL)[]
                  ).map((permission) => {
                    const allowed = matrix[role].includes(permission);
                    return (
                      <li
                        key={permission}
                        className="flex items-center gap-2 text-[0.75rem]"
                      >
                        <span
                          className={cn(
                            "size-1.5 shrink-0 rounded-full",
                            allowed ? "bg-status-completed" : "bg-line"
                          )}
                          aria-hidden
                        />
                        <span
                          className={cn(
                            allowed ? "text-ink-soft" : "text-ink-faint line-through"
                          )}
                        >
                          {t(permissionKey(permission))}
                        </span>
                      </li>
                    );
                  })}
                </ul>

                <Separator />

                <p className="text-[0.75rem] leading-5 text-ink-muted">
{t("settings.access.footnote")}
                  {matrix[role].length !== permissionsFor(role).length &&
                    t("settings.access.differs")}
                </p>
                <Button variant="secondary" size="sm" asChild>
                  <Link href="/users">
                    {t("settings.access.openUsers")}
                    <ArrowRight className="rtl:rotate-180" />
                  </Link>
                </Button>
              </CardBody>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle hint={t("settings.elsewhere.hint")}>
                  {t("settings.elsewhere.title")}
                </CardTitle>
                <Globe className="size-4 text-ink-faint" />
              </CardHeader>
              <CardBody className="divide-y divide-line">
                <Row
                  title={t("settings.elsewhere.remindersTitle")}
                  description={t("settings.elsewhere.remindersBody")}
                >
                  <Button variant="ghost" size="sm" asChild>
                    <Link href="/notifications">
                      {t("nav.notifications")}
                      <ArrowRight className="rtl:rotate-180" />
                    </Link>
                  </Button>
                </Row>
                <Row
                  title={t("settings.elsewhere.assistantTitle")}
                  description={t("settings.elsewhere.assistantBody")}
                >
                  <Button variant="ghost" size="sm" asChild>
                    <Link href="/ai-assistant">
                      {t("nav.assistant")}
                      <ArrowRight className="rtl:rotate-180" />
                    </Link>
                  </Button>
                </Row>
                <Row
                  title={t("settings.elsewhere.servicesTitle")}
                  description={t("settings.elsewhere.servicesBody")}
                >
                  <Button variant="ghost" size="sm" asChild>
                    <Link href="/services">
                      {t("nav.services")}
                      <ArrowRight className="rtl:rotate-180" />
                    </Link>
                  </Button>
                </Row>
              </CardBody>
            </Card>
          </TabsContent>

          {/* ------------------------------------------------------ about */}
          <TabsContent value="about" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle hint={t("settings.about.hint")}>
                  {t("settings.about.title")}
                </CardTitle>
                <Info className="size-4 text-ink-faint" />
              </CardHeader>
              <CardBody className="space-y-3 text-[0.75rem] leading-5 text-ink-muted">
                <p>{t("settings.about.intro")}</p>

                <Separator />

                <div>
                  <p className="mb-1.5 text-small font-medium text-ink">
                    {t("settings.about.realTitle")}
                  </p>
                  <ul className="space-y-1">
                    {(
                      [
                        "settings.about.real1",
                        "settings.about.real2",
                        "settings.about.real3",
                        "settings.about.real4",
                        "settings.about.real5",
                      ] as const
                    ).map((key) => (
                      <li key={key} className="flex gap-2">
                        <Check className="mt-0.5 size-3.5 shrink-0 text-status-completed" />
                        <span>{t(key)}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <Separator />

                <div>
                  <p className="mb-1.5 text-small font-medium text-ink">
                    {t("settings.about.notTitle")}
                  </p>
                  <ul className="space-y-1">
                    {(
                      [
                        "settings.about.not1",
                        "settings.about.not2",
                        "settings.about.not3",
                        "settings.about.not4",
                        "settings.about.not5",
                        "settings.about.not6",
                      ] as const
                    ).map((key) => (
                      <li key={key} className="flex gap-2">
                        <span
                          className="mt-[0.4rem] size-1 shrink-0 rounded-full bg-ink-faint"
                          aria-hidden
                        />
                        <span>{t(key)}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <Separator />

                <p>{t("settings.about.credits")}</p>
              </CardBody>
            </Card>
          </TabsContent>
        </div>
      </Tabs>
    </div>
  );
}
