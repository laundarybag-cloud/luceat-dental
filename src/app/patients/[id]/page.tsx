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
  const patient = patientById(id);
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
