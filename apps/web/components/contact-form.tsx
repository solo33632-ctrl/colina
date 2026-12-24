'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Button, Card } from '@colina/ui';
import { Field, inputClasses } from './form-fields';
import {
  contactInputSchema,
  HONEYPOT_FIELD,
  type ContactInput,
} from '@/lib/schemas';

// Client-side validation mirrors the server (same rules via the shared
// factory). Submission itself is handled by `/api/contact` (Phase 8).
export function ContactForm() {
  const t = useTranslations('Contact');
  const [status, setStatus] = useState<'idle' | 'success' | 'error'>('idle');

  const schema = useMemo(
    () =>
      contactInputSchema({
        name: t('nameError'),
        email: t('emailError'),
        phone: t('phoneError'),
        message: t('messageError'),
      }),
    [t]
  );

  type FormValues = ContactInput;

  const {
    register,
    handleSubmit,
    reset,
    setFocus,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: '',
      email: '',
      phone: '',
      message: '',
      [HONEYPOT_FIELD]: '',
    },
  });

  // Document order, so a failed submit lands on the first field the visitor
  // would reach when reading the form rather than an arbitrary error key.
  const FIELD_ORDER = ['name', 'email', 'phone', 'message'] as const;

  function onInvalid(formErrors: typeof errors) {
    const firstInvalid = FIELD_ORDER.find((field) => formErrors[field]);
    if (firstInvalid) {
      setFocus(firstInvalid);
    }
  }

  async function onSubmit(values: FormValues) {
    setStatus('idle');
    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(values),
      });
      if (!res.ok) {
        setStatus('error');
        return;
      }
      reset();
      setStatus('success');
    } catch {
      setStatus('error');
    }
  }

  return (
    <div data-testid="contact-form-card" className="h-full">
      <Card className="flex h-full flex-col">
        <h2 className="text-lg font-semibold text-stone-900">
          {t('formHeading')}
        </h2>
        <p className="mt-1 text-sm text-stone-600">{t('formHelper')}</p>

        <form
          onSubmit={handleSubmit(onSubmit, onInvalid)}
          noValidate
          className="mt-5 flex flex-1 flex-col gap-4 text-start"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              id="contact-name"
              label={t('nameLabel')}
              error={errors.name?.message}
            >
              <input
                id="contact-name"
                type="text"
                autoComplete="name"
                required
                aria-invalid={errors.name ? true : undefined}
                aria-describedby={
                  errors.name ? 'contact-name-error' : undefined
                }
                className={inputClasses}
                {...register('name')}
              />
            </Field>
            <Field
              id="contact-email"
              label={t('emailLabel')}
              error={errors.email?.message}
            >
              <input
                id="contact-email"
                type="email"
                autoComplete="email"
                required
                aria-invalid={errors.email ? true : undefined}
                aria-describedby={
                  errors.email ? 'contact-email-error' : undefined
                }
                className={inputClasses}
                {...register('email')}
              />
            </Field>
          </div>
          <Field
            id="contact-phone"
            label={t('phoneLabel')}
            error={errors.phone?.message}
          >
            <input
              id="contact-phone"
              type="tel"
              autoComplete="tel"
              required
              aria-invalid={errors.phone ? true : undefined}
              aria-describedby={
                errors.phone ? 'contact-phone-error' : undefined
              }
              className={inputClasses}
              {...register('phone')}
            />
          </Field>
          <Field
            id="contact-message"
            label={t('messageLabel')}
            error={errors.message?.message}
          >
            <textarea
              id="contact-message"
              rows={4}
              required
              aria-invalid={errors.message ? true : undefined}
              aria-describedby={
                errors.message ? 'contact-message-error' : undefined
              }
              className={inputClasses}
              {...register('message')}
            />
          </Field>
          {/* Honeypot: visually hidden (not display:none), skipped by keyboard
              and screen readers. Bots that fill it get a fake success server-side.
              `sr-only` rather than a hardcoded off-screen offset: `left` is a
              physical edge, so a negative `left` on an RTL page extends the
              document ~10000px to the left and the whole page scrolls sideways. */}
          <div aria-hidden="true" className="sr-only">
            <input
              tabIndex={-1}
              autoComplete="off"
              {...register(HONEYPOT_FIELD)}
            />
          </div>
          <div
            aria-live="polite"
            aria-atomic="true"
            className="min-h-5 text-sm font-medium"
          >
            {status === 'success' ? (
              <p className="text-brand-800">{t('submitSuccess')}</p>
            ) : null}
            {status === 'error' ? (
              <p className="text-red-700">{t('submitError')}</p>
            ) : null}
          </div>
          <div className="mt-auto flex sm:justify-end">
            <Button
              type="submit"
              disabled={isSubmitting}
              className="w-full sm:w-auto"
            >
              {t('submitLabel')}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
