'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState } from 'react';
import { AdminThumb } from '@/components/admin-thumb';
import { PublishStatusBadge } from '@/components/publish-status-badge';
import { Button } from '@/components/ui/button';
import { useRouter } from '@/i18n/navigation';
import {
  deleteAdminUser,
  type DeleteAdminUserResult,
} from '@/lib/actions/users';
import { formatNumber } from '@/lib/format';
import type { UserContentPlan } from '@/lib/schemas';
import type {
  EditorCategory,
  EditorContent,
  EditorMachine,
  EditorMaintenanceCategory,
  EditorMaintenanceShowcase,
} from '@/lib/user-content';
import { inputClasses } from './form-fields';
import { trapDialogTab } from './dialog-focus';
import { Icon } from './icons';

type DeleteMode = 'account' | 'account_and_audit';
type ContentDecision = 'keep' | 'delete';

const choiceClasses = (selected: boolean, disabled = false) =>
  [
    'flex min-h-9 items-center gap-2 rounded-xl border px-3 text-sm font-medium transition-colors focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-brand-600',
    disabled
      ? 'cursor-not-allowed border-stone-200 bg-stone-50 text-stone-400'
      : selected
        ? 'cursor-pointer border-stone-400 bg-stone-100 text-stone-900'
        : 'cursor-pointer border-stone-200 bg-white text-stone-700 hover:bg-stone-50',
  ].join(' ');

const shortcutClasses =
  'rounded-lg px-2 py-1 text-xs font-medium text-brand-700 transition-colors hover:bg-brand-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent';

/**
 * Account deletion with the two explicit modes and, for editors, Stage 5d's
 * item-by-item content selection. Every rule shown here is re-checked by the
 * Server Action inside the deletion transaction; this dialog only decides
 * what to ask.
 */
export function DeleteUserButton({
  userId,
  email,
  content,
  initialOpen = false,
}: {
  userId: string;
  email: string;
  content: EditorContent;
  initialOpen?: boolean;
}) {
  const t = useTranslations('Users');
  const common = useTranslations('Common');
  const rawLocale = useLocale();
  const adminLocale = rawLocale as 'ar' | 'en';
  const isArabic = adminLocale === 'ar';
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const baseId = useId();
  const titleId = `${baseId}-title`;
  const descriptionId = `${baseId}-description`;
  const modeName = `${baseId}-mode`;
  const contentHeadingId = `${baseId}-content-heading`;
  const machinesHeadingId = `${baseId}-machines-heading`;
  const categoriesHeadingId = `${baseId}-categories-heading`;
  const maintenanceShowcasesHeadingId = `${baseId}-maintenance-showcases-heading`;
  const maintenanceCategoriesHeadingId = `${baseId}-maintenance-categories-heading`;
  const confirmEmailId = `${baseId}-confirm-email`;
  const [open, setOpen] = useState(initialOpen);
  const [mode, setMode] = useState<DeleteMode>('account');
  const [machineDecisions, setMachineDecisions] = useState<
    Record<string, ContentDecision>
  >({});
  const [machineImageRemovals, setMachineImageRemovals] = useState<
    Record<string, string[]>
  >({});
  const [categoryDecisions, setCategoryDecisions] = useState<
    Record<string, ContentDecision>
  >({});
  const [categoryImageRemovals, setCategoryImageRemovals] = useState<
    Record<string, boolean>
  >({});
  const [maintenanceShowcaseDecisions, setMaintenanceShowcaseDecisions] =
    useState<Record<string, ContentDecision>>({});
  const [maintenanceCategoryDecisions, setMaintenanceCategoryDecisions] =
    useState<Record<string, ContentDecision>>({});
  const [confirmEmail, setConfirmEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<DeleteAdminUserResult | null>(null);

  const displayName = (row: { nameEn: string; nameAr: string }) =>
    isArabic ? row.nameAr || row.nameEn : row.nameEn || row.nameAr;
  const number = (value: number) => formatNumber(value, adminLocale);

  const machineDecision = (id: string): ContentDecision =>
    machineDecisions[id] ?? 'keep';
  const categoryHasForeignMachine = (category: EditorCategory) =>
    category.machines.some((machine) => machine.createdById !== userId);
  const categoryHasKeptMachine = (category: EditorCategory) =>
    category.machines.some(
      (machine) =>
        machine.createdById === userId &&
        machineDecision(machine.id) !== 'delete'
    );
  const canDeleteCategory = (category: EditorCategory) =>
    !categoryHasForeignMachine(category) &&
    !categoryHasKeptMachine(category);
  const effectiveCategoryDecision = (category: EditorCategory): ContentDecision =>
    categoryDecisions[category.id] === 'delete' && canDeleteCategory(category)
      ? 'delete'
      : 'keep';

  const maintenanceShowcaseDecision = (id: string): ContentDecision =>
    maintenanceShowcaseDecisions[id] ?? 'keep';
  const maintenanceCategoryHasForeignShowcase = (
    category: EditorMaintenanceCategory
  ) => category.items.some((item) => item.createdById !== userId);
  const maintenanceCategoryHasKeptShowcase = (
    category: EditorMaintenanceCategory
  ) =>
    category.items.some(
      (item) =>
        item.createdById === userId &&
        maintenanceShowcaseDecision(item.id) !== 'delete'
    );
  const canDeleteMaintenanceCategory = (
    category: EditorMaintenanceCategory
  ) =>
    !maintenanceCategoryHasForeignShowcase(category) &&
    !maintenanceCategoryHasKeptShowcase(category);
  const effectiveMaintenanceCategoryDecision = (
    category: EditorMaintenanceCategory
  ): ContentDecision =>
    maintenanceCategoryDecisions[category.id] === 'delete' &&
    canDeleteMaintenanceCategory(category)
      ? 'delete'
      : 'keep';

  const deleteMachineIds = content.machines
    .filter((machine) => machineDecision(machine.id) === 'delete')
    .map((machine) => machine.id);
  const deleteCategoryIds = content.categories
    .filter((category) => effectiveCategoryDecision(category) === 'delete')
    .map((category) => category.id);
  const removeMachineImages = content.machines
    .filter((machine) => machineDecision(machine.id) === 'keep')
    .map((machine) => {
      const selected = machineImageRemovals[machine.id] ?? [];
      return {
        machineId: machine.id,
        imageIds: machine.images
          .filter((image) => selected.includes(image.id))
          .map((image) => image.id),
      };
    })
    .filter((group) => group.imageIds.length > 0);
  const removeCategoryImages = content.categories
    .filter(
      (category) =>
        effectiveCategoryDecision(category) === 'keep' &&
        categoryImageRemovals[category.id] &&
        category.image !== null
    )
    .map((category) => category.id);
  const deleteMaintenanceShowcaseIds = content.maintenanceShowcases
    .filter(
      (showcase) => maintenanceShowcaseDecision(showcase.id) === 'delete'
    )
    .map((showcase) => showcase.id);
  const deleteMaintenanceCategoryIds = content.maintenanceCategories
    .filter(
      (category) =>
        effectiveMaintenanceCategoryDecision(category) === 'delete'
    )
    .map((category) => category.id);

  const plan: UserContentPlan = {
    deleteMachineIds,
    deleteCategoryIds,
    deleteMaintenanceShowcaseIds,
    deleteMaintenanceCategoryIds,
    removeMachineImages,
    removeCategoryImages,
  };

  const deletedMachinesCount = deleteMachineIds.length;
  const keptMachinesCount = content.machines.length - deletedMachinesCount;
  const deletedCategoriesCount = deleteCategoryIds.length;
  const keptCategoriesCount =
    content.categories.length - deletedCategoriesCount;
  const deletedMaintenanceShowcasesCount =
    deleteMaintenanceShowcaseIds.length;
  const keptMaintenanceShowcasesCount =
    content.maintenanceShowcases.length - deletedMaintenanceShowcasesCount;
  const deletedMaintenanceCategoriesCount =
    deleteMaintenanceCategoryIds.length;
  const keptMaintenanceCategoriesCount =
    content.maintenanceCategories.length - deletedMaintenanceCategoriesCount;
  const removedImagesCount =
    removeMachineImages.reduce(
      (sum, group) => sum + group.imageIds.length,
      0
    ) + removeCategoryImages.length;
  const hasContentChanges =
    deletedMachinesCount > 0 ||
    deletedCategoriesCount > 0 ||
    deletedMaintenanceShowcasesCount > 0 ||
    deletedMaintenanceCategoriesCount > 0 ||
    removedImagesCount > 0;
  const needsEmail = mode === 'account_and_audit' || hasContentChanges;
  const deletableCategoryCount = content.categories.filter(
    canDeleteCategory
  ).length;
  const deletableMaintenanceCategoryCount = content.maintenanceCategories.filter(
    canDeleteMaintenanceCategory
  ).length;
  const hasMaintenanceContent =
    content.maintenanceShowcases.length > 0 ||
    content.maintenanceCategories.length > 0;

  const summaryParts = [
    t('deleteDialog.summaryDeleteMachines', {
      count: deletedMachinesCount,
      formatted: number(deletedMachinesCount),
    }),
    t('deleteDialog.summaryRemoveImages', {
      count: removedImagesCount,
      formatted: number(removedImagesCount),
    }),
    t('deleteDialog.summaryKeepMachines', {
      count: keptMachinesCount,
      formatted: number(keptMachinesCount),
    }),
  ];
  const baseSummaryText =
    content.categories.length > 0
      ? t('deleteDialog.summaryLineWithCategories', {
          deleteMachines: summaryParts[0],
          removeImages: summaryParts[1],
          keepMachines: summaryParts[2],
          deleteCategories: t('deleteDialog.summaryDeleteCategories', {
            count: deletedCategoriesCount,
            formatted: number(deletedCategoriesCount),
          }),
          keepCategories: t('deleteDialog.summaryKeepCategories', {
            count: keptCategoriesCount,
            formatted: number(keptCategoriesCount),
          }),
        })
      : t('deleteDialog.summaryLine', {
          deleteMachines: summaryParts[0],
          removeImages: summaryParts[1],
          keepMachines: summaryParts[2],
        });
  const summaryText = hasMaintenanceContent
    ? t('deleteDialog.summaryLineWithMaintenance', {
        base: baseSummaryText,
        deleteMachines: t('deleteDialog.summaryMaintenanceDeleteMachines', {
          count: deletedMaintenanceShowcasesCount,
          formatted: number(deletedMaintenanceShowcasesCount),
        }),
        keepMachines: t('deleteDialog.summaryMaintenanceKeepMachines', {
          count: keptMaintenanceShowcasesCount,
          formatted: number(keptMaintenanceShowcasesCount),
        }),
        deleteCategories: t(
          'deleteDialog.summaryMaintenanceDeleteCategories',
          {
            count: deletedMaintenanceCategoriesCount,
            formatted: number(deletedMaintenanceCategoriesCount),
          }
        ),
        keepCategories: t('deleteDialog.summaryMaintenanceKeepCategories', {
          count: keptMaintenanceCategoriesCount,
          formatted: number(keptMaintenanceCategoriesCount),
        }),
      })
    : baseSummaryText;

  function resetSelection() {
    setMachineDecisions({});
    setMachineImageRemovals({});
    setCategoryDecisions({});
    setCategoryImageRemovals({});
    setMaintenanceShowcaseDecisions({});
    setMaintenanceCategoryDecisions({});
  }

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }
    if (open) {
      if (!dialog.open) {
        returnFocusRef.current =
          document.activeElement instanceof HTMLElement
            ? document.activeElement
            : null;
        dialog.showModal();
      }
      return;
    }
    if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }
    function handleClose() {
      setOpen(false);
      setMode('account');
      resetSelection();
      setConfirmEmail('');
      setError(null);
      setResult(null);
      if (result) {
        router.refresh();
      }
      returnFocusRef.current?.focus();
    }
    dialog.addEventListener('close', handleClose);
    return () => dialog.removeEventListener('close', handleClose);
  }, [result, router]);

  function setMachineDecision(id: string, decision: ContentDecision) {
    setMachineDecisions((previous) => ({ ...previous, [id]: decision }));
    if (decision === 'delete') {
      setMachineImageRemovals((previous) =>
        previous[id]?.length ? { ...previous, [id]: [] } : previous
      );
      return;
    }
    // Keeping a machine makes every category that contains it undeletable;
    // drop any stale Delete choice so it cannot silently come back later.
    const affected = new Set(
      content.categories
        .filter((category) =>
          category.machines.some((machine) => machine.id === id)
        )
        .map((category) => category.id)
    );
    if (affected.size > 0) {
      setCategoryDecisions((previous) => {
        let changed = false;
        const next = { ...previous };
        for (const categoryId of affected) {
          if (next[categoryId] === 'delete') {
            next[categoryId] = 'keep';
            changed = true;
          }
        }
        return changed ? next : previous;
      });
    }
  }

  function setMaintenanceShowcaseDecision(
    id: string,
    decision: ContentDecision
  ) {
    setMaintenanceShowcaseDecisions((previous) => ({
      ...previous,
      [id]: decision,
    }));
    if (decision === 'delete') {
      return;
    }
    // Keeping a maintenance machine makes every maintenance category that
    // contains it undeletable; drop any stale Delete choice so it cannot
    // silently come back later.
    const affected = new Set(
      content.maintenanceCategories
        .filter((category) =>
          category.items.some((item) => item.id === id)
        )
        .map((category) => category.id)
    );
    if (affected.size > 0) {
      setMaintenanceCategoryDecisions((previous) => {
        let changed = false;
        const next = { ...previous };
        for (const categoryId of affected) {
          if (next[categoryId] === 'delete') {
            next[categoryId] = 'keep';
            changed = true;
          }
        }
        return changed ? next : previous;
      });
    }
  }

  function setMaintenanceCategoryDecision(
    category: EditorMaintenanceCategory,
    decision: ContentDecision
  ) {
    if (decision === 'delete' && !canDeleteMaintenanceCategory(category)) {
      return;
    }
    setMaintenanceCategoryDecisions((previous) => ({
      ...previous,
      [category.id]: decision,
    }));
  }

  function setCategoryDecision(category: EditorCategory, decision: ContentDecision) {
    if (decision === 'delete' && !canDeleteCategory(category)) {
      return;
    }
    setCategoryDecisions((previous) => ({
      ...previous,
      [category.id]: decision,
    }));
    if (decision === 'delete') {
      setCategoryImageRemovals((previous) =>
        previous[category.id]
          ? { ...previous, [category.id]: false }
          : previous
      );
    }
  }

  function selectAllMachines(deleteAll: boolean) {
    if (deleteAll) {
      const next: Record<string, ContentDecision> = {};
      for (const machine of content.machines) {
        next[machine.id] = 'delete';
      }
      setMachineDecisions(next);
      setMachineImageRemovals({});
      return;
    }
    setMachineDecisions({});
    setCategoryDecisions({});
  }

  function selectAllCategories(deleteAll: boolean) {
    if (!deleteAll) {
      setCategoryDecisions({});
      return;
    }
    setCategoryDecisions((previous) => {
      const next = { ...previous };
      for (const category of content.categories) {
        if (canDeleteCategory(category)) {
          next[category.id] = 'delete';
        }
      }
      return next;
    });
    const deletableIds = new Set(
      content.categories
        .filter(canDeleteCategory)
        .map((category) => category.id)
    );
    setCategoryImageRemovals((previous) => {
      let changed = false;
      const next = { ...previous };
      for (const categoryId of deletableIds) {
        if (next[categoryId]) {
          next[categoryId] = false;
          changed = true;
        }
      }
      return changed ? next : previous;
    });
  }

  function selectAllMaintenanceShowcases(deleteAll: boolean) {
    if (deleteAll) {
      const next: Record<string, ContentDecision> = {};
      for (const showcase of content.maintenanceShowcases) {
        next[showcase.id] = 'delete';
      }
      setMaintenanceShowcaseDecisions(next);
      return;
    }
    setMaintenanceShowcaseDecisions({});
    setMaintenanceCategoryDecisions({});
  }

  function selectAllMaintenanceCategories(deleteAll: boolean) {
    if (!deleteAll) {
      setMaintenanceCategoryDecisions({});
      return;
    }
    setMaintenanceCategoryDecisions((previous) => {
      const next = { ...previous };
      for (const category of content.maintenanceCategories) {
        if (canDeleteMaintenanceCategory(category)) {
          next[category.id] = 'delete';
        }
      }
      return next;
    });
  }

  function setMachineImageRemoval(
    machine: EditorMachine,
    imageId: string,
    remove: boolean
  ) {
    setMachineImageRemovals((previous) => {
      const current = previous[machine.id] ?? [];
      const next = remove
        ? current.includes(imageId)
          ? current
          : [...current, imageId]
        : current.filter((id) => id !== imageId);
      return { ...previous, [machine.id]: next };
    });
  }

  function setAllMachineImages(machine: EditorMachine, removeAll: boolean) {
    setMachineImageRemovals((previous) => ({
      ...previous,
      [machine.id]: removeAll ? machine.images.map((image) => image.id) : [],
    }));
  }

  async function submit() {
    setError(null);
    setBusy(true);
    const response = await deleteAdminUser({
      id: userId,
      mode,
      content: plan,
      confirmEmail,
    });
    setBusy(false);
    if (response.ok) {
      setResult({
        removedAuditRows: response.removedAuditRows,
        deletedMachines: response.deletedMachines,
        deletedCategories: response.deletedCategories,
        deletedMaintenanceShowcases: response.deletedMaintenanceShowcases,
        deletedMaintenanceCategories: response.deletedMaintenanceCategories,
        removedImages: response.removedImages,
        blockedCategories: response.blockedCategories,
        blockedMaintenanceCategories: response.blockedMaintenanceCategories,
      });
      return;
    }
    setError(
      response.error === 'email_mismatch'
        ? t('deleteDialog.emailMismatch')
        : response.error === 'self'
          ? t('deleteDialog.selfDelete')
          : response.error === 'last_admin'
            ? t('deleteDialog.lastAdmin')
            : response.error === 'protected_account'
              ? t('deleteDialog.protectedAccount')
              : response.error === 'plan_changed'
                ? t('deleteDialog.planChanged')
                : response.error === 'category_has_kept_machines'
                  ? t('deleteDialog.categoryHasKeptMachines')
                  : response.error === 'maintenance_category_has_kept_machines'
                    ? t('deleteDialog.maintenanceCategoryHasKeptMachines')
                    : response.error === 'unauthorized'
                    ? common('errors.sessionExpired')
                    : response.error === 'not_found'
                      ? common('errors.notFound')
                      : t('deleteDialog.failed')
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="rounded text-sm font-medium text-red-700 hover:text-red-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600"
        aria-label={`${t('actions.delete')} — ${email}`}
      >
        {t('actions.delete')}
      </button>

      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        aria-describedby={result ? undefined : descriptionId}
        onKeyDown={trapDialogTab}
        className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto rounded-card border border-stone-200/80 bg-white p-6 text-start text-stone-900 shadow-dialog backdrop:bg-overlay/50"
      >
        {open ? (
          result ? (
            <div>
              <div className="flex items-start gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700">
                  <Icon name="check" className="h-5 w-5" />
                </span>
                <h2 id={titleId} className="pt-1 text-lg font-semibold">
                  {t('deleteDialog.resultTitle')}
                </h2>
              </div>
              <p className="mt-3 text-sm text-stone-700">
                {t('deleteDialog.resultCounts', {
                  auditRows: result.removedAuditRows,
                  auditRowsText: number(result.removedAuditRows),
                  machines: result.deletedMachines,
                  machinesText: number(result.deletedMachines),
                  categories: result.deletedCategories,
                  categoriesText: number(result.deletedCategories),
                  images: result.removedImages,
                  imagesText: number(result.removedImages),
                })}
              </p>
              {hasMaintenanceContent ||
              result.blockedMaintenanceCategories.length > 0 ? (
                <p className="mt-1 text-sm text-stone-700">
                  {t('deleteDialog.resultMaintenanceCounts', {
                    machines: result.deletedMaintenanceShowcases,
                    machinesText: number(result.deletedMaintenanceShowcases),
                    categories: result.deletedMaintenanceCategories,
                    categoriesText: number(
                      result.deletedMaintenanceCategories
                    ),
                  })}
                </p>
              ) : null}
              {result.blockedCategories.length > 0 ? (
                <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3">
                  <p className="text-sm font-semibold text-amber-900">
                    {t('deleteDialog.blockedTitle')}
                  </p>
                  <ul className="mt-1 list-disc space-y-1 ps-5 text-sm text-amber-900">
                    {result.blockedCategories.map((category, index) => (
                      <li key={`${category.nameEn}-${category.nameAr}-${index}`}>
                        {isArabic
                          ? category.nameAr || category.nameEn
                          : category.nameEn || category.nameAr}
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2 text-xs text-amber-800">
                    {t('deleteDialog.blockedHint')}
                  </p>
                </div>
              ) : null}
              {result.blockedMaintenanceCategories.length > 0 ? (
                <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3">
                  <p className="text-sm font-semibold text-amber-900">
                    {t('deleteDialog.blockedMaintenanceTitle')}
                  </p>
                  <ul className="mt-1 list-disc space-y-1 ps-5 text-sm text-amber-900">
                    {result.blockedMaintenanceCategories.map(
                      (category, index) => (
                        <li
                          key={`${category.nameEn}-${category.nameAr}-${index}`}
                        >
                          {isArabic
                            ? category.nameAr || category.nameEn
                            : category.nameEn || category.nameAr}
                        </li>
                      )
                    )}
                  </ul>
                  <p className="mt-2 text-xs text-amber-800">
                    {t('deleteDialog.blockedMaintenanceHint')}
                  </p>
                </div>
              ) : null}
              <div className="mt-6 flex justify-end">
                <Button type="button" onClick={() => setOpen(false)}>
                  {t('deleteDialog.close')}
                </Button>
              </div>
            </div>
          ) : (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void submit();
              }}
            >
              <div className="flex items-start gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-red-50 text-red-700">
                  <Icon name="trash" className="h-5 w-5" />
                </span>
                <h2 id={titleId} className="pt-1 text-lg font-semibold">
                  {t('deleteDialog.title')}
                </h2>
              </div>
              <p id={descriptionId} className="mt-3 text-sm text-stone-600">
                {t('deleteDialog.description', { email })}
              </p>

              <fieldset className="mt-4 grid gap-3">
                <legend className="sr-only">{t('deleteDialog.title')}</legend>
                <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-stone-200 p-3 hover:bg-stone-50">
                  <input
                    type="radio"
                    name={modeName}
                    value="account"
                    checked={mode === 'account'}
                    onChange={() => setMode('account')}
                    className="mt-1"
                  />
                  <span>
                    <span className="block text-sm font-medium text-stone-900">
                      {t('deleteDialog.modeAccount')}
                    </span>
                    <span className="mt-0.5 block text-xs text-stone-600">
                      {t('deleteDialog.modeAccountHint')}
                    </span>
                  </span>
                </label>
                <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-stone-200 p-3 hover:bg-stone-50">
                  <input
                    type="radio"
                    name={modeName}
                    value="account_and_audit"
                    checked={mode === 'account_and_audit'}
                    onChange={() => setMode('account_and_audit')}
                    className="mt-1"
                  />
                  <span>
                    <span className="block text-sm font-medium text-stone-900">
                      {t('deleteDialog.modeActivity')}
                    </span>
                    <span className="mt-0.5 block text-xs text-stone-600">
                      {t('deleteDialog.modeActivityHint')}
                    </span>
                  </span>
                </label>
              </fieldset>

              <section
                aria-labelledby={contentHeadingId}
                className="mt-5 rounded-2xl border border-stone-200 bg-stone-50/60 p-4"
              >
                <h3
                  id={contentHeadingId}
                  className="text-base font-semibold text-stone-900"
                >
                  {t('deleteDialog.contentHeading')}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-stone-600">
                  {t('deleteDialog.contentHint')}
                </p>
                <p className="mt-2 text-xs leading-relaxed text-stone-600">
                  {t('deleteDialog.imageUnlinkNotice')}
                </p>

                {content.machines.length === 0 &&
                content.categories.length === 0 &&
                content.maintenanceShowcases.length === 0 &&
                content.maintenanceCategories.length === 0 ? (
                  <p className="mt-4 text-sm text-stone-600">
                    {t('deleteDialog.contentEmpty')}
                  </p>
                ) : (
                  <>
                    {content.machines.length > 0 ? (
                      <section
                        aria-labelledby={machinesHeadingId}
                        className="mt-5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h4
                            id={machinesHeadingId}
                            className="flex items-center gap-2 text-sm font-semibold text-stone-900"
                          >
                            {t('deleteDialog.machinesHeading')}
                            <span className="inline-flex min-w-6 items-center justify-center rounded-full bg-stone-200 px-2 py-0.5 text-xs font-medium tabular-nums text-stone-700">
                              {number(content.machines.length)}
                            </span>
                          </h4>
                          <div className="flex flex-wrap items-center gap-1">
                            <button
                              type="button"
                              onClick={() => selectAllMachines(true)}
                              aria-label={t('deleteDialog.selectAllMachines')}
                              className={shortcutClasses}
                            >
                              {t('deleteDialog.selectAll')}
                            </button>
                            <button
                              type="button"
                              onClick={() => selectAllMachines(false)}
                              aria-label={t('deleteDialog.selectNoneMachines')}
                              className={shortcutClasses}
                            >
                              {t('deleteDialog.selectNone')}
                            </button>
                          </div>
                        </div>
                        <ul className="mt-3 grid gap-3">
                          {content.machines.map((machine) => {
                            const name = displayName(machine);
                            const decision = machineDecision(machine.id);
                            const selectedImages =
                              machineImageRemovals[machine.id] ?? [];
                            const radioName = `${baseId}-machine-${machine.id}`;
                            return (
                              <li
                                key={machine.id}
                                className="rounded-2xl border border-stone-200 bg-white p-3 shadow-sm"
                              >
                                <div className="flex flex-wrap items-start gap-3">
                                  <AdminThumb
                                    src={machine.images[0]?.url ?? null}
                                    name={name}
                                  />
                                  <div className="min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <p className="break-words text-sm font-semibold text-stone-900">
                                        {name}
                                      </p>
                                      <PublishStatusBadge
                                        published={machine.isPublished}
                                      >
                                        {machine.isPublished
                                          ? common('published')
                                          : common('draft')}
                                      </PublishStatusBadge>
                                    </div>
                                    <p className="mt-1 text-xs text-stone-600">
                                      {t('deleteDialog.imageCountLabel', {
                                        count: machine.images.length,
                                        countText: number(
                                          machine.images.length
                                        ),
                                      })}
                                    </p>
                                  </div>
                                </div>
                                <fieldset className="mt-3">
                                  <legend className="sr-only">
                                    {t('deleteDialog.keepDeleteLegend', {
                                      name,
                                    })}
                                  </legend>
                                  <div className="flex flex-wrap gap-2">
                                    <label
                                      className={choiceClasses(
                                        decision === 'keep'
                                      )}
                                    >
                                      <input
                                        type="radio"
                                        name={radioName}
                                        value="keep"
                                        checked={decision === 'keep'}
                                        onChange={() =>
                                          setMachineDecision(
                                            machine.id,
                                            'keep'
                                          )
                                        }
                                        className="h-4 w-4 accent-brand-700"
                                      />
                                      <span>{t('deleteDialog.keep')}</span>
                                    </label>
                                    <label
                                      className={choiceClasses(
                                        decision === 'delete'
                                      )}
                                    >
                                      <input
                                        type="radio"
                                        name={radioName}
                                        value="delete"
                                        checked={decision === 'delete'}
                                        onChange={() =>
                                          setMachineDecision(
                                            machine.id,
                                            'delete'
                                          )
                                        }
                                        className="h-4 w-4 accent-red-700"
                                      />
                                      <span>{t('deleteDialog.delete')}</span>
                                    </label>
                                  </div>
                                </fieldset>

                                {decision === 'keep' ? (
                                  <fieldset className="mt-3 border-t border-stone-200 pt-3">
                                    <legend className="text-xs font-medium text-stone-700">
                                      {t('deleteDialog.machineImagesLegend', {
                                        name,
                                      })}
                                    </legend>
                                    {machine.images.length > 0 ? (
                                      <>
                                        <div className="mt-2 flex flex-wrap gap-1">
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setAllMachineImages(
                                                machine,
                                                true
                                              )
                                            }
                                            aria-label={t(
                                              'deleteDialog.selectAllImagesNamed',
                                              { name }
                                            )}
                                            className={shortcutClasses}
                                          >
                                            {t('deleteDialog.selectAll')}
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setAllMachineImages(
                                                machine,
                                                false
                                              )
                                            }
                                            aria-label={t(
                                              'deleteDialog.selectNoneImagesNamed',
                                              { name }
                                            )}
                                            className={shortcutClasses}
                                          >
                                            {t('deleteDialog.selectNone')}
                                          </button>
                                        </div>
                                        <div className="mt-2 flex flex-wrap gap-2">
                                          {machine.images.map(
                                            (image, index) => {
                                              const checked =
                                                selectedImages.includes(
                                                  image.id
                                                );
                                              return (
                                                <label
                                                  key={image.id}
                                                  className={[
                                                    'relative flex w-24 cursor-pointer flex-col items-center gap-1.5 rounded-xl border p-2 text-center transition-colors focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-brand-600',
                                                    checked
                                                      ? 'border-red-300 bg-red-50'
                                                      : 'border-stone-200 bg-white hover:bg-stone-50',
                                                  ].join(' ')}
                                                >
                                                  <input
                                                    type="checkbox"
                                                    checked={checked}
                                                    onChange={(event) =>
                                                      setMachineImageRemoval(
                                                        machine,
                                                        image.id,
                                                        event.target.checked
                                                      )
                                                    }
                                                    aria-label={t(
                                                      'deleteDialog.removeImageOption',
                                                      {
                                                        name,
                                                        number: number(
                                                          index + 1
                                                        ),
                                                      }
                                                    )}
                                                    className="absolute end-2 top-2 h-4 w-4 accent-red-700"
                                                  />
                                                  <AdminThumb
                                                    src={image.url}
                                                    name={name}
                                                  />
                                                  <span className="text-[11px] font-medium text-stone-700">
                                                    {t(
                                                      'deleteDialog.imageNumber',
                                                      {
                                                        number: number(
                                                          index + 1
                                                        ),
                                                      }
                                                    )}
                                                  </span>
                                                </label>
                                              );
                                            }
                                          )}
                                        </div>
                                      </>
                                    ) : (
                                      <p className="mt-2 text-xs text-stone-500">
                                        {t('deleteDialog.noImages')}
                                      </p>
                                    )}
                                  </fieldset>
                                ) : null}
                              </li>
                            );
                          })}
                        </ul>
                      </section>
                    ) : null}

                    {content.categories.length > 0 ? (
                      <section
                        aria-labelledby={categoriesHeadingId}
                        className="mt-5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h4
                            id={categoriesHeadingId}
                            className="flex items-center gap-2 text-sm font-semibold text-stone-900"
                          >
                            {t('deleteDialog.categoriesHeading')}
                            <span className="inline-flex min-w-6 items-center justify-center rounded-full bg-stone-200 px-2 py-0.5 text-xs font-medium tabular-nums text-stone-700">
                              {number(content.categories.length)}
                            </span>
                          </h4>
                          <div className="flex flex-wrap items-center gap-1">
                            <button
                              type="button"
                              onClick={() => selectAllCategories(true)}
                              disabled={deletableCategoryCount === 0}
                              aria-label={t(
                                'deleteDialog.selectAllCategories'
                              )}
                              className={shortcutClasses}
                            >
                              {t('deleteDialog.selectAll')}
                            </button>
                            <button
                              type="button"
                              onClick={() => selectAllCategories(false)}
                              aria-label={t(
                                'deleteDialog.selectNoneCategories'
                              )}
                              className={shortcutClasses}
                            >
                              {t('deleteDialog.selectNone')}
                            </button>
                          </div>
                        </div>
                        <ul className="mt-3 grid gap-3">
                          {content.categories.map((category) => {
                            const name = displayName(category);
                            const decision =
                              effectiveCategoryDecision(category);
                            const canDelete = canDeleteCategory(category);
                            const blockedId = `${baseId}-category-${category.id}-blocked`;
                            const radioName = `${baseId}-category-${category.id}`;
                            const imageChecked = Boolean(
                              categoryImageRemovals[category.id]
                            );
                            return (
                              <li
                                key={category.id}
                                className="rounded-2xl border border-stone-200 bg-white p-3 shadow-sm"
                              >
                                <div className="flex flex-wrap items-start gap-3">
                                  <AdminThumb
                                    src={category.image}
                                    name={name}
                                  />
                                  <div className="min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <p className="break-words text-sm font-semibold text-stone-900">
                                        {name}
                                      </p>
                                      <PublishStatusBadge
                                        published={category.isPublished}
                                      >
                                        {category.isPublished
                                          ? common('published')
                                          : common('draft')}
                                      </PublishStatusBadge>
                                    </div>
                                    <p className="mt-1 text-xs text-stone-600">
                                      {t('deleteDialog.categoryMachineCount', {
                                        count: category.machines.length,
                                        countText: number(
                                          category.machines.length
                                        ),
                                      })}
                                    </p>
                                  </div>
                                </div>
                                <fieldset
                                  className="mt-3"
                                  aria-describedby={
                                    canDelete ? undefined : blockedId
                                  }
                                >
                                  <legend className="sr-only">
                                    {t('deleteDialog.keepDeleteLegend', {
                                      name,
                                    })}
                                  </legend>
                                  <div className="flex flex-wrap gap-2">
                                    <label
                                      className={choiceClasses(
                                        decision === 'keep'
                                      )}
                                    >
                                      <input
                                        type="radio"
                                        name={radioName}
                                        value="keep"
                                        checked={decision === 'keep'}
                                        onChange={() =>
                                          setCategoryDecision(
                                            category,
                                            'keep'
                                          )
                                        }
                                        className="h-4 w-4 accent-brand-700"
                                      />
                                      <span>{t('deleteDialog.keep')}</span>
                                    </label>
                                    <label
                                      className={choiceClasses(
                                        decision === 'delete',
                                        !canDelete
                                      )}
                                    >
                                      <input
                                        type="radio"
                                        name={radioName}
                                        value="delete"
                                        checked={decision === 'delete'}
                                        disabled={!canDelete}
                                        onChange={() =>
                                          setCategoryDecision(
                                            category,
                                            'delete'
                                          )
                                        }
                                        className="h-4 w-4 accent-red-700"
                                      />
                                      <span>{t('deleteDialog.delete')}</span>
                                    </label>
                                  </div>
                                  {!canDelete ? (
                                    <p
                                      id={blockedId}
                                      className="mt-1.5 text-xs leading-relaxed text-amber-900"
                                    >
                                      {categoryHasForeignMachine(category)
                                        ? t(
                                            'deleteDialog.categoryBlockedForeignMachine'
                                          )
                                        : t(
                                            'deleteDialog.categoryBlockedKeptMachines'
                                          )}
                                    </p>
                                  ) : null}
                                </fieldset>
                                {decision === 'keep' && category.image ? (
                                  <fieldset className="mt-3 border-t border-stone-200 pt-3">
                                    <legend className="text-xs font-medium text-stone-700">
                                      {t('deleteDialog.categoryImagesLegend', {
                                        name,
                                      })}
                                    </legend>
                                    <label
                                      className={[
                                        'mt-2 flex w-fit cursor-pointer items-center gap-2 rounded-xl border p-2 pe-3 transition-colors focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-brand-600',
                                        imageChecked
                                          ? 'border-red-300 bg-red-50'
                                          : 'border-stone-200 bg-white hover:bg-stone-50',
                                      ].join(' ')}
                                    >
                                      <input
                                        type="checkbox"
                                        checked={imageChecked}
                                        onChange={(event) =>
                                          setCategoryImageRemovals(
                                            (previous) => ({
                                              ...previous,
                                              [category.id]:
                                                event.target.checked,
                                            })
                                          )
                                        }
                                        aria-label={t(
                                          'deleteDialog.removeCategoryImageOption',
                                          { name }
                                        )}
                                        className="h-4 w-4 accent-red-700"
                                      />
                                      <AdminThumb
                                        src={category.image}
                                        name={name}
                                      />
                                      <span className="text-xs font-medium text-stone-700">
                                        {t('deleteDialog.categoryImageOption')}
                                      </span>
                                    </label>
                                  </fieldset>
                                ) : null}
                              </li>
                            );
                          })}
                        </ul>
                      </section>
                    ) : null}

                    {content.maintenanceShowcases.length > 0 ? (
                      <section
                        aria-labelledby={maintenanceShowcasesHeadingId}
                        className="mt-5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h4
                            id={maintenanceShowcasesHeadingId}
                            className="flex items-center gap-2 text-sm font-semibold text-stone-900"
                          >
                            {t('deleteDialog.maintenanceMachinesHeading')}
                            <span className="inline-flex min-w-6 items-center justify-center rounded-full bg-stone-200 px-2 py-0.5 text-xs font-medium tabular-nums text-stone-700">
                              {number(content.maintenanceShowcases.length)}
                            </span>
                          </h4>
                          <div className="flex flex-wrap items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                selectAllMaintenanceShowcases(true)
                              }
                              aria-label={t(
                                'deleteDialog.selectAllMaintenanceMachines'
                              )}
                              className={shortcutClasses}
                            >
                              {t('deleteDialog.selectAll')}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                selectAllMaintenanceShowcases(false)
                              }
                              aria-label={t(
                                'deleteDialog.selectNoneMaintenanceMachines'
                              )}
                              className={shortcutClasses}
                            >
                              {t('deleteDialog.selectNone')}
                            </button>
                          </div>
                        </div>
                        <ul className="mt-3 grid gap-3">
                          {content.maintenanceShowcases.map(
                            (showcase: EditorMaintenanceShowcase) => {
                              const name = displayName(showcase);
                              const decision = maintenanceShowcaseDecision(
                                showcase.id
                              );
                              const radioName = `${baseId}-maintenance-showcase-${showcase.id}`;
                              return (
                                <li
                                  key={showcase.id}
                                  className="rounded-2xl border border-stone-200 bg-white p-3 shadow-sm"
                                >
                                  <div className="flex flex-wrap items-start gap-3">
                                    <AdminThumb
                                      src={showcase.beforeImageUrl}
                                      name={name}
                                    />
                                    <div className="min-w-0 flex-1">
                                      <div className="flex flex-wrap items-center gap-2">
                                        <p className="break-words text-sm font-semibold text-stone-900">
                                          {name}
                                        </p>
                                        <PublishStatusBadge
                                          published={showcase.isPublished}
                                        >
                                          {showcase.isPublished
                                            ? common('published')
                                            : common('draft')}
                                        </PublishStatusBadge>
                                      </div>
                                    </div>
                                  </div>
                                  <fieldset className="mt-3">
                                    <legend className="sr-only">
                                      {t('deleteDialog.keepDeleteLegend', {
                                        name,
                                      })}
                                    </legend>
                                    <div className="flex flex-wrap gap-2">
                                      <label
                                        className={choiceClasses(
                                          decision === 'keep'
                                        )}
                                      >
                                        <input
                                          type="radio"
                                          name={radioName}
                                          value="keep"
                                          checked={decision === 'keep'}
                                          onChange={() =>
                                            setMaintenanceShowcaseDecision(
                                              showcase.id,
                                              'keep'
                                            )
                                          }
                                          className="h-4 w-4 accent-brand-700"
                                        />
                                        <span>{t('deleteDialog.keep')}</span>
                                      </label>
                                      <label
                                        className={choiceClasses(
                                          decision === 'delete'
                                        )}
                                      >
                                        <input
                                          type="radio"
                                          name={radioName}
                                          value="delete"
                                          checked={decision === 'delete'}
                                          onChange={() =>
                                            setMaintenanceShowcaseDecision(
                                              showcase.id,
                                              'delete'
                                            )
                                          }
                                          className="h-4 w-4 accent-red-700"
                                        />
                                        <span>{t('deleteDialog.delete')}</span>
                                      </label>
                                    </div>
                                  </fieldset>
                                </li>
                              );
                            }
                          )}
                        </ul>
                      </section>
                    ) : null}

                    {content.maintenanceCategories.length > 0 ? (
                      <section
                        aria-labelledby={maintenanceCategoriesHeadingId}
                        className="mt-5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h4
                            id={maintenanceCategoriesHeadingId}
                            className="flex items-center gap-2 text-sm font-semibold text-stone-900"
                          >
                            {t('deleteDialog.maintenanceCategoriesHeading')}
                            <span className="inline-flex min-w-6 items-center justify-center rounded-full bg-stone-200 px-2 py-0.5 text-xs font-medium tabular-nums text-stone-700">
                              {number(content.maintenanceCategories.length)}
                            </span>
                          </h4>
                          <div className="flex flex-wrap items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                selectAllMaintenanceCategories(true)
                              }
                              disabled={
                                deletableMaintenanceCategoryCount === 0
                              }
                              aria-label={t(
                                'deleteDialog.selectAllMaintenanceCategories'
                              )}
                              className={shortcutClasses}
                            >
                              {t('deleteDialog.selectAll')}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                selectAllMaintenanceCategories(false)
                              }
                              aria-label={t(
                                'deleteDialog.selectNoneMaintenanceCategories'
                              )}
                              className={shortcutClasses}
                            >
                              {t('deleteDialog.selectNone')}
                            </button>
                          </div>
                        </div>
                        <ul className="mt-3 grid gap-3">
                          {content.maintenanceCategories.map(
                            (category: EditorMaintenanceCategory) => {
                              const name = displayName(category);
                              const decision =
                                effectiveMaintenanceCategoryDecision(
                                  category
                                );
                              const canDelete =
                                canDeleteMaintenanceCategory(category);
                              const blockedId = `${baseId}-maintenance-category-${category.id}-blocked`;
                              const radioName = `${baseId}-maintenance-category-${category.id}`;
                              return (
                                <li
                                  key={category.id}
                                  className="rounded-2xl border border-stone-200 bg-white p-3 shadow-sm"
                                >
                                  <div className="flex flex-wrap items-start gap-3">
                                    <AdminThumb
                                      src={category.imageUrl}
                                      name={name}
                                    />
                                    <div className="min-w-0 flex-1">
                                      <div className="flex flex-wrap items-center gap-2">
                                        <p className="break-words text-sm font-semibold text-stone-900">
                                          {name}
                                        </p>
                                        <PublishStatusBadge
                                          published={category.isPublished}
                                        >
                                          {category.isPublished
                                            ? common('published')
                                            : common('draft')}
                                        </PublishStatusBadge>
                                      </div>
                                      <p className="mt-1 text-xs text-stone-600">
                                        {t(
                                          'deleteDialog.maintenanceCategoryMachineCount',
                                          {
                                            count: category.items.length,
                                            countText: number(
                                              category.items.length
                                            ),
                                          }
                                        )}
                                      </p>
                                    </div>
                                  </div>
                                  <fieldset
                                    className="mt-3"
                                    aria-describedby={
                                      canDelete ? undefined : blockedId
                                    }
                                  >
                                    <legend className="sr-only">
                                      {t('deleteDialog.keepDeleteLegend', {
                                        name,
                                      })}
                                    </legend>
                                    <div className="flex flex-wrap gap-2">
                                      <label
                                        className={choiceClasses(
                                          decision === 'keep'
                                        )}
                                      >
                                        <input
                                          type="radio"
                                          name={radioName}
                                          value="keep"
                                          checked={decision === 'keep'}
                                          onChange={() =>
                                            setMaintenanceCategoryDecision(
                                              category,
                                              'keep'
                                            )
                                          }
                                          className="h-4 w-4 accent-brand-700"
                                        />
                                        <span>{t('deleteDialog.keep')}</span>
                                      </label>
                                      <label
                                        className={choiceClasses(
                                          decision === 'delete',
                                          !canDelete
                                        )}
                                      >
                                        <input
                                          type="radio"
                                          name={radioName}
                                          value="delete"
                                          checked={decision === 'delete'}
                                          disabled={!canDelete}
                                          onChange={() =>
                                            setMaintenanceCategoryDecision(
                                              category,
                                              'delete'
                                            )
                                          }
                                          className="h-4 w-4 accent-red-700"
                                        />
                                        <span>{t('deleteDialog.delete')}</span>
                                      </label>
                                    </div>
                                    {!canDelete ? (
                                      <p
                                        id={blockedId}
                                        className="mt-1.5 text-xs leading-relaxed text-amber-900"
                                      >
                                        {maintenanceCategoryHasForeignShowcase(
                                          category
                                        )
                                          ? t(
                                              'deleteDialog.maintenanceCategoryBlockedForeignMachine'
                                            )
                                          : t(
                                              'deleteDialog.maintenanceCategoryBlockedKeptMachines'
                                            )}
                                      </p>
                                    ) : null}
                                  </fieldset>
                                </li>
                              );
                            }
                          )}
                        </ul>
                      </section>
                    ) : null}

                    <p
                      role="status"
                      aria-live="polite"
                      aria-atomic="true"
                      className="mt-4 rounded-xl border border-brand-200 bg-white px-3 py-2 text-sm font-medium text-stone-800"
                    >
                      {summaryText}
                    </p>
                  </>
                )}
              </section>

              {needsEmail ? (
                <div className="mt-4">
                  <label
                    htmlFor={confirmEmailId}
                    className="mb-1.5 block text-sm font-medium text-stone-700"
                  >
                    {t('deleteDialog.typeEmail', { email })}
                  </label>
                  <input
                    id={confirmEmailId}
                    type="email"
                    dir="ltr"
                    autoComplete="off"
                    value={confirmEmail}
                    onChange={(event) => setConfirmEmail(event.target.value)}
                    className={inputClasses}
                    autoFocus
                  />
                </div>
              ) : null}

              {error ? (
                <p
                  role="alert"
                  className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-700"
                >
                  {error}
                </p>
              ) : null}

              <div className="mt-6 flex flex-wrap items-center justify-end gap-3">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setOpen(false)}
                >
                  {common('cancel')}
                </Button>
                <Button type="submit" disabled={busy}>
                  {busy ? t('deleteDialog.busy') : t('deleteDialog.confirm')}
                </Button>
              </div>
            </form>
          )
        ) : null}
      </dialog>
    </>
  );
}
