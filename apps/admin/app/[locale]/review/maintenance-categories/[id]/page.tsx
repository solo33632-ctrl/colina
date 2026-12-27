import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { prisma } from '@colina/db';
import { getLocale, getTranslations } from 'next-intl/server';
import { Container } from '@colina/ui';
import { Breadcrumbs } from '@/components/breadcrumbs';
import { ReviewActions } from '@/components/review-actions';
import { ReviewContentCard } from '@/components/review-content-card';
import { StatusPill } from '@/components/status-pill';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Link } from '@/i18n/navigation';
import { awaitingReviewWhere } from '@/lib/awaiting-review';
import { formatDateTime, formatNumber } from '@/lib/format';
import { sectionMetadata } from '@/lib/metadata';
import { guardPage } from '@/lib/page-guard';
import {
  hasMissingTranslations,
  findMissingMaintenanceCategoryTranslations,
  type ReviewTranslatableField,
} from '@/lib/review-missing-translations';
import { loadLastReviewEdit } from '@/lib/review-detail';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return sectionMetadata(locale, 'Review', 'heading');
}

type Props = {
  params: Promise<{ id: string }>;
};

export default async function ReviewMaintenanceCategoryPage({ params }: Props) {
  await guardPage('review:manage');
  const { id } = await params;
  const locale = (await getLocale()) as 'ar' | 'en';
  const t = await getTranslations('Review');
  const common = await getTranslations('Common');

  const category = await prisma.maintenanceCategory.findFirst({
    where: { id, ...awaitingReviewWhere },
    include: {
      createdBy: { select: { name: true, email: true } },
      _count: { select: { items: true } },
    },
  });

  if (!category) {
    notFound();
  }

  const [lastEdit, pendingShowcases] = await Promise.all([
    loadLastReviewEdit(
      `MaintenanceCategory:${category.slug}`,
      'MAINTENANCE_CATEGORY_UPDATE'
    ),
    prisma.maintenanceShowcase.count({
      where: { categoryId: category.id, ...awaitingReviewWhere },
    }),
  ]);

  const categoryName =
    locale === 'ar'
      ? category.nameAr || category.nameEn
      : category.nameEn || category.nameAr;
  const submitterName =
    category.createdBy?.name?.trim() ||
    category.createdBy?.email ||
    common('none');
  const submitterEmail =
    category.createdBy?.email && category.createdBy.email !== submitterName
      ? category.createdBy.email
      : null;
  const lastEditorName = lastEdit?.name?.trim() || lastEdit?.email || null;
  const lastEditorEmail =
    lastEdit?.email && lastEdit.email !== lastEditorName
      ? lastEdit.email
      : null;

  const showcasesHref =
    pendingShowcases > 0
      ? `/maintenance-showcase?category=${category.id}&status=awaiting-review`
      : `/maintenance-showcase?category=${category.id}`;

  const missingTranslations =
    findMissingMaintenanceCategoryTranslations(category);
  const fieldLabel: Record<ReviewTranslatableField, string> = {
    name: t('detail.name'),
    shortDescription: t('detail.shortDescription'),
    description: t('detail.description'),
    specs: t('detail.specs'),
  };
  const missingArabic = missingTranslations.ar
    .map((field) => fieldLabel[field])
    .join(common('separator'));
  const missingEnglish = missingTranslations.en
    .map((field) => fieldLabel[field])
    .join(common('separator'));

  return (
    <main id="main-content" tabIndex={-1} className="outline-none">
      <Container className="py-10">
        <Breadcrumbs
          sectionHref="/review?tab=maintenance-categories"
          sectionLabel={t('heading')}
          current={categoryName}
        />

        <div className="mt-6 flex flex-wrap items-start justify-between gap-4">
          <div>
            <StatusPill tone="warning">{t('status')}</StatusPill>
            <p className="mt-2 text-sm text-stone-500">
              {t('detail.maintenanceCategoryIntro')}
            </p>
          </div>
          <Button
            href={`/maintenance-categories/${category.id}/edit`}
            variant="secondary"
          >
            {t('actions.edit')}
          </Button>
          <ReviewActions
            kind="maintenance-category"
            id={category.id}
            name={categoryName}
          />
        </div>

        {category._count.items > 0 ? (
          <section className="mt-6 rounded-3xl border border-amber-300 bg-amber-50 p-6">
            <h2 className="text-lg font-semibold tracking-tight text-amber-950">
              {t('detail.blockedTitle')}
            </h2>
            <p className="mt-1 max-w-3xl text-sm leading-relaxed text-amber-900">
              {t('detail.blockedMaintenanceBody', {
                count: category._count.items,
              })}
            </p>
            <Link
              href={showcasesHref}
              className="mt-3 inline-block rounded text-sm font-medium text-amber-950 underline underline-offset-4 hover:text-amber-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
            >
              {pendingShowcases > 0
                ? t('detail.reviewPendingMaintenanceMachines')
                : t('detail.reviewCategoryMaintenanceMachines')}
            </Link>
          </section>
        ) : null}

        {hasMissingTranslations(missingTranslations) ? (
          <section
            data-testid="review-missing-translations"
            className="mt-6 rounded-3xl border border-amber-300 bg-amber-50 p-6"
          >
            <h2 className="text-lg font-semibold tracking-tight text-amber-950">
              {t('detail.missingTranslationsTitle')}
            </h2>
            <p className="mt-1 max-w-3xl text-sm leading-relaxed text-amber-900">
              {t('detail.missingTranslationsBody')}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {missingTranslations.ar.length > 0 ? (
                <StatusPill tone="warning">
                  {t('detail.missingTranslationsArabic', {
                    fields: missingArabic,
                  })}
                </StatusPill>
              ) : null}
              {missingTranslations.en.length > 0 ? (
                <StatusPill tone="warning">
                  {t('detail.missingTranslationsEnglish', {
                    fields: missingEnglish,
                  })}
                </StatusPill>
              ) : null}
            </div>
          </section>
        ) : null}

        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <ReviewContentCard
            title={common('sectionArabic')}
            nameLabel={t('detail.name')}
            name={category.nameAr}
            descriptionLabel={t('detail.description')}
            description={category.descriptionAr ?? ''}
            emptyLabel={common('none')}
          />
          <ReviewContentCard
            title={common('sectionEnglish')}
            nameLabel={t('detail.name')}
            name={category.nameEn}
            descriptionLabel={t('detail.description')}
            description={category.descriptionEn ?? ''}
            emptyLabel={common('none')}
          />
        </div>

        <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <Card title={t('detail.sectionDetails')}>
            <dl className="mt-4 grid gap-5 text-sm">
              <div>
                <dt className="font-medium text-stone-500">
                  {t('detail.slug')}
                </dt>
                <dd
                  dir="ltr"
                  className="mt-1 break-all font-mono text-stone-800"
                >
                  {category.slug}
                </dd>
              </div>
              <div>
                <dt className="font-medium text-stone-500">
                  {t('detail.maintenanceItemCount')}
                </dt>
                <dd className="mt-1 text-stone-800">
                  {formatNumber(category._count.items, locale)}
                </dd>
              </div>
              <div>
                <dt className="font-medium text-stone-500">
                  {t('detail.visibility')}
                </dt>
                <dd className="mt-1">
                  <StatusPill tone="warning">{t('status')}</StatusPill>
                </dd>
              </div>
              <div>
                <dt className="font-medium text-stone-500">
                  {t('detail.createdBy')}
                </dt>
                <dd className="mt-1 text-stone-800">
                  <span className="block font-medium">{submitterName}</span>
                  {submitterEmail ? (
                    <span dir="ltr" className="block break-all text-stone-600">
                      {submitterEmail}
                    </span>
                  ) : null}
                  <span className="mt-0.5 block text-stone-600">
                    {formatDateTime(category.createdAt, locale)}
                  </span>
                </dd>
              </div>
              <div>
                <dt className="font-medium text-stone-500">
                  {t('detail.lastEditedBy')}
                </dt>
                <dd className="mt-1 text-stone-800">
                  {lastEdit ? (
                    <>
                      <span className="block font-medium">
                        {lastEditorName ?? common('none')}
                      </span>
                      {lastEditorEmail ? (
                        <span
                          dir="ltr"
                          className="block break-all text-stone-600"
                        >
                          {lastEditorEmail}
                        </span>
                      ) : null}
                      <span className="mt-0.5 block text-stone-600">
                        {formatDateTime(lastEdit.at, locale)}
                      </span>
                    </>
                  ) : (
                    <span className="text-stone-600">
                      {t('detail.neverEdited')}
                    </span>
                  )}
                </dd>
              </div>
            </dl>
          </Card>

          <Card title={t('detail.coverImage')}>
            {category.imageUrl ? (
              <a
                href={category.imageUrl}
                target="_blank"
                rel="noreferrer"
                className="mt-4 block overflow-hidden rounded-2xl border border-stone-200 bg-stone-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={category.imageUrl}
                  alt={t('detail.imageAlt', {
                    number: 1,
                    name: categoryName,
                  })}
                  loading="lazy"
                  className="h-80 w-full object-contain"
                />
              </a>
            ) : (
              <p className="mt-4 text-sm text-stone-600">
                {t('detail.noCoverImage')}
              </p>
            )}
          </Card>
        </div>
      </Container>
    </main>
  );
}
