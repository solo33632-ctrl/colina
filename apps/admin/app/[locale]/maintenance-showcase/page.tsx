import type { Metadata } from 'next';
import { prisma } from '@colina/db';
import { getLocale, getTranslations } from 'next-intl/server';
import { Container } from '@colina/ui';
import { Button } from '@/components/ui/button';
import { Link, getPathname } from '@/i18n/navigation';
import { AdminTable, type AdminTableColumn } from '@/components/admin-table';
import { selectClasses } from '@/components/form-fields';
import { AdminThumb } from '@/components/admin-thumb';
import { DeleteButton } from '@/components/delete-button';
import { ListEmptyState } from '@/components/list-empty-state';
import { ListFilters } from '@/components/list-filters';
import { ListPagination } from '@/components/list-pagination';
import {
  EditorOriginBadge,
  PublishStatusBadge,
} from '@/components/publish-status-badge';
import { SaveBanner } from '@/components/save-banner';
import { StatusPill } from '@/components/status-pill';
import { deleteShowcase } from '@/lib/actions/showcase';
import { AWAITING_REVIEW, awaitingReviewWhere } from '@/lib/awaiting-review';
import { sectionMetadata } from '@/lib/metadata';
import { guardPage } from '@/lib/page-guard';
import { isPubliclyVisibleMaintenanceShowcase } from '@/lib/public-visibility';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return sectionMetadata(locale, 'MaintenanceShowcase', 'heading');
}

const PAGE_SIZE = 20;

type Props = {
  searchParams: Promise<{
    q?: string;
    category?: string;
    status?: string;
    page?: string;
    saved?: string;
  }>;
};

export default async function MaintenanceShowcasePage({ searchParams }: Props) {
  const session = await guardPage('maintenance-showcase:write');
  const locale = await getLocale();
  const t = await getTranslations('MaintenanceShowcase');
  const common = await getTranslations('Common');
  const {
    q,
    category: categoryFilter,
    status: statusParam,
    page: pageParam,
    saved,
  } = await searchParams;
  const query = (q ?? '').trim();
  const awaitingReview = statusParam === AWAITING_REVIEW;
  const isFiltered =
    query.length > 0 || Boolean(categoryFilter) || awaitingReview;

  // Stage 7b: editors see only rows they created and use the same
  // awaiting-review predicate as the Review queue.
  const where = {
    ...(session.user.role === 'EDITOR'
      ? { createdById: session.user.id }
      : {}),
    ...(categoryFilter ? { categoryId: categoryFilter } : {}),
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

  const [categories, total] = await Promise.all([
    // The filter lists the lines whose machines this user may see: own rows
    // only for an editor, every line for a full admin.
    prisma.maintenanceCategory.findMany({
      where:
        session.user.role === 'EDITOR'
          ? { createdById: session.user.id }
          : undefined,
      orderBy: [{ sortOrder: 'asc' }, { nameEn: 'asc' }],
      select: { id: true, nameEn: true, nameAr: true },
    }),
    prisma.maintenanceShowcase.count({ where }),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const parsed = Number.parseInt(pageParam ?? '', 10);
  const requested = Number.isInteger(parsed) && parsed > 0 ? parsed : 1;
  const page = Math.min(requested, totalPages);

  const showcases = await prisma.maintenanceShowcase.findMany({
    where,
    // Newest first, and the opposite of the Partner list. A showcase is a
    // piece of finished work an admin adds as it happens, so the row just
    // saved has to be the one at the top — an "oldest first" list would bury
    // it under every earlier job and make a save look like it did nothing.
    orderBy: { createdAt: 'desc' },
    skip: (page - 1) * PAGE_SIZE,
    take: PAGE_SIZE,
    include: {
      category: { select: { nameEn: true, nameAr: true, isPublished: true } },
      createdBy: { select: { role: true } },
    },
  });
  type ShowcaseRow = (typeof showcases)[number];

  const name = (row: ShowcaseRow) =>
    locale === 'ar' ? row.nameAr || row.nameEn : row.nameEn || row.nameAr;

  const columns: AdminTableColumn<ShowcaseRow>[] = [
    {
      key: 'before',
      header: t('form.beforeImageUrl'),
      className: 'w-20',
      // `cover`, the default: these are photographs of a machine, not logos, so
      // a square crop of each half is what makes the pair readable as one
      // before/after. Both thumbnails are the same size on purpose — a before
      // and an after at different scales stop reading as the same machine.
      render: (row) => <AdminThumb src={row.beforeImageUrl} name={name(row)} />,
    },
    {
      key: 'after',
      header: t('form.afterImageUrl'),
      className: 'w-20',
      render: (row) => <AdminThumb src={row.afterImageUrl} name={name(row)} />,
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
      key: 'category',
      header: t('form.category'),
      className: 'hidden md:table-cell',
      render: (row) =>
        row.category
          ? locale === 'ar'
            ? row.category.nameAr || row.category.nameEn
            : row.category.nameEn || row.category.nameAr
          : common('none'),
    },
    {
      key: 'status',
      header: t('list.status'),
      className: 'whitespace-nowrap',
      render: (row) => (
        <div className="flex flex-wrap items-center gap-1.5">
          {row.isPublished && !isPubliclyVisibleMaintenanceShowcase(row) ? (
            <StatusPill tone="warning">
              {t('list.hiddenDraftCategory')}
            </StatusPill>
          ) : (
            <PublishStatusBadge published={row.isPublished}>
              {row.isPublished ? common('published') : common('draft')}
            </PublishStatusBadge>
          )}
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
              href={`/maintenance-showcase/${row.id}/edit`}
              className="rounded text-sm font-medium text-brand-700 hover:text-brand-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
            >
              {common('edit')}
            </Link>
            <DeleteButton
              compact
              itemName={name(row)}
              redirectTo="/maintenance-showcase"
              onDelete={deleteShowcase.bind(null, row.id)}
            />
          </div>
        );
      },
    },
  ];

  const pageHref = (target: number) => {
    const params = new URLSearchParams();
    if (query) params.set('q', query);
    if (categoryFilter) params.set('category', categoryFilter);
    if (awaitingReview) params.set('status', AWAITING_REVIEW);
    params.set('page', String(target));
    return `/maintenance-showcase?${params.toString()}`;
  };

  return (
    <main id="main-content" tabIndex={-1} className="outline-none">
      <Container className="py-10">
        <div className="flex items-center justify-between gap-4">
          <h1 className="text-2xl font-bold text-stone-900">{t('heading')}</h1>
          <Button
            href={await getPathname({
              locale,
              href: '/maintenance-showcase/new',
            })}
            size="sm"
          >
            {t('new')}
          </Button>
        </div>
        <ListFilters
          query={query}
          filtered={isFiltered && showcases.length > 0}
          clearHref="/maintenance-showcase"
        >
          <div>
            <label
              htmlFor="showcase-category-filter"
              className="mb-1.5 block text-sm font-medium text-stone-700"
            >
              {common('filterByCategory')}
            </label>
            <select
              id="showcase-category-filter"
              name="category"
              defaultValue={categoryFilter ?? ''}
              className={selectClasses}
            >
              <option value="">{common('allCategories')}</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {locale === 'ar'
                    ? category.nameAr || category.nameEn
                    : category.nameEn || category.nameAr}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label
              htmlFor="showcase-status-filter"
              className="mb-1.5 block text-sm font-medium text-stone-700"
            >
              {common('filterByStatus')}
            </label>
            <select
              id="showcase-status-filter"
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
        {showcases.length === 0 ? (
          <ListEmptyState
            message={isFiltered ? common('noResults') : t('empty')}
            clearHref={isFiltered ? '/maintenance-showcase' : undefined}
            createHref={
              isFiltered
                ? undefined
                : await getPathname({
                    locale,
                    href: '/maintenance-showcase/new',
                  })
            }
            createLabel={isFiltered ? undefined : t('createFirst')}
          />
        ) : (
          <>
            <AdminTable
              label={t('heading')}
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
        )}
      </Container>
    </main>
  );
}
