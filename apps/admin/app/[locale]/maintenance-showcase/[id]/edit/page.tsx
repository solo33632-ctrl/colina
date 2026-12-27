import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { prisma } from '@colina/db';
import { Container } from '@colina/ui';
import { Breadcrumbs } from '@/components/breadcrumbs';
import { DeleteButton } from '@/components/delete-button';
import { ShowcaseForm } from '@/components/showcase-form';
import { deleteShowcase } from '@/lib/actions/showcase';
import { sectionMetadata } from '@/lib/metadata';
import { canModifyOwnedDraft } from '@/lib/permissions';
import { guardPage } from '@/lib/page-guard';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return sectionMetadata(locale, 'MaintenanceShowcase', 'form.editTitle');
}

type Props = {
  params: Promise<{ id: string }>;
};

export default async function EditMaintenanceShowcasePage({ params }: Props) {
  const session = await guardPage('maintenance-showcase:write');
  const { id } = await params;
  const locale = await getLocale();
  const nav = await getTranslations('Nav');
  const common = await getTranslations('Common');
  const [showcase, categories] = await Promise.all([
    prisma.maintenanceShowcase.findUnique({
      where: { id },
    }),
    prisma.maintenanceCategory.findMany({
      orderBy: [{ sortOrder: 'asc' }, { nameEn: 'asc' }],
      select: { id: true, nameEn: true, nameAr: true },
    }),
  ]);
  if (!showcase) {
    notFound();
  }
  // Stage 7b: an editor may open only its own still-unpublished draft. A
  // published own row or someone else's row looks like a missing row.
  if (!canModifyOwnedDraft(session, showcase)) {
    notFound();
  }

  const name =
    locale === 'ar'
      ? showcase.nameAr || showcase.nameEn
      : showcase.nameEn || showcase.nameAr;

  return (
    <main id="main-content" tabIndex={-1} className="outline-none">
      <Container className="max-w-5xl py-10">
        <Breadcrumbs
          sectionHref="/maintenance-showcase"
          sectionLabel={nav('maintenanceShowcase')}
          current={common('editNamed', { name })}
        />
        <ShowcaseForm
          mode="edit"
          showcaseId={showcase.id}
          categories={categories}
          canPublish={session.user.role === 'SUPER_ADMIN'}
          defaultValues={{
            nameAr: showcase.nameAr,
            nameEn: showcase.nameEn,
            // Rows created before categories existed start unselected; the
            // schema refuses to save until the admin picks a line.
            categoryId: showcase.categoryId ?? '',
            descriptionAr: showcase.descriptionAr ?? '',
            descriptionEn: showcase.descriptionEn ?? '',
            beforeImageUrl: showcase.beforeImageUrl,
            afterImageUrl: showcase.afterImageUrl,
            isPublished: showcase.isPublished,
          }}
        />
        <DeleteButton
          itemName={
            locale === 'ar'
              ? showcase.nameAr || showcase.nameEn
              : showcase.nameEn || showcase.nameAr
          }
          redirectTo="/maintenance-showcase"
          onDelete={deleteShowcase.bind(null, showcase.id)}
        />
      </Container>
    </main>
  );
}
