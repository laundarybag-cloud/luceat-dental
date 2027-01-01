"use client";

/**
 * Who works here, what they do, and when the doors are open.
 *
 * The contact details come from the branch row and are genuinely empty
 * until the clinic fills them in. An earlier build shipped a San
 * Francisco address and a +1 415 number as fixture values, under a line
 * telling patients to ring that number when an appointment was
 * cancelled. 016 gave those fields a home; this screen shows nothing
 * rather than something, which is the only honest option.
 */

import * as React from "react";
import Link from "next/link";
import { Phone, Mail, MapPin, Stethoscope } from "lucide-react";
import { useI18n } from "@/components/i18n/locale-context";
import { cn } from "@/lib/utils";
import { useClinic } from "./clinic-provider";
import {
  Tile, SectionHeading, EmptyState, Skeleton, Avatar, ServiceIcon, ScreenTitle,
} from "./ui";
import { pickText } from "@/lib/mock/localize";
import { SERVICE_CATEGORY_AR } from "@/lib/mock/content-ar";

export function ClinicScreen() {
  const { t, fmt, locale } = useI18n();
  const { clinic, treatments, clinicians, loading } = useClinic();

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-9 w-44" />
        <Skeleton className="h-24 w-full rounded-[1.25rem]" />
        <Skeleton className="h-24 w-full rounded-[1.25rem]" />
      </div>
    );
  }

  const weekday = new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" });
  // 2024-01-07 was a Sunday, which is weekday 0 in this schema and in
  // this app. Naming a real date rather than counting from "today"
  // keeps the label stable whatever day the page is opened.
  const dayName = (w: number) =>
    weekday.format(new Date(Date.UTC(2024, 0, 7 + w)));

  const contact = clinic
    ? [clinic.phone, clinic.email, clinic.address].some(Boolean)
    : false;

  return (
    <div className="space-y-7">
      <ScreenTitle eyebrow={t("pa.clinic.eyebrow")}>
        {clinic?.name ?? t("pa.clinic.title")}
      </ScreenTitle>

      <section>
        <SectionHeading>{t("pa.clinic.team")}</SectionHeading>
        {clinicians.length === 0 ? (
          <EmptyState icon={<Stethoscope />} tone="forest" title={t("pa.record.empty")} />
        ) : (
          <ul className="space-y-2">
            {clinicians.map((c) => (
              <li key={c.id}>
                <Tile className="flex items-center gap-3.5">
                  <Avatar name={c.fullName} photo={c.photo} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-pa-card text-ink">{c.fullName}</p>
                    {c.specialty ? (
                      <p className="mt-0.5 truncate text-pa-small text-ink-muted">
                        {pickText(c.specialty, SERVICE_CATEGORY_AR)}
                      </p>
                    ) : null}
                  </div>
                  <Link
                    href="/my/book"
                    className="shrink-0 rounded-pill bg-forest-50 px-4 py-2.5 text-pa-small font-semibold text-forest-700 transition-transform active:scale-95"
                  >
                    {t("pa.home.bookNow")}
                  </Link>
                </Tile>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <SectionHeading>{t("pa.clinic.treatments")}</SectionHeading>
        {treatments.length === 0 ? (
          <EmptyState title={t("pa.record.empty")} />
        ) : (
          <ul className="space-y-2">
            {treatments.map((s) => (
              <li key={s.id}>
                <Tile className="flex items-center gap-3.5">
                  <ServiceIcon category={s.category} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-pa-card text-ink">{s.nameAr}</p>
                    <p className="mt-0.5 truncate text-pa-small text-ink-muted">
                      {t("pa.book.minutes", { n: String(s.durationMin) })}
                      {s.category ? ` · ${pickText(s.category, SERVICE_CATEGORY_AR)}` : ""}
                    </p>
                  </div>
                  <span className="shrink-0 text-pa-small font-semibold text-forest-700">
                    {s.price > 0 ? fmt.money(s.price) : t("pa.book.noPrice")}
                  </span>
                </Tile>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <SectionHeading>{t("pa.clinic.hours")}</SectionHeading>
        <Tile>
          <ul>
            {Array.from({ length: 7 }, (_, w) => {
              const windows = (clinic?.sessions ?? []).filter((s) => s.weekday === w);
              const shut = windows.length === 0;
              const today = w === new Date().getDay();
              return (
                <li
                  key={w}
                  className={cn(
                    "-mx-2 flex items-center justify-between gap-3 rounded-[0.75rem] px-2 py-2",
                    today && "bg-forest-50"
                  )}
                >
                  <span
                    className={cn(
                      "text-pa-body",
                      today ? "font-semibold text-forest-800" : "text-ink-soft"
                    )}
                  >
                    {dayName(w)}
                  </span>
                  <span
                    className={cn(
                      "text-pa-small tabular-nums",
                      shut ? "text-ink-faint" : today ? "font-semibold text-forest-800" : "text-ink"
                    )}
                    dir="ltr"
                  >
                    {shut
                      ? t("settings.hours.closedWord")
                      : windows.map((s) => `${s.opensAt}–${s.closesAt}`).join(" · ")}
                  </span>
                </li>
              );
            })}
          </ul>
        </Tile>
      </section>

      <section>
        <SectionHeading>{t("pa.clinic.contact")}</SectionHeading>
        {!contact ? (
          <EmptyState icon={<Phone />} tone="warm" title={t("pa.clinic.noContact")} />
        ) : (
          <Tile className="space-y-1 p-2">
            {clinic?.phone ? (
              <a
                href={`tel:${clinic.phone.replace(/\s+/g, "")}`}
                className="flex items-center gap-3.5 rounded-[1rem] p-2.5 text-pa-card text-forest-700 transition-colors hover:bg-forest-50"
              >
                <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-[0.875rem] bg-forest-100 [&_svg]:size-[1.125rem]">
                  <Phone />
                </span>
                <span dir="ltr">{clinic.phone}</span>
              </a>
            ) : null}
            {clinic?.email ? (
              <a
                href={`mailto:${clinic.email}`}
                className="flex items-center gap-3.5 rounded-[1rem] p-2.5 text-pa-card text-forest-700 transition-colors hover:bg-forest-50"
              >
                <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-[0.875rem] bg-forest-100 [&_svg]:size-[1.125rem]">
                  <Mail />
                </span>
                <span dir="ltr">{clinic.email}</span>
              </a>
            ) : null}
            {clinic?.address ? (
              <p className="flex items-center gap-3.5 p-2.5 text-pa-card text-ink-soft">
                <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-[0.875rem] bg-warm-100 text-warm-600 [&_svg]:size-[1.125rem]">
                  <MapPin />
                </span>
                <span>{clinic.address}</span>
              </p>
            ) : null}
          </Tile>
        )}
      </section>
    </div>
  );
}
