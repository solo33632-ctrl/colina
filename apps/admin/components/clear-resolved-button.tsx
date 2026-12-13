'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { useRouter } from '@/i18n/navigation';
import { clearResolvedErrors } from '@/lib/actions/errors';
import { ConfirmDialog } from './confirm-dialog';

// Clears every resolved row in one audited call. The count comes from the
// server page so the confirmation names the real number.
export function ClearResolvedButton({ count }: { count: number }) {
  const t = useTranslations('Errors');
  const common = useTranslations('Common');
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleConfirm() {
    setError(null);
    setBusy(true);
    const result = await clearResolvedErrors();
    setBusy(false);

    if (!result.ok) {
      setError(
        result.error === 'unauthorized'
          ? common('errors.sessionExpired')
          : common('errors.deleteFailed')
      );
      return;
    }

    setOpen(false);
    router.refresh();
  }

  return (
    <>
      <Button
        type="button"
        variant="secondary"
        className="border-red-300 text-red-700 hover:bg-red-50"
        onClick={() => {
          setError(null);
          setOpen(true);
        }}
      >
        {t('actions.clearResolved', { count })}
      </Button>
      <ConfirmDialog
        open={open}
        title={t('confirm.clearTitle')}
        message={t('confirm.clearMessage', { count })}
        confirmLabel={t('actions.clearResolvedConfirm')}
        cancelLabel={common('cancel')}
        busy={busy}
        busyLabel={common('deleting')}
        error={error}
        onConfirm={handleConfirm}
        onClose={() => {
          setOpen(false);
          setError(null);
        }}
      />
    </>
  );
}
