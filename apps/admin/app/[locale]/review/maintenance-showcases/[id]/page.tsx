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
import { awaitingReviewWhere, isAwaitingReview } from '@/lib/awaiting-review';
import { formatDateTime } from '@/lib/format';
import { sectionMetadata } from '@/lib/metadata';
import { guardPage } from '@/lib/page-guard';
import {
  hasMissingTranslations,
  findMissingMaintenanceShowcaseTranslations,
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

export default async function ReviewMaintenanceShowcasePage({ params }: Props) {
  await guardPage('review:manage');
  const { id } = await params;
  const locale = (await getLocale()) as 'ar' | 'en';
  const t = await getTranslations('Review');
  const common = await getTranslations('Common');

  const showcase = await prisma.maintenanceShowcase.findFirst({
    where: { id, ...awaitingReviewWhere },
    include: {
      createdBy: { select: { name: true, email: true } },
      category: {
        select: {
          id: true,
          nameEn: true,
          nameAr: true,
          slug: true,
          isPublished: true,
          createdBy: { select: { role: true } },
        },
      },
    },
  });

  if (!showcase) {
    notFound();
  }

  const lastEdit = await loadLastReviewEdit(
    `MaintenanceShowcase:${showcase.id}`,
    'MAINTENANCE_SHOWCASE_UPDATE'
  );

  const showcaseName =
    locale === 'ar'
      ? showcase.nameAr || showcase.nameEn
      : showcase.nameEn || showcase.nameAr;
  const categoryName = showcase.category
    ? locale === 'ar'
      ? showcase.category.nameAr || showcase.category.nameEn
      : showcase.category.nameEn || showcase.category.nameAr
    : common('none');
  const submitterName =
    showcase.createdBy?.name?.trim() ||
    showcase.createdBy?.email ||
    common('none');
  const submitterEmail =
    showcase.createdBy?.email && showcase.createdBy.email !== submitterName
      ? showcase.createdBy.email
      : null;
  const lastEditorName = lastEdit?.name?.trim() || lastEdit?.email || null;
  const lastEditorEmail =
    lastEdit?.email && lastEdit.email !== lastEditorName
      ? lastEdit.email
      : null;

  const categoryHref = showcase.category
    ? isAwaitingReview(showcase.category)
      ? `/review/maintenance-categories/${showcase.category.id}`
      : `/maintenance-categories/${showcase.category.id}/edit`
    : null;
  const categoryPending = showcase.category
    ? isAwaitingReview(showcase.category)
    : false;

  const missingTranslations =
    findMissingMaintenanceShowcaseTranslations(showcase);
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
          sectionHref="/review?tab=maintenance-showcases"
          sectionLabel={t('heading')}
          current={showcaseName}
        />

        <div className="mt-6 flex flex-wrap items-start justify-between gap-4">
          <div>
            <StatusPill tone="warning">{t('status')}</StatusPill>
            <p className="mt-2 text-sm text-stone-500">
              {t('detail.maintenanceShowcaseIntro')}
            </p>
          </div>
          <Button
            href={`/maintenance-showcase/${showcase.id}/edit`}
            variant="secondary"
          >
            {t('actions.edit')}
          </Button>
          <ReviewActions
            kind="maintenance-showcase"
            id={showcase.id}
            name={showcaseName}
          />
        </div>

        {showcase.category && !showcase.category.isPublished ? (
          <section className="mt-6 rounded-3xl border border-amber-300 bg-amber-50 p-6">
            <h2 className="text-lg font-semibold tracking-tight text-amber-950">
              {t('detail.draftCategoryTitle')}
            </h2>
            <p className="mt-1 max-w-3xl text-sm leading-relaxed text-amber-900">
              {t('detail.draftCategoryWarning')}
            </p>
            {categoryHref ? (
              <Link
                href={categoryHref}
                className="mt-3 inline-block rounded text-sm font-medium text-amber-950 underline underline-offset-4 hover:text-amber-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
              >
                {categoryPending
                  ? t('detail.reviewCategory')
                  : t('actions.edit')}
              </Link>
            ) : null}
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
            name={showcase.nameAr}
            descriptionLabel={t('detail.description')}
            description={showcase.descriptionAr ?? ''}
            emptyLabel={common('none')}
          />
          <ReviewContentCard
            title={common('sectionEnglish')}
            nameLabel={t('detail.name')}
            name={showcase.nameEn}
            descriptionLabel={t('detail.description')}
            description={showcase.descriptionEn ?? ''}
            emptyLabel={common('none')}
          />
        </div>

        <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <Card title={t('detail.sectionDetails')}>
            <dl className="mt-4 grid gap-5 text-sm">
              <div>
                <dt className="font-medium text-stone-500">
                  {t('detail.category')}
                </dt>
                <dd className="mt-1">
                  {categoryHref && showcase.category ? (
                    <Link
                      href={categoryHref}
                      className="rounded font-medium text-brand-700 hover:text-brand-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
                    >
                      {categoryName}
                    </Link>
                  ) : (
                    <span className="text-stone-600">{categoryName}</span>
                  )}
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
                    {formatDateTime(showcase.createdAt, locale)}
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

          <Card title={t('detail.images')}>
            <ul className="mt-4 grid gap-4 sm:grid-cols-2">
              {[
                {
                  key: 'before',
                  label: t('detail.beforeImage'),
                  url: showcase.beforeImageUrl,
                },
                {
                  key: 'after',
                  label: t('detail.afterImage'),
                  url: showcase.afterImageUrl,
                },
              ].map((image, index) => (
                <li key={image.key}>
                  <figure>
                    <a
                      href={image.url}
                      target="_blank"
                      rel="noreferrer"
                      className="block overflow-hidden rounded-2xl border border-stone-200 bg-stone-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={image.url}
                        alt={t('detail.imageAlt', {
                          number: index + 1,
                          name: showcaseName,
                        })}
                        loading="lazy"
                        className="h-64 w-full object-contain"
                      />
                    </a>
                    <figcaption className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500">
                      <span>{image.label}</span>
                      <a
                        href={image.url}
                        target="_blank"
                        rel="noreferrer"
                        className="rounded font-medium text-brand-700 hover:text-brand-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
                      >
                        {t('detail.openImage')}
                      </a>
                    </figcaption>
                  </figure>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </Container>
    </main>
  );
}
