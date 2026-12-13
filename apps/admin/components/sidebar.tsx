'use client';

import Image from 'next/image';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { SidebarNav } from './sidebar-nav';
import { SidebarUserCard } from './sidebar-user-card';
import type { SidebarGroup } from '@/lib/sidebar';

// The sidebar panel: brand bar, grouped nav and the signed-in user card.
// Rendered twice by the app shell — once docked on large screens, once inside
// the mobile drawer — so both stay in sync from the same data.
export function AdminSidebar({
  groups,
  name,
  email,
  roleLabel,
  onNavigate,
}: {
  groups: SidebarGroup[];
  name: string | null;
  email: string;
  roleLabel: string;
  onNavigate?: () => void;
}) {
  const t = useTranslations('Nav');

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center border-b border-stone-200/70 px-5 py-4">
        {/* The lockup carries the wordmark, so the alt text is the existing
            brand label — it also becomes the link's accessible name. */}
        <Link
          href="/"
          onClick={onNavigate}
          className="rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
        >
          <Image
            src="/logo.png"
            alt={t('brand')}
            width={773}
            height={534}
            priority
            className="h-10 w-auto"
          />
        </Link>
      </div>
      <SidebarNav groups={groups} onNavigate={onNavigate} />
      <SidebarUserCard name={name} email={email} roleLabel={roleLabel} />
    </div>
  );
}
