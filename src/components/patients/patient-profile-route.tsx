"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, UserX } from "lucide-react";
import type { Appointment } from "@/lib/types";
import type { PatientRecord } from "@/lib/mock/patients";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/components/i18n/locale-context";
import { usePatientLookup } from "./store";
import { PatientProfile } from "./patient-profile";

/**
 * Resolves the patient for /patients/[id].
 *
 * The route is server-rendered from the fixture, so a patient registered in
 * this session is not in `generateStaticParams` and the server has never
 * heard of them. This runs on the client, where the session register does
 * know, and prefers it — which also means an edit made this session shows on
 * the profile rather than only in the list.
 *
 * It renders nothing until mounted. The server and the first client render
 * must agree, and they cannot: the server has the fixture and the client has
 * the session. Painting the server's answer first would flash "no such
 * patient" at someone who just registered one.
 */
export function PatientProfileRoute({
  id,
  fallback,
  appointments,
}: {
  id: string;
  fallback?: PatientRecord;
  appointments: Appointment[];
}) {
  const { t } = useI18n();
  const lookup = usePatientLookup();
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => setMounted(true), []);

  if (!mounted) return null;

  const patient = lookup(id) ?? fallback;

  if (!patient) {
    return (
      <Card className="flex flex-col items-center gap-3 px-6 py-14 text-center">
        <UserX className="size-7 text-ink-faint" />
        <div className="space-y-1">
          <p className="font-semibold text-ink">{t("patients.gone.title")}</p>
          <p className="mx-auto max-w-sm text-small text-ink-muted">
            {t("patients.gone.body")}
          </p>
        </div>
        <Button asChild variant="secondary" size="sm">
          <Link href="/patients">
            <ArrowLeft className="size-4 rtl:rotate-180" />
            {t("patients.gone.back")}
          </Link>
        </Button>
      </Card>
    );
  }

  return <PatientProfile patient={patient} appointments={appointments} />;
}
