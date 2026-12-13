import type { ReactNode } from 'react';
import { StatusPill } from './status-pill';

// Small status pill for the agents list: whether an agent is on the public
// site. Only the existing brand/stone scales are used, mirroring the lead
// badges.
export function AgentStatusBadge({
  published,
  children,
}: {
  published: boolean;
  children: ReactNode;
}) {
  return (
    <StatusPill tone={published ? 'brand' : 'neutral'}>{children}</StatusPill>
  );
}
