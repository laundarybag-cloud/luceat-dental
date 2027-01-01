"use client";

import * as React from "react";
import { mergeRecord } from "@/lib/mock/localize";

/**
 * Session state for a fixture-backed list.
 *
 * The three admin modules — clinicians, services, users — all want the same
 * thing: show the fixture, let the demo add to it and edit it, and forget all
 * of it on reload. Nothing is persisted and no request is made.
 *
 * Shared so the three stores cannot drift apart on the awkward part, which is
 * `mergeRecord` below.
 */

export { mergeRecord } from "@/lib/mock/localize";

/**
 * Only the fields the form actually changed.
 *
 * A form initialises its inputs from the record, so submitting it writes back
 * every field whether or not it was touched. For a localized field that is
 * destructive: the input was seeded with whatever the getter returned in the
 * language on screen, so an unrelated edit — a price, say — would write that
 * string back as a plain value and freeze the record into that language.
 * Comparing against the record as it reads *now* keeps untouched fields out
 * of the patch, so their getters survive.
 */
export function changedFields<T extends object>(
  base: T,
  fields: Partial<T>
): Partial<T> {
  const out: Partial<T> = {};
  for (const [key, value] of Object.entries(fields) as [keyof T, T[keyof T]][]) {
    const current = base[key];
    const same = Array.isArray(value)
      ? Array.isArray(current) &&
        value.length === current.length &&
        value.every((v, i) => v === current[i])
      : value === current;
    if (!same) out[key] = value;
  }
  return out;
}

export type MutationResult = { ok: true } | { ok: false; error: string };

export interface Collection<T> {
  /** The fixture with this session's edits applied, newest additions first. */
  items: T[];
  /** Ids added this session. Screens mark these and do not deep-link them. */
  addedIds: Set<string>;
  /** Ids of fixture records edited this session. */
  editedIds: Set<string>;
  /**
   * Both writes are asynchronous and report their outcome.
   *
   * The session-only version below resolves immediately and always
   * succeeds, because it only touches React state. The database-backed
   * version cannot promise either: a clinician may be refused, a
   * service may collide with another's code. A screen that assumed the
   * write had happened would tell the clinic a record was saved while
   * the database had rejected it -- the same fault this build has
   * already had to fix once, on the patient form.
   */
  create: (record: T) => Promise<MutationResult>;
  update: (id: string, patch: Partial<T>) => Promise<MutationResult>;
  /** Next free id, e.g. nextId("sv") when the fixture holds sv1…sv12. */
  nextId: (prefix: string) => string;
}

export function useSessionCollection<T extends { id: string }>(
  base: T[]
): Collection<T> {
  const [added, setAdded] = React.useState<T[]>([]);
  const [edits, setEdits] = React.useState<Record<string, Partial<T>>>({});

  const items = React.useMemo(() => {
    const apply = (r: T) => {
      const patch = edits[r.id];
      return patch ? mergeRecord(r, patch) : r;
    };
    return [...added.map(apply), ...base.map(apply)];
  }, [base, added, edits]);

  const addedIds = React.useMemo(
    () => new Set(added.map((r) => r.id)),
    [added]
  );

  const editedIds = React.useMemo(
    () => new Set(Object.keys(edits).filter((id) => !addedIds.has(id))),
    [edits, addedIds]
  );

  const create = React.useCallback(async (record: T): Promise<MutationResult> => {
    setAdded((all) => [record, ...all]);
    return { ok: true };
  }, []);

  const update = React.useCallback(
    async (id: string, patch: Partial<T>): Promise<MutationResult> => {
      setEdits((all) => ({ ...all, [id]: { ...all[id], ...patch } }));
      return { ok: true };
    },
    []
  );

  const nextId = React.useCallback(
    (prefix: string) => {
      // Highest existing number, not the count: the fixture may have gaps and
      // reusing an id would silently overwrite a record somewhere else.
      const used = [...base, ...added]
        .map((r) => {
          const m = new RegExp(`^${prefix}-?(\\d+)$`).exec(r.id);
          return m ? Number(m[1]) : 0;
        })
        .reduce((a, b) => Math.max(a, b), 0);
      return `${prefix}${used + 1}`;
    },
    [base, added]
  );

  return React.useMemo(
    () => ({ items, addedIds, editedIds, create, update, nextId }),
    [items, addedIds, editedIds, create, update, nextId]
  );
}
