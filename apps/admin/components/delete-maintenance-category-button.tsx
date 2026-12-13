'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { useRouter } from '@/i18n/navigation';
import { ConfirmDialog } from './confirm-dialog';
import { Icon } from './icons';
import { deleteMaintenanceCategory } from '@/lib/actions/maintenance-categories';

type DeleteMaintenanceCategoryButtonProps = {
  categoryId: string;
  itemCount: number;
  /** Names the category in the dialog and in the button's accessible name. */
  itemName: string;
  /** Small, unwrapped variant for the list table's actions column. */
  compact?: boolean;
};

export function DeleteMaintenanceCategoryButton({
  categoryId,
  itemCount,
  itemName,
  compact = false,
}: DeleteMaintenanceCategoryButtonProps) {
  const t = useTranslations('MaintenanceCategories');
  const common = useTranslations('Common');
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onDelete() {
    setError(null);
    setBusy(true);
    const result = await deleteMaintenanceCategory(categoryId);
    setBusy(false);
    if (result.ok) {
      router.push('/maintenance-categories');
      router.refresh();
      return;
    }
    setError(
      result.error === 'has_items'
        ? t('delete.hasItems', {
            count: result.itemCount ?? itemCount,
          })
        : common('errors.deleteFailed')
    );
  }

  return (
    <>
      {/* The edit pages render this under the form and rely on the margin it
          had before it became a row action in the list tables. */}
      <div className={compact ? '' : 'mt-6'}>
        <Button
          type="button"
          variant="secondary"
          size={compact ? 'sm' : 'md'}
          aria-label={common('deleteItem', { name: itemName })}
          onClick={() => setOpen(true)}
        >
          <Icon name="trash" className="me-2 h-4 w-4" />
          {common('delete')}
        </Button>
      </div>
      <ConfirmDialog
        open={open}
        title={common('delete')}
        message={common('deleteNamed', { name: itemName })}
        confirmLabel={common('delete')}
        cancelLabel={common('cancel')}
        busy={busy}
        busyLabel={common('deleting')}
        error={error}
        onConfirm={onDelete}
        onClose={() => {
          setOpen(false);
          setError(null);
        }}
      />
    </>
  );
}
