'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { useRouter } from '@/i18n/navigation';
import { deleteError, reopenError, resolveError } from '@/lib/actions/errors';
import { ConfirmDialog } from './confirm-dialog';

type PendingAction = 'resolve' | 'reopen' | 'delete';

// One row's two destructive-ish actions. Each opens the shared confirm dialog
// before calling its Server Action; the action itself re-checks the capability
// and writes the audit row.
export function ErrorRowActions({
  id,
  route,
  resolved,
}: {
  id: string;
  route: string;
  resolved: boolean;
}) {
  const t = useTranslations('Errors');
  const common = useTranslations('Common');
  const router = useRouter();
  const [pending, setPending] = useState<PendingAction | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const action = pending ?? 'resolve';

  async function handleConfirm() {
    setError(null);
    setBusy(true);
    const result =
      action === 'delete'
        ? await deleteError({ id })
        : action === 'reopen'
          ? await reopenError({ id })
          : await resolveError({ id });
    setBusy(false);

    if (!result.ok) {
      setError(
        result.error === 'unauthorized'
          ? common('errors.sessionExpired')
          : result.error === 'not_found'
            ? common('errors.notFound')
            : action === 'delete'
              ? common('errors.deleteFailed')
              : common('errors.updateFailed')
      );
      return;
    }

    setPending(null);
    router.refresh();
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {resolved ? (
        <Button
          type="button"
          variant="secondary"
          size="sm"
          aria-label={t('actions.reopenAria', { route })}
          onClick={() => {
            setError(null);
            setPending('reopen');
          }}
        >
          {t('actions.reopen')}
        </Button>
      ) : (
        <Button
          type="button"
          variant="secondary"
          size="sm"
          aria-label={t('actions.resolveAria', { route })}
          onClick={() => {
            setError(null);
            setPending('resolve');
          }}
        >
          {t('actions.resolve')}
        </Button>
      )}
      <Button
        type="button"
        variant="secondary"
        size="sm"
        className="border-red-300 text-red-700 hover:bg-red-50"
        aria-label={t('actions.deleteAria', { route })}
        onClick={() => {
          setError(null);
          setPending('delete');
        }}
      >
        {t('actions.delete')}
      </Button>

      <ConfirmDialog
        open={pending !== null}
        title={
          action === 'delete'
            ? t('confirm.deleteTitle')
            : action === 'reopen'
              ? t('confirm.reopenTitle')
              : t('confirm.resolveTitle')
        }
        message={
          action === 'delete'
            ? t('confirm.deleteMessage')
            : action === 'reopen'
              ? t('confirm.reopenMessage')
              : t('confirm.resolveMessage')
        }
        confirmLabel={t(`actions.${action}`)}
        cancelLabel={common('cancel')}
        busy={busy}
        busyLabel={common('saving')}
        error={error}
        onConfirm={handleConfirm}
        onClose={() => {
          setPending(null);
          setError(null);
        }}
      />
    </div>
  );
}
