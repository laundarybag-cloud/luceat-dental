"use client";

/**
 * The patient app's component kit.
 *
 * Not a second design system -- the tokens, the type scale and the brand
 * are the clinic suite's. What differs is the hand: this is held at
 * arm's length and tapped with a thumb, so targets are 44px rather than
 * 32, corners are rounder, and a screen does one thing at a time instead
 * of showing a dense table. The clinic's own `Button`, `Card` and
 * `Avatar` are still used wherever they fit; what is here is what a
 * phone needs and a desktop tool never did.
 */

import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";
import { LuceatMark, LuceatWordmark } from "@/components/brand/logo";
import { useSettings } from "@/components/settings/settings-context";
import { useI18n } from "@/components/i18n/locale-context";

/* ------------------------------------------------------------------ */
/* Buttons                                                             */
/* ------------------------------------------------------------------ */

const tapVariants = cva(
  "inline-flex w-full items-center justify-center gap-2.5 rounded-pill font-semibold transition-all duration-150 ease-[var(--ease-out-soft)] active:scale-[0.98] disabled:pointer-events-none disabled:opacity-45 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "bg-forest-800 text-white hover:bg-forest-700 shadow-raised",
        secondary:
          "bg-white text-ink border border-line-strong hover:bg-warm-50",
        warm: "bg-warm-200 text-warm-700 hover:bg-warm-300",
        ghost: "text-ink-soft hover:bg-warm-100",
        gold: "bg-gold-300 text-forest-900 hover:bg-gold-400",
        danger:
          "bg-white text-status-cancelled border border-status-cancelled/25 hover:bg-status-cancelled-bg",
      },
      size: {
        // 44px is the smallest target that a thumb hits reliably; the
        // clinic suite's 36px rows are fine under a mouse and are not
        // fine here.
        md: "h-11 px-5 text-body [&_svg]:size-[1.125rem]",
        lg: "h-[3.25rem] px-6 text-card [&_svg]:size-5",
        inline: "h-9 w-auto px-4 text-small [&_svg]:size-4",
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
 * The mark is drawn rather than imported, because these are the two logos
 * a patient recognises before they read anything, and a missing icon font
 * on a slow connection would leave two unlabelled grey buttons on the one
 * screen where trust is the whole job.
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
        "inline-flex h-[3.25rem] w-full items-center justify-center gap-3 rounded-pill border text-card font-semibold transition-all duration-150 ease-[var(--ease-out-soft)] active:scale-[0.98] disabled:opacity-45",
        provider === "google"
          ? "border-line-strong bg-white text-ink hover:bg-warm-50"
          : "border-transparent bg-ink text-white hover:bg-ink-soft"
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
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-small font-semibold text-ink-soft">
        {label}
      </label>
      {children}
      {error ? (
        <p className="text-small text-status-cancelled">{error}</p>
      ) : hint ? (
        <p className="text-small text-ink-faint">{hint}</p>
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
    // `text-base` on a phone is not a style choice: iOS Safari zooms the
    // whole page in when a focused input is under 16px, and the patient
    // then has to pinch back out to see the button they were aiming for.
    className={cn(
      "h-12 w-full rounded-field border bg-white px-4 text-base text-ink outline-none transition-colors placeholder:text-ink-faint focus:border-forest-400 focus:ring-2 focus:ring-forest-100",
      invalid ? "border-status-cancelled" : "border-line-strong",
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
      className={cn("rounded-tile border border-line bg-surface p-4 shadow-card", className)}
      {...props}
    >
      {children}
    </div>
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
      <h2 className="text-section text-ink">{children}</h2>
      {action}
    </div>
  );
}

export function EmptyState({
  icon, title, body, action,
}: {
  icon?: React.ReactNode;
  title: string;
  body?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-tile border border-dashed border-line-strong bg-warm-50 px-6 py-10 text-center">
      {icon ? <div className="text-warm-500 [&_svg]:size-7">{icon}</div> : null}
      <p className="text-card text-ink">{title}</p>
      {body ? <p className="max-w-[34ch] text-small text-ink-muted">{body}</p> : null}
      {action}
    </div>
  );
}

/**
 * A line the clinic has not built yet, said plainly.
 *
 * Every empty screen in this app is one of two things: a clinic that has
 * no data for this patient, or a feature that does not exist. They look
 * identical and they are not the same, and telling a patient "no articles
 * yet" when no article system was ever connected is a small lie that is
 * repeated on every visit.
 */
export function NotBuiltYet({ title, body, action }: {
  title: string; body: string; action?: React.ReactNode;
}) {
  return (
    <div className="rounded-tile border border-gold-200 bg-gold-100/60 px-5 py-6 text-center">
      <p className="text-card text-forest-900">{title}</p>
      <p className="mx-auto mt-1.5 max-w-[42ch] text-small leading-relaxed text-gold-600">{body}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-shimmer rounded-field bg-warm-100", className)} />;
}

/* ------------------------------------------------------------------ */
/* Chips                                                               */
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
        "h-11 rounded-pill border px-4 text-small font-semibold transition-all duration-150 ease-[var(--ease-out-soft)] active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-35",
        selected
          ? "border-forest-800 bg-forest-800 text-white"
          : "border-line-strong bg-white text-ink-soft hover:border-forest-300 hover:text-forest-700"
      )}
    >
      {children}
    </button>
  );
}

const statusStyles: Record<string, string> = {
  pending: "bg-status-pending-bg text-status-pending",
  confirmed: "bg-status-confirmed-bg text-status-confirmed",
  checked_in: "bg-status-checkedin-bg text-status-checkedin",
  in_progress: "bg-status-progress-bg text-status-progress",
  completed: "bg-status-completed-bg text-status-completed",
  cancelled: "bg-status-cancelled-bg text-status-cancelled",
  no_show: "bg-status-noshow-bg text-status-noshow",
};

export function StatusPill({ status, label }: { status: string; label: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-pill px-2.5 py-1 text-label uppercase",
        statusStyles[status] ?? "bg-warm-100 text-warm-600"
      )}
    >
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
        <li key={label} className="flex flex-1 flex-col gap-1.5">
          <span
            className={cn(
              "h-1 rounded-pill transition-colors duration-300",
              i < current ? "bg-forest-500" : i === current ? "bg-forest-800" : "bg-warm-200"
            )}
          />
          <span
            className={cn(
              "truncate text-label uppercase",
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
