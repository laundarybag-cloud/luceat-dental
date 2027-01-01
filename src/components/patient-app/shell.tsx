"use client";

/**
 * The patient app's frame.
 *
 * Two structural choices that the clinic suite does not make:
 *
 *  - Navigation is a bottom bar, not a sidebar. This is held in one hand
 *    and the top of a phone is the part a thumb cannot reach.
 *  - Five destinations, with everything else behind "More". A patient
 *    opens this to do one of three things -- book, check when they are
 *    due, see what they owe -- and a twelve-item menu buries all three.
 */

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "motion/react";
import {
  House, CalendarPlus, CalendarDays, Stethoscope, Ellipsis, LogOut,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { LocaleProvider, useI18n } from "@/components/i18n/locale-context";
import { TooltipProvider } from "@/components/ui/primitives";
import { ToastProvider } from "@/components/ui/toast";
import { PatientAuthProvider, usePatientAuth } from "./auth-context";
import { ClinicProvider } from "./clinic-provider";
import { PatientSignIn, CompleteRegistration } from "./sign-in";
import { PatientLogo, Skeleton, EmptyState } from "./ui";
import type { MessageKey } from "@/lib/i18n";

export function PatientApp({ children }: { children: React.ReactNode }) {
  return (
    <LocaleProvider>
      <TooltipProvider delayDuration={200}>
        <ToastProvider>
          <PatientAuthProvider>
            <Gate>{children}</Gate>
          </PatientAuthProvider>
        </ToastProvider>
      </TooltipProvider>
    </LocaleProvider>
  );
}

function Gate({ children }: { children: React.ReactNode }) {
  const { status } = usePatientAuth();

  if (status === "unconfigured") return <Unconfigured />;
  if (status === "loading") return <Checking />;
  if (status === "signed-out") return <PatientSignIn />;
  /*
    A login with no file is not an error and is not turned away. The
    clinic suite signs a non-staff login straight back out, because
    somebody the clinic has not added has no business there. Here the
    opposite is true: an account with no file is a patient who has just
    arrived, and the next screen is the one that opens the file.
  */
  if (status === "registering") return <CompleteRegistration />;

  return (
    <ClinicProvider>
      <Chrome>{children}</Chrome>
    </ClinicProvider>
  );
}

/* ------------------------------------------------------------------ */

interface Tab {
  href: string;
  labelKey: MessageKey;
  icon: React.ComponentType<{ className?: string }>;
}

const TABS: Tab[] = [
  { href: "/my", labelKey: "pa.nav.home", icon: House },
  { href: "/my/book", labelKey: "pa.nav.book", icon: CalendarPlus },
  { href: "/my/appointments", labelKey: "pa.nav.appointments", icon: CalendarDays },
  { href: "/my/record", labelKey: "pa.nav.record", icon: Stethoscope },
  { href: "/my/more", labelKey: "pa.nav.more", icon: Ellipsis },
];

function Chrome({ children }: { children: React.ReactNode }) {
  const { t, dir } = useI18n();
  const { patient, signOut } = usePatientAuth();
  const pathname = usePathname();

  // The document direction is the locale's, and it is set here because
  // the root layout is a server component that cannot know it.
  React.useEffect(() => {
    document.documentElement.dir = dir;
    document.documentElement.lang = dir === "rtl" ? "ar" : "en";
  }, [dir]);

  return (
    <div className="min-h-dvh bg-canvas">
      <header className="sticky top-0 z-30 border-b border-line bg-surface/90 backdrop-blur">
        <div className="mx-auto flex h-14 w-full max-w-[42rem] items-center justify-between px-4">
          <Link href="/my" aria-label={t("pa.nav.home")}>
            <PatientLogo />
          </Link>
          <button
            type="button"
            onClick={() => void signOut()}
            aria-label={t("pa.auth.signOut")}
            className="inline-flex size-10 items-center justify-center rounded-pill text-ink-muted transition-colors hover:bg-warm-100 hover:text-ink"
          >
            <LogOut className="size-[1.125rem]" />
          </button>
        </div>
      </header>

      {patient && !patient.verified ? <UnverifiedBanner /> : null}

      {/*
        Keyed on the path, so moving between tabs is a short rise rather
        than a cut. It is deliberately quick and small: a patient moves
        through these five screens constantly, and an animation that is
        charming the first time is in the way by the tenth.
      */}
      <main className="mx-auto w-full max-w-[42rem] px-4 pb-32 pt-5">
        <motion.div
          key={pathname}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
        >
          {children}
        </motion.div>
      </main>

      {/*
        A floating bar rather than a strip welded to the bottom edge.
        The edge-to-edge version read as part of the page it was sitting
        on; lifted off it, with the page visibly running underneath, it
        reads as the app's own furniture -- which is what it is.

        The forest pill behind the active icon is one element that moves
        between tabs rather than one per tab being faded in and out, so
        the eye follows a thing travelling instead of guessing which of
        five places just lit up. `layoutId` is what makes it the same
        element across renders.
      */}
      <nav
        aria-label={t("pa.nav.home")}
        className="fixed inset-x-0 bottom-0 z-30 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
      >
        <ul className="mx-auto flex w-full max-w-[28rem] items-stretch rounded-[1.75rem] border border-line bg-surface/92 p-1.5 shadow-float backdrop-blur-xl">
          {TABS.map((tab) => {
            // `/my` would otherwise look active on every page under it.
            const active =
              tab.href === "/my" ? pathname === "/my" : pathname.startsWith(tab.href);
            const Icon = tab.icon;
            return (
              <li key={tab.href} className="flex-1">
                <Link
                  href={tab.href}
                  aria-current={active ? "page" : undefined}
                  className="group flex flex-col items-center gap-1 rounded-[1.375rem] px-1 py-2 text-label transition-colors"
                >
                  <span className="relative inline-flex size-9 items-center justify-center">
                    {active ? (
                      <motion.span
                        layoutId="pa-tab-pill"
                        className="absolute inset-0 rounded-pill bg-forest-800"
                        transition={{ type: "spring", stiffness: 420, damping: 34 }}
                      />
                    ) : null}
                    <Icon
                      className={cn(
                        "relative size-[1.1875rem] transition-colors duration-200",
                        active
                          ? "stroke-[2.25] text-white"
                          : "text-ink-faint group-hover:text-ink-soft group-active:scale-90"
                      )}
                    />
                  </span>
                  <span
                    className={cn(
                      "max-w-full truncate transition-colors",
                      active ? "font-semibold text-forest-800" : "text-ink-faint"
                    )}
                  >
                    {t(tab.labelKey)}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}

/**
 * Said once, at the top, until somebody at the clinic has met them.
 *
 * It is not a warning and it is not an error -- nothing here is broken.
 * It is the honest state of a self-registered account: the app knows
 * what this person typed, and the clinic has not yet agreed that it is
 * them. Leaving it unsaid would let a patient assume their old file is
 * already attached, and then wonder where their history went.
 */
function UnverifiedBanner() {
  const { t } = useI18n();
  return (
    <div className="border-b border-gold-200 bg-gold-100/70">
      <div className="mx-auto w-full max-w-[42rem] px-4 py-3">
        <p className="text-small font-semibold text-forest-900">{t("pa.verify.pending")}</p>
        <p className="mt-1 text-small leading-relaxed text-gold-600">
          {t("pa.verify.pendingWhy")}
        </p>
      </div>
    </div>
  );
}

function Checking() {
  return (
    <div className="mx-auto w-full max-w-[42rem] space-y-4 px-4 py-10">
      <Skeleton className="h-8 w-40" />
      <Skeleton className="h-28 w-full rounded-tile" />
      <Skeleton className="h-28 w-full rounded-tile" />
    </div>
  );
}

/**
 * No database, so no patient app at all.
 *
 * The clinic suite has a demo mode that runs the whole interface on a
 * fixture, and that is right for a product being shown to a clinic. It
 * would be wrong here: a patient app filled with invented appointments
 * and an invented balance is a screen that tells somebody they owe money
 * they do not owe.
 */
function Unconfigured() {
  const { t } = useI18n();
  return (
    <div className="mx-auto w-full max-w-[28rem] px-6 py-16">
      <PatientLogo className="mb-8" />
      <EmptyState title={t("pa.auth.noDatabase")} />
    </div>
  );
}
