'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMemo, useState } from 'react';
import { signIn } from 'next-auth/react';
import { useTranslations } from 'next-intl';
import { useForm } from 'react-hook-form';
import { Button } from '@colina/ui';
import { Field, inputClasses } from './form-fields';
import { useRouter } from '@/i18n/navigation';
import { loginInputSchema } from '@/lib/schemas';

export function LoginForm() {
  const t = useTranslations('Auth');
  const router = useRouter();
  const [status, setStatus] = useState<'idle' | 'error'>('idle');

  const schema = useMemo(
    () =>
      loginInputSchema({
        email: t('validation.email'),
        password: t('validation.password'),
      }),
    [t]
  );

  type FormValues = { email: string; password: string };

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { email: '', password: '' },
  });

  async function onSubmit(values: FormValues) {
    setStatus('idle');
    // Generic failure either way: never reveal whether the email exists.
    const res = await signIn('credentials', {
      email: values.email,
      password: values.password,
      redirect: false,
    });
    if (!res || !res.ok) {
      setStatus('error');
      return;
    }
    // The locale-aware router keeps the admin in the language it was
    // signed in from.
    router.push('/');
    router.refresh();
  }

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      noValidate
      className="grid gap-5 text-start"
    >
      <Field
        id="login-email"
        label={t('login.email')}
        error={errors.email?.message}
      >
        <input
          id="login-email"
          type="email"
          autoComplete="email"
          className={inputClasses}
          aria-invalid={errors.email ? true : undefined}
          aria-describedby={errors.email ? 'login-email-error' : undefined}
          {...register('email')}
        />
      </Field>
      <Field
        id="login-password"
        label={t('login.password')}
        error={errors.password?.message}
      >
        <input
          id="login-password"
          type="password"
          autoComplete="current-password"
          className={inputClasses}
          aria-invalid={errors.password ? true : undefined}
          aria-describedby={
            errors.password ? 'login-password-error' : undefined
          }
          {...register('password')}
        />
      </Field>
      {status === 'error' ? (
        <p role="alert" className="text-sm font-medium text-red-700">
          {t('login.invalid')}
        </p>
      ) : null}
      <div>
        <Button type="submit" disabled={isSubmitting}>
          {t('login.submit')}
        </Button>
      </div>
    </form>
  );
}
