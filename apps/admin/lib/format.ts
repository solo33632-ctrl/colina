import type { routing } from '@/i18n/routing';

type AdminLocale = (typeof routing.locales)[number];

// BCP-47 tags for the admin's `toLocaleDateString` / `toLocaleString` calls.
// Published dates, lead timestamps and audit-log entries are numbers the
// staff read, so the tag follows the admin's language instead of being
// pinned to 'en-GB' the way it was when the panel was English-only.
//
// Stage 6c: both locales use Latin digits 0-9. `ar-EG-u-nu-latn` keeps the
// Arabic month and weekday names (and the RTL bidi marks around a percent
// sign) while using ASCII digits, so a zero never looks like a bullet and
// the German-style 'en-GB' dates stay distinct from the Arabic ones.
const INTL_LOCALES: Record<AdminLocale, string> = {
  ar: 'ar-EG-u-nu-latn',
  en: 'en-GB',
};

export function intlLocale(locale: AdminLocale): string {
  return INTL_LOCALES[locale];
}

/** Localized integer/decimal string with the admin's Latin-digit rule. */
export function formatNumber(
  value: number,
  locale: AdminLocale,
  options?: Intl.NumberFormatOptions
): string {
  return new Intl.NumberFormat(intlLocale(locale), options).format(value);
}

/** A 0-100 percentage, one decimal by default, e.g. `33.3%`. */
export function formatPercent(
  value: number,
  locale: AdminLocale,
  maximumFractionDigits = 1
): string {
  return new Intl.NumberFormat(intlLocale(locale), {
    style: 'percent',
    maximumFractionDigits,
  }).format(value / 100);
}

/** An axis/KPI date such as `3 Dec`, with Arabic month names in Arabic. */
export function formatShortDate(date: Date, locale: AdminLocale): string {
  return new Intl.DateTimeFormat(intlLocale(locale), {
    day: 'numeric',
    month: 'short',
  }).format(date);
}

/** A chart point date with the weekday, such as `Thu, 3 Dec`. */
export function formatFullDate(date: Date, locale: AdminLocale): string {
  return new Intl.DateTimeFormat(intlLocale(locale), {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(date);
}

/** A full date with weekday and year, e.g. `Thursday, 3 December 2026`. */
export function formatLongDate(date: Date, locale: AdminLocale): string {
  return new Intl.DateTimeFormat(intlLocale(locale), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

/** Full date + time for tables and detail cards. */
export function formatDateTime(date: Date, locale: AdminLocale): string {
  return new Intl.DateTimeFormat(intlLocale(locale), {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

/** Clock-only value for the "last updated" line. */
export function formatTime(date: Date, locale: AdminLocale): string {
  return new Intl.DateTimeFormat(intlLocale(locale), {
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/** Start of the trailing window, e.g. `hoursAgo(24)` for "the last day". */
export function hoursAgo(hours: number): Date {
  return new Date(Date.now() - hours * HOUR_MS);
}

// Ordered largest first, so the first unit the difference fills is the one an
// operator would say out loud ("2 hours ago", not "120 minutes ago").
const RELATIVE_UNITS = [
  { unit: 'year', ms: 365 * DAY_MS },
  { unit: 'month', ms: 30 * DAY_MS },
  { unit: 'week', ms: 7 * DAY_MS },
  { unit: 'day', ms: DAY_MS },
  { unit: 'hour', ms: HOUR_MS },
  { unit: 'minute', ms: MINUTE_MS },
] as const;

/**
 * Localized relative date, e.g. "2 days ago" / "قبل يومين".
 *
 * Returns `null` under a minute old: the platform's own wording for a
 * zero-minute difference is "this minute" / "هذه الدقيقة", which reads like a
 * timestamp rather than a relative date, so the caller supplies its own
 * "just now" copy instead.
 */
export function relativeTime(
  date: Date,
  locale: AdminLocale,
  now: Date = new Date()
): string | null {
  const elapsed = date.getTime() - now.getTime();
  const absolute = Math.abs(elapsed);
  const unit = RELATIVE_UNITS.find(({ ms }) => absolute >= ms);
  if (!unit) {
    return null;
  }
  // `numeric: 'auto'` gives the natural wording ("yesterday" / "أمس") for the
  // ±1 case; the arithmetic is signed, so past dates read as "… ago".
  return new Intl.RelativeTimeFormat(intlLocale(locale), {
    numeric: 'auto',
  }).format(Math.round(elapsed / unit.ms), unit.unit);
}
