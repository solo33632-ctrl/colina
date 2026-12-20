/**
 * The per-field language fallback shared by every public renderer.
 *
 * Admin content is bilingual but not always complete: optional long-form
 * fields can be stored as empty strings, and a required field can still be
 * blank in one language. A published item must never lose its title, card
 * copy, description or specs section because the requested language is blank;
 * each field falls back to the other language independently.
 */
export function localizedValue(
  locale: string,
  ar: string | null | undefined,
  en: string | null | undefined
): string {
  const primary = locale === 'ar' ? ar : en;
  const fallback = locale === 'ar' ? en : ar;
  return primary?.trim() || fallback?.trim() || '';
}
