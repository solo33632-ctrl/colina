import type { ReactNode } from 'react';
import { prisma } from '@colina/db';
import { getTranslations } from 'next-intl/server';
import { getVerifiedAdminSession } from '@/lib/admin-action';
import { countAwaitingReview } from '@/lib/awaiting-review';
import { sidebarGroups } from '@/lib/sidebar';
import { AdminFooter } from './footer';
import { AdminSidebar } from './sidebar';
import { AdminTopBar } from './top-bar';

// The admin app shell: a docked sidebar on large screens (the drawer takes
// over below `lg`) plus a page column holding the top bar, the page and the
// footer.
export async function AdminAppShell({ children }: { children: ReactNode }) {
  const session = await getVerifiedAdminSession();

  // No session means login / forgot-password / reset-password: proxy.ts
  // redirects every other route to the login page, and those three redirect
  // an existing session back to the dashboard. Those screens render their own
  // full-page AuthShell, so no admin header or footer sits around the card.
  if (!session?.user) {
    return children;
  }

  const t = await getTranslations('Nav');

  // Both lead tables land in the same inbox, so the badge is the total of the
  // untouched ones. Only a super admin can open that inbox (Stage 4a), so an
  // editor's shell does not query it at all. A plain count: no rows are read,
  // and the shell is dynamic (the session is read from a cookie) so it
  // refreshes per request.
  //
  // Stage 5c: the Review badge is the same idea over the pending-review
  // predicate (editor-created drafts of machines and categories).
  const [newLeadCount, pendingReviewCount] = await Promise.all([
    session.user.role === 'SUPER_ADMIN'
      ? Promise.all([
          prisma.contactMessage.count({ where: { status: 'NEW' } }),
          prisma.maintenanceRequest.count({ where: { status: 'NEW' } }),
        ]).then((counts) => counts.reduce((total, count) => total + count, 0))
      : Promise.resolve(0),
    session.user.role === 'SUPER_ADMIN'
      ? countAwaitingReview().then((counts) => counts.total)
      : Promise.resolve(0),
  ]);

  const groups = sidebarGroups({
    role: session.user.role,
    newLeadCount,
    pendingReviewCount,
    t,
  });

  return (
    <div className="flex min-h-screen">
      <aside className="hidden lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-72 lg:shrink-0 lg:self-start lg:flex-col lg:overflow-hidden lg:border-e lg:border-stone-200/80 lg:bg-white">
        <AdminSidebar
          groups={groups}
          name={session.user.name}
          email={session.user.email ?? ''}
          roleLabel={
            session.user.role === 'SUPER_ADMIN'
              ? t('roleSuperAdmin')
              : t('roleEditor')
          }
        />
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <AdminTopBar
          groups={groups}
          name={session.user.name}
          email={session.user.email ?? ''}
          roleLabel={
            session.user.role === 'SUPER_ADMIN'
              ? t('roleSuperAdmin')
              : t('roleEditor')
          }
        />
        <div className="flex-1">{children}</div>
        <AdminFooter />
      </div>
    </div>
  );
}
