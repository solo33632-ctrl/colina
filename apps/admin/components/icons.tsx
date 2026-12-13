import type { ReactNode } from 'react';

// Local icon set for the admin shell.
//
// Inline SVG instead of an icon package: the admin needs a couple of dozen
// glyphs, and a dependency for that would be dead weight. Every glyph is drawn on the same
// 24×24 grid with `currentColor` strokes so it inherits the text colour of
// whatever it sits in (inactive item, active item, button). They are all
// decorative — the surrounding link or button always carries a translated
// label — so the SVG itself is hidden from assistive technology.
export type IconName =
  | 'dashboard'
  | 'categories'
  | 'machines'
  | 'compare'
  | 'partners'
  | 'services'
  | 'news'
  | 'agents'
  | 'leads'
  | 'auditLog'
  | 'insights'
  | 'errors'
  | 'users'
  | 'menu'
  | 'close'
  | 'trash'
  | 'spinner'
  | 'check'
  | 'chevron'
  | 'moveUp'
  | 'moveDown'
  | 'plus'
  | 'eye'
  | 'eyeOff'
  | 'clock'
  | 'chart';

const GLYPHS: Record<IconName, ReactNode> = {
  // Four tiles.
  dashboard: (
    <>
      <rect x="3" y="3" width="7.5" height="7.5" rx="1.5" />
      <rect x="13.5" y="3" width="7.5" height="7.5" rx="1.5" />
      <rect x="3" y="13.5" width="7.5" height="7.5" rx="1.5" />
      <rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.5" />
    </>
  ),
  // Folder with a tab.
  categories: (
    <>
      <path d="M3 7a2 2 0 0 1 2-2h3.6a2 2 0 0 1 1.5.7l1 1.3H19a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z" />
      <path d="M3 11h18" />
    </>
  ),
  // Factory: a sawtooth roofline, a taller block and a few windows. The
  // previous gear-with-spokes glyph read as a sun at the sizes this is used.
  machines: (
    <>
      <path d="M3 20.5h18" />
      <path d="M4.5 20.5V10l5 2.8V10l5 2.8V5.5h5v15" />
      <path d="M7 16.5h2M12 16.5h2M16.5 9.5h2M16.5 13h2" />
    </>
  ),
  // A frame split down the middle with a handle on the divider: the
  // before/after slider these entries manage. Reads as two halves without
  // repeating the folder or the wrench used by its neighbours.
  compare: (
    <>
      <rect x="3" y="4.5" width="18" height="15" rx="2" />
      <path d="M12 4.5v15" />
      <circle cx="12" cy="12" r="2.5" fill="currentColor" stroke="none" />
    </>
  ),
  // Two people.
  partners: (
    <>
      <circle cx="9" cy="8" r="3.25" />
      <path d="M3 20a6 6 0 0 1 12 0" />
      <path d="M16 5.2a3.25 3.25 0 0 1 0 5.6" />
      <path d="M17.6 14.4A6 6 0 0 1 21 20" />
    </>
  ),
  // Wrench and hammer (Feather's "tool" outline).
  services: (
    <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76Z" />
  ),
  // Newspaper.
  news: (
    <>
      <path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h10A1.5 1.5 0 0 1 17 5.5V18a2 2 0 0 0 2 2H5.5A1.5 1.5 0 0 1 4 18.5v-13Z" />
      <path d="M17 8.5h1.5A1.5 1.5 0 0 1 20 10v8a2 2 0 0 1-2 2" />
      <path d="M7 8h7M7 11.5h7M7 15h4.5" />
    </>
  ),
  // Globe.
  agents: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12h17" />
      <path d="M12 3.5c2.2 2.4 3.4 5.4 3.4 8.5S14.2 18.1 12 20.5c-2.2-2.4-3.4-5.4-3.4-8.5S9.8 5.9 12 3.5Z" />
    </>
  ),
  // Inbox tray.
  leads: (
    <>
      <path d="M3 12.5h4.5l1.4 2.6h6.2l1.4-2.6H21" />
      <path d="M4.9 5.9 3 12.5V18a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5.5l-1.9-6.6A2 2 0 0 0 17.2 4.5H6.8a2 2 0 0 0-1.9 1.4Z" />
    </>
  ),
  // ID card: a person plus the account rows this section manages.
  users: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <circle cx="9" cy="10.5" r="2" />
      <path d="M6 16a3.5 3.5 0 0 1 6 0" />
      <path d="M14 9.5h4M14 13h4" />
    </>
  ),
  // Clipboard with lines.
  auditLog: (
    <>
      <rect x="8.5" y="2.75" width="7" height="3.5" rx="1" />
      <path d="M9 4.5H7a2 2 0 0 0-2 2V19a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V6.5a2 2 0 0 0-2-2h-2" />
      <path d="M8.75 11h6.5M8.75 14.5h4" />
    </>
  ),
  // Three bars of differing height: a traffic trend, which is what this entry
  // opens. Bars grow left to right rather than mirroring, for the same reason
  // the chart's axis does not (see components/insights-trend-chart.tsx).
  insights: (
    <>
      <path d="M4 20.5h16" />
      <path d="M6.5 20.5v-5M11 20.5v-9M15.5 20.5v-13" />
    </>
  ),
  // Warning triangle: the server-error log.
  errors: (
    <>
      <path d="M12 3.5 21 20H3L12 3.5Z" />
      <path d="M12 9v5M12 17.2v.1" />
    </>
  ),
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  trash: (
    <>
      <path d="M4 7h16" />
      <path d="M9.5 7V5.5A1.5 1.5 0 0 1 11 4h2a1.5 1.5 0 0 1 1.5 1.5V7" />
      <path d="M6.5 7l.9 12.1A1.5 1.5 0 0 0 8.9 20.5h6.2a1.5 1.5 0 0 0 1.5-1.4L17.5 7" />
      <path d="M10.5 11v5.5M13.5 11v5.5" />
    </>
  ),
  spinner: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M20.5 12a8.5 8.5 0 0 0-8.5-8.5" />
    </>
  ),
  check: <path d="m5 12.5 4.5 4.5L19 7" />,
  chevron: <path d="m9.5 5.5 6.5 6.5-6.5 6.5" />,
  // Vertical arrows for the gallery's reorder buttons. Deliberately not
  // mirrored in RTL: "earlier" in a vertical list is up in both directions.
  moveUp: (
    <>
      <path d="M12 19.5v-15" />
      <path d="m6 10.5 6-6 6 6" />
    </>
  ),
  moveDown: (
    <>
      <path d="M12 4.5v15" />
      <path d="m6 13.5 6 6 6-6" />
    </>
  ),
  plus: (
    <>
      <path d="M12 5v14" />
      <path d="M5 12h14" />
    </>
  ),
  eye: (
    <>
      <path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6S2.5 12 2.5 12Z" />
      <circle cx="12" cy="12" r="2.75" />
    </>
  ),
  eyeOff: (
    <>
      <path d="m3 3 18 18" />
      <path d="M10.6 6.2A9.9 9.9 0 0 1 12 6c6 0 9.5 6 9.5 6a17 17 0 0 1-3.1 3.8" />
      <path d="M6.2 6.9A17.5 17.5 0 0 0 2.5 12s3.5 6 9.5 6c1.2 0 2.3-.2 3.3-.7" />
      <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
    </>
  ),
  // Clock face, used beside the "last updated" time.
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7v5.2l3.2 1.8" />
    </>
  ),
  // Axis with a rising line for chart empty states.
  chart: (
    <>
      <path d="M4 4v15.5h16" />
      <path d="m7 15 3.5-4 3 2.5L19 7.5" />
    </>
  ),
};

export function Icon({
  name,
  className,
}: {
  name: IconName;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      {GLYPHS[name]}
    </svg>
  );
}
