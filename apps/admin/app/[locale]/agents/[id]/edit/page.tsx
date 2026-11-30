import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { prisma } from '@colina/db';
import { Container } from '@colina/ui';
import { Breadcrumbs } from '@/components/breadcrumbs';
import { AgentForm } from '@/components/agent-form';
import { DeleteButton } from '@/components/delete-button';
import { deleteAgent } from '@/lib/actions/agents';
import { sectionMetadata } from '@/lib/metadata';
import { guardPage } from '@/lib/page-guard';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return sectionMetadata(locale, 'Agents', 'form.editTitle');
}

type Props = {
  params: Promise<{ id: string }>;
};

export default async function EditAgentPage({ params }: Props) {
  await guardPage('agents:write');
  const { id } = await params;
  const locale = await getLocale();
  const nav = await getTranslations('Nav');
  const common = await getTranslations('Common');
  const agent = await prisma.agent.findUnique({ where: { id } });
  if (!agent) {
    notFound();
  }

  const name =
    locale === 'ar'
      ? agent.countryAr || agent.countryEn
      : agent.countryEn || agent.countryAr;

  return (
    <main id="main-content" tabIndex={-1} className="outline-none">
      <Container className="max-w-5xl py-10">
        <Breadcrumbs
          sectionHref="/agents"
          sectionLabel={nav('agents')}
          current={common('editNamed', { name })}
        />
        <AgentForm
          mode="edit"
          agentId={agent.id}
          defaultValues={{
            countryAr: agent.countryAr,
            countryEn: agent.countryEn,
            // Legacy rows predate names: the form starts them empty and the
            // schema asks for a name on the next save.
            nameAr: agent.nameAr ?? '',
            nameEn: agent.nameEn ?? '',
            websiteUrl: agent.websiteUrl ?? '',
            logoUrl: agent.logoUrl ?? '',
            cityAr: agent.cityAr ?? '',
            cityEn: agent.cityEn ?? '',
            addressAr: agent.addressAr ?? '',
            addressEn: agent.addressEn ?? '',
            phone: agent.phone ?? '',
            email: agent.email ?? '',
            isPublished: agent.isPublished,
          }}
        />
        <DeleteButton
          itemName={
            locale === 'ar'
              ? agent.countryAr || agent.countryEn
              : agent.countryEn || agent.countryAr
          }
          redirectTo="/agents"
          onDelete={deleteAgent.bind(null, agent.id)}
        />
      </Container>
    </main>
  );
}
