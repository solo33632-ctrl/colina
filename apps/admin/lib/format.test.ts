import { describe, expect, it } from 'vitest';
import {
  formatLongDate,
  formatDateTime,
  formatFullDate,
  formatNumber,
  formatPercent,
  formatShortDate,
  formatTime,
  intlLocale,
  relativeTime,
} from './format';

// Intl inserts invisible bidi marks around a percent sign in Arabic. They are
// correct for rendering but make string equality tests surprising.
const visible = (value: string) =>
  value.replace(/[\u061c\u200e\u200f\u202a-\u202e]/g, '');
const ARABIC_INDIC = /[\u0660-\u0669]/;

const DATE = new Date('2026-12-03T12:34:00Z');

describe('admin formatters', () => {
  it('uses Latin digits in Arabic and English', () => {
    expect(intlLocale('ar')).toBe('ar-EG-u-nu-latn');
    expect(intlLocale('en')).toBe('en-GB');
    for (const locale of ['ar', 'en'] as const) {
      expect(formatNumber(1234.5, locale)).toBe('1,234.5');
      expect(formatNumber(0, locale)).toBe('0');
      expect(visible(formatPercent(33.3, locale))).toBe('33.3%');
    }
  });

  it('keeps Arabic month names while using Latin digits', () => {
    const short = formatShortDate(DATE, 'ar');
    const full = formatFullDate(DATE, 'ar');
    const dateTime = formatDateTime(DATE, 'ar');
    for (const value of [short, full, dateTime]) {
      expect(value).not.toMatch(ARABIC_INDIC);
    }
    expect(short).toContain('3');
    expect(short).toMatch(/[\u0600-\u06ff]/);
    expect(visible(dateTime)).toMatch(/3.*12.*2026/);
  });

  it('formats the dashboard date with the weekday and year', () => {
    expect(visible(formatLongDate(DATE, 'en'))).toContain('2026');
    expect(formatLongDate(DATE, 'en')).toContain('Thursday');
    const arabic = formatLongDate(DATE, 'ar');
    expect(arabic).not.toMatch(ARABIC_INDIC);
    expect(visible(arabic)).toContain('2026');
    expect(arabic).toMatch(/[\u0600-\u06ff]/);
  });

  it('formats a stable clock time', () => {
    for (const locale of ['ar', 'en'] as const) {
      expect(formatTime(DATE, locale)).toMatch(/^\d{2}:\d{2}/);
      expect(formatTime(DATE, locale)).not.toMatch(ARABIC_INDIC);
    }
  });

  it('formats relative times with Latin digits', () => {
    const now = new Date('2026-12-05T12:00:00Z');
    const twoDaysAgo = new Date('2026-12-03T12:00:00Z');
    const value = relativeTime(twoDaysAgo, 'ar', now);
    expect(value).not.toBeNull();
    expect(value).not.toMatch(ARABIC_INDIC);
    expect(value).toMatch(/[\u0600-\u06ff]/);
    expect(
      relativeTime(new Date(now.getTime() - 30_000), 'ar', now)
    ).toBeNull();
  });
});
