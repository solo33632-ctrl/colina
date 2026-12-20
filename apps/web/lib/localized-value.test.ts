import { describe, expect, it } from 'vitest';
import { localizedValue } from './localized-value';

describe('localizedValue — shared per-field public fallback', () => {
  it('uses the requested language when it is non-blank', () => {
    expect(localizedValue('ar', 'عربي', 'English')).toBe('عربي');
    expect(localizedValue('en', 'عربي', 'English')).toBe('English');
  });

  it('falls back per field when the requested language is blank', () => {
    expect(localizedValue('ar', '', 'English')).toBe('English');
    expect(localizedValue('ar', '   ', 'English')).toBe('English');
    expect(localizedValue('en', 'عربي', '')).toBe('عربي');
    expect(localizedValue('en', null, 'Arabic fallback')).toBe(
      'Arabic fallback'
    );
    expect(localizedValue('ar', undefined, 'English fallback')).toBe(
      'English fallback'
    );
  });

  it('trims values and returns an empty string when both languages are blank', () => {
    expect(localizedValue('ar', '  عربي  ', 'English')).toBe('عربي');
    expect(localizedValue('en', '', '  English  ')).toBe('English');
    expect(localizedValue('ar', '', '   ')).toBe('');
    expect(localizedValue('en', null, undefined)).toBe('');
  });
});
