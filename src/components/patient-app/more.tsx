"use client";

/**
 * The eight destinations that are not worth a tab.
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
import type { MessageKey } from "@/lib/i18n";

const LINKS: {
  href: string; labelKey: MessageKey;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { href: "/my/plan", labelKey: "pa.nav.plan", icon: ClipboardList },
  { href: "/my/invoices", labelKey: "pa.nav.invoices", icon: Receipt },
  { href: "/my/clinic", labelKey: "pa.nav.clinic", icon: Building2 },
  { href: "/my/notifications", labelKey: "pa.nav.notifications", icon: Bell },
  { href: "/my/learn", labelKey: "pa.nav.learn", icon: BookOpen },
  { href: "/my/assistant", labelKey: "pa.nav.assistant", icon: Sparkles },
  { href: "/my/profile", labelKey: "pa.nav.profile", icon: User },
];

export function MoreScreen() {
  const { t, isRtl } = useI18n();
  const Arrow = isRtl ? ChevronLeft : ChevronRight;

  return (
    <div className="space-y-6">
      <h1 className="text-display text-ink">{t("pa.nav.more")}</h1>
      <ul className="overflow-hidden rounded-tile border border-line bg-surface shadow-card">
        {LINKS.map(({ href, labelKey, icon: Icon }) => (
          <li key={href} className="border-b border-line last:border-b-0">
            <Link
              href={href}
              className="flex h-14 items-center gap-3 px-4 transition-colors hover:bg-warm-50"
            >
              <Icon className="size-[1.125rem] shrink-0 text-forest-700" />
              <span className="flex-1 text-body text-ink">{t(labelKey)}</span>
              <Arrow className="size-4 shrink-0 text-ink-faint" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
