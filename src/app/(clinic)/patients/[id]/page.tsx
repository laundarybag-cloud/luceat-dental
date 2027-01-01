import {
  appointmentsForPatient,
  patientById,
  patientRecords,
} from "@/lib/mock/patients";
import { PatientProfileRoute } from "@/components/patients/patient-profile-route";

export function generateStaticParams() {
  return patientRecords.map((p) => ({ id: p.id }));
}

/**
 * A patient registered in this session has an id the fixture has never seen,
 * so it cannot be pre-rendered. Without this the route 404s on exactly the
 * patient the user just created.
 */
export const dynamicParams = true;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  // Only the fixture is readable from the server, so with a database
  // connected this would put an invented patient's name in the tab and in
  // the browser's history for a record the clinic does not have.
  const live = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
  const patient = live ? undefined : patientById(id);

  return {
    title: patient
      ? `${patient.name} — Luceat Dental`
      : "Patient — Luceat Dental",
  };
}

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  return (
    <PatientProfileRoute
      id={id}
      fallback={patientById(id)}
      appointments={appointmentsForPatient(id)}
    />
  );
}
