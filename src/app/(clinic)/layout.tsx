import { AppShell } from "@/components/shell/app-shell";

/**
 * The clinic suite: everything the staff use.
 *
 * This used to be the root layout, which meant the patient app would have
 * been born inside it -- sidebar, command palette, and a stack of
 * providers that read the whole clinic's patients, diary and invoices.
 * A patient is allowed to see none of that, so those reads would not
 * merely have looked wrong, they would have come back empty and thrown.
 * The two apps share a database, a brand and a dictionary. They do not
 * share a shell.
 */
export default function ClinicLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return <AppShell>{children}</AppShell>;
}
