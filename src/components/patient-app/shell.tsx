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
import { motion, useReducedMotion } from "motion/react";
import {
  House, CalendarPlus, CalendarDays, Stethoscope, Ellipsis, LogOut, Info,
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
  // The bar gets the short form. "My dental record" is the right name for
  // it in the More list and is two words too long under a 64px icon,
  // where it was truncating and throwing the row's spacing out.
  { href: "/my/record", labelKey: "pa.nav.recordShort", icon: Stethoscope },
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

  const unverified = Boolean(patient && !patient.verified);
  const onHome = pathname === "/my";

  return (
    <div className="min-h-dvh bg-canvas">
      <header className="sticky top-0 z-30 border-b border-line/70 bg-canvas/80 backdrop-blur-xl">
        <div className="mx-auto flex h-16 w-full max-w-[42rem] items-center justify-between px-4">
          <Link href="/my" aria-label={t("pa.nav.home")}>
            <PatientLogo />
          </Link>
          <div className="flex items-center gap-1.5">
            {/*
              Off the home screen the verification state is a chip, not a
              paragraph. The full explanation was being reprinted at the
              top of all twelve screens -- the same four lines, every
              time, above whatever the patient had actually opened. Said
              once where it lands, and carried as a mark everywhere else,
              it stays true without becoming furniture.
            */}
            {unverified && !onHome ? (
              <Link
                href="/my"
                className="inline-flex h-9 items-center gap-1.5 rounded-pill bg-gold-100 px-3 text-pa-small font-semibold text-gold-600"
              >
                <Info className="size-3.5" />
                {t("pa.verify.chip")}
              </Link>
            ) : null}
            <button
              type="button"
              onClick={() => void signOut()}
              aria-label={t("pa.auth.signOut")}
              className="inline-flex size-10 items-center justify-center rounded-pill text-ink-muted transition-colors hover:bg-warm-100 hover:text-ink"
            >
              <LogOut className="size-[1.125rem]" />
            </button>
          </div>
        </div>
      </header>

      {/*
        Keyed on the path, so moving between tabs is a short rise rather
        than a cut. It is deliberately quick and small: a patient moves
        through these five screens constantly, and an animation that is
        charming the first time is in the way by the tenth.
      */}
      <main className="mx-auto w-full max-w-[42rem] px-4 pb-36 pt-6">
        <motion.div
          key={pathname}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
        >
          {unverified && onHome ? <UnverifiedNote /> : null}
          {children}
        </motion.div>
      </main>

      <TabBar pathname={pathname} />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* The bar                                                             */
/* ------------------------------------------------------------------ */

/*
  The indicator is a tooth, and it is part of the bar rather than an
  object sitting on it.

  The bar is glass -- a `backdrop-filter` over whatever the page has
  scrolled under it -- and the tooth that rises out of it is solid
  forest green.

  The tooth was glass too at first, and on a phone it disappeared. Glass
  only shows where there is something behind it to bend, and this app's
  pages are a pale warm grey: white-on-white, the indicator was a rumour.
  Green states where the patient is from across a room, and it is the
  one place in this app the brand colour is used as a marker rather than
  as an action, which is why nothing else on the bar is green.

  The roots run down into the bar's body, so the two silhouettes overlap
  and read as one piece that has been pushed up over the tab the patient
  is on.

  `clip-path: path()` takes literal pixel coordinates against the
  element's own box, which is why the shape is written out below rather
  than referenced from an SVG: there is no mask to size, no id to
  collide, and nothing to recompute when the bar's width changes. A
  browser that cannot do it leaves an unclipped rounded box, which is a
  plain bar -- the degradation is a thing that still works.

  The travel is measured from the DOM rather than calculated from the
  tab's index, which is what makes this correct in Arabic: the tabs are
  laid out right to left and their centres come back in that order
  without any of this code knowing it.
*/

const TOOTH_W = 44;
const TOOTH_H = 52;
const BAR_TOP = 36;
const BAR_H = 54;
const TOOTH =
  "M22 0 C11.5 0 4 6 4 16 C4 22 5.7 26 7.4 31 C9.1 38 10 52 14 52 " +
  "C17.6 52 18 43 18.9 37 C19.5 33 20 31 22 31 C24 31 24.5 33 25.1 37 " +
  "C26 43 26.4 52 30 52 C34 52 34.9 38 36.6 31 C38.3 26 40 22 40 16 " +
  "C40 6 32.5 0 22 0 Z";

function TabBar({ pathname }: { pathname: string }) {
  const { t } = useI18n();
  const still = useReducedMotion();
  const wrapRef = React.useRef<HTMLDivElement>(null);
  const itemRefs = React.useRef<(HTMLLIElement | null)[]>([]);
  const [x, setX] = React.useState<number | null>(null);

  const activeIndex = TABS.findIndex((tab) =>
    // `/my` would otherwise look active on every page under it.
    tab.href === "/my" ? pathname === "/my" : pathname.startsWith(tab.href)
  );

  // Measured after layout so the first paint already has the tooth in
  // the right place, and re-measured on resize because the bar is a
  // percentage of a width that a rotated phone changes.
  React.useLayoutEffect(() => {
    const place = () => {
      const wrap = wrapRef.current;
      const item = itemRefs.current[activeIndex];
      if (!wrap || !item) return;
      const w = wrap.getBoundingClientRect();
      const i = item.getBoundingClientRect();
      setX(i.left - w.left + i.width / 2 - TOOTH_W / 2);
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [activeIndex]);

  const clip = { clipPath: `path("${TOOTH}")`, WebkitClipPath: `path("${TOOTH}")` } as React.CSSProperties;

  return (
    <nav
      aria-label={t("pa.nav.home")}
      className="pointer-events-none fixed inset-x-0 bottom-0 z-30 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
    >
      <div
        ref={wrapRef}
        className="pointer-events-auto relative mx-auto w-full max-w-[26rem]"
        style={{ height: BAR_TOP + BAR_H }}
      >
        {/* The bar's own body. */}
        <div
          className="absolute inset-x-0 bottom-0 rounded-[1.6875rem] border border-white/80 bg-surface/85 shadow-float backdrop-blur-2xl backdrop-saturate-150"
          style={{ height: BAR_H }}
        />

        {/* The tooth, in two layers: a rim a shade larger, and the glass. */}
        {x !== null ? (
          <motion.div
            className="absolute left-0 top-0"
            style={{ width: TOOTH_W, height: TOOTH_H }}
            animate={{ x }}
            initial={false}
            transition={
              still
                ? { duration: 0 }
                : { type: "spring", stiffness: 380, damping: 30, mass: 0.7 }
            }
          >
            {/* A white edge, so the green never sits straight on the
                glass it is coming out of. */}
            <div
              aria-hidden
              className="absolute -inset-[2px] bg-white"
              style={{ ...clip, transform: `scale(${(TOOTH_W + 4) / TOOTH_W})` }}
            />
            <div
              aria-hidden
              className="absolute inset-0 bg-gradient-to-b from-forest-600 via-forest-700 to-forest-800"
              style={clip}
            />
            {/* Where the light catches the shoulder of a real tooth. */}
            <span
              aria-hidden
              className="absolute left-[11px] top-[9px] h-[10px] w-[5px] rotate-[28deg] rounded-pill bg-white/35 blur-[1px]"
            />
          </motion.div>
        ) : null}

        <ul className="absolute inset-x-0 bottom-0 flex items-stretch" style={{ height: BAR_H }}>
          {TABS.map((tab, i) => {
            const active = i === activeIndex;
            const Icon = tab.icon;
            return (
              <li
                key={tab.href}
                ref={(el) => { itemRefs.current[i] = el; }}
                className="flex-1"
              >
                <Link
                  href={tab.href}
                  aria-current={active ? "page" : undefined}
                  className="flex h-full flex-col items-center justify-center gap-1 rounded-[1.375rem]"
                >
                  <Icon
                    className={cn(
                      "size-[1.1875rem] transition-colors duration-300",
                      active ? "stroke-[2.25] text-forest-800" : "text-ink-faint active:scale-90"
                    )}
                  />
                  <span
                    className={cn(
                      "whitespace-nowrap text-[0.625rem] leading-none transition-colors duration-300",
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
      </div>
    </nav>
  );
}

/**
 * Said once, on the home screen, until somebody at the clinic has met
 * them.
 *
 * It is not a warning and it is not an error -- nothing here is broken.
 * It is the honest state of a self-registered account: the app knows
 * what this person typed, and the clinic has not yet agreed that it is
 * them. Leaving it unsaid would let a patient assume their old file is
 * already attached, and then wonder where their history went.
 */
function UnverifiedNote() {
  const { t } = useI18n();
  return (
    <div className="mb-6 flex gap-3.5 rounded-[1.25rem] bg-gold-100/70 px-4 py-4">
      <span
        aria-hidden
        className="mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-[0.75rem] bg-gold-200 text-gold-600"
      >
        <Info className="size-[1.125rem]" />
      </span>
      <div className="min-w-0">
        <p className="text-pa-card text-forest-900">{t("pa.verify.pending")}</p>
        <p className="mt-1.5 text-pa-small leading-relaxed text-gold-600">
          {t("pa.verify.pendingWhy")}
        </p>
      </div>
    </div>
  );
}

function Checking() {
  return (
    <div className="mx-auto w-full max-w-[42rem] space-y-4 px-4 py-10">
      <Skeleton className="h-9 w-40" />
      <Skeleton className="h-36 w-full rounded-sheet" />
      <Skeleton className="h-28 w-full rounded-[1.25rem]" />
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
