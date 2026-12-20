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
import { formatDateTime } from '@/lib/format';
import { sectionMetadata } from '@/lib/metadata';
import { guardPage } from '@/lib/page-guard';
import {
  hasMissingTranslations,
  findMissingMachineTranslations,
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

export default async function ReviewMachinePage({ params }: Props) {
  await guardPage('review:manage');
  const { id } = await params;
  const locale = (await getLocale()) as 'ar' | 'en';
  const t = await getTranslations('Review');
  const common = await getTranslations('Common');

  const machine = await prisma.machine.findFirst({
    where: { id, ...awaitingReviewWhere },
    include: {
      category: {
        select: {
          id: true,
          nameEn: true,
          nameAr: true,
          isPublished: true,
        },
      },
      createdBy: { select: { name: true, email: true } },
      images: {
        select: { id: true, url: true, position: true },
        orderBy: { position: 'asc' },
      },
      relatedMachines: {
        select: { id: true, nameEn: true, nameAr: true },
        orderBy: { nameEn: 'asc' },
      },
    },
  });

  if (!machine) {
    notFound();
  }

  const lastEdit = await loadLastReviewEdit(
    `Machine:${machine.slug}`,
    'MACHINE_UPDATE'
  );

  const name = (row: { nameEn: string; nameAr: string }) =>
    locale === 'ar' ? row.nameAr || row.nameEn : row.nameEn || row.nameAr;

  const categoryName =
    locale === 'ar'
      ? machine.category.nameAr || machine.category.nameEn
      : machine.category.nameEn || machine.category.nameAr;

  const submitterName =
    machine.createdBy?.name?.trim() ||
    machine.createdBy?.email ||
    common('none');
  const submitterEmail =
    machine.createdBy?.email && machine.createdBy.email !== submitterName
      ? machine.createdBy.email
      : null;
  const lastEditorName = lastEdit?.name?.trim() || lastEdit?.email || null;
  const lastEditorEmail =
    lastEdit?.email && lastEdit.email !== lastEditorName
      ? lastEdit.email
      : null;

  const machineName = name(machine);
  const categoryHref = machine.category.isPublished
    ? `/categories/${machine.category.id}/edit`
    : `/review/categories/${machine.category.id}`;

  const missingTranslations = findMissingMachineTranslations(machine);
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
          sectionHref="/review"
          sectionLabel={t('heading')}
          current={machineName}
        />

        <div className="mt-6 flex flex-wrap items-start justify-between gap-4">
          <div>
            <StatusPill tone="warning">{t('status')}</StatusPill>
            <p className="mt-2 text-sm text-stone-500">
              {t('detail.machineIntro')}
            </p>
          </div>
          <Button href={`/machines/${machine.id}/edit`} variant="secondary">
            {t('actions.edit')}
          </Button>
          <ReviewActions kind="machine" id={machine.id} name={machineName} />
        </div>

        {!machine.category.isPublished ? (
          <section className="mt-6 rounded-3xl border border-amber-300 bg-amber-50 p-6">
            <h2 className="text-lg font-semibold tracking-tight text-amber-950">
              {t('detail.draftCategoryTitle')}
            </h2>
            <p className="mt-1 max-w-3xl text-sm leading-relaxed text-amber-900">
              {t('detail.draftCategoryWarning')}
            </p>
            <Link
              href={`/review/categories/${machine.category.id}`}
              className="mt-3 inline-block rounded text-sm font-medium text-amber-950 underline underline-offset-4 hover:text-amber-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
            >
              {t('detail.reviewCategory')}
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
            name={machine.nameAr}
            shortDescriptionLabel={t('detail.shortDescription')}
            shortDescription={machine.shortDescriptionAr}
            descriptionLabel={t('detail.description')}
            description={machine.descriptionAr}
            specsLabel={t('detail.specs')}
            specs={machine.specsAr}
            emptyLabel={common('none')}
          />
          <ReviewContentCard
            title={common('sectionEnglish')}
            nameLabel={t('detail.name')}
            name={machine.nameEn}
            shortDescriptionLabel={t('detail.shortDescription')}
            shortDescription={machine.shortDescriptionEn}
            descriptionLabel={t('detail.description')}
            description={machine.descriptionEn}
            specsLabel={t('detail.specs')}
            specs={machine.specsEn}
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
                  {machine.slug}
                </dd>
              </div>
              <div>
                <dt className="font-medium text-stone-500">
                  {t('detail.category')}
                </dt>
                <dd className="mt-1">
                  <Link
                    href={categoryHref}
                    className="rounded font-medium text-brand-700 hover:text-brand-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
                  >
                    {categoryName}
                  </Link>
                </dd>
              </div>
              <div>
                <dt className="font-medium text-stone-500">
                  {t('detail.datasheet')}
                </dt>
                <dd className="mt-1">
                  {machine.datasheetUrl ? (
                    <a
                      href={machine.datasheetUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded font-medium text-brand-700 underline underline-offset-2 hover:text-brand-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
                    >
                      {t('detail.datasheet')}
                    </a>
                  ) : (
                    <span className="text-stone-600">
                      {t('detail.noDatasheet')}
                    </span>
                  )}
                </dd>
              </div>
              <div>
                <dt className="font-medium text-stone-500">
                  {t('detail.featured')}
                </dt>
                <dd className="mt-1 text-stone-800">
                  {machine.featured ? t('detail.yes') : t('detail.no')}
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
                    {formatDateTime(machine.createdAt, locale)}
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
              <div>
                <dt className="font-medium text-stone-500">
                  {t('detail.relatedMachines')}
                </dt>
                <dd className="mt-1">
                  {machine.relatedMachines.length > 0 ? (
                    <ul className="space-y-1">
                      {machine.relatedMachines.map((related) => (
                        <li key={related.id}>
                          <Link
                            href={`/machines/${related.id}/edit`}
                            className="rounded font-medium text-brand-700 hover:text-brand-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
                          >
                            {name(related)}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <span className="text-stone-600">{common('none')}</span>
                  )}
                </dd>
              </div>
            </dl>
          </Card>

          <Card
            title={t('detail.images')}
            description={t('detail.imagesCount', {
              count: machine.images.length,
            })}
          >
            {machine.images.length === 0 ? (
              <p className="mt-4 text-sm text-stone-600">
                {t('detail.noImages')}
              </p>
            ) : (
              <ul className="mt-4 grid gap-4 sm:grid-cols-2">
                {machine.images.map((image, index) => (
                  <li key={image.id}>
                    <figure>
                      <a
                        href={image.url}
                        target="_blank"
                        rel="noreferrer"
                        className="block overflow-hidden rounded-2xl border border-stone-200 bg-stone-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
                      >
                        {/* Plain <img>: uploads are absolute Cloudinary URLs,
                            so next/image would need remotePatterns for no
                            benefit on an internal preview. */}
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={image.url}
                          alt={t('detail.imageAlt', {
                            number: index + 1,
                            name: machineName,
                          })}
                          loading="lazy"
                          className="h-64 w-full object-contain"
                        />
                      </a>
                      <figcaption className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500">
                        <span>
                          {t('detail.imageNumber', { number: index + 1 })}
                        </span>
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
            )}
          </Card>
        </div>
      </Container>
    </main>
  );
}
