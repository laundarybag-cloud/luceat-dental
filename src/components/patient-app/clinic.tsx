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
import { useClinic } from "./clinic-provider";
import { Tile, SectionHeading, EmptyState, Skeleton, Avatar, ServiceIcon } from "./ui";
import { pickText } from "@/lib/mock/localize";
import { SERVICE_CATEGORY_AR } from "@/lib/mock/content-ar";

export function ClinicScreen() {
  const { t, fmt, locale } = useI18n();
  const { clinic, treatments, clinicians, loading } = useClinic();

  if (loading) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-24 w-full rounded-tile" />
        <Skeleton className="h-24 w-full rounded-tile" />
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
      <h1 className="text-display text-ink">{clinic?.name ?? t("pa.clinic.title")}</h1>

      <section>
        <SectionHeading>{t("pa.clinic.team")}</SectionHeading>
        {clinicians.length === 0 ? (
          <EmptyState icon={<Stethoscope />} title={t("pa.record.empty")} />
        ) : (
          <ul className="space-y-2">
            {clinicians.map((c) => (
              <li key={c.id}>
                <Tile className="flex items-center gap-3 shadow-lift">
                  <Avatar name={c.fullName} photo={c.photo} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-card text-ink">{c.fullName}</p>
                    {c.specialty ? (
                      <p className="mt-0.5 truncate text-small text-ink-muted">
                        {pickText(c.specialty, SERVICE_CATEGORY_AR)}
                      </p>
                    ) : null}
                  </div>
                  <Link
                    href="/my/book"
                    className="shrink-0 rounded-pill bg-forest-50 px-3.5 py-2 text-small font-semibold text-forest-700 transition-transform active:scale-95"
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
                <Tile className="flex items-center gap-3 shadow-lift">
                  <ServiceIcon category={s.category} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-card text-ink">{s.nameAr}</p>
                    <p className="mt-0.5 truncate text-small text-ink-muted">
                      {t("pa.book.minutes", { n: String(s.durationMin) })}
                      {s.category ? ` · ${pickText(s.category, SERVICE_CATEGORY_AR)}` : ""}
                    </p>
                  </div>
                  <span className="shrink-0 text-small font-semibold text-forest-700">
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
          <ul className="space-y-1.5">
            {Array.from({ length: 7 }, (_, w) => {
              const windows = (clinic?.sessions ?? []).filter((s) => s.weekday === w);
              return (
                <li key={w} className="flex items-baseline justify-between gap-3">
                  <span className="text-body text-ink-soft">{dayName(w)}</span>
                  <span className="text-small text-ink" dir="ltr">
                    {windows.length === 0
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
          <EmptyState title={t("pa.clinic.noContact")} />
        ) : (
          <Tile className="space-y-3">
            {clinic?.phone ? (
              <a
                href={`tel:${clinic.phone.replace(/\s+/g, "")}`}
                className="flex items-center gap-3 text-body text-forest-700"
              >
                <Phone className="size-[1.125rem] shrink-0" />
                <span dir="ltr">{clinic.phone}</span>
              </a>
            ) : null}
            {clinic?.email ? (
              <a
                href={`mailto:${clinic.email}`}
                className="flex items-center gap-3 text-body text-forest-700"
              >
                <Mail className="size-[1.125rem] shrink-0" />
                <span dir="ltr">{clinic.email}</span>
              </a>
            ) : null}
            {clinic?.address ? (
              <p className="flex items-start gap-3 text-body text-ink-soft">
                <MapPin className="mt-0.5 size-[1.125rem] shrink-0 text-ink-faint" />
                <span>{clinic.address}</span>
              </p>
            ) : null}
          </Tile>
        )}
      </section>
    </div>
  );
}
