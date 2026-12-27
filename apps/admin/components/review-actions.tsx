'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { useRouter } from '@/i18n/navigation';
import {
  approveCategory,
  approveMachine,
  approveMaintenanceCategory,
  approveMaintenanceShowcase,
  rejectCategory,
  rejectMachine,
  rejectMaintenanceCategory,
  rejectMaintenanceShowcase,
} from '@/lib/actions/review';
import { ConfirmDialog } from './confirm-dialog';
import { Icon } from './icons';

// Stage 5c: the two decisions on a review detail page, plus the edit link the
// page itself renders. Success returns to the matching queue tab with a
// banner; a stale/non-pending row (published, edited or deleted meanwhile)
// leaves the database untouched and shows the friendly explanation.
export type ReviewKind =
  | 'machine'
  | 'category'
  | 'maintenance-category'
  | 'maintenance-showcase';

const TAB_BY_KIND: Record<ReviewKind, string> = {
  machine: 'machines',
  category: 'categories',
  'maintenance-category': 'maintenance-categories',
  'maintenance-showcase': 'maintenance-showcases',
};

export function ReviewActions({
  kind,
  id,
  name,
}: {
  kind: ReviewKind;
  id: string;
  /** Current-language name, used in both dialogs. */
  name: string;
}) {
  const t = useTranslations('Review');
  const common = useTranslations('Common');
  const router = useRouter();
  const [approveOpen, setApproveOpen] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [approveError, setApproveError] = useState<string | null>(null);
  const [rejectError, setRejectError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const tab = TAB_BY_KIND[kind];

  function errorText(
    result: {
      error: string;
      machineCount?: number;
      itemCount?: number;
    },
    fallback: string
  ): string {
    if (result.error === 'not_pending') {
      return t('errors.notPending');
    }
    if (result.error === 'has_machines') {
      return t('errors.hasMachines', { count: result.machineCount ?? 0 });
    }
    if (result.error === 'has_items') {
      return t('errors.hasItems', { count: result.itemCount ?? 0 });
    }
    if (result.error === 'unauthorized') {
      return common('errors.forbidden');
    }
    if (result.error === 'not_found') {
      return common('errors.notFound');
    }
    return fallback;
  }

  async function onApprove() {
    setApproveError(null);
    setBusy(true);
    const result =
      kind === 'machine'
        ? await approveMachine(id)
        : kind === 'category'
          ? await approveCategory(id)
          : kind === 'maintenance-category'
            ? await approveMaintenanceCategory(id)
            : await approveMaintenanceShowcase(id);
    setBusy(false);
    if (result.ok) {
      router.push(`/review?tab=${tab}&approved=1`);
      router.refresh();
      return;
    }
    setApproveError(errorText(result, common('errors.updateFailed')));
  }

  async function onReject() {
    setRejectError(null);
    setBusy(true);
    const result =
      kind === 'machine'
        ? await rejectMachine(id)
        : kind === 'category'
          ? await rejectCategory(id)
          : kind === 'maintenance-category'
            ? await rejectMaintenanceCategory(id)
            : await rejectMaintenanceShowcase(id);
    setBusy(false);
    if (result.ok) {
      router.push(`/review?tab=${tab}&rejected=1`);
      router.refresh();
      return;
    }
    setRejectError(errorText(result, common('errors.deleteFailed')));
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" onClick={() => setApproveOpen(true)}>
          <Icon name="check" className="me-2 h-4 w-4" />
          {t('actions.approve')}
        </Button>
        <Button
          type="button"
          variant="secondary"
          onClick={() => setRejectOpen(true)}
        >
          <Icon name="trash" className="me-2 h-4 w-4" />
          {t('actions.reject')}
        </Button>
      </div>

      <ConfirmDialog
        open={approveOpen}
        title={t('actions.approveTitle')}
        message={t('actions.approveMessage', { name })}
        confirmLabel={t('actions.approve')}
        cancelLabel={common('cancel')}
        busy={busy}
        busyLabel={t('actions.approving')}
        error={approveError}
        icon="check"
        tone="brand"
        onConfirm={onApprove}
        onClose={() => {
          setApproveOpen(false);
          setApproveError(null);
        }}
      />

      <ConfirmDialog
        open={rejectOpen}
        title={t('actions.rejectTitle')}
        message={t('actions.rejectMessage', { name })}
        confirmLabel={t('actions.reject')}
        cancelLabel={common('cancel')}
        busy={busy}
        busyLabel={t('actions.rejecting')}
        error={rejectError}
        onConfirm={onReject}
        onClose={() => {
          setRejectOpen(false);
          setRejectError(null);
        }}
      />
    </>
  );
}
