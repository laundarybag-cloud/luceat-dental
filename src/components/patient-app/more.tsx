"use client";

/**
 * The seven destinations that are not worth a tab.
 *
 * A twelve-item bottom bar is a bottom bar nobody reads, so five tabs
 * carry what a patient opens the app for and this carries the rest.
 */

import * as React from "react";
import Link from "next/link";
import {
  ClipboardList, Receipt, Building2, User, Bell, BookOpen, Sparkles,
  ChevronLeft, ChevronRight,
} from "lucide-react";
import { useI18n } from "@/components/i18n/locale-context";
import { ScreenTitle, TINTS } from "./ui";
import type { MessageKey } from "@/lib/i18n";

/*
  A row is a card of its own rather than a band in one long list, and
  each carries the tint its screen uses. The single bordered list they
  were before is the standard phone settings pattern, which is exactly
  the problem: it made seven quite different places -- a treatment plan,
  a bill, a telephone number -- look like seven rows of the same
  preferences panel.
*/
const LINKS: {
  href: string; labelKey: MessageKey; descKey: MessageKey;
  icon: React.ComponentType<{ className?: string }>;
  tone: keyof typeof TINTS;
}[] = [
  { href: "/my/plan", labelKey: "pa.nav.plan", descKey: "pa.more.plan", icon: ClipboardList, tone: "gold" },
  { href: "/my/invoices", labelKey: "pa.nav.invoices", descKey: "pa.more.invoices", icon: Receipt, tone: "warm" },
  { href: "/my/clinic", labelKey: "pa.nav.clinic", descKey: "pa.more.clinic", icon: Building2, tone: "forest" },
  { href: "/my/notifications", labelKey: "pa.nav.notifications", descKey: "pa.more.notifications", icon: Bell, tone: "mauve" },
  { href: "/my/learn", labelKey: "pa.nav.learn", descKey: "pa.more.learn", icon: BookOpen, tone: "gold" },
  { href: "/my/assistant", labelKey: "pa.nav.assistant", descKey: "pa.more.assistant", icon: Sparkles, tone: "forest" },
  { href: "/my/profile", labelKey: "pa.nav.profile", descKey: "pa.more.profile", icon: User, tone: "warm" },
];

export function MoreScreen() {
  const { t, isRtl } = useI18n();
  const Arrow = isRtl ? ChevronLeft : ChevronRight;

  return (
    <div className="space-y-6">
      <ScreenTitle eyebrow={t("pa.more.eyebrow")}>{t("pa.nav.more")}</ScreenTitle>
      <ul className="space-y-2.5">
        {LINKS.map(({ href, labelKey, descKey, icon: Icon, tone }) => (
          <li key={href}>
            <Link
              href={href}
              className="group flex items-center gap-3.5 rounded-[1.25rem] bg-surface p-3.5 shadow-lift transition-all duration-200 ease-[var(--ease-out-soft)] hover:shadow-float active:scale-[0.98]"
            >
              <span
                aria-hidden
                className={`inline-flex size-[3.25rem] shrink-0 items-center justify-center rounded-[1.125rem] transition-transform duration-300 group-hover:scale-105 [&_svg]:size-6 ${TINTS[tone]}`}
              >
                <Icon />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-pa-card text-ink">{t(labelKey)}</span>
                <span className="mt-0.5 block truncate text-pa-small text-ink-muted">
                  {t(descKey)}
                </span>
              </span>
              <Arrow className="size-5 shrink-0 text-ink-faint transition-transform duration-200 group-hover:translate-x-0 rtl:group-hover:-translate-x-0.5" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
