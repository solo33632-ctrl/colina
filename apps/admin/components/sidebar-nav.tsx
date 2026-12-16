'use client';

import { useEffect, useRef } from 'react';
import { useTranslations } from 'next-intl';
import { Icon } from './icons';
import { Link, usePathname } from '@/i18n/navigation';
import type { SidebarGroup, SidebarItem } from '@/lib/sidebar';

export type { SidebarGroup, SidebarItem };

// The sidebar list. `usePathname` comes from @/i18n/navigation, so it returns
// the path without the locale prefix and matches the locale-less `href` in
// lib/sidebar.ts in both `/ar` and `/en`.
export function SidebarNav({
  groups,
  onNavigate,
}: {
  groups: SidebarGroup[];
  onNavigate?: () => void;
}) {
  const t = useTranslations('Nav');
  const pathname = usePathname();
  const navRef = useRef<HTMLElement | null>(null);
  const lastPathname = useRef(pathname);

  // A long nav can open with the active section below the fold. Bring it into
  // view inside the nav only — never scrolling the page — both on first paint
  // and after a client-side navigation.
  useEffect(() => {
    const nav = navRef.current;
    const active = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !active) {
      return;
    }
    // A navigation should reveal the new section. On the initial effect run,
    // by contrast, hydration can finish after the reader has already scrolled
    // the nav; leave a nav that is no longer at its top position alone. (React's
    // development double-effect hits this same guard on its second run.)
    const navigated = lastPathname.current !== pathname;
    lastPathname.current = pathname;
    if (!navigated && nav.scrollTop > 0) {
      return;
    }
    const navRect = nav.getBoundingClientRect();
    const activeRect = active.getBoundingClientRect();
    if (activeRect.top < navRect.top || activeRect.bottom > navRect.bottom) {
      nav.scrollTop += activeRect.top - navRect.top - 8;
    }
  }, [pathname]);

  return (
    <nav
      ref={navRef}
      aria-label={t('sectionsLabel')}
      data-testid="admin-sidebar-nav"
      className="sidebar-scroll flex-1 overflow-y-auto px-3 py-4"
    >
      {groups.map((group) => (
        <div key={group.id} className="mb-5 last:mb-0">
          <p className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-stone-500 rtl:tracking-normal">
            {group.label}
          </p>
          <ul className="space-y-1">
            {group.items.map((item) => {
              const active = isActive(pathname, item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active ? 'page' : undefined}
                    className={[
                      'group flex min-h-11 items-center gap-3 rounded-xl px-2 py-1.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600',
                      active
                        ? 'bg-gradient-to-r from-brand-600 to-brand-700 text-white shadow-sm shadow-brand-900/20 rtl:bg-gradient-to-l'
                        : 'text-stone-600 hover:bg-brand-50/80 hover:text-stone-900',
                    ].join(' ')}
                  >
                    <span
                      data-nav-icon-tile=""
                      className={[
                        'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition-colors',
                        active
                          ? 'border-white/20 bg-white/15 text-white'
                          : 'border-stone-200 bg-stone-50 text-stone-500 group-hover:border-brand-200 group-hover:bg-white group-hover:text-brand-700',
                      ].join(' ')}
                    >
                      <Icon name={item.icon} className="h-4 w-4" />
                    </span>
                    <span className="truncate">{item.label}</span>
                    {item.badge ? (
                      <span
                        title={t(item.badgeTitleKey ?? 'newLeads', {
                          count: item.badge,
                        })}
                        className={[
                          'ms-auto rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums',
                          active
                            ? 'bg-white text-brand-800 shadow-sm'
                            : 'border border-brand-200/70 bg-brand-50 text-brand-800',
                        ].join(' ')}
                      >
                        {item.badge}
                      </span>
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

// A section stays highlighted on its detail pages (`/machines/new`,
// `/leads/contact/<id>`) so the current area is never ambiguous. The dashboard
// sits at the root, so it only matches exactly.
function isActive(pathname: string, href: string): boolean {
  if (href === '/') {
    return pathname === '/';
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}
