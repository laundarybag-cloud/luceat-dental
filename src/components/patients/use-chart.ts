"use client";

import * as React from "react";
import { dbConfigured } from "@/lib/db/client";
import { useAuth } from "@/components/auth/auth-context";
import {
  addNote,
  chartFromEvents,
  listNotes,
  listToothEvents,
  recordToothEvent,
  type ToothEvent,
} from "@/lib/db/clinical";
import type { ToothRecord } from "@/lib/dental";

/**
 * The patient's dental chart, kept where it belongs.
 *
 * Both screens that draw a chart held it in `React.useState` and passed
 * `setChart` straight to the component, so a clinician could mark a
 * tooth, see it change colour, and lose the record on the next reload.
 * That is the worst shape a clinical note can take: it looks recorded.
 *
 * The chart is not stored as a chart. `onChange` hands over a whole new
 * array, so this compares it with what is currently shown and writes an
 * event for the one tooth that differs -- which is also what the
 * database wants, since it keeps a history and not a state.
 */
export function useDentalChart(patientId: string, fallback: ToothRecord[]) {
  const [chart, setChart] = React.useState<ToothRecord[]>(fallback);
  const [error, setError] = React.useState<string | null>(null);
  const events = React.useRef<ToothEvent[]>([]);

  const reload = React.useCallback(async () => {
    if (!dbConfigured) return;
    const result = await listToothEvents(patientId);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setError(null);
    events.current = result.events;
    setChart(chartFromEvents(result.events));
  }, [patientId]);

  React.useEffect(() => {
    // In demo mode the fixture chart stands; live, an empty chart is
    // shown until the read returns, rather than a sample patient's
    // teeth under a real patient's name.
    if (dbConfigured) setChart(chartFromEvents([]));
    void reload();
  }, [reload]);

  const change = React.useCallback(
    (next: ToothRecord[]) => {
      if (!dbConfigured) {
        setChart(next);
        return;
      }

      const changed = next.filter((tooth) => {
        const before = chart.find((c) => c.fdi === tooth.fdi);
        return (
          before?.condition !== tooth.condition || before?.note !== tooth.note
        );
      });

      // Shown at once so the chart does not appear unresponsive, then
      // replaced by what the database actually holds. A refused write
      // is therefore visible: the colour goes back.
      setChart(next);

      void (async () => {
        for (const tooth of changed) {
          const result = await recordToothEvent({
            patientId,
            fdi: tooth.fdi,
            condition: tooth.condition,
            note: tooth.note ?? null,
          });
          if (!result.ok) setError(result.error);
        }
        await reload();
      })();
    },
    [chart, patientId, reload]
  );

  return { chart, onChange: change, error, live: dbConfigured };
}

/**
 * The patient's clinical notes.
 *
 * The save button used to raise a toast saying the note was not saved,
 * which was at least honest. Now it is written, signed with the staff
 * row of whoever is actually signed in -- not a clinician picked from
 * the fixtures, which is how the demo's notes get their author.
 */
export function useClinicalNotes(
  patientId: string,
  fallback: { id: string; body: string; at: string; doctorId: string }[]
) {
  const { staff } = useAuth();
  type Shown = {
    id: string;
    body: string;
    at: string;
    author: string;
    /** Fixture only: the demo resolves its author from the directory. */
    doctorId?: string;
  };
  const [notes, setNotes] = React.useState<Shown[]>(
    dbConfigured ? [] : fallback.map((n) => ({ ...n, author: "" }))
  );
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);

  const reload = React.useCallback(async () => {
    if (!dbConfigured) return;
    const result = await listNotes(patientId);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setError(null);
    setNotes(
      result.notes.map((n): Shown => ({
        id: n.id,
        body: n.body,
        at: n.createdAt.slice(0, 10),
        author: n.authorName,
      }))
    );
  }, [patientId]);

  React.useEffect(() => {
    void reload();
  }, [reload]);

  const save = React.useCallback(
    async (body: string) => {
      if (!dbConfigured) return { ok: false as const };
      setSaving(true);
      const result = await addNote({
        patientId,
        body,
        authorId: staff?.id ?? null,
      });
      setSaving(false);
      if (!result.ok) {
        setError(result.error);
        return { ok: false as const };
      }
      await reload();
      return { ok: true as const };
    },
    [patientId, reload, staff?.id]
  );

  return { notes, save, saving, error, live: dbConfigured };
}
