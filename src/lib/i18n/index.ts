/**
 * Translation lookup and locale-aware formatting.
 *
 * `t()` is available outside React as well, because the scheduling helpers,
 * the notification derivations and the CSV export all produce user-visible
 * strings and must not be stuck in English when the interface is Arabic.
 */
import { en, type MessageKey } from "@/locales/en";
import { ar } from "@/locales/ar";
import { LOCALE_META, getLocale, type Locale } from "./locale";
import { getSettings } from "../settings";

export type { MessageKey };
export type Vars = Record<string, string | number>;

const DICTIONARIES: Record<Locale, Record<MessageKey, string>> = {
  en,
  ar,
};

/** Substitutes `{named}` placeholders. */
function interpolate(template: string, vars?: Vars) {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in vars ? String(vars[name]) : match
  );
}

export function translate(
  key: MessageKey,
  vars?: Vars,
  locale: Locale = getLocale()
) {
  const dict = DICTIONARIES[locale] ?? en;
  // The English string is the fallback rather than the raw key: a missing
  // translation should read as English, never as "notifications.feed.title".
  return interpolate(dict[key] ?? en[key] ?? key, vars);
}

/* -------------------------------------------------------- formatting */

const tag = (locale: Locale) => LOCALE_META[locale].intlTag;

/**
 * Every formatter is UTC-fixed, as the rest of the build already is: the
 * clinic has one timezone, and pinning it keeps server and client output
 * identical. Only the locale tag changes between languages.
 */
const cache = new Map<string, Intl.DateTimeFormat | Intl.NumberFormat>();

function dateFormat(locale: Locale, options: Intl.DateTimeFormatOptions) {
  const key = `d:${locale}:${JSON.stringify(options)}`;
  let f = cache.get(key) as Intl.DateTimeFormat | undefined;
  if (!f) {
    f = new Intl.DateTimeFormat(tag(locale), { timeZone: "UTC", ...options });
    cache.set(key, f);
  }
  return f;
}

function numberFormat(locale: Locale, options: Intl.NumberFormatOptions) {
  const key = `n:${locale}:${JSON.stringify(options)}`;
  let f = cache.get(key) as Intl.NumberFormat | undefined;
  if (!f) {
    f = new Intl.NumberFormat(tag(locale), options);
    cache.set(key, f);
  }
  return f;
}

/**
 * Intl disambiguates the dollar and the pound against other countries'
 * versions of them — "US$1,200", "UK£1,200" — even with `narrowSymbol`.
 * That reads as a foreign-exchange rate rather than a price on an invoice,
 * where the currency is never in doubt. Only these two need it: every other
 * currency the settings offer renders correctly in both languages, so this
 * map stays short rather than becoming a second, competing symbol table.
 */
const SYMBOL_FIX: Record<string, [RegExp, string]> = {
  USD: [/US\$/g, "$"],
  GBP: [/UK£/g, "£"],
};

const fixSymbol = (formatted: string, code: string) => {
  const fix = SYMBOL_FIX[code];
  return fix ? formatted.replace(fix[0], fix[1]) : formatted;
};

/**
 * One amount in a named currency, for the settings picker, which has to
 * show a currency the clinic has not chosen yet. Exported so that preview
 * goes through the same symbol table as every real price.
 */
export const moneyIn = (value: number, code: string, locale: Locale = getLocale()) =>
  fixSymbol(
    numberFormat(locale, {
      style: "currency",
      currency: code,
      currencyDisplay: "narrowSymbol",
      maximumFractionDigits: 0,
    }).format(value),
    code
  );

/**
 * Money is formatted against whatever currency the clinic is set to, read
 * at call time rather than captured at import, so changing it in settings
 * reprices the whole interface without a reload.
 */
const asMoney = (
  value: number,
  locale: Locale,
  options: Intl.NumberFormatOptions
) => {
  const code = getSettings().currency;
  return fixSymbol(
    numberFormat(locale, {
      style: "currency",
      currency: code,
      currencyDisplay: "narrowSymbol",
      ...options,
    }).format(value),
    code
  );
};

const atMidnight = (isoDate: string) =>
  new Date(isoDate.length === 10 ? `${isoDate}T00:00:00.000Z` : isoDate);

export const fmt = {
  /** 20 Nov */
  dayMonth: (iso: string, locale: Locale = getLocale()) =>
    dateFormat(locale, { day: "numeric", month: "short" }).format(atMidnight(iso)),

  /** 20 November 2026 */
  longDate: (iso: string, locale: Locale = getLocale()) =>
    dateFormat(locale, {
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(atMidnight(iso)),

  /** Friday, 20 November 2026 */
  fullDate: (iso: string, locale: Locale = getLocale()) =>
    dateFormat(locale, {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(atMidnight(iso)),

  /** Nov 26 */
  monthYear: (iso: string, locale: Locale = getLocale()) =>
    dateFormat(locale, { month: "short", year: "2-digit" }).format(
      atMidnight(iso)
    ),

  /** 14:30 — always 24-hour and Latin digits, for tabular alignment. */
  time: (iso: string, locale: Locale = getLocale()) =>
    dateFormat(locale, {
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(new Date(iso)),

  /** 20 Nov, 14:30 */
  dateTime: (iso: string, locale: Locale = getLocale()) =>
    `${fmt.dayMonth(iso, locale)}, ${fmt.time(iso, locale)}`,

  number: (value: number, locale: Locale = getLocale()) =>
    numberFormat(locale, { maximumFractionDigits: 0 }).format(value),

  decimal: (value: number, digits = 1, locale: Locale = getLocale()) =>
    numberFormat(locale, {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }).format(value),

  percent: (value: number, digits = 0, locale: Locale = getLocale()) =>
    numberFormat(locale, {
      style: "percent",
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }).format(value / 100),

  /**
   * Grouping, decimals and digit direction stay locale-correct; the
   * currency itself comes from clinic settings.
   */
  money: (value: number, locale: Locale = getLocale()) =>
    asMoney(value, locale, { maximumFractionDigits: 0 }),

  moneyPrecise: (value: number, locale: Locale = getLocale()) =>
    asMoney(value, locale, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }),

  /** $31.2k — compact, for chart axes where space is tight. */
  compactMoney: (value: number, locale: Locale = getLocale()) =>
    asMoney(value, locale, {
      notation: "compact",
      maximumFractionDigits: 1,
    }),

  /**
   * "45 min", "1 hr 30 min" — chair time.
   *
   * The unit words come from `Intl`, not the dictionary, so a third locale
   * needs no new keys and the abbreviation matches what that language
   * actually uses rather than a translated "min".
   */
  duration: (min: number, locale: Locale = getLocale()) => {
    const unit = (value: number, u: "hour" | "minute") =>
      numberFormat(locale, {
        style: "unit",
        unit: u,
        unitDisplay: "short",
        maximumFractionDigits: 0,
      }).format(value);

    const hours = Math.floor(min / 60);
    const minutes = min % 60;
    if (hours && minutes) return `${unit(hours, "hour")} ${unit(minutes, "minute")}`;
    if (hours) return unit(hours, "hour");
    return unit(minutes, "minute");
  },
};
