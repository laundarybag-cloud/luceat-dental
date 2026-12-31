"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Search,
  UserPlus,
  Download,
  UserRoundX,
  Phone,
  Mail,
  CalendarPlus,
  FileHeart,
  MoreHorizontal,
} from "lucide-react";
import {
  PATIENT_STATUS_META,
  type PatientRecord,
  type PatientStatus,
} from "@/lib/mock/patients";
import { patientBalance } from "@/lib/mock/billing";
import { formatTime } from "@/lib/schedule";
import { cn } from "@/lib/utils";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/field";
import { Avatar } from "@/components/ui/avatar";
import { DataTable, type Column } from "@/components/ui/data-table";
import { PatientFormDialog } from "./patient-form";
import { usePatients } from "./store";
import { EmptyState } from "@/components/ui/primitives";
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuSeparator,
  MenuTrigger,
} from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { useI18n } from "@/components/i18n/locale-context";
import { useClinician } from "./clinicians";
import { getLocale, LOCALE_META } from "@/lib/i18n/locale";
import { ageOf } from "@/lib/age";

/** Built per call: a formatter captured at import would keep the old locale. */
const shortDate = () =>
  new Intl.DateTimeFormat(LOCALE_META[getLocale()].intlTag, {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
const fmtDate = (iso?: string) =>
  iso ? shortDate().format(new Date(`${iso.slice(0, 10)}T00:00:00.000Z`)) : "—";

function StatusChip({ status }: { status: PatientStatus }) {
  const { t } = useI18n();
  const meta = PATIENT_STATUS_META[status];
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2 py-0.5 text-[0.75rem] font-medium leading-5",
        meta.chip
      )}
    >
      {t(meta.labelKey)}
    </span>
  );
}

export function PatientsRegister() {
  const { t, fmt } = useI18n();
  const router = useRouter();
  const toast = useToast();
  const { patients, addedThisSession, live, error } = usePatients();
  const clinician = useClinician();
  const [query, setQuery] = React.useState("");
  const [status, setStatus] = React.useState("all");
  const [doctor, setDoctor] = React.useState("all");
  const [formOpen, setFormOpen] = React.useState(false);

  // Built from the clinicians the register's own patients are actually
  // under, rather than a fixed list. A filter that offers six names the
  // clinic has never employed narrows the list to nothing and leaves the
  // user wondering where their patients went.
  const clinicianFilters = React.useMemo(() => {
    const seen = new Map<string, string>();
    for (const p of patients) {
      const id = p.primaryDoctorId;
      if (!id || seen.has(id)) continue;
      const c = clinician(id);
      if (c) seen.set(id, c.name);
    }
    return [...seen]
      .sort((a, b) => a[1].localeCompare(b[1]))
      .map(([value, label]) => ({ value, label }));
  }, [patients, clinician]);

  const rows = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    return patients.filter((p) => {
      if (status !== "all" && p.status !== status) return false;
      if (doctor !== "all" && p.primaryDoctorId !== doctor) return false;
      if (
        q &&
        !p.name.toLowerCase().includes(q) &&
        !p.ref.toLowerCase().includes(q) &&
        !p.phone.includes(q) &&
        !p.email.toLowerCase().includes(q)
      )
        return false;
      return true;
    });
  }, [patients, query, status, doctor]);

  /**
   * A patient added this session exists only in React state. The profile route
   * is rendered on the server from the fixture, so following the link would
   * 404 — say why instead.
   */
  // The profile route resolves session patients for itself now, so there is
  // nothing left to refuse here.
  const openProfile = (p: PatientRecord) => router.push(`/patients/${p.id}`);

  const activeFilters =
    (status !== "all" ? 1 : 0) + (doctor !== "all" ? 1 : 0) + (query.trim() ? 1 : 0);

  const reset = () => {
    setQuery("");
    setStatus("all");
    setDoctor("all");
  };

  const columns: Column<PatientRecord>[] = [
    {
      id: "name",
      header: t("col.patient"),
      sortBy: (p) => p.name,
      cell: (p) => (
        <span className="flex min-w-0 items-center gap-3">
          <Avatar src={p.avatar} name={p.name} size="sm" />
          <span className="min-w-0">
            <span className="flex min-w-0 items-center gap-1.5">
              <span className="truncate font-medium text-ink">{p.name}</span>
              {addedThisSession.has(p.id) && (
                <span className="shrink-0 rounded-full bg-forest-50 px-1.5 py-0.5 text-[0.6875rem] font-medium leading-4 text-forest-700">
                  {t("patients.addedNow")}
                </span>
              )}
            </span>
            <span className="block truncate text-[0.75rem] tabular-nums text-ink-faint">
              {(() => {
                const age = ageOf(p);
                return age === undefined
                  ? p.ref
                  : t("patients.refAge", {
                      ref: p.ref,
                      age: fmt.number(age),
                    });
              })()}
            </span>
          </span>
        </span>
      ),
    },
    {
      id: "contact",
      header: t("col.contact"),
      hideBelow: "lg",
      sortBy: (p) => p.email,
      cell: (p) => (
        <span className="block min-w-0">
          <span dir="ltr" className="block truncate text-start tabular-nums">
            {p.phone}
          </span>
          <span className="block truncate text-[0.75rem] text-ink-faint">
            {p.email}
          </span>
        </span>
      ),
    },
    {
      id: "doctor",
      header: t("patients.primaryClinician"),
      hideBelow: "xl",
      sortBy: (p) => clinician(p.primaryDoctorId)?.name ?? "",
      cell: (p) => {
        const d = clinician(p.primaryDoctorId);
        return d ? (
          <span className="flex items-center gap-2">
            <Avatar src={d.avatar} name={d.name} size="xs" />
            <span className="truncate">{d.name.replace("Dr. ", "Dr ")}</span>
          </span>
        ) : (
          "—"
        );
      },
    },
    {
      id: "last",
      header: t("col.lastVisit"),
      hideBelow: "md",
      sortBy: (p) => p.lastVisit ?? "",
      cell: (p) => <span className="tabular-nums">{fmtDate(p.lastVisit)}</span>,
    },
    {
      id: "next",
      header: t("patients.nextAppointment"),
      hideBelow: "sm",
      sortBy: (p) => p.nextAppointment ?? "9999",
      cell: (p) =>
        p.nextAppointment ? (
          <span className="tabular-nums text-ink">
            {fmtDate(p.nextAppointment)}
            <span className="text-ink-faint"> · {formatTime(p.nextAppointment)}</span>
          </span>
        ) : (
          <span className="text-ink-faint">{t("patients.notBooked")}</span>
        ),
    },
    {
      id: "balance",
      header: t("col.balance"),
      align: "end",
      hideBelow: "lg",
      sortBy: (p) => patientBalance(p.id),
      cell: (p) => {
        const owed = patientBalance(p.id);
        return (
          <span
            className={cn(
              "tabular-nums",
              owed > 0 ? "font-semibold text-status-pending" : "text-ink-faint"
            )}
          >
            {owed > 0 ? fmt.money(owed) : "—"}
          </span>
        );
      },
    },
    {
      id: "status",
      header: t("col.status"),
      sortBy: (p) => p.status,
      cell: (p) => <StatusChip status={p.status} />,
    },
    {
      id: "actions",
      header: "",
      align: "end",
      cell: (p) => (
        <Menu>
          <MenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t("aria.actionsFor", { name: p.name })}
              onClick={(e) => e.stopPropagation()}
            >
              <MoreHorizontal />
            </Button>
          </MenuTrigger>
          <MenuContent>
            <MenuItem onClick={() => openProfile(p)}>
              <FileHeart /> {t("patients.openChart")}
            </MenuItem>
            <MenuItem onClick={() => router.push("/appointments")}>
              <CalendarPlus /> {t("patients.bookAppointment")}
            </MenuItem>
            <MenuSeparator />
            <MenuItem>
              <Phone /> Call {p.phone}
            </MenuItem>
            <MenuItem>
              <Mail /> {t("patients.emailPatient")}
            </MenuItem>
          </MenuContent>
        </Menu>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-title text-ink">{t("patients.title")}</h1>
          <p className="text-[0.75rem] text-ink-muted">
            {t("patients.subtitle", {
              count: fmt.number(patients.length),
              overdue: fmt.number(
                patients.filter((p) => p.status === "overdue").length
              ),
            })}
          </p>
        </div>
        <Button
          variant="secondary"
          size="md"
          onClick={() =>
            toast({
              tone: "info",
              title: t("patients.exportNotWired"),
              detail: t("patients.exportNotWiredBody"),
            })
          }
        >
          <Download />
          {t("common.export")}
        </Button>
        <Button
          variant="primary"
          size="md"
          onClick={() => setFormOpen(true)}
        >
          <UserPlus />
          {t("patients.add")}
        </Button>
      </div>

      <Card className="p-4">
        <div className="grid gap-3 md:grid-cols-[1.6fr_1fr_1fr]">
          <div className="relative">
            <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-ink-faint" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("patients.searchPlaceholder")}
              className="ps-9"
              aria-label={t("patients.search")}
            />
          </div>
          <Select
            value={status}
            onValueChange={setStatus}
            ariaLabel={t("aria.filterByStatus")}
            options={[
              { value: "all", label: t("patients.allStatuses") },
              ...(
                Object.keys(PATIENT_STATUS_META) as PatientStatus[]
              ).map((s) => ({
                value: s,
                label: t(PATIENT_STATUS_META[s].labelKey),
              })),
            ]}
          />
          <Select
            value={doctor}
            onValueChange={setDoctor}
            ariaLabel={t("aria.filterByPrimaryClinician")}
            options={[
              { value: "all", label: t("appt.allClinicians") },
              ...clinicianFilters,
            ]}
          />
        </div>
      </Card>

      <PatientFormDialog open={formOpen} onOpenChange={setFormOpen} />

      <Card className="overflow-hidden">
        <DataTable
          rows={rows}
          columns={columns}
          getRowId={(p) => p.id}
          onRowClick={openProfile}
          caption={t("patients.caption")}
          pageSize={10}
          empty={
            <EmptyState
              illustration={
                <span className="flex size-11 items-center justify-center rounded-full bg-forest-50">
                  <UserRoundX className="size-5 text-forest-400" />
                </span>
              }
              title={t("patients.empty.title")}
              description={t("patients.empty.body")}
              action={
                activeFilters ? (
                  <Button variant="secondary" size="sm" onClick={reset}>
                    {t("appt.clearFilters")}
                  </Button>
                ) : undefined
              }
            />
          }
        />
      </Card>

      {/*
        A refused read and a clinic with no patients draw the same empty
        table. Saying which is not a nicety: one of them means the register
        is showing nothing while the staff believe they are looking at
        everything.
      */}
      {error ? (
        <p
          role="alert"
          className="rounded-lg bg-status-cancelled-bg px-3 py-2 text-[0.8125rem] text-status-cancelled"
        >
          {t("patients.loadFailed")}
        </p>
      ) : null}

      <p className="text-[0.75rem] text-ink-muted">
        {t(live ? "patients.liveNote" : "patients.sampleRecordsNote")}
      </p>
    </div>
  );
}

export { fmtDate, StatusChip };
