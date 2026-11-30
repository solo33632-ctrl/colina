import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { prisma } from '@colina/db';
import { getLocale, getTranslations } from 'next-intl/server';
import { Container } from '@colina/ui';
import { Breadcrumbs } from '@/components/breadcrumbs';
import { DeleteMachineButton } from '@/components/delete-machine-button';
import { MachineForm } from '@/components/machine-form';
import { sectionMetadata } from '@/lib/metadata';
import { canModifyEntity } from '@/lib/permissions';
import { guardPage } from '@/lib/page-guard';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return sectionMetadata(locale, 'Machines', 'form.editTitle');
}

type Props = {
  params: Promise<{ id: string }>;
};

export default async function EditMachinePage({ params }: Props) {
  const session = await guardPage('machines:write');
  const { id } = await params;
  const locale = await getLocale();
  const nav = await getTranslations('Nav');
  const common = await getTranslations('Common');
  const [machine, categories, machines] = await Promise.all([
    prisma.machine.findUnique({
      where: { id },
      include: {
        images: { orderBy: { position: 'asc' } },
        relatedMachines: { select: { id: true } },
      },
    }),
    prisma.machineCategory.findMany({ orderBy: { nameEn: 'asc' } }),
    prisma.machine.findMany({
      where:
        session.user.role === 'EDITOR'
          ? { createdById: session.user.id }
          : undefined,
      orderBy: { nameEn: 'asc' },
    }),
  ]);
  if (!machine) {
    notFound();
  }
  // A guessed id for another owner's machine behaves exactly like a missing
  // row: the edit page never renders, and no form/delete control is exposed.
  if (!canModifyEntity(session, machine)) {
    notFound();
  }

  const name =
    locale === 'ar'
      ? machine.nameAr || machine.nameEn
      : machine.nameEn || machine.nameAr;

  return (
    <main id="main-content" tabIndex={-1} className="outline-none">
      <Container className="max-w-5xl py-10">
        <Breadcrumbs
          sectionHref="/machines"
          sectionLabel={nav('machines')}
          current={common('editNamed', { name })}
        />
        <MachineForm
          mode="edit"
          machineId={machine.id}
          categories={categories}
          machines={machines}
          canPublish={session.user.role === 'SUPER_ADMIN'}
          defaultValues={{
            nameAr: machine.nameAr,
            nameEn: machine.nameEn,
            slug: machine.slug,
            categoryId: machine.categoryId,
            shortDescriptionAr: machine.shortDescriptionAr,
            shortDescriptionEn: machine.shortDescriptionEn,
            descriptionAr: machine.descriptionAr,
            descriptionEn: machine.descriptionEn,
            specsAr: machine.specsAr,
            specsEn: machine.specsEn,
            datasheetUrl: machine.datasheetUrl ?? '',
            images: machine.images.map((image) => ({
              url: image.url,
              position: image.position,
            })),
            relatedIds: machine.relatedMachines.map((related) => related.id),
            isPublished: machine.isPublished,
          }}
        />
        <DeleteMachineButton
          machineId={machine.id}
          itemName={
            locale === 'ar'
              ? machine.nameAr || machine.nameEn
              : machine.nameEn || machine.nameAr
          }
        />
      </Container>
    </main>
  );
}
