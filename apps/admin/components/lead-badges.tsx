import type { ReactNode } from 'react';
import type { LeadStatus } from '@/lib/lead-status';
import type { LeadKind } from '@/lib/leads-query';
import { StatusPill, type StatusTone } from './status-pill';

// Small status/type pills shared by the leads table, the phone cards and the
// detail page. Only the existing brand/stone scales are used, so the pills
// stay consistent with the rest of the panel.

type Tone = 'brand' | 'brandSoft' | 'stone';

const TONE_MAP: Record<Tone, StatusTone> = {
  brand: 'brand',
  brandSoft: 'brandSoft',
  stone: 'neutral',
};

export function LeadBadge({
  children,
  tone = 'stone',
}: {
  children: ReactNode;
  tone?: Tone;
}) {
  return <StatusPill tone={TONE_MAP[tone]}>{children}</StatusPill>;
}

export function leadKindTone(kind: LeadKind): Tone {
  if (kind === 'quote') return 'brand';
  if (kind === 'maintenance') return 'brandSoft';
  return 'stone';
}

export function leadStatusTone(status: LeadStatus): Tone {
  if (status === 'NEW') return 'brand';
  if (status === 'IN_PROGRESS') return 'brandSoft';
  return 'stone';
}
