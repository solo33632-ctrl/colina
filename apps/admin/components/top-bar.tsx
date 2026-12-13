'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { AdminLanguageSwitcher } from './language-switcher';
import { Icon } from './icons';
import { SidebarDrawer, SIDEBAR_DRAWER_ID } from './sidebar-drawer';
import type { SidebarGroup } from '@/lib/sidebar';

// Top bar of the page column. It owns the drawer state because the hamburger
// that opens the drawer lives here, and the drawer is rendered as a sibling of
// the bar so the navigation panel is not nested inside a <header>. The
// signed-in identity and logout live in the sidebar user card; the bar keeps
// the language switcher.
export function AdminTopBar({
  groups,
  name,
  email,
  roleLabel,
}: {
  groups: SidebarGroup[];
  name: string | null;
  email: string;
  roleLabel: string;
}) {
  const t = useTranslations('Nav');
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);

  // Focus goes to the drawer's close button on open (handled there) and back
  // to the hamburger on close. The previous state is tracked so a plain
  // re-render never steals focus away from the page.
  useEffect(() => {
    if (wasOpen.current && !open) {
      triggerRef.current?.focus();
    }
    wasOpen.current = open;
  }, [open]);

  return (
    <>
      <header className="sticky top-0 z-20 border-b border-stone-200/60 bg-stone-50/80 backdrop-blur-md">
        <div className="flex h-14 items-center gap-3 px-4 sm:px-6 lg:px-8">
          <button
            ref={triggerRef}
            type="button"
            onClick={() => setOpen(true)}
            aria-expanded={open}
            aria-controls={SIDEBAR_DRAWER_ID}
            aria-label={t('openMenu')}
            className="-ms-2 rounded-xl p-2 text-stone-600 hover:bg-brand-50 hover:text-stone-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 lg:hidden"
          >
            <Icon name="menu" className="h-6 w-6" />
          </button>
          <div className="ms-auto flex items-center gap-2 sm:gap-3">
            <AdminLanguageSwitcher />
          </div>
        </div>
      </header>
      <SidebarDrawer
        groups={groups}
        name={name}
        email={email}
        roleLabel={roleLabel}
        open={open}
        onClose={() => setOpen(false)}
      />
    </>
  );
}
