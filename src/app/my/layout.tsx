import type { Metadata } from "next";
import { PatientApp } from "@/components/patient-app/shell";

export const metadata: Metadata = {
  title: "Luceat — my clinic",
  description:
    "Book appointments, follow your treatment and see your record at Luceat Dental.",
};

export default function PatientLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return <PatientApp>{children}</PatientApp>;
}
