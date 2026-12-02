import type { Metadata } from 'next';
import { prisma } from '@colina/db';
import { getLocale, getTranslations } from 'next-intl/server';
import { Button, Container } from '@colina/ui';
import { ClearResolvedButton } from '@/components/clear-resolved-button';
import { ErrorRowActions } from '@/components/error-row-actions';
import { inputClasses } from '@/components/form-fields';
import { ListEmptyState } from '@/components/list-empty-state';
import { ListPagination } from '@/components/list-pagination';
import { Link } from '@/i18n/navigation';
import { intlLocale, relativeTime } from '@/lib/format';
import { sectionMetadata } from '@/lib/metadata';
import { guardPage } from '@/lib/page-guard';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return sectionMetadata(locale, 'Errors', 'heading');
}

const PAGE_SIZE = 25;

type Props = {
  searchParams: Promise<{
    status?: string;
    source?: string;
    page?: string;
  }>;
};

export default async function ErrorsPage({ searchParams }: Props) {
  // SUPER_ADMIN only. An editor is redirected to the machines list before any
  // error row is read; every action re-checks the same capability.
  await guardPage('errors:manage');

  const locale = await getLocale();
  const t = await getTranslations('Errors');
  const params = await searchParams;

  const showAll = params.status === 'all';
  const source =
    params.source === 'web' || params.source === 'admin' ? params.source : '';
  const parsedPage = Number.parseInt(params.page ?? '', 10);
  const page = Number.isInteger(parsedPage) && parsedPage > 0 ? parsedPage : 1;
  const isFiltered = showAll || source !== '';

  const where = {
    ...(showAll ? {} : { resolved: false }),
    ...(source ? { source } : {}),
  };

  const [total, resolvedCount] = await Promise.all([
    prisma.errorLog.count({ where }),
    prisma.errorLog.count({ where: { resolved: true } }),
  ]);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);

  const rows = await prisma.errorLog.findMany({
    where,
    orderBy: { lastSeenAt: 'desc' },
    skip: (safePage - 1) * PAGE_SIZE,
    take: PAGE_SIZE,
  });

  const buildHref = (targetPage: number) => {
    const next = new URLSearchParams();
    if (showAll) next.set('status', 'all');
    if (source) next.set('source', source);
    if (targetPage > 1) next.set('page', String(targetPage));
    const search = next.toString();
    return search ? `/errors?${search}` : '/errors';
  };

  const sourceLabel = (value: string) =>
    value === 'web'
      ? t('sources.web')
      : value === 'admin'
        ? t('sources.admin')
        : value;

  return (
    <main id="main-content" tabIndex={-1} className="outline-none">
      <Container className="py-10">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-stone-900">
              {t('heading')}
            </h1>
            <p className="mt-2 text-sm text-stone-600">{t('intro')}</p>
          </div>
          {resolvedCount > 0 ? (
            <ClearResolvedButton count={resolvedCount} />
          ) : null}
        </div>

        <form method="get" className="mt-6 flex flex-wrap items-end gap-3">
          <div className="min-w-[11rem] flex-1 sm:max-w-[14rem]">
            <label
              htmlFor="error-status-filter"
              className="mb-1 block text-sm font-medium text-stone-700"
            >
              {t('filters.status')}
            </label>
            <select
              id="error-status-filter"
              name="status"
              defaultValue={showAll ? 'all' : 'unresolved'}
              className={inputClasses}
            >
              <option value="unresolved">{t('filters.unresolved')}</option>
              <option value="all">{t('filters.all')}</option>
            </select>
          </div>

          <div className="min-w-[11rem] flex-1 sm:max-w-[14rem]">
            <label
              htmlFor="error-source-filter"
              className="mb-1 block text-sm font-medium text-stone-700"
            >
              {t('filters.source')}
            </label>
            <select
              id="error-source-filter"
              name="source"
              defaultValue={source}
              className={inputClasses}
            >
              <option value="">{t('filters.allSources')}</option>
              <option value="web">{t('sources.web')}</option>
              <option value="admin">{t('sources.admin')}</option>
            </select>
          </div>

          <Button type="submit" variant="secondary" size="sm">
            {t('filters.apply')}
          </Button>
          {isFiltered ? (
            <Link
              href="/errors"
              className="rounded pb-2 text-sm font-medium text-brand-700 hover:text-brand-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
            >
              {t('filters.clear')}
            </Link>
          ) : null}
        </form>

        {rows.length === 0 ? (
          <ListEmptyState
            message={isFiltered ? t('noResults') : t('empty')}
            clearHref={isFiltered ? '/errors' : undefined}
            clearLabel={isFiltered ? t('filters.clear') : undefined}
          />
        ) : (
          <>
            <div className="mt-6 overflow-x-auto rounded-xl border border-stone-200 bg-white shadow-sm">
              <table
                aria-label={t('table.label')}
                className="w-full min-w-[56rem] text-start text-sm"
              >
                <thead className="border-b border-stone-200 bg-stone-50 text-xs uppercase tracking-wide text-stone-500">
                  <tr>
                    {(
                      [
                        'source',
                        'route',
                        'message',
                        'count',
                        'lastSeen',
                        'status',
                        'actions',
                      ] as const
                    ).map((column) => (
                      <th
                        key={column}
                        scope="col"
                        className="px-4 py-3 text-start font-semibold"
                      >
                        {t(`table.${column}`)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => {
                    const relative = relativeTime(row.lastSeenAt, locale);
                    const fullTime = row.lastSeenAt.toLocaleString(
                      intlLocale(locale)
                    );

                    return (
                      <tr
                        key={row.id}
                        data-testid="error-row"
                        className="border-b border-stone-100 align-top last:border-0"
                      >
                        <td className="px-4 py-3">
                          <span className="inline-flex whitespace-nowrap rounded-full border border-stone-200 bg-stone-100 px-2 py-0.5 text-xs font-medium text-stone-700">
                            {sourceLabel(row.source)}
                          </span>
                        </td>
                        <td className="max-w-[16rem] px-4 py-3">
                          <code className="break-all font-mono text-xs text-stone-600">
                            {row.route}
                          </code>
                        </td>
                        <td className="max-w-[24rem] px-4 py-3">
                          <p className="break-words text-stone-700">
                            {row.message}
                          </p>
                        </td>
                        <td className="px-4 py-3 tabular-nums text-stone-700">
                          {row.count}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-stone-600">
                          <time
                            dateTime={row.lastSeenAt.toISOString()}
                            title={fullTime}
                          >
                            {relative ?? t('justNow')}
                          </time>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={[
                              'inline-flex whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium',
                              row.resolved
                                ? 'border-amber-300 bg-amber-50 text-amber-900'
                                : 'border-red-300 bg-red-50 text-red-700',
                            ].join(' ')}
                          >
                            {row.resolved
                              ? t('status.resolved')
                              : t('status.unresolved')}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <ErrorRowActions
                            id={row.id}
                            route={row.route}
                            resolved={row.resolved}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <ListPagination
              page={safePage}
              totalPages={totalPages}
              buildHref={buildHref}
            />
          </>
        )}
      </Container>
    </main>
  );
}
