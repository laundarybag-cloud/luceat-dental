"use client";

/**
 * The patient app's component kit.
 *
 * Not a second design system -- the palette and the brand are the
 * clinic suite's. What differs is the hand: this is held at arm's
 * length and tapped with a thumb, so targets are 48px rather than 32,
 * the type scale is the `pa-` one rather than the dense desktop steps,
 * and a screen does one thing at a time instead of showing a table.
 *
 * Two rules run through everything below.
 *
 *  - A card is a surface, not a form field. Every tile in the first
 *    build carried a 1px outline, and a screen of outlined boxes reads
 *    as a questionnaire. Depth separates things here; lines are kept
 *    for where something genuinely divides.
 *  - Nothing invents content. An empty screen stays empty and says so;
 *    a missing photograph shows initials; a price the clinic has not
 *    set is not a zero.
 */

import * as React from "react";
import Image from "next/image";
import {
  Sparkles, Gem, Wrench, Syringe, Crown, Scissors,
  AlignHorizontalDistributeCenter, HeartPulse, Baby, Search, Stethoscope,
} from "lucide-react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";
import { LuceatMark, LuceatWordmark } from "@/components/brand/logo";
import { useSettings } from "@/components/settings/settings-context";
import { useI18n } from "@/components/i18n/locale-context";

/* ------------------------------------------------------------------ */
/* Buttons                                                             */
/* ------------------------------------------------------------------ */

const tapVariants = cva(
  "inline-flex w-full items-center justify-center gap-2.5 rounded-pill font-semibold transition-[transform,background-color,box-shadow,border-color] duration-200 ease-[var(--ease-out-soft)] active:scale-[0.975] disabled:pointer-events-none disabled:opacity-40 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        // The primary button carries a shadow in its own colour rather
        // than a grey one. A green button over a grey drop shadow looks
        // stuck to the page; tinted, it looks lit from behind.
        primary:
          "bg-forest-800 text-white shadow-[0_2px_4px_rgba(18,60,53,0.14),0_10px_24px_-8px_rgba(18,60,53,0.42)] hover:bg-forest-700 active:shadow-[0_1px_2px_rgba(18,60,53,0.2)]",
        secondary:
          "border border-line-strong bg-surface text-ink shadow-press hover:border-forest-300 hover:text-forest-800",
        warm: "bg-warm-200 text-warm-700 hover:bg-warm-300",
        ghost: "text-ink-muted hover:bg-warm-100 hover:text-ink",
        gold:
          "bg-gold-300 text-forest-900 shadow-[0_2px_4px_rgba(160,125,72,0.16),0_10px_22px_-10px_rgba(160,125,72,0.5)] hover:bg-gold-400",
        danger:
          "border border-status-cancelled/25 bg-surface text-status-cancelled hover:bg-status-cancelled-bg",
        // On a dark panel. Plain white, because anything tinted competes
        // with the panel it is standing on.
        onDark:
          "bg-white text-forest-800 shadow-[0_2px_6px_rgba(0,0,0,0.12),0_12px_28px_-10px_rgba(0,0,0,0.35)] hover:bg-forest-50",
      },
      size: {
        // 48px, not 44. 44 is the smallest a thumb hits reliably; this
        // app's buttons are the end of a decision a patient has just
        // made, and the last step should not be the tightest one.
        md: "h-12 px-5 text-pa-card [&_svg]:size-[1.125rem]",
        lg: "h-14 px-6 text-pa-card [&_svg]:size-5",
        inline: "h-10 w-auto px-4 text-pa-small [&_svg]:size-4",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  }
);

export interface TapProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof tapVariants> {}

export const Tap = React.forwardRef<HTMLButtonElement, TapProps>(
  ({ className, variant, size, ...props }, ref) => (
    <button ref={ref} className={cn(tapVariants({ variant, size }), className)} {...props} />
  )
);
Tap.displayName = "Tap";

/**
 * A sign-in button for an identity provider.
 *
 * The mark is drawn rather than imported, because these are the two
 * logos a patient recognises before they read anything, and a missing
 * icon font on a slow connection would leave two unlabelled grey
 * buttons on the one screen where trust is the whole job.
 */
export function ProviderButton({
  provider, label, onClick, busy,
}: {
  provider: "google" | "apple";
  label: string;
  onClick: () => void;
  busy?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      className={cn(
        "inline-flex h-14 w-full items-center justify-center gap-3 rounded-pill border text-pa-card font-semibold transition-all duration-200 ease-[var(--ease-out-soft)] active:scale-[0.975] disabled:opacity-40",
        provider === "google"
          ? "border-line-strong bg-surface text-ink shadow-press hover:border-warm-400"
          : "border-transparent bg-ink text-white shadow-[0_2px_6px_rgba(23,43,39,0.2),0_12px_26px_-10px_rgba(23,43,39,0.5)] hover:bg-ink-soft"
      )}
    >
      {provider === "google" ? <GoogleMark /> : <AppleMark />}
      {label}
    </button>
  );
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" aria-hidden="true">
      <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.8Z" />
      <path fill="#34A853" d="M12 24c3.2 0 5.9-1.1 7.9-2.9l-3.9-3c-1 .7-2.4 1.1-4 1.1-3.1 0-5.7-2.1-6.6-4.9H1.4v3.1A12 12 0 0 0 12 24Z" />
      <path fill="#FBBC05" d="M5.4 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.4a12 12 0 0 0 0 10.8l4-3.1Z" />
      <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.4 6.6l4 3.1C6.3 6.9 8.9 4.8 12 4.8Z" />
    </svg>
  );
}

function AppleMark() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" fill="currentColor" aria-hidden="true">
      <path d="M17.05 12.54c-.02-2.3 1.88-3.4 1.96-3.45-1.07-1.56-2.73-1.78-3.32-1.8-1.42-.14-2.76.83-3.48.83-.72 0-1.82-.81-2.99-.79-1.54.02-2.96.9-3.75 2.27-1.6 2.78-.41 6.9 1.15 9.16.76 1.1 1.67 2.34 2.86 2.3 1.15-.05 1.58-.74 2.97-.74 1.39 0 1.78.74 2.99.72 1.23-.02 2.02-1.12 2.78-2.23.87-1.28 1.23-2.52 1.25-2.58-.03-.01-2.4-.92-2.42-3.65ZM14.76 5.4c.63-.77 1.06-1.83.94-2.89-.91.04-2.01.6-2.67 1.37-.59.68-1.1 1.77-.96 2.81 1.01.08 2.05-.52 2.69-1.29Z" />
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/* Fields                                                              */
/* ------------------------------------------------------------------ */

export function PatientField({
  label, hint, error, children, id,
}: {
  label: string;
  hint?: string;
  error?: string | null;
  id: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-2">
      <label htmlFor={id} className="block text-pa-small font-semibold text-ink-soft">
        {label}
      </label>
      {children}
      {error ? (
        <p className="flex items-start gap-1.5 text-pa-small text-status-cancelled">
          <span aria-hidden className="mt-[0.4rem] size-1 shrink-0 rounded-pill bg-status-cancelled" />
          {error}
        </p>
      ) : hint ? (
        <p className="text-pa-small text-ink-faint">{hint}</p>
      ) : null}
    </div>
  );
}

export const PatientInput = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }
>(({ className, invalid, ...props }, ref) => (
  <input
    ref={ref}
    /*
      A filled field, not an outlined one.

      Six outlined boxes stacked down a screen is the single thing that
      made this app read as a form rather than a product. Filled, the
      field is a place to put something rather than a box to be
      completed, and the outline is spent where it means something: on
      focus, and on the one field that is wrong.

      `text-base` is not a style choice. iOS Safari zooms the whole page
      in when a focused input is under 16px, and the patient then has to
      pinch back out to find the button they were aiming for.
    */
    className={cn(
      "h-14 w-full rounded-[0.875rem] border bg-warm-50 px-4 text-base text-ink outline-none transition-[background-color,border-color,box-shadow] duration-200 placeholder:text-ink-faint",
      "focus:border-forest-400 focus:bg-surface focus:shadow-[0_0_0_4px_var(--color-forest-100)]",
      invalid
        ? "border-status-cancelled bg-status-cancelled-bg/40"
        : "border-transparent hover:border-line-strong",
      className
    )}
    {...props}
  />
));
PatientInput.displayName = "PatientInput";

/* ------------------------------------------------------------------ */
/* Surfaces                                                            */
/* ------------------------------------------------------------------ */

export function Tile({
  className, children, ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("rounded-[1.25rem] bg-surface p-4 shadow-lift", className)}
      {...props}
    >
      {children}
    </div>
  );
}

/**
 * The top of a screen.
 *
 * Every screen used to open with one 28px line and nothing else, which
 * is why eleven of them looked identical in a row. A screen now states
 * what section of the app it belongs to above its own name, so the
 * first thing the eye lands on tells the patient where they are rather
 * than only what the page is called.
 */
export function ScreenTitle({
  eyebrow, children, sub, action,
}: {
  eyebrow?: string;
  children: React.ReactNode;
  sub?: string;
  action?: React.ReactNode;
}) {
  return (
    <header className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        {eyebrow ? (
          <p className="mb-1.5 flex items-center gap-2 text-pa-label uppercase text-gold-600">
            <span aria-hidden className="h-px w-5 bg-gold-300" />
            {eyebrow}
          </p>
        ) : null}
        <h1 className="text-pa-display text-ink">{children}</h1>
        {sub ? (
          <p className="mt-1.5 max-w-[42ch] text-pa-body text-ink-muted">{sub}</p>
        ) : null}
      </div>
      {action ? <div className="shrink-0 pt-1">{action}</div> : null}
    </header>
  );
}

export function SectionHeading({
  children, action,
}: {
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="mb-3 flex items-baseline justify-between gap-3">
      <h2 className="text-pa-section text-ink">{children}</h2>
      {action}
    </div>
  );
}

/**
 * A number that is the answer to the screen's question.
 *
 * Money owed, the time of a visit, what a plan is expected to cost.
 * These were set at 26px next to 13px labels and read as data in a
 * table; at 44px with the label beneath, the screen has something to
 * open on. `tabular-nums` keeps a column of them aligned and stops a
 * ticking figure from shuffling its own digits sideways.
 */
export function Figure({
  children, label, tone = "ink", className,
}: {
  children: React.ReactNode;
  label?: string;
  tone?: "ink" | "forest" | "white";
  className?: string;
}) {
  const colour =
    tone === "white" ? "text-white" : tone === "forest" ? "text-forest-800" : "text-ink";
  return (
    <div className={className}>
      <p className={cn("text-pa-figure tabular-nums", colour)} data-metric>
        {children}
      </p>
      {label ? (
        <p
          className={cn(
            "mt-1.5 text-pa-small",
            tone === "white" ? "text-forest-200" : "text-ink-muted"
          )}
        >
          {label}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Nothing here, said in a way that is not a shrug.
 *
 * Five screens of this app are legitimately empty, and in the first
 * build all five drew the same grey circle over the same grey sentence.
 * That is honest and useless: it tells a patient what is absent and
 * nothing about what to do. The icon now carries the screen's own tint
 * so the five are told apart at a glance, and the action is given room
 * rather than being tacked on underneath.
 */
export function EmptyState({
  icon, title, body, action, tone = "warm",
}: {
  icon?: React.ReactNode;
  title: string;
  body?: string;
  action?: React.ReactNode;
  tone?: keyof typeof TINTS;
}) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-sheet bg-warm-50 px-6 py-12 text-center">
      {icon ? (
        <span
          aria-hidden
          className={cn(
            "mb-1 inline-flex size-[3.25rem] items-center justify-center rounded-[1.125rem] [&_svg]:size-6",
            TINTS[tone]
          )}
        >
          {icon}
        </span>
      ) : null}
      <p className="text-pa-section text-ink">{title}</p>
      {body ? (
        <p className="max-w-[34ch] text-pa-small leading-relaxed text-ink-muted">{body}</p>
      ) : null}
      {action ? <div className="mt-2 w-full max-w-[17rem]">{action}</div> : null}
    </div>
  );
}

/**
 * A line the clinic has not built yet, said plainly.
 *
 * Every empty screen in this app is one of two things: a clinic that
 * has no data for this patient, or a feature that does not exist. They
 * look identical and they are not the same, and telling a patient "no
 * articles yet" when no article system was ever connected is a small
 * lie that is repeated on every visit.
 */
export function NotBuiltYet({ title, body, action }: {
  title: string; body: string; action?: React.ReactNode;
}) {
  return (
    <div className="overflow-hidden rounded-sheet bg-gold-100/70 px-5 py-6">
      <div className="flex gap-3.5">
        <span
          aria-hidden
          className="mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-[0.75rem] bg-gold-200 text-gold-600"
        >
          <svg viewBox="0 0 24 24" fill="none" className="size-[1.125rem]" strokeWidth="2"
               stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 9v4M12 17h.01" />
            <path d="M10.3 3.9 2.6 17a2 2 0 0 0 1.7 3h15.4a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
          </svg>
        </span>
        <div className="min-w-0">
          <p className="text-pa-card text-forest-900">{title}</p>
          <p className="mt-1.5 text-pa-small leading-relaxed text-gold-600">{body}</p>
          {action ? <div className="mt-4">{action}</div> : null}
        </div>
      </div>
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        "animate-sweep rounded-[0.875rem] bg-warm-100 bg-[linear-gradient(90deg,transparent_0%,rgba(255,255,255,0.75)_45%,transparent_90%)] bg-[length:60%_100%] bg-no-repeat",
        className
      )}
    />
  );
}

/* ------------------------------------------------------------------ */
/* Avatars                                                             */
/* ------------------------------------------------------------------ */

/**
 * The four tints the patient app colours things with, taken from the
 * clinic's own palette: its green, the mauve of her scarf, the gold of
 * the mark on her pocket, the greige of the coat. No fifth colour is
 * invented -- four is enough to tell things apart and few enough that
 * the app still looks like one thing.
 */
export const TINTS = {
  forest: "bg-forest-100 text-forest-700",
  mauve: "bg-mauve-100 text-mauve-600",
  gold: "bg-gold-100 text-gold-600",
  warm: "bg-warm-200 text-warm-700",
} as const;

const TINT_ORDER = Object.values(TINTS);

function initialsOf(name: string): string {
  const parts = name
    .replace(/^(\u062f\.|dr\.?|prof\.?)\s*/i, "")
    .split(/\s+/)
    .filter(Boolean)
    // "\u0627\u0644\u0646\u0641\u064a\u0644\u064a" begins with the definite article, so taking its
    // first letter gave every such surname the same meaningless alif --
    // "\u062f. \u0645\u0631\u064a\u0645 \u0627\u0644\u0646\u0641\u064a\u0644\u064a" came out as "\u0645\u0627". The article is not part of the
    // name any more than "the" is, so it is dropped before the letter
    // is taken, and a part that is nothing else is dropped with it.
    .map((w) => (w.length > 2 && w.startsWith("\u0627\u0644") ? w.slice(2) : w))
    .filter(Boolean);
  if (parts.length === 0) return "?";
  const first = [...parts[0]][0] ?? "";
  const last = parts.length > 1 ? ([...parts[parts.length - 1]][0] ?? "") : "";
  return (first + last).toUpperCase();
}

/**
 * A person, shown as a person.
 *
 * The clinic has no photograph of anybody in its database yet, so this
 * has to be good without one rather than being a grey circle waiting
 * for an upload. The initials sit on a tint chosen from the name
 * itself, which means two dentists are never the same colour and the
 * same dentist is the same colour on every screen -- the thing that
 * makes a face recognisable at a glance is that it does not change.
 *
 * `photo` is honoured when it is there. Nothing invents one: a missing
 * photograph shows initials, never a stock portrait of a stranger
 * standing in for the person a patient is about to be treated by.
 */
export function Avatar({
  name, photo, size = "md", className,
}: {
  name: string;
  photo?: string | null;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  // Sum of code points, so the colour is stable for a name and spread
  // across the four tints rather than clustering on the first letter.
  const tint =
    TINT_ORDER[
      [...name].reduce((n, ch) => n + ch.codePointAt(0)!, 0) % TINT_ORDER.length
    ];
  const box =
    size === "lg"
      ? "size-[4.5rem] text-pa-title"
      : size === "sm"
        ? "size-10 text-pa-small"
        : "size-[3.25rem] text-pa-card";

  if (photo) {
    return (
      <Image
        src={photo}
        alt={name}
        width={192}
        height={192}
        className={cn(
          "shrink-0 rounded-pill object-cover object-top ring-2 ring-white",
          box, className
        )}
      />
    );
  }
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex shrink-0 select-none items-center justify-center rounded-pill font-semibold",
        box, tint, className
      )}
    >
      {initialsOf(name)}
    </span>
  );
}

/**
 * A treatment, given a face.
 *
 * Twelve rows of identical text is a price list, not a menu. Each
 * speciality gets an icon and one of the palette's four tints, so a
 * patient scanning for "the cleaning one" finds it by shape and colour
 * before reading a word -- and the mapping is by the category the
 * database stores, not by the name, so a clinic that renames a
 * treatment keeps its icon.
 *
 * A category nobody anticipated falls back to the tooth, which is true
 * of everything in here, rather than to a blank square.
 */
const CATEGORY_LOOKS: Record<string, { icon: React.ReactNode; tone: keyof typeof TINTS }> = {
  Preventive: { icon: <Sparkles />, tone: "forest" },
  Cosmetic: { icon: <Gem />, tone: "mauve" },
  Restorative: { icon: <Wrench />, tone: "warm" },
  Endodontics: { icon: <Syringe />, tone: "mauve" },
  Prosthodontics: { icon: <Crown />, tone: "gold" },
  "Oral Surgery": { icon: <Scissors />, tone: "warm" },
  Orthodontics: { icon: <AlignHorizontalDistributeCenter />, tone: "forest" },
  Periodontics: { icon: <HeartPulse />, tone: "mauve" },
  Paediatric: { icon: <Baby />, tone: "gold" },
  Diagnostics: { icon: <Search />, tone: "forest" },
};

export function ServiceIcon({
  category, className,
}: {
  category: string | null;
  className?: string;
}) {
  const look = (category && CATEGORY_LOOKS[category]) || {
    icon: <Stethoscope />,
    tone: "warm" as const,
  };
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex size-[3.25rem] shrink-0 items-center justify-center rounded-[1.125rem] [&_svg]:size-6",
        TINTS[look.tone],
        className
      )}
    >
      {look.icon}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Chips, tabs and status                                              */
/* ------------------------------------------------------------------ */

export function Chip({
  selected, disabled, children, onClick,
}: {
  selected?: boolean;
  disabled?: boolean;
  children: React.ReactNode;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={selected}
      className={cn(
        "h-12 rounded-pill border px-4 text-pa-card transition-all duration-200 ease-[var(--ease-out-soft)] active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-30",
        selected
          ? "border-forest-800 bg-forest-800 text-white shadow-[0_2px_4px_rgba(18,60,53,0.14),0_8px_20px_-8px_rgba(18,60,53,0.4)]"
          : "border-transparent bg-warm-100 text-ink-soft hover:bg-warm-200"
      )}
    >
      {children}
    </button>
  );
}

/**
 * A row of two or more views of the same list.
 *
 * One travelling panel behind the selected label rather than one
 * background per tab being faded in and out, so the eye follows a thing
 * moving instead of working out which of them just lit up.
 */
export function SegmentedControl<T extends string>({
  options, value, onChange, label,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (next: T) => void;
  label?: string;
}) {
  return (
    <div role="tablist" aria-label={label} className="flex gap-1 rounded-pill bg-warm-100 p-1">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            role="tab"
            type="button"
            aria-selected={on}
            onClick={() => onChange(o.value)}
            className={cn(
              "h-11 flex-1 rounded-pill text-pa-card transition-all duration-200 ease-[var(--ease-out-soft)]",
              on ? "bg-surface text-ink shadow-lift" : "text-ink-muted hover:text-ink-soft"
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

const statusStyles: Record<string, { pill: string; dot: string }> = {
  pending: { pill: "bg-status-pending-bg text-status-pending", dot: "bg-status-pending" },
  confirmed: { pill: "bg-status-confirmed-bg text-status-confirmed", dot: "bg-status-confirmed" },
  checked_in: { pill: "bg-status-checkedin-bg text-status-checkedin", dot: "bg-status-checkedin" },
  in_progress: { pill: "bg-status-progress-bg text-status-progress", dot: "bg-status-progress" },
  completed: { pill: "bg-status-completed-bg text-status-completed", dot: "bg-status-completed" },
  cancelled: { pill: "bg-status-cancelled-bg text-status-cancelled", dot: "bg-status-cancelled" },
  no_show: { pill: "bg-status-noshow-bg text-status-noshow", dot: "bg-status-noshow" },
};

export function StatusPill({ status, label }: { status: string; label: string }) {
  const look = statusStyles[status] ?? {
    pill: "bg-warm-100 text-warm-600", dot: "bg-warm-500",
  };
  /*
    A dot beside the word, not the word alone. Seven statuses told apart
    only by the shade of their own background is a distinction somebody
    reading a phone in a waiting room will not make; the dot gives the
    colour a shape to live in, and the pill survives being glanced at.
  */
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-pill px-2.5 py-1 text-pa-label font-semibold",
        look.pill
      )}
    >
      <span aria-hidden className={cn("size-1.5 rounded-pill", look.dot)} />
      {label}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Stepper                                                             */
/* ------------------------------------------------------------------ */

export function Stepper({ steps, current }: { steps: string[]; current: number }) {
  return (
    <ol className="flex items-center gap-2" aria-label={steps[current]}>
      {steps.map((label, i) => (
        <li key={label} className="flex flex-1 flex-col gap-2">
          <span className="h-1.5 overflow-hidden rounded-pill bg-warm-200">
            {/*
              The bar behind stays put and the fill grows into it, so a
              step that is finished and a step that is not are the same
              shape at different lengths. Four bars appearing and
              disappearing made the row jump as the patient advanced.
            */}
            <span
              className={cn(
                "block h-full rounded-pill transition-[width,background-color] duration-500 ease-[var(--ease-out-soft)]",
                i < current ? "w-full bg-forest-500" : i === current ? "w-full bg-forest-800" : "w-0"
              )}
            />
          </span>
          <span
            className={cn(
              "truncate text-pa-label uppercase transition-colors",
              i === current ? "text-forest-800" : "text-ink-faint"
            )}
          >
            {label}
          </span>
        </li>
      ))}
    </ol>
  );
}

/* ------------------------------------------------------------------ */
/* The lockup                                                          */
/* ------------------------------------------------------------------ */

/**
 * The clinic's mark and its own name, side by side.
 *
 * The name comes from settings rather than the shipped string, so a
 * clinic that renamed itself on the staff side is not greeted by the
 * factory name on the screen its patients see.
 */
export function PatientLogo({ className }: { className?: string }) {
  const { name } = useSettings();
  const { t } = useI18n();
  return (
    <span className={cn("flex items-center gap-2.5", className)}>
      <LuceatMark className="size-7 text-forest-800" />
      <LuceatWordmark tone="dark" name={name} tagline={t("pa.brandLine")} />
    </span>
  );
}
