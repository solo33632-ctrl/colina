import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { prisma } from '@colina/db';
import { getLocale, getTranslations } from 'next-intl/server';
import { Container } from '@colina/ui';
import { AdminTable, type AdminTableColumn } from '@/components/admin-table';
import { AdminThumb } from '@/components/admin-thumb';
import { selectClasses } from '@/components/form-fields';
import { ListEmptyState } from '@/components/list-empty-state';
import { ListFilters } from '@/components/list-filters';
import { ListPagination } from '@/components/list-pagination';
import { SaveBanner } from '@/components/save-banner';
import { StatusPill } from '@/components/status-pill';
import { Link } from '@/i18n/navigation';
import {
  awaitingReviewWhere,
  countAwaitingReview,
} from '@/lib/awaiting-review';
import { formatDateTime, formatNumber } from '@/lib/format';
import { sectionMetadata } from '@/lib/metadata';
import { guardPage } from '@/lib/page-guard';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return sectionMetadata(locale, 'Review', 'heading');
}

const PAGE_SIZE = 20;

type Tab =
  | 'machines'
  | 'categories'
  | 'maintenance-categories'
  | 'maintenance-showcases';

const TABS: readonly Tab[] = [
  'machines',
  'categories',
  'maintenance-categories',
  'maintenance-showcases',
];

function parseTab(value: string | undefined): Tab {
  return TABS.includes(value as Tab) ? (value as Tab) : 'machines';
}

type Props = {
  searchParams: Promise<{
    tab?: string;
    editor?: string;
    q?: string;
    page?: string;
    approved?: string;
    rejected?: string;
  }>;
};

export default async function ReviewPage({ searchParams }: Props) {
  await guardPage('review:manage');
  const locale = (await getLocale()) as 'ar' | 'en';
  const t = await getTranslations('Review');
  const common = await getTranslations('Common');
  const params = await searchParams;

  const tab = parseTab(params.tab);
  const query = (params.q ?? '').trim();
  const editorId = (params.editor ?? '').trim();
  const isFiltered = query.length > 0 || editorId.length > 0;

  const [counts, editors] = await Promise.all([
    countAwaitingReview(),
    prisma.adminUser.findMany({
      where: { role: 'EDITOR' },
      select: { id: true, name: true, email: true },
      orderBy: [{ name: 'asc' }, { email: 'asc' }],
    }),
  ]);

  const where = {
    ...awaitingReviewWhere,
    ...(editorId ? { createdById: editorId } : {}),
    ...(query
      ? {
          OR: [
            { nameEn: { contains: query, mode: 'insensitive' as const } },
            { nameAr: { contains: query, mode: 'insensitive' as const } },
          ],
        }
      : {}),
  };

  const total = await (tab === 'machines'
    ? prisma.machine.count({ where })
    : tab === 'categories'
      ? prisma.machineCategory.count({ where })
      : tab === 'maintenance-categories'
        ? prisma.maintenanceCategory.count({ where })
        : prisma.maintenanceShowcase.count({ where }));

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const parsed = Number.parseInt(params.page ?? '', 10);
  const requested = Number.isInteger(parsed) && parsed > 0 ? parsed : 1;
  const page = Math.min(requested, totalPages);

  const pageHref = (target: number) => {
    const search = new URLSearchParams();
    if (tab !== 'machines') search.set('tab', tab);
    if (query) search.set('q', query);
    if (editorId) search.set('editor', editorId);
    search.set('page', String(target));
    return `/review?${search.toString()}`;
  };

  const tabHref = (target: Tab) => {
    const search = new URLSearchParams();
    if (target !== 'machines') search.set('tab', target);
    if (query) search.set('q', query);
    if (editorId) search.set('editor', editorId);
    const suffix = search.toString();
    return `/review${suffix ? `?${suffix}` : ''}`;
  };

  const clearHref = tabHref(tab);

  const primaryName = (row: { nameEn: string; nameAr: string }) =>
    locale === 'ar' ? row.nameAr || row.nameEn : row.nameEn || row.nameAr;
  const secondaryName = (row: { nameEn: string; nameAr: string }) =>
    locale === 'ar' ? row.nameEn : row.nameAr;

  const submitter = (row: {
    createdBy: { name: string | null; email: string } | null;
  }) => {
    const name = row.createdBy?.name?.trim() || row.createdBy?.email || '—';
    const email =
      row.createdBy?.email && row.createdBy.email !== name
        ? row.createdBy.email
        : null;
    return (
      <div className="min-w-0">
        <p className="truncate font-medium text-stone-800">{name}</p>
        {email ? (
          <p dir="ltr" className="truncate text-xs text-stone-500">
            {email}
          </p>
        ) : null}
      </div>
    );
  };

  const nameCell = (
    row: { id: string; nameEn: string; nameAr: string },
    href: string
  ) => {
    const secondary = secondaryName(row);
    return (
      <div className="min-w-0">
        <Link
          href={href}
          className="block max-w-[18rem] truncate font-medium text-brand-700 hover:text-brand-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
        >
          {primaryName(row)}
        </Link>
        {secondary && secondary !== primaryName(row) ? (
          <span
            dir={locale === 'ar' ? 'ltr' : 'rtl'}
            lang={locale === 'ar' ? 'en' : 'ar'}
            className="block max-w-[18rem] truncate text-xs text-stone-500"
          >
            {secondary}
          </span>
        ) : null}
      </div>
    );
  };

  const commonTailColumns = <
    Row extends {
      id: string;
      updatedAt: Date;
      createdBy: { name: string | null; email: string } | null;
    },
  >(
    detailHref: (row: Row) => string
  ): AdminTableColumn<Row>[] => [
    {
      key: 'submittedBy',
      header: t('columns.submittedBy'),
      className: 'hidden lg:table-cell',
      render: submitter,
    },
    {
      key: 'updated',
      header: t('columns.lastUpdated'),
      className: 'whitespace-nowrap text-stone-600',
      render: (row) => formatDateTime(row.updatedAt, locale),
    },
    {
      key: 'status',
      header: t('columns.status'),
      className: 'whitespace-nowrap',
      render: () => <StatusPill tone="warning">{t('status')}</StatusPill>,
    },
    {
      key: 'actions',
      header: common('actions'),
      className: 'text-end',
      render: (row) => (
        <Link
          href={detailHref(row)}
          className="rounded text-sm font-medium text-brand-700 hover:text-brand-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
        >
          {t('columns.review')}
        </Link>
      ),
    },
  ];

  const emptyMessages: Record<Tab, string> = {
    machines: t('empty.machines'),
    categories: t('empty.categories'),
    'maintenance-categories': t('empty.maintenanceCategories'),
    'maintenance-showcases': t('empty.maintenanceShowcases'),
  };

  const tabLabels: Record<Tab, string> = {
    machines: t('tabs.machines'),
    categories: t('tabs.categories'),
    'maintenance-categories': t('tabs.maintenanceCategories'),
    'maintenance-showcases': t('tabs.maintenanceShowcases'),
  };

  const tableLabel = tabLabels[tab];
  let table: ReactNode;

  if (tab === 'machines') {
    const machines = await prisma.machine.findMany({
      where,
      orderBy: { updatedAt: 'desc' },
      take: PAGE_SIZE,
      skip: (page - 1) * PAGE_SIZE,
      include: {
        category: { select: { nameEn: true, nameAr: true } },
        createdBy: { select: { name: true, email: true } },
        images: {
          select: { url: true },
          take: 1,
          orderBy: { position: 'asc' },
        },
      },
    });
    type MachineRow = (typeof machines)[number];

    const columns: AdminTableColumn<MachineRow>[] = [
      {
        key: 'thumbnail',
        header: common('thumbnail'),
        className: 'w-14',
        render: (row) => (
          <AdminThumb
            src={row.images[0]?.url ?? null}
            name={primaryName(row)}
          />
        ),
      },
      {
        key: 'name',
        header: common('name'),
        render: (row) => nameCell(row, `/review/machines/${row.id}`),
      },
      {
        key: 'category',
        header: t('detail.category'),
        className: 'hidden md:table-cell',
        render: (row) =>
          locale === 'ar'
            ? row.category.nameAr || row.category.nameEn
            : row.category.nameEn || row.category.nameAr,
      },
      ...commonTailColumns<MachineRow>((row) => `/review/machines/${row.id}`),
    ];

    table =
      machines.length === 0 ? (
        <ListEmptyState
          message={isFiltered ? t('noResults') : emptyMessages[tab]}
          clearHref={isFiltered ? clearHref : undefined}
          clearLabel={isFiltered ? t('clearFilters') : undefined}
        />
      ) : (
        <>
          <AdminTable
            label={tableLabel}
            columns={columns}
            rows={machines}
            rowKey={(row) => row.id}
          />
          <ListPagination
            page={page}
            totalPages={totalPages}
            buildHref={pageHref}
          />
        </>
      );
  } else if (tab === 'categories') {
    const categories = await prisma.machineCategory.findMany({
      where,
      orderBy: { updatedAt: 'desc' },
      take: PAGE_SIZE,
      skip: (page - 1) * PAGE_SIZE,
      include: {
        createdBy: { select: { name: true, email: true } },
      },
    });
    type CategoryRow = (typeof categories)[number];

    const columns: AdminTableColumn<CategoryRow>[] = [
      {
        key: 'thumbnail',
        header: common('thumbnail'),
        className: 'w-14',
        render: (row) => <AdminThumb src={row.image} name={primaryName(row)} />,
      },
      {
        key: 'name',
        header: common('name'),
        render: (row) => nameCell(row, `/review/categories/${row.id}`),
      },
      ...commonTailColumns<CategoryRow>(
        (row) => `/review/categories/${row.id}`
      ),
    ];

    table =
      categories.length === 0 ? (
        <ListEmptyState
          message={isFiltered ? t('noResults') : emptyMessages[tab]}
          clearHref={isFiltered ? clearHref : undefined}
          clearLabel={isFiltered ? t('clearFilters') : undefined}
        />
      ) : (
        <>
          <AdminTable
            label={tableLabel}
            columns={columns}
            rows={categories}
            rowKey={(row) => row.id}
          />
          <ListPagination
            page={page}
            totalPages={totalPages}
            buildHref={pageHref}
          />
        </>
      );
  } else if (tab === 'maintenance-categories') {
    const categories = await prisma.maintenanceCategory.findMany({
      where,
      orderBy: { updatedAt: 'desc' },
      take: PAGE_SIZE,
      skip: (page - 1) * PAGE_SIZE,
      include: {
        createdBy: { select: { name: true, email: true } },
        _count: { select: { items: true } },
      },
    });
    type MaintenanceCategoryRow = (typeof categories)[number];

    const columns: AdminTableColumn<MaintenanceCategoryRow>[] = [
      {
        key: 'thumbnail',
        header: common('thumbnail'),
        className: 'w-14',
        render: (row) => (
          <AdminThumb src={row.imageUrl} name={primaryName(row)} />
        ),
      },
      {
        key: 'name',
        header: common('name'),
        render: (row) =>
          nameCell(row, `/review/maintenance-categories/${row.id}`),
      },
      {
        key: 'items',
        header: t('columns.items'),
        className: 'hidden md:table-cell text-stone-600',
        render: (row) => formatNumber(row._count.items, locale),
      },
      ...commonTailColumns<MaintenanceCategoryRow>(
        (row) => `/review/maintenance-categories/${row.id}`
      ),
    ];

    table =
      categories.length === 0 ? (
        <ListEmptyState
          message={isFiltered ? t('noResults') : emptyMessages[tab]}
          clearHref={isFiltered ? clearHref : undefined}
          clearLabel={isFiltered ? t('clearFilters') : undefined}
        />
      ) : (
        <>
          <AdminTable
            label={tableLabel}
            columns={columns}
            rows={categories}
            rowKey={(row) => row.id}
          />
          <ListPagination
            page={page}
            totalPages={totalPages}
            buildHref={pageHref}
          />
        </>
      );
  } else {
    const showcases = await prisma.maintenanceShowcase.findMany({
      where,
      orderBy: { updatedAt: 'desc' },
      take: PAGE_SIZE,
      skip: (page - 1) * PAGE_SIZE,
      include: {
        category: { select: { nameEn: true, nameAr: true } },
        createdBy: { select: { name: true, email: true } },
      },
    });
    type MaintenanceShowcaseRow = (typeof showcases)[number];

    const columns: AdminTableColumn<MaintenanceShowcaseRow>[] = [
      {
        key: 'thumbnail',
        header: common('thumbnail'),
        className: 'w-14',
        render: (row) => (
          <AdminThumb src={row.beforeImageUrl} name={primaryName(row)} />
        ),
      },
      {
        key: 'name',
        header: common('name'),
        render: (row) =>
          nameCell(row, `/review/maintenance-showcases/${row.id}`),
      },
      {
        key: 'category',
        header: t('detail.category'),
        className: 'hidden md:table-cell',
        render: (row) =>
          row.category
            ? locale === 'ar'
              ? row.category.nameAr || row.category.nameEn
              : row.category.nameEn || row.category.nameAr
            : common('none'),
      },
      ...commonTailColumns<MaintenanceShowcaseRow>(
        (row) => `/review/maintenance-showcases/${row.id}`
      ),
    ];

    table =
      showcases.length === 0 ? (
        <ListEmptyState
          message={isFiltered ? t('noResults') : emptyMessages[tab]}
          clearHref={isFiltered ? clearHref : undefined}
          clearLabel={isFiltered ? t('clearFilters') : undefined}
        />
      ) : (
        <>
          <AdminTable
            label={tableLabel}
            columns={columns}
            rows={showcases}
            rowKey={(row) => row.id}
          />
          <ListPagination
            page={page}
            totalPages={totalPages}
            buildHref={pageHref}
          />
        </>
      );
  }

  const tabs: { id: Tab; label: string; count: number }[] = [
    { id: 'machines', label: t('tabs.machines'), count: counts.machines },
    { id: 'categories', label: t('tabs.categories'), count: counts.categories },
    {
      id: 'maintenance-categories',
      label: t('tabs.maintenanceCategories'),
      count: counts.maintenanceCategories,
    },
    {
      id: 'maintenance-showcases',
      label: t('tabs.maintenanceShowcases'),
      count: counts.maintenanceShowcases,
    },
  ];

  return (
    <main id="main-content" tabIndex={-1} className="outline-none">
      <Container className="py-10">
        <div className="max-w-3xl">
          <h1 className="text-2xl font-bold text-stone-900">{t('heading')}</h1>
          <p className="mt-1 text-sm leading-relaxed text-stone-500">
            {t('intro')}
          </p>
        </div>

        <nav aria-label={t('tabsLabel')} className="mt-5">
          <div className="inline-flex flex-wrap rounded-full border border-stone-200 bg-stone-50 p-1">
            {tabs.map((entry) => {
              const active = tab === entry.id;
              return (
                <Link
                  key={entry.id}
                  href={tabHref(entry.id)}
                  aria-current={active ? 'page' : undefined}
                  className={[
                    'inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600',
                    active
                      ? 'bg-brand-700 text-white shadow-sm'
                      : 'text-stone-700 hover:bg-white hover:text-stone-900',
                  ].join(' ')}
                >
                  <span>{entry.label}</span>
                  <span
                    className={[
                      'rounded-full px-1.5 text-xs font-semibold tabular-nums',
                      active ? 'bg-white/15 text-white' : 'text-stone-500',
                    ].join(' ')}
                  >
                    {formatNumber(entry.count, locale)}
                  </span>
                </Link>
              );
            })}
          </div>
        </nav>

        <ListFilters
          query={query}
          filtered={isFiltered && total > 0}
          clearHref={clearHref}
          label={t('searchLabel')}
          placeholder={t('searchPlaceholder')}
          clearLabel={t('clearFilters')}
        >
          <input type="hidden" name="tab" value={tab} />
          <div>
            <label
              htmlFor="review-editor-filter"
              className="mb-1.5 block text-sm font-medium text-stone-700"
            >
              {t('filterByEditor')}
            </label>
            <select
              id="review-editor-filter"
              name="editor"
              defaultValue={editorId}
              className={selectClasses}
            >
              <option value="">{t('allEditors')}</option>
              {editors.map((editor) => (
                <option key={editor.id} value={editor.id}>
                  {editor.name?.trim() || editor.email}
                </option>
              ))}
            </select>
          </div>
        </ListFilters>

        {params.approved !== undefined ? (
          <SaveBanner param="approved" message={t('success.approved')} />
        ) : null}
        {params.rejected !== undefined ? (
          <SaveBanner param="rejected" message={t('success.rejected')} />
        ) : null}

        <div className="mt-6">{table}</div>
      </Container>
    </main>
  );
}
