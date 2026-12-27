import type { Metadata } from 'next';
import { prisma } from '@colina/db';
import { getLocale, getTranslations } from 'next-intl/server';
import { Container } from '@colina/ui';
import { Button } from '@/components/ui/button';
import { Link, getPathname } from '@/i18n/navigation';
import { AdminTable, type AdminTableColumn } from '@/components/admin-table';
import { selectClasses } from '@/components/form-fields';
import { AdminThumb } from '@/components/admin-thumb';
import { DeleteMaintenanceCategoryButton } from '@/components/delete-maintenance-category-button';
import { ListEmptyState } from '@/components/list-empty-state';
import { ListFilters } from '@/components/list-filters';
import { ListPagination } from '@/components/list-pagination';
import {
  EditorOriginBadge,
  PublishStatusBadge,
} from '@/components/publish-status-badge';
import { SaveBanner } from '@/components/save-banner';
import { AWAITING_REVIEW, awaitingReviewWhere } from '@/lib/awaiting-review';
import { sectionMetadata } from '@/lib/metadata';
import { guardPage } from '@/lib/page-guard';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return sectionMetadata(locale, 'MaintenanceCategories', 'heading');
}

// Maintenance lines grow with the business; keep the list bounded like the
// catalogue machines list.
const PAGE_SIZE = 20;

type Props = {
  searchParams: Promise<{
    q?: string;
    status?: string;
    page?: string;
    saved?: string;
  }>;
};

export default async function MaintenanceCategoriesPage({
  searchParams,
}: Props) {
  const session = await guardPage('maintenance-categories:write');
  const locale = await getLocale();
  const t = await getTranslations('MaintenanceCategories');
  const common = await getTranslations('Common');
  const { q, status: statusParam, page: pageParam, saved } = await searchParams;
  const query = (q ?? '').trim();
  const awaitingReview = statusParam === AWAITING_REVIEW;
  const isFiltered = query.length > 0 || awaitingReview;

  // Stage 7b: editors list only rows they created, narrowed in SQL. The
  // awaiting-review filter uses the same shared predicate as the Review queue.
  const where = {
    ...(session.user.role === 'EDITOR'
      ? { createdById: session.user.id }
      : {}),
    ...(awaitingReview ? awaitingReviewWhere : {}),
    ...(query
      ? {
          OR: [
            { nameEn: { contains: query, mode: 'insensitive' as const } },
            { nameAr: { contains: query, mode: 'insensitive' as const } },
          ],
        }
      : {}),
  };

  const total = await prisma.maintenanceCategory.count({ where });
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const parsed = Number.parseInt(pageParam ?? '', 10);
  const requested = Number.isInteger(parsed) && parsed > 0 ? parsed : 1;
  const page = Math.min(requested, totalPages);

  const categories = await prisma.maintenanceCategory.findMany({
    where,
    // The admin's chosen display order first; createdAt only breaks ties so
    // the list is stable.
    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    skip: (page - 1) * PAGE_SIZE,
    take: PAGE_SIZE,
    include: {
      _count: { select: { items: true } },
      createdBy: { select: { role: true } },
    },
  });
  type CategoryRow = (typeof categories)[number];

  const name = (row: CategoryRow) =>
    locale === 'ar' ? row.nameAr || row.nameEn : row.nameEn || row.nameAr;

  const columns: AdminTableColumn<CategoryRow>[] = [
    {
      key: 'thumbnail',
      header: common('thumbnail'),
      className: 'w-14',
      render: (row) => <AdminThumb src={row.imageUrl} name={name(row)} />,
    },
    {
      key: 'name',
      header: common('name'),
      render: (row) => (
        <span
          title={name(row)}
          className="block max-w-[18rem] truncate font-medium text-stone-900"
        >
          {name(row)}
        </span>
      ),
    },
    {
      key: 'slug',
      header: t('form.slug'),
      className: 'hidden md:table-cell text-stone-600',
      render: (row) => (
        <span dir="ltr" className="block max-w-[16rem] truncate">
          {row.slug}
        </span>
      ),
    },
    {
      key: 'items',
      header: t('itemsHeading'),
      className: 'hidden md:table-cell text-stone-600',
      render: (row) => t('itemCount', { count: row._count.items }),
    },
    {
      key: 'sortOrder',
      header: t('form.sortOrder'),
      className: 'hidden lg:table-cell text-stone-600',
      render: (row) => row.sortOrder,
    },
    {
      key: 'status',
      header: t('list.status'),
      className: 'whitespace-nowrap',
      render: (row) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <PublishStatusBadge published={row.isPublished}>
            {row.isPublished ? common('published') : common('draft')}
          </PublishStatusBadge>
          {row.createdBy?.role === 'EDITOR' ? (
            <EditorOriginBadge>{common('createdByEditor')}</EditorOriginBadge>
          ) : null}
        </div>
      ),
    },
    {
      key: 'actions',
      header: common('actions'),
      className: 'text-end',
      render: (row) => {
        // Editors cannot modify an approved/published row; hide the controls
        // instead of offering links that resolve to not-found.
        const canModify =
          session.user.role === 'SUPER_ADMIN' || !row.isPublished;
        if (!canModify) {
          return <span className="text-stone-400">{common('none')}</span>;
        }
        return (
          <div className="flex items-center justify-end gap-3">
            <Link
              href={`/maintenance-categories/${row.id}/edit`}
              className="rounded text-sm font-medium text-brand-700 hover:text-brand-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
            >
              {common('edit')}
            </Link>
            <DeleteMaintenanceCategoryButton
              categoryId={row.id}
              itemCount={row._count.items}
              itemName={name(row)}
              compact
            />
          </div>
        );
      },
    },
  ];

  const pageHref = (target: number) => {
    const params = new URLSearchParams();
    if (query) params.set('q', query);
    if (awaitingReview) params.set('status', AWAITING_REVIEW);
    params.set('page', String(target));
    return `/maintenance-categories?${params.toString()}`;
  };

  return (
    <main id="main-content" tabIndex={-1} className="outline-none">
      <Container className="py-10">
        <div className="flex items-center justify-between gap-4">
          <h1 className="text-2xl font-bold text-stone-900">{t('heading')}</h1>
          <Button
            href={await getPathname({
              locale,
              href: '/maintenance-categories/new',
            })}
            size="sm"
          >
            {t('new')}
          </Button>
        </div>
        <ListFilters
          query={query}
          filtered={isFiltered && categories.length > 0}
          clearHref="/maintenance-categories"
        >
          <div>
            <label
              htmlFor="maintenance-category-status-filter"
              className="mb-1.5 block text-sm font-medium text-stone-700"
            >
              {common('filterByStatus')}
            </label>
            <select
              id="maintenance-category-status-filter"
              name="status"
              defaultValue={awaitingReview ? AWAITING_REVIEW : ''}
              className={selectClasses}
            >
              <option value="">{common('all')}</option>
              <option value={AWAITING_REVIEW}>
                {t('list.awaitingReview')}
              </option>
            </select>
          </div>
        </ListFilters>
        {saved ? <SaveBanner message={common('saved')} /> : null}
        {categories.length === 0 ? (
          <ListEmptyState
            message={isFiltered ? common('noResults') : t('empty')}
            clearHref={isFiltered ? '/maintenance-categories' : undefined}
            createHref={
              isFiltered
                ? undefined
                : await getPathname({
                    locale,
                    href: '/maintenance-categories/new',
                  })
            }
            createLabel={isFiltered ? undefined : t('createFirst')}
          />
        ) : (
          <>
            <AdminTable
              label={t('heading')}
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
        )}
      </Container>
    </main>
  );
}
