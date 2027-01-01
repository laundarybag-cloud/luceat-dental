import { db } from "./client";

/**
 * The treatment catalogue, read and written.
 *
 * A service carries both names, always. The clinic's catalogue is not a
 * translation of an English list — it is what reception says on the
 * phone and what goes on the invoice, and a clinic that works in Arabic
 * still prints English on a receipt for an insurer. `clinic.ts` reads
 * the same table but picks one name for the current language, because
 * the diary only ever shows one; this module keeps both, because the
 * catalogue screen is where they are edited.
 *
 * Not in the database, and present in the fixture: a description, a
 * photograph, and a chair turnaround buffer. Left empty rather than
 * borrowed. `active` is not a column either — a service is live while
 * `archived_at` is null, so that archiving keeps the history that a
 * boolean would erase.
 */

export interface CatalogueService {
  id: string;
  code: string | null;
  nameAr: string;
  nameEn: string;
  category: string | null;
  durationMin: number;
  price: number;
  active: boolean;
  /** Clinicians who provide it, from `staff_services`. */
  staffIds: string[];
}

export interface ServiceDraft {
  id?: string;
  code: string | null;
  nameAr: string;
  nameEn: string;
  category: string | null;
  durationMin: number;
  price: number;
  active: boolean;
}

type Row = {
  id: string;
  code: string | null;
  name_ar: string;
  name_en: string;
  category: string | null;
  duration_min: number;
  price: string | number;
  archived_at: string | null;
  staff_services: { staff_id: string }[] | null;
};

export async function listCatalogue(): Promise<
  { ok: true; services: CatalogueService[] } | { ok: false; error: string }
> {
  const { data, error } = await db()
    .from("services")
    .select(
      "id, code, name_ar, name_en, category, duration_min, price, archived_at, staff_services(staff_id)"
    )
    .order("name_ar");

  if (error) return { ok: false, error: error.message };

  return {
    ok: true,
    services: ((data ?? []) as Row[]).map((r) => ({
      id: r.id,
      code: r.code,
      nameAr: r.name_ar,
      nameEn: r.name_en,
      category: r.category,
      durationMin: r.duration_min,
      // numeric(12,2) arrives as a string, because a double cannot hold
      // every decimal price exactly. Parsed here, once, rather than in
      // each screen that prints it.
      price: Number(r.price),
      active: r.archived_at === null,
      staffIds: (r.staff_services ?? []).map((s) => s.staff_id),
    })),
  };
}

export async function saveService(
  draft: ServiceDraft
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const row = {
    code: draft.code?.trim() || null,
    name_ar: draft.nameAr.trim(),
    name_en: draft.nameEn.trim(),
    category: draft.category?.trim() || null,
    duration_min: draft.durationMin,
    price: draft.price,
    // Archiving is a timestamp, so reviving a service forgets when it was
    // withdrawn. That is the cost of the catalogue screen offering a
    // simple switch; the alternative is a second column recording every
    // change, which nothing in the clinic asks to see.
    archived_at: draft.active ? null : new Date().toISOString(),
  };

  const query = draft.id
    ? db().from("services").update(row).eq("id", draft.id).select("id").single()
    : db().from("services").insert(row).select("id").single();

  const { data, error } = await query;
  if (error) return { ok: false, error: error.message };
  return { ok: true, id: (data as { id: string }).id };
}
