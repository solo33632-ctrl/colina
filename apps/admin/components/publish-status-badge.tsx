import type { ReactNode } from 'react';
import { StatusPill } from './status-pill';

// Stage 4e: the two small state pills the machines/categories lists share.
//
// Both use the semantic palette (brand/amber/stone) so they stay consistent
// with the rest of the panel. `PublishStatusBadge` is a warning colour for a
// draft and the brand tint for published; `EditorOriginBadge` is neutral so it
// does not compete with the status.
export function PublishStatusBadge({
  published,
  children,
}: {
  published: boolean;
  children: ReactNode;
}) {
  return (
    <StatusPill tone={published ? 'brand' : 'warning'}>{children}</StatusPill>
  );
}

export function EditorOriginBadge({ children }: { children: ReactNode }) {
  return <StatusPill tone="neutral">{children}</StatusPill>;
}
