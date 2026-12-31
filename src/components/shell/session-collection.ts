"use client";

import * as React from "react";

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

/**
 * Apply a patch without flattening the record.
 *
 * Catalogue and service records carry *getters* for their localized fields
 * (see lib/mock/localize.ts) — spreading one copies whatever the getter
 * returns right now and freezes that language in. So copy the property
 * descriptors instead, and define the patched keys as plain values. Only the
 * fields the form actually edited stop following the language, which is
 * correct: a name typed in Arabic is that name, not a translation of one.
 */
export function mergeRecord<T extends object>(base: T, patch: Partial<T>): T {
  const out = Object.create(
    Object.getPrototypeOf(base) as object
  ) as T;
  Object.defineProperties(out, Object.getOwnPropertyDescriptors(base));
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue;
    Object.defineProperty(out, key, {
      value,
      writable: true,
      enumerable: true,
      configurable: true,
    });
  }
  return out;
}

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

export interface Collection<T> {
  /** The fixture with this session's edits applied, newest additions first. */
  items: T[];
  /** Ids added this session. Screens mark these and do not deep-link them. */
  addedIds: Set<string>;
  /** Ids of fixture records edited this session. */
  editedIds: Set<string>;
  create: (record: T) => T;
  update: (id: string, patch: Partial<T>) => void;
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

  const create = React.useCallback((record: T) => {
    setAdded((all) => [record, ...all]);
    return record;
  }, []);

  const update = React.useCallback((id: string, patch: Partial<T>) => {
    setEdits((all) => ({ ...all, [id]: { ...all[id], ...patch } }));
  }, []);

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
