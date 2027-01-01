"use client";

/**
 * The patient's own clinical record.
 *
 * What is here: the tooth chart, the prescriptions, the x-rays and
 * documents, and the allergies and conditions the clinic holds. What is
 * not here is `clinical_notes`, and the screen says so in its own words
 * rather than leaving a gap for the patient to notice. 017 gives no
 * policy that would let these be read, so this is not a UI decision that
 * a later screen could quietly reverse.
 */

import * as React from "react";
import { FileText, Pill, Image as ImageIcon, HeartPulse } from "lucide-react";
import { useI18n } from "@/components/i18n/locale-context";
import { Tile, SectionHeading, EmptyState, Skeleton, ScreenTitle } from "./ui";
import { loadMyRecord, type MyRecord } from "@/lib/db/patient";
import type { MessageKey } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** `root_canal` in the database, `tooth.rootCanal` in the dictionary. */
function toothLabelKey(condition: string): MessageKey {
  const camel = condition.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());
  return `tooth.${camel}` as MessageKey;
}

type Tab = "teeth" | "prescriptions" | "documents" | "allergies";

export function MyRecordScreen() {
  const { t, fmt } = useI18n();
  const [record, setRecord] = React.useState<MyRecord | null>(null);
  const [tab, setTab] = React.useState<Tab>("teeth");

  React.useEffect(() => {
    let live = true;
    void loadMyRecord().then((r) => { if (live) setRecord(r); });
    return () => { live = false; };
  }, []);

  const tabs: { key: Tab; labelKey: MessageKey }[] = [
    { key: "teeth", labelKey: "pa.record.teeth" },
    { key: "prescriptions", labelKey: "pa.record.prescriptions" },
    { key: "documents", labelKey: "pa.record.documents" },
    { key: "allergies", labelKey: "pa.record.allergies" },
  ];

  return (
    <div className="space-y-6">
      <ScreenTitle eyebrow={t("pa.record.eyebrow")}>{t("pa.record.title")}</ScreenTitle>

      <div className="-mx-4 flex gap-2 overflow-x-auto px-4" role="tablist">
        {tabs.map((tb) => (
          <button
            key={tb.key}
            role="tab"
            aria-selected={tab === tb.key}
            onClick={() => setTab(tb.key)}
            className={cn(
              "h-11 shrink-0 rounded-pill px-4 text-pa-card transition-all duration-200 ease-[var(--ease-out-soft)] active:scale-[0.96]",
              tab === tb.key
                ? "bg-forest-800 text-white shadow-[0_2px_4px_rgba(18,60,53,0.14),0_8px_20px_-8px_rgba(18,60,53,0.4)]"
                : "bg-warm-100 text-ink-soft hover:bg-warm-200"
            )}
          >
            {t(tb.labelKey)}
          </button>
        ))}
      </div>

      {record === null ? (
        <div className="space-y-3">
          <Skeleton className="h-24 w-full rounded-[1.25rem]" />
          <Skeleton className="h-24 w-full rounded-[1.25rem]" />
        </div>
      ) : (
        <>
          {tab === "teeth" ? (
            record.teeth.length === 0 ? (
              <EmptyState icon={<HeartPulse />} tone="mauve" title={t("pa.record.empty")} body={t("pa.record.emptyBody")} />
            ) : (
              <ul className="space-y-2">
                {record.teeth.map((e) => (
                  <li key={e.id}>
                    <Tile className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-pa-card text-ink">
                          {t("pa.record.tooth", { n: String(e.fdi) })} ·{" "}
                          {t(toothLabelKey(e.condition))}
                        </p>
                        {e.surfaces ? (
                          <p className="mt-0.5 text-pa-small text-ink-muted">
                            {t("pa.record.surfaces", { s: e.surfaces })}
                          </p>
                        ) : null}
                      </div>
                      <span className="shrink-0 text-pa-small text-ink-faint">
                        {fmt.dayMonth(`${e.occurredOn}T00:00:00.000Z`)}
                      </span>
                    </Tile>
                  </li>
                ))}
              </ul>
            )
          ) : null}

          {tab === "prescriptions" ? (
            record.prescriptions.length === 0 ? (
              <EmptyState icon={<Pill />} tone="forest" title={t("pa.record.empty")} body={t("pa.record.emptyBody")} />
            ) : (
              <ul className="space-y-3">
                {record.prescriptions.map((rx) => (
                  <li key={rx.id}>
                    <Tile className="space-y-2">
                      <p className="text-pa-small text-ink-faint">
                        {fmt.longDate(`${rx.issuedOn}T00:00:00.000Z`)}
                      </p>
                      <ul className="space-y-1.5">
                        {rx.lines.map((l) => (
                          <li key={l.id}>
                            <p className="text-pa-card text-ink">{l.drug}</p>
                            {l.dose || l.instructions ? (
                              <p className="text-small text-ink-muted">
                                {[l.dose, l.instructions].filter(Boolean).join(" · ")}
                              </p>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    </Tile>
                  </li>
                ))}
              </ul>
            )
          ) : null}

          {tab === "documents" ? (
            record.documents.length === 0 ? (
              <EmptyState icon={<ImageIcon />} tone="gold" title={t("pa.record.empty")} body={t("pa.record.emptyBody")} />
            ) : (
              <ul className="space-y-2">
                {record.documents.map((d) => (
                  <li key={d.id}>
                    {/*
                      Listed, not opened. The file itself lives in
                      Supabase Storage, which has its own access rules
                      and no policy yet for a patient reading their own
                      x-ray. Offering a download that 403s would be
                      worse than naming what the clinic holds.
                    */}
                    <Tile className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-pa-card text-ink">{d.title}</p>
                        <p className="mt-0.5 text-pa-small text-ink-muted">{d.kind}</p>
                      </div>
                      {d.takenOn ? (
                        <span className="shrink-0 text-pa-small text-ink-faint">
                          {fmt.dayMonth(`${d.takenOn}T00:00:00.000Z`)}
                        </span>
                      ) : null}
                    </Tile>
                  </li>
                ))}
              </ul>
            )
          ) : null}

          {tab === "allergies" ? (
            record.flags.length === 0 && record.history.length === 0 ? (
              <EmptyState icon={<FileText />} tone="warm" title={t("pa.record.empty")} body={t("pa.record.emptyBody")} />
            ) : (
              <div className="space-y-3">
                {record.flags.map((f) => (
                  <Tile key={f.flag}>
                    <p className="text-pa-card text-ink">
                      {t(`pa.flag.${f.flag}` as MessageKey)}
                    </p>
                    {f.note ? (
                      <p className="mt-0.5 text-pa-small text-ink-muted">{f.note}</p>
                    ) : null}
                  </Tile>
                ))}
                {record.history.map((h) => (
                  <Tile key={h.id}>
                    <p className="text-pa-label uppercase text-ink-faint">
                      {t(`pa.history.${h.kind}` as MessageKey)}
                    </p>
                    <p className="mt-0.5 text-pa-card text-ink">{h.label}</p>
                  </Tile>
                ))}
              </div>
            )
          ) : null}
        </>
      )}

      <section>
        <SectionHeading>{t("pa.record.notesWithheld")}</SectionHeading>
        <p className="rounded-[1.25rem] bg-warm-50 px-5 py-4 text-pa-small leading-relaxed text-ink-muted">
          {t("pa.record.notesWhy")}
        </p>
      </section>
    </div>
  );
}
