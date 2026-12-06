import type { Metadata } from 'next';
import { hasLocale } from 'next-intl';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { redirect } from '@/i18n/navigation';
import { routing } from '@/i18n/routing';
import { getVerifiedAdminSession } from '@/lib/admin-action';
import { AuthShell } from '@/components/auth-shell';
import { LoginForm } from '@/components/login-form';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }
  const t = await getTranslations({ locale, namespace: 'Auth' });
  return { title: t('login.title'), description: t('login.description') };
}

export default async function LoginPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }

  const t = await getTranslations('Auth');
  const session = await getVerifiedAdminSession();
  if (session) {
    redirect({ href: '/', locale });
  }

  return (
    <AuthShell title={t('login.heading')}>
      <LoginForm />
    </AuthShell>
  );
}
