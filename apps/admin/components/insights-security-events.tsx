import { getLocale, getTranslations } from 'next-intl/server';
import type { SecurityEventType } from '@colina/db';
import type { SecurityEventRow } from '@/lib/insights-security';
import { isLocalMaskedSource } from '@/lib/insights-chart';
import { formatDateTime, relativeTime } from '@/lib/format';
import { StatusPill, type StatusTone } from './status-pill';

const TYPE_TONES: Record<SecurityEventType, StatusTone> = {
  RATE_LIMITED: 'warning',
  HONEYPOT_CAUGHT: 'brand',
  LOGIN_FAILED: 'neutral',
};

// Recent events, newest first. A real table from `md` up; below that the same
// rows become cards, so a narrow phone never needs a horizontal scrollbar. The
// masked IP is the only address that exists by the time this component runs —
// the data layer has already removed the last IPv4 octet / most of an IPv6.
//
// Loopback and unspecified addresses are labelled "Local" rather than shown as
// a mask that looks like a real remote source. Nothing more of any address is
// revealed than the data layer already masked.
export async function InsightsSecurityEvents({
  events,
  now,
}: {
  events: SecurityEventRow[];
  now: Date;
}) {
  const locale = (await getLocale()) as 'ar' | 'en';
  const t = await getTranslations('Insights');
  const common = await getTranslations('Common');

  const typeLabel = (type: SecurityEventType) => t(`eventTypes.${type}`);
  const typeBadge = (type: SecurityEventType) => (
    <StatusPill tone={TYPE_TONES[type]}>{typeLabel(type)}</StatusPill>
  );
  const relative = (date: Date) =>
    relativeTime(date, locale, now) ?? t('justNow');
  const full = (date: Date) => formatDateTime(date, locale);
  const sourceLabel = (event: SecurityEventRow) => {
    if (!event.maskedIp) {
      return common('none');
    }
    return isLocalMaskedSource(event.maskedIp)
      ? t('localSource')
      : event.maskedIp;
  };
  const isLocal = (event: SecurityEventRow) =>
    isLocalMaskedSource(event.maskedIp);

  return (
    <>
      <div className="mt-6 hidden overflow-x-auto rounded-card border border-stone-200/80 bg-white shadow-card md:block">
        <table
          aria-label={t('eventsHeading')}
          data-testid="insights-security-events-table"
          className="w-full table-fixed text-start text-sm"
        >
          <colgroup>
            <col className="w-44" />
            <col className="w-36" />
            <col />
            <col className="w-44" />
          </colgroup>
          <thead>
            <tr className="border-b border-stone-200/80 bg-stone-50/80 text-[11px] uppercase tracking-[0.12em] text-stone-500 rtl:tracking-normal">
              <th scope="col" className="px-4 py-3.5 text-start font-semibold">
                {t('timeColumn')}
              </th>
              <th scope="col" className="px-4 py-3.5 text-start font-semibold">
                {t('typeColumn')}
              </th>
              <th scope="col" className="px-4 py-3.5 text-start font-semibold">
                {t('targetColumn')}
              </th>
              <th scope="col" className="px-4 py-3.5 text-start font-semibold">
                {t('sourceColumn')}
              </th>
            </tr>
          </thead>
          <tbody>
            {events.map((event) => (
              <tr
                key={event.id}
                data-testid="insights-security-event"
                className="h-14 border-b border-stone-100 transition-colors last:border-b-0 hover:bg-stone-50/70"
              >
                <td className="whitespace-nowrap px-4 py-2 align-middle">
                  <time
                    dateTime={event.createdAt.toISOString()}
                    className="block text-stone-900"
                  >
                    {relative(event.createdAt)}
                  </time>
                  <time
                    dateTime={event.createdAt.toISOString()}
                    className="mt-0.5 block text-xs text-stone-500"
                  >
                    {full(event.createdAt)}
                  </time>
                </td>
                <td className="px-4 py-2 align-middle">
                  {typeBadge(event.type)}
                </td>
                <td className="px-4 py-2 align-middle">
                  <span
                    dir="ltr"
                    title={event.target}
                    className="block max-w-full truncate rounded-md bg-stone-100 px-1.5 py-0.5 font-mono text-xs text-stone-700"
                  >
                    {event.target}
                  </span>
                </td>
                <td className="px-4 py-2 align-middle">
                  <span
                    dir="ltr"
                    title={
                      event.maskedIp && !isLocal(event)
                        ? event.maskedIp
                        : undefined
                    }
                    className={[
                      'block max-w-full truncate text-xs',
                      isLocal(event)
                        ? 'font-medium text-stone-600'
                        : 'font-mono text-stone-700',
                    ].join(' ')}
                  >
                    {sourceLabel(event)}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul
        className="mt-6 grid gap-3 md:hidden"
        data-testid="insights-security-events-cards"
      >
        {events.map((event) => (
          <li
            key={event.id}
            data-testid="insights-security-event-card"
            className="rounded-card border border-stone-200/80 bg-white p-4 shadow-card"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              {typeBadge(event.type)}
              <time
                dateTime={event.createdAt.toISOString()}
                className="text-xs text-stone-500"
              >
                {relative(event.createdAt)}
              </time>
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
              <div className="min-w-0">
                <dt className="text-xs text-stone-500">{t('targetColumn')}</dt>
                <dd className="mt-1">
                  <span
                    dir="ltr"
                    title={event.target}
                    className="block max-w-full truncate rounded-md bg-stone-100 px-1.5 py-0.5 font-mono text-xs text-stone-700"
                  >
                    {event.target}
                  </span>
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-xs text-stone-500">{t('sourceColumn')}</dt>
                <dd
                  dir="ltr"
                  className={[
                    'mt-1 text-xs',
                    isLocal(event)
                      ? 'font-medium text-stone-600'
                      : 'font-mono text-stone-700',
                  ].join(' ')}
                >
                  {sourceLabel(event)}
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-xs text-stone-500">{t('recordedAt')}</dt>
                <dd>
                  <time
                    dateTime={event.createdAt.toISOString()}
                    className="text-xs text-stone-600"
                  >
                    {full(event.createdAt)}
                  </time>
                </dd>
              </div>
            </dl>
          </li>
        ))}
      </ul>
    </>
  );
}
