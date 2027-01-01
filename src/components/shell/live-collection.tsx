"use client";

import * as React from "react";
import { dbConfigured } from "@/lib/db/client";
import {
  listStaff,
  saveClinician,
  type ClinicianDraft,
} from "@/lib/db/clinicians";
import {
  listCatalogue,
  saveService,
  type CatalogueService as CatalogueServiceRow,
  type ServiceDraft,
} from "@/lib/db/services";
import {
  applyClinicSettings,
  loadClinic,
  type ClinicShape,
} from "@/lib/db/clinic";
import {
  saveChairs,
  saveClinicContact,
  saveClinicName,
  saveCurrency,
  saveDayHours,
} from "@/lib/db/clinic-write";
import { setSettingsPersister } from "@/lib/settings";
import type { DoctorProfile } from "@/lib/mock/doctors";
import type { StaffUser } from "@/lib/mock/users";
import {
  listAccounts,
  saveAccount,
  type StaffAccount,
} from "@/lib/db/staff-accounts";
import type { CatalogueEntry } from "@/lib/mock/catalogue";
import type { Collection, MutationResult } from "./session-collection";
import { useI18n } from "@/components/i18n/locale-context";

/**
 * The clinicians and services modules, backed by the database.
 *
 * These two screens were built against fixtures that know more than the
 * schema does. A sample clinician has a biography, a photograph, spoken
 * languages, qualifications and a weekly rota; `staff` has none of those
 * columns. A sample service has a description, an image and a chair
 * turnaround buffer; `services` has none of those either.
 *
 * Every one of them is left empty here. The alternative — carrying the
 * fixture's value through where the database is silent — is how a
 * stranger's biography ends up printed under a real dentist's name, and
 * it is the same fault that put an invented patient's prescription on
 * the patient page. An empty field says "not recorded", which is true.
 *
 * Writes go to the database and the list is read again afterwards, so
 * what the screen shows next is what was actually stored rather than
 * what the form hoped to store.
 */

interface LiveStores {
  doctors: Collection<DoctorProfile>;
  services: Collection<CatalogueEntry>;
  users: Collection<StaffUser>;
  loading: boolean;
  error: string | null;
}

const EMPTY = new Set<string>();

export function useLiveCollection(): LiveStores {
  const { locale } = useI18n();
  const [doctorRows, setDoctorRows] = React.useState<DoctorProfile[]>([]);
  const [serviceRows, setServiceRows] = React.useState<CatalogueEntry[]>([]);
  /**
   * The catalogue as the database gave it.
   *
   * `CatalogueEntry` has no `code`, so saving an edit made from the
   * screen alone would write null over a code the clinic uses on its
   * invoices. The raw rows are kept so an edit changes what was edited
   * and leaves the rest of the row as it was.
   */
  const rawServices = React.useRef<Map<string, CatalogueServiceRow>>(new Map());
  /**
   * The clinic as the database gave it.
   *
   * Saving a settings change needs the branch id and the chairs' own
   * ids, neither of which survives the trip through the settings store:
   * it holds a clinic name and a list of chair names and nothing else.
   */
  const clinicRef = React.useRef<ClinicShape | null>(null);
  const [userRows, setUserRows] = React.useState<StaffAccount[]>([]);
  const [loading, setLoading] = React.useState(dbConfigured);
  const [error, setError] = React.useState<string | null>(null);

  const reload = React.useCallback(async () => {
    if (!dbConfigured) return;
    const [staff, catalogue, clinic, accounts] = await Promise.all([
      listStaff(),
      listCatalogue(),
      loadClinic(locale === "ar" ? "ar" : "en"),
      // The same staff table read a second way. `listStaff` shapes it
      // for the clinicians screen, which wants only those who treat
      // patients; this wants everybody, reception and the accountant
      // included, with whether they can actually sign in.
      listAccounts(),
    ]);

    if (accounts.ok) setUserRows(accounts.accounts);

    // The clinic's own name, hours, chairs and currency, applied from
    // the shell so every screen has them -- not only the diary, which
    // used to load them for itself and leave the settings page, the
    // catalogue's prices and every other module on the shipped
    // defaults.
    if (clinic.ok) {
      clinicRef.current = clinic.clinic;
      applyClinicSettings(clinic.clinic);
    }

    if (!staff.ok) {
      setError(staff.error);
    } else {
      setDoctorRows(
        staff.staff.map((c): DoctorProfile => ({
          id: c.id,
          name: c.fullName,
          specialty: c.specialty ?? "",
          avatar: "",
          room: "",
          // Analytics the database does not compute. The directory reads
          // these, so they are marked absent rather than zeroed: a real
          // clinician shown at 0% utilisation is a claim about her work.
          completed: -1,
          utilisation: -1,
          ref: "",
          email: c.email ?? "",
          phone: c.phone ?? "",
          title: "",
          branch: "",
          joined: c.joinedOn ?? "",
          status: c.status,
          bio: "",
          languages: [],
          registration: c.registration ?? "",
          qualifications: [],
          specialties: c.specialty ? [c.specialty] : [],
          slotMinutes: 30,
          serviceIds: c.serviceIds,
          schedule: {},
          // Neither is a column. A rating invented for a real dentist is
          // a review nobody wrote; `online` is a presence the clinic has
          // no way to know.
          rating: -1,
          online: false,
        }))
      );
    }

    if (!catalogue.ok) {
      setError(catalogue.error);
    } else {
      rawServices.current = new Map(
        catalogue.services.map((s) => [s.id, s])
      );
      setServiceRows(
        // Typed rather than cast. The first version of this asserted
        // `as CatalogueEntry[]` and quietly left `category` out, which
        // the compiler would have caught: the catalogue form refuses to
        // save a service without one, so every service read from the
        // database was uneditable until the field was noticed by hand.
        catalogue.services.map(
          (s): CatalogueEntry => ({
            id: s.id,
            name: locale === "ar" ? s.nameAr : s.nameEn,
            category: s.category ?? "",
            durationMin: s.durationMin,
            price: s.price,
            description: "",
            image: "",
            active: s.active,
            bufferMin: 0,
            doctorIds: s.staffIds,
          })
        )
      );
    }

    setLoading(false);
  }, [locale]);

  React.useEffect(() => {
    void reload();
  }, [reload]);

  /**
   * Sends settings edits to the database.
   *
   * Without this the settings screen accepted a change, showed it
   * applied, and lost it on the next reload -- because the read came
   * back from a database that had never heard about it. A screen that
   * takes an edit and quietly drops it is worse than one that refuses,
   * and this build had shipped exactly that for as long as the settings
   * were read from the clinic.
   */
  React.useEffect(() => {
    if (!dbConfigured) return;

    const report = (result: { ok: boolean; error?: string }) => {
      if (!result.ok) setError(result.error ?? "the change was not saved");
    };

    setSettingsPersister({
      settings: (patch) => {
        const clinic = clinicRef.current;
        if (!clinic) return;
        if (patch.name !== undefined) {
          void saveClinicName(clinic.branch.id, patch.name).then(report);
        }
        if (patch.currency !== undefined) {
          void saveCurrency(clinic.branch.id, patch.currency).then(report);
        }
        if (
          patch.phone !== undefined ||
          patch.email !== undefined ||
          patch.address !== undefined
        ) {
          void saveClinicContact(clinic.branch.id, {
            phone: patch.phone,
            email: patch.email,
            address: patch.address,
          }).then(report);
        }
        if (patch.chairs !== undefined) {
          void saveChairs(clinic.branch.id, clinic.chairs, patch.chairs).then(
            (r) => {
              report(r);
              // The chairs' own ids change when one is added, and the
              // next save matches by position against this list. Read
              // again rather than guess what the database made.
              if (r.ok) void reload();
            }
          );
        }
        // `hours` arriving through a whole-settings update is the same
        // edit as `setDayHours`, one day at a time.
        if (patch.hours !== undefined) {
          for (const [day, sessions] of Object.entries(patch.hours)) {
            void saveDayHours(clinic.branch.id, Number(day), sessions).then(
              report
            );
          }
        }
      },
      dayHours: (day, hours) => {
        const clinic = clinicRef.current;
        if (!clinic) return;
        void saveDayHours(clinic.branch.id, day, hours).then(report);
      },
    });

    return () => setSettingsPersister(null);
  }, [reload]);

  const saveDoctor = React.useCallback(
    async (draft: ClinicianDraft): Promise<MutationResult> => {
      const result = await saveClinician(draft);
      if (!result.ok) return result;
      await reload();
      return { ok: true };
    },
    [reload]
  );

  const saveCatalogue = React.useCallback(
    async (draft: ServiceDraft): Promise<MutationResult> => {
      const result = await saveService(draft);
      if (!result.ok) return result;
      await reload();
      return { ok: true };
    },
    [reload]
  );

  const doctors: Collection<DoctorProfile> = React.useMemo(
    () => ({
      items: doctorRows,
      // Nothing is "added this session" once it is in the database: the
      // badge exists to warn that a record will vanish on reload, and
      // these will not.
      addedIds: EMPTY,
      editedIds: EMPTY,
      create: (record) =>
        saveDoctor({
          fullName: record.name,
          role: "dentist",
          status: record.status,
          specialty: record.specialty || null,
          phone: record.phone || null,
          email: record.email || null,
          registration: record.registration || null,
          joinedOn: record.joined || null,
          serviceIds: record.serviceIds ?? [],
        }),
      update: (id, patch) => {
        const current = doctorRows.find((d) => d.id === id);
        if (!current)
          return Promise.resolve({
            ok: false as const,
            error: "that clinician is no longer in the list",
          });
        const next = { ...current, ...patch };
        return saveDoctor({
          id,
          fullName: next.name,
          role: "dentist",
          status: next.status,
          specialty: next.specialty || null,
          phone: next.phone || null,
          email: next.email || null,
          registration: next.registration || null,
          joinedOn: next.joined || null,
          serviceIds: next.serviceIds ?? [],
        });
      },
      // The database assigns ids. A caller asking for the next one is
      // about to name a row the database has not created, so it is given
      // nothing to name it with.
      nextId: () => "",
    }),
    [doctorRows, saveDoctor]
  );

  const services: Collection<CatalogueEntry> = React.useMemo(
    () => ({
      items: serviceRows,
      addedIds: EMPTY,
      editedIds: EMPTY,
      create: (record) =>
        saveCatalogue({
          code: null,
          // One name typed in one language. Writing it to both columns
          // keeps the row valid -- both are NOT NULL -- and shows the
          // clinic plainly that the other language is untranslated,
          // which an empty string could not do.
          nameAr: record.name,
          nameEn: record.name,
          category: record.category || null,
          durationMin: record.durationMin,
          price: record.price,
          active: record.active,
        }),
      update: (id, patch) => {
        const current = serviceRows.find((s) => s.id === id);
        if (!current)
          return Promise.resolve({
            ok: false as const,
            error: "that service is no longer in the catalogue",
          });
        const next = { ...current, ...patch };
        const raw = rawServices.current.get(id);
        return saveCatalogue({
          id,
          code: raw?.code ?? null,
          // Only the language on screen was edited. The other name is
          // carried through untouched, so editing an Arabic price does
          // not overwrite the English name with the Arabic one.
          nameAr: locale === "ar" ? next.name : (raw?.nameAr ?? next.name),
          nameEn: locale === "ar" ? (raw?.nameEn ?? next.name) : next.name,
          category: next.category || null,
          durationMin: next.durationMin,
          price: next.price,
          active: next.active,
        });
      },
      nextId: () => "",
    }),
    [serviceRows, saveCatalogue, locale]
  );

  const users: Collection<StaffUser> = React.useMemo(
    () => ({
      items: userRows,
      addedIds: EMPTY,
      editedIds: EMPTY,
      create: (record) =>
        saveAccount({
          name: record.name,
          role: record.role,
          email: record.email || null,
        }),
      update: (id, patch) => {
        const current = userRows.find((u) => u.id === id);
        if (!current)
          return Promise.resolve({
            ok: false as const,
            error: "that member of staff is no longer in the list",
          });
        const next = { ...current, ...patch };
        return saveAccount({
          id,
          name: next.name,
          role: next.role,
          email: next.email || null,
          // The screen's three statuses do not map back onto the four
          // the database keeps: `invited` has no stored counterpart
          // because nothing here sends an invitation, and `suspended`
          // could mean either `leave` or `inactive`. Only the two the
          // screen can state unambiguously are sent; a change to
          // `invited` leaves the stored status alone rather than
          // guessing at one.
          ...(next.status === "active"
            ? { status: "active" as const }
            : next.status === "suspended"
              ? { status: "inactive" as const }
              : {}),
        });
      },
      nextId: () => "",
    }),
    [userRows]
  );

  return { doctors, services, users, loading, error };
}
