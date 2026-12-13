import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Stage 6a2: packages/ui is shared with the public website. The softer admin
// shell (larger radii, gradient primary button, 44px form controls, the Card
// header action slot) belongs in apps/admin/components/ui instead. This small
// source guard catches an accidental copy of that styling back into the shared
// components without pinning their full implementation.
const SHARED_UI = new URL('../../../packages/ui/src/', import.meta.url);

function readShared(name: string) {
  return readFileSync(new URL(name, SHARED_UI), 'utf8');
}

const FORBIDDEN = {
  'button.tsx': [
    'rounded-xl', // admin-only 12px button radius
    'min-h-11', // admin-only 44px control height
    'from-brand-600 to-brand-700', // admin-only primary gradient
    'shadow-brand-900/20', // admin-only button shadow
  ],
  'card.tsx': [
    'rounded-3xl', // admin-only 24px card radius
    'action?: ReactNode', // admin-only Card header API
    'p-6 shadow-[0_1px_2px_0', // admin-only layered card shadow
  ],
} as const;

describe('shared @colina/ui components stay free of admin-only styling', () => {
  for (const [file, markers] of Object.entries(FORBIDDEN)) {
    it(`${file} has no Stage 6a admin shell markers`, () => {
      const source = readShared(file);
      for (const marker of markers) {
        expect(source, `${file} must not contain ${marker}`).not.toContain(
          marker
        );
      }
    });
  }
});
