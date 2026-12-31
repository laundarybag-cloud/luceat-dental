"use client";

import * as React from "react";
import { doctorById } from "@/lib/mock/clinic";
import { dbConfigured } from "@/lib/db/client";
import { listClinicians } from "@/lib/db/staff";

/**
 * Who the clinic's clinicians are, for showing a name next to a patient.
 *
 * The patient's primary clinician is stored as an id. In demo mode that id
 * belongs to the fixture, and in live mode it belongs to `staff` -- and the
 * two sets never overlap. Resolving a real id against the fixture finds
 * nothing and the profile prints an em dash, so the clinic sees a patient
 * with no clinician when the record plainly has one.
 *
 * This resolves against whichever set is actually in use. It deliberately
 * returns nothing rather than guessing when the id is unknown: an em dash is
 * a gap, but the wrong clinician's name on a patient is a false record.
 */
export type Clinician = { id: string; name: string; avatar: string };

const Ctx = React.createContext<(id: string) => Clinician | undefined>(
  (id) => {
    const d = doctorById(id);
    return d ? { id: d.id, name: d.name, avatar: d.avatar } : undefined;
  }
);

export function CliniciansProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [live, setLive] = React.useState<Clinician[]>([]);

  React.useEffect(() => {
    if (!dbConfigured) return;
    let on = true;
    void listClinicians().then((result) => {
      if (on && result.ok) {
        setLive(
          result.staff.map((c) => ({
            id: c.id,
            name: c.fullName,
            // Staff photographs are not in the database, and borrowing a
            // fixture face for a real person would put a stranger's picture
            // on the clinic's own staff. Initials instead.
            avatar: "",
          }))
        );
      }
    });
    return () => {
      on = false;
    };
  }, []);

  const resolve = React.useCallback(
    (id: string) => {
      if (!id) return undefined;
      if (dbConfigured) return live.find((c) => c.id === id);
      const d = doctorById(id);
      return d ? { id: d.id, name: d.name, avatar: d.avatar } : undefined;
    },
    [live]
  );

  return <Ctx.Provider value={resolve}>{children}</Ctx.Provider>;
}

export function useClinician() {
  return React.useContext(Ctx);
}
