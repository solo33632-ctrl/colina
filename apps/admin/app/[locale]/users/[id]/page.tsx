import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import { prisma } from '@colina/db';
import { getLocale, getTranslations } from 'next-intl/server';
import { Container } from '@colina/ui';
import { Card } from '@/components/ui/card';
import { Link } from '@/i18n/navigation';
import { AdminThumb } from '@/components/admin-thumb';
import { AuditChangeTable } from '@/components/audit-change-table';
import { Breadcrumbs } from '@/components/breadcrumbs';
import { ListEmptyState } from '@/components/list-empty-state';
import { ListPagination } from '@/components/list-pagination';
import { PublishStatusBadge } from '@/components/publish-status-badge';
import { StatusPill } from '@/components/status-pill';
import {
  auditEntityLabelKey,
  auditEntityType,
  auditEntrySentence,
  parseAuditDetails,
} from '@/lib/audit-log-view';
import { formatNumber, intlLocale, relativeTime } from '@/lib/format';
import { sectionMetadata } from '@/lib/metadata';
import { requirePermission } from '@/lib/permissions';
import {
  resolveActivityEntities,
  USER_ACTIVITY_PAGE_SIZE,
} from '@/lib/user-activity';
import {
  EMPTY_EDITOR_CONTENT,
  getEditorContentByOwner,
} from '@/lib/user-content';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return sectionMetadata(locale, 'Users', 'activity.heading');
}

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ page?: string }>;
};

export default async function UserActivityPage({
  params,
  searchParams,
}: Props) {
  const session = await requirePermission('users:manage');
  if (!session) {
    const t = await getTranslations('Users');
    return (
      <main id="main-content" tabIndex={-1} className="outline-none">
        <Container className="max-w-2xl py-16">
          <Card
            title={t('notAuthorizedTitle')}
            description={t('notAuthorizedDescription')}
          />
        </Container>
      </main>
    );
  }

  const { id } = await params;
  const { page: pageParam } = await searchParams;
  const locale = await getLocale();
  const t = await getTranslations('Users');
  const audit = await getTranslations('AuditLog');
  const nav = await getTranslations('Nav');
  const common = await getTranslations('Common');

  const account = await prisma.adminUser.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      createdAt: true,
      _count: {
        select: {
          auditLogs: true,
          createdMachines: true,
          createdMachineCategories: true,
          createdMaintenanceShowcases: true,
          createdMaintenanceCategories: true,
        },
      },
    },
  });
  if (!account) {
    notFound();
  }

  const editorContentByOwner =
    account.role === 'EDITOR'
      ? await getEditorContentByOwner([account.id])
      : null;
  const editorContent =
    editorContentByOwner?.get(account.id) ?? EMPTY_EDITOR_CONTENT;
  const contentName = (row: { nameEn: string; nameAr: string }) =>
    locale === 'ar' ? row.nameAr || row.nameEn : row.nameEn || row.nameAr;

  const parsedPage = Number.parseInt(pageParam ?? '', 10);
  const page = Number.isInteger(parsedPage) && parsedPage > 0 ? parsedPage : 1;
  const total = account._count.auditLogs;
  const totalPages = Math.max(1, Math.ceil(total / USER_ACTIVITY_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);

  const entries = await prisma.auditLog.findMany({
    where: { adminUserId: account.id },
    orderBy: { createdAt: 'desc' },
    skip: (safePage - 1) * USER_ACTIVITY_PAGE_SIZE,
    take: USER_ACTIVITY_PAGE_SIZE,
  });

  const entityLinks = await resolveActivityEntities(
    entries.map((entry) => entry.entity)
  );

  const intl = intlLocale(locale);
  const fullDate = (date: Date) =>
    date.toLocaleString(intl, { dateStyle: 'medium', timeStyle: 'short' });

  const entityLabel = (entity: string) => {
    const key = auditEntityLabelKey(entity);
    return key && audit.has(key as never)
      ? audit(key as never)
      : auditEntityType(entity);
  };

  const buildHref = (targetPage: number) =>
    targetPage > 1
      ? `/users/${account.id}?page=${targetPage}`
      : `/users/${account.id}`;

  const infoRow = (label: string, value: ReactNode) => (
    <div className="min-w-0">
      <dt className="text-xs font-medium uppercase tracking-wide text-stone-500">
        {label}
      </dt>
      <dd className="mt-0.5 break-words text-sm text-stone-900">{value}</dd>
    </div>
  );

  return (
    <main id="main-content" tabIndex={-1} className="outline-none">
      <Container className="py-10">
        <Breadcrumbs
          sectionHref="/users"
          sectionLabel={nav('users')}
          current={t('activity.heading')}
        />

        <Card
          title={t('activity.accountInfo')}
          action={
            account.role === 'EDITOR' ? (
              <Link
                href={`/users?delete=${encodeURIComponent(account.id)}`}
                className="rounded text-sm font-medium text-red-700 hover:text-red-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600"
              >
                {t('activity.deleteAccount')}
              </Link>
            ) : undefined
          }
          className="mt-6"
        >
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {infoRow(t('activity.name'), account.name ?? common('none'))}
            {infoRow(
              t('activity.email'),
              <span dir="ltr">{account.email}</span>
            )}
            {infoRow(
              t('activity.role'),
              account.role === 'SUPER_ADMIN'
                ? t('roles.admin')
                : t('roles.editor')
            )}
            {infoRow(t('activity.created'), fullDate(account.createdAt))}
            {infoRow(t('activity.actionsCount'), total)}
            {infoRow(
              t('activity.machinesCount'),
              account._count.createdMachines
            )}
            {infoRow(
              t('activity.categoriesCount'),
              account._count.createdMachineCategories
            )}
            {infoRow(
              t('activity.maintenanceMachinesCount'),
              account._count.createdMaintenanceShowcases
            )}
            {infoRow(
              t('activity.maintenanceCategoriesCount'),
              account._count.createdMaintenanceCategories
            )}
          </dl>
        </Card>

        {account.role === 'EDITOR' ? (
          <Card
            title={t('activity.contentHeading')}
            description={t('activity.contentDescription')}
            className="mt-6"
          >
            {editorContent.machines.length === 0 &&
            editorContent.categories.length === 0 &&
            editorContent.maintenanceShowcases.length === 0 &&
            editorContent.maintenanceCategories.length === 0 ? (
              <p className="mt-4 text-sm text-stone-600">
                {t('activity.contentEmpty')}
              </p>
            ) : (
              <div className="mt-5 grid gap-5">
                {editorContent.machines.length > 0 ? (
                  <section aria-labelledby="editor-content-machines">
                    <h3
                      id="editor-content-machines"
                      className="flex flex-wrap items-center gap-2 text-sm font-semibold text-stone-900"
                    >
                      {t('activity.contentMachines')}
                      <span className="inline-flex min-w-6 items-center justify-center rounded-full bg-stone-100 px-2 py-0.5 text-xs font-medium tabular-nums text-stone-700">
                        {formatNumber(editorContent.machines.length, locale)}
                      </span>
                    </h3>
                    <ul className="mt-2 grid gap-2">
                      {editorContent.machines.map((machine) => {
                        const name = contentName(machine);
                        return (
                          <li
                            key={machine.id}
                            className="flex flex-wrap items-center gap-3 rounded-2xl border border-stone-200/80 bg-white p-3"
                          >
                            <AdminThumb
                              src={machine.images[0]?.url ?? null}
                              name={name}
                            />
                            <div className="min-w-0 flex-1">
                              <p className="break-words text-sm font-semibold text-stone-900">
                                {name}
                              </p>
                              <p className="mt-1 text-xs text-stone-600">
                                {t('deleteDialog.imageCountLabel', {
                                  count: machine.images.length,
                                  countText: formatNumber(
                                    machine.images.length,
                                    locale
                                  ),
                                })}
                              </p>
                            </div>
                            <PublishStatusBadge
                              published={machine.isPublished}
                            >
                              {machine.isPublished
                                ? common('published')
                                : common('draft')}
                            </PublishStatusBadge>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                ) : null}
                {editorContent.categories.length > 0 ? (
                  <section aria-labelledby="editor-content-categories">
                    <h3
                      id="editor-content-categories"
                      className="flex flex-wrap items-center gap-2 text-sm font-semibold text-stone-900"
                    >
                      {t('activity.contentCategories')}
                      <span className="inline-flex min-w-6 items-center justify-center rounded-full bg-stone-100 px-2 py-0.5 text-xs font-medium tabular-nums text-stone-700">
                        {formatNumber(editorContent.categories.length, locale)}
                      </span>
                    </h3>
                    <ul className="mt-2 grid gap-2">
                      {editorContent.categories.map((category) => {
                        const name = contentName(category);
                        return (
                          <li
                            key={category.id}
                            className="flex flex-wrap items-center gap-3 rounded-2xl border border-stone-200/80 bg-white p-3"
                          >
                            <AdminThumb src={category.image} name={name} />
                            <div className="min-w-0 flex-1">
                              <p className="break-words text-sm font-semibold text-stone-900">
                                {name}
                              </p>
                              <p className="mt-1 text-xs text-stone-600">
                                {t('deleteDialog.categoryMachineCount', {
                                  count: category.machines.length,
                                  countText: formatNumber(
                                    category.machines.length,
                                    locale
                                  ),
                                })}
                              </p>
                            </div>
                            <PublishStatusBadge
                              published={category.isPublished}
                            >
                              {category.isPublished
                                ? common('published')
                                : common('draft')}
                            </PublishStatusBadge>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                ) : null}
                {editorContent.maintenanceShowcases.length > 0 ? (
                  <section aria-labelledby="editor-content-maintenance-machines">
                    <h3
                      id="editor-content-maintenance-machines"
                      className="flex flex-wrap items-center gap-2 text-sm font-semibold text-stone-900"
                    >
                      {t('activity.contentMaintenanceMachines')}
                      <span className="inline-flex min-w-6 items-center justify-center rounded-full bg-stone-100 px-2 py-0.5 text-xs font-medium tabular-nums text-stone-700">
                        {formatNumber(
                          editorContent.maintenanceShowcases.length,
                          locale
                        )}
                      </span>
                    </h3>
                    <ul className="mt-2 grid gap-2">
                      {editorContent.maintenanceShowcases.map((showcase) => {
                        const name = contentName(showcase);
                        return (
                          <li
                            key={showcase.id}
                            className="flex flex-wrap items-center gap-3 rounded-2xl border border-stone-200/80 bg-white p-3"
                          >
                            <AdminThumb
                              src={showcase.beforeImageUrl}
                              name={name}
                            />
                            <div className="min-w-0 flex-1">
                              <p className="break-words text-sm font-semibold text-stone-900">
                                {name}
                              </p>
                            </div>
                            <PublishStatusBadge
                              published={showcase.isPublished}
                            >
                              {showcase.isPublished
                                ? common('published')
                                : common('draft')}
                            </PublishStatusBadge>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                ) : null}
                {editorContent.maintenanceCategories.length > 0 ? (
                  <section aria-labelledby="editor-content-maintenance-categories">
                    <h3
                      id="editor-content-maintenance-categories"
                      className="flex flex-wrap items-center gap-2 text-sm font-semibold text-stone-900"
                    >
                      {t('activity.contentMaintenanceCategories')}
                      <span className="inline-flex min-w-6 items-center justify-center rounded-full bg-stone-100 px-2 py-0.5 text-xs font-medium tabular-nums text-stone-700">
                        {formatNumber(
                          editorContent.maintenanceCategories.length,
                          locale
                        )}
                      </span>
                    </h3>
                    <ul className="mt-2 grid gap-2">
                      {editorContent.maintenanceCategories.map((category) => {
                        const name = contentName(category);
                        return (
                          <li
                            key={category.id}
                            className="flex flex-wrap items-center gap-3 rounded-2xl border border-stone-200/80 bg-white p-3"
                          >
                            <AdminThumb
                              src={category.imageUrl}
                              name={name}
                            />
                            <div className="min-w-0 flex-1">
                              <p className="break-words text-sm font-semibold text-stone-900">
                                {name}
                              </p>
                              <p className="mt-1 text-xs text-stone-600">
                                {t(
                                  'deleteDialog.maintenanceCategoryMachineCount',
                                  {
                                    count: category.items.length,
                                    countText: formatNumber(
                                      category.items.length,
                                      locale
                                    ),
                                  }
                                )}
                              </p>
                            </div>
                            <PublishStatusBadge
                              published={category.isPublished}
                            >
                              {category.isPublished
                                ? common('published')
                                : common('draft')}
                            </PublishStatusBadge>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                ) : null}
              </div>
            )}
          </Card>
        ) : null}

        <h2 className="mt-10 text-lg font-semibold text-stone-900">
          {t('activity.actionsHeading')}
        </h2>

        {entries.length === 0 ? (
          <ListEmptyState message={t('activity.empty')} />
        ) : (
          <>
            <ul className="mt-4 grid gap-4">
              {entries.map((entry) => {
                const details = parseAuditDetails(entry.details);
                const sentence = auditEntrySentence(
                  entry.action,
                  entry.details,
                  locale
                );
                const link = entityLinks.get(entry.entity) ?? {
                  kind: 'unlinked' as const,
                };
                const relative = relativeTime(entry.createdAt, locale);
                const fullTime = fullDate(entry.createdAt);
                const entryName = entityLabel(entry.entity);
                const tableLabel = audit('changesTableLabel', {
                  entity: sentence?.name
                    ? `${entryName}: ${sentence.name}`
                    : entryName,
                });

                return (
                  <li key={entry.id} data-testid="user-activity-entry">
                    <Card>
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="break-words text-base font-semibold text-stone-900">
                            {sentence ? (
                              sentence.name ? (
                                audit(
                                  `actions.${sentence.key}` as never,
                                  { name: sentence.name } as never
                                )
                              ) : (
                                audit(`actions.${sentence.key}` as never)
                              )
                            ) : (
                              <span className="font-mono text-sm">
                                {entry.action}{' '}
                                <span className="font-sans text-stone-500">
                                  {entry.entity}
                                </span>
                              </span>
                            )}
                          </p>
                          <p className="mt-1 flex flex-wrap items-baseline gap-x-2 text-sm text-stone-500">
                            <time
                              dateTime={entry.createdAt.toISOString()}
                              title={fullTime}
                            >
                              {relative ?? audit('justNow')}
                            </time>
                            <span aria-hidden="true">
                              {common('separator')}
                            </span>
                            <span>{fullTime}</span>
                          </p>
                        </div>
                        <StatusPill tone="neutral">
                          {entityLabel(entry.entity)}
                        </StatusPill>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
                        {link.kind === 'linked' ? (
                          <Link
                            href={link.href}
                            className="rounded font-medium text-brand-700 hover:text-brand-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
                          >
                            {t('activity.viewEntity')}
                          </Link>
                        ) : link.kind === 'missing' ? (
                          <span className="text-stone-500">
                            {t('activity.deletedEntity')}
                          </span>
                        ) : null}
                      </div>

                      {details && details.changes.length > 0 ? (
                        <details className="group mt-4">
                          <summary className="cursor-pointer list-none rounded text-sm font-medium text-brand-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 [&::-webkit-details-marker]:hidden">
                            <span
                              aria-hidden="true"
                              className="me-1 inline-block transition-transform group-open:rotate-90"
                            >
                              ▸
                            </span>
                            {t('activity.changes')}
                          </summary>
                          <AuditChangeTable
                            changes={details.changes}
                            ariaLabel={tableLabel}
                          />
                        </details>
                      ) : (
                        <p className="mt-3 text-sm text-stone-500">
                          {t('activity.noDetails')}
                        </p>
                      )}
                    </Card>
                  </li>
                );
              })}
            </ul>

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
