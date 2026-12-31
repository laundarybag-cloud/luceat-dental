import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/**
 * tailwind-merge has to be told about the design system's named type scale.
 * Without this it reads `text-small` as a *colour* utility and silently drops
 * either the size or the colour whenever both appear on one element.
 */
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      "font-size": [
        {
          text: [
            "display",
            "title",
            "section",
            "card",
            "body",
            "small",
            "label",
            "metric",
          ],
        },
      ],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/*
 * Money and plain numbers are formatted by `fmt` in lib/i18n, which follows
 * the active language and the clinic's configured currency. The fixed
 * en-US/USD formatters that used to live here printed "$345" beside Arabic
 * text no matter what either was set to, so they are gone rather than
 * deprecated: a formatter that silently ignores both settings is worse than
 * no formatter at all.
 */

/** "+12.4%" / "−3.1%" — never a bare minus-hyphen, it reads as a dash. */
export const formatDelta = (value: number) =>
  `${value > 0 ? "+" : value < 0 ? "−" : ""}${Math.abs(value).toFixed(1)}%`;

export const initials = (name: string) =>
  name
    .replace(/^(Dr\.?|Mr\.?|Mrs\.?|Ms\.?)\s+/i, "")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
