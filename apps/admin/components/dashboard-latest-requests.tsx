import { getLocale, getTranslations } from 'next-intl/server';
import type { DashboardLeadRow } from '@/lib/dashboard-stats';
import { formatDateTime, formatShortDate } from '@/lib/format';
import { isLeadStatus } from '@/lib/lead-status';
import { Link } from '@/i18n/navigation';
import { Icon } from './icons';
import { LeadBadge, leadStatusTone } from './lead-badges';
import { StatusPill } from './status-pill';
import { Card } from './ui/card';

// Newest requests from both inboxes in one compact table. The name is the
// detail link, like the leads inbox; on a phone the subject and date move
// under the name so the table never needs a horizontal scroll.
export async function DashboardLatestRequests({
  requests,
}: {
  requests: DashboardLeadRow[];
}) {
  const t = await getTranslations('Dashboard');
  const leads = await getTranslations('Leads');
  const locale = (await getLocale()) as 'ar' | 'en';

  return (
    <Card
      className="h-full min-w-0"
      title={t('latestRequestsHeading')}
      action={
        <Link
          href="/leads"
          className="rounded text-sm font-medium text-brand-700 hover:text-brand-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
        >
          {t('viewAll')}
        </Link>
      }
    >
      {requests.length === 0 ? (
        <div
          data-testid="dashboard-latest-requests-empty"
          className="mt-6 flex flex-col items-center justify-center gap-3 rounded-2xl bg-stone-50 px-6 py-12 text-center"
        >
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-stone-400 shadow-sm">
            <Icon name="leads" className="h-5 w-5" />
          </span>
          <p className="max-w-xs text-sm text-stone-500">
            {t('latestRequestsEmpty')}
          </p>
        </div>
      ) : (
        <div className="mt-4 overflow-hidden">
          <table
            data-testid="dashboard-latest-requests"
            className="w-full table-fixed text-sm"
          >
            <thead>
              <tr className="border-b border-stone-100 text-[11px] uppercase tracking-[0.12em] text-stone-500 rtl:tracking-normal">
                <th scope="col" className="pb-2 pe-3 text-start font-semibold">
                  {t('tableCustomer')}
                </th>
                <th
                  scope="col"
                  className="hidden pb-2 pe-3 text-start font-semibold md:table-cell"
                >
                  {t('tableSubject')}
                </th>
                <th
                  scope="col"
                  className="w-24 pb-2 pe-3 text-start font-semibold"
                >
                  {t('tableStatus')}
                </th>
                <th
                  scope="col"
                  className="hidden w-20 pb-2 text-end font-semibold sm:table-cell"
                >
                  {t('tableReceived')}
                </th>
              </tr>
            </thead>
            <tbody>
              {requests.map((request) => {
                const status = isLeadStatus(request.status)
                  ? request.status
                  : null;
                const subject =
                  request.machineModel ?? leads(`kinds.${request.kind}`);
                const received = formatShortDate(request.createdAt, locale);
                const fullDate = formatDateTime(request.createdAt, locale);

                return (
                  <tr
                    key={`${request.kind}-${request.id}`}
                    data-testid="dashboard-latest-request"
                    className="border-b border-stone-100 transition-colors last:border-0 hover:bg-stone-50/70"
                  >
                    <td className="min-w-0 py-3 pe-3">
                      <Link
                        href={`/leads/${request.kind}/${request.id}`}
                        className="block rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
                      >
                        <span className="block truncate font-medium text-stone-900 hover:text-brand-800">
                          {request.name}
                        </span>
                        <span className="mt-0.5 block truncate text-xs text-stone-500 sm:hidden">
                          {subject}
                          <span aria-hidden="true"> · </span>
                          <time dateTime={request.createdAt.toISOString()}>
                            {received}
                          </time>
                        </span>
                      </Link>
                    </td>
                    <td className="hidden min-w-0 py-3 pe-3 text-stone-600 md:table-cell">
                      <span className="block truncate" title={subject}>
                        {subject}
                      </span>
                    </td>
                    <td className="py-3 pe-3">
                      {status ? (
                        <LeadBadge tone={leadStatusTone(status)}>
                          {leads(`statuses.${status}`)}
                        </LeadBadge>
                      ) : (
                        <StatusPill>{request.status}</StatusPill>
                      )}
                    </td>
                    <td className="hidden py-3 text-end text-stone-500 sm:table-cell">
                      <time
                        dateTime={request.createdAt.toISOString()}
                        title={fullDate}
                        className="whitespace-nowrap"
                      >
                        {received}
                      </time>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
