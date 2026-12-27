// Stage 7a: fields the public renderer falls back to the other language for.
//
// The review detail page lists these as a non-blocking warning before
// approval: publishing with a blank field is allowed (the public page falls
// back per field), but the owner should see exactly which translations are
// incomplete before approving.

export type ReviewTranslatableField =
  | 'name'
  | 'shortDescription'
  | 'description'
  | 'specs';

export type MissingTranslations = {
  ar: ReviewTranslatableField[];
  en: ReviewTranslatableField[];
};

function isBlank(value: string | null | undefined): boolean {
  return !value || value.trim().length === 0;
}

type LocalizedPair = {
  ar: string | null | undefined;
  en: string | null | undefined;
};

function addMissing(
  result: MissingTranslations,
  field: ReviewTranslatableField,
  pair: LocalizedPair
) {
  if (isBlank(pair.ar)) {
    result.ar.push(field);
  }
  if (isBlank(pair.en)) {
    result.en.push(field);
  }
}

export function findMissingMachineTranslations(machine: {
  nameAr: string | null | undefined;
  nameEn: string | null | undefined;
  shortDescriptionAr: string | null | undefined;
  shortDescriptionEn: string | null | undefined;
  descriptionAr: string | null | undefined;
  descriptionEn: string | null | undefined;
  specsAr: string | null | undefined;
  specsEn: string | null | undefined;
}): MissingTranslations {
  const result: MissingTranslations = { ar: [], en: [] };
  addMissing(result, 'name', { ar: machine.nameAr, en: machine.nameEn });
  addMissing(result, 'shortDescription', {
    ar: machine.shortDescriptionAr,
    en: machine.shortDescriptionEn,
  });
  addMissing(result, 'description', {
    ar: machine.descriptionAr,
    en: machine.descriptionEn,
  });
  addMissing(result, 'specs', { ar: machine.specsAr, en: machine.specsEn });
  return result;
}

export function findMissingCategoryTranslations(category: {
  nameAr: string | null | undefined;
  nameEn: string | null | undefined;
  descriptionAr: string | null | undefined;
  descriptionEn: string | null | undefined;
}): MissingTranslations {
  const result: MissingTranslations = { ar: [], en: [] };
  addMissing(result, 'name', { ar: category.nameAr, en: category.nameEn });
  addMissing(result, 'description', {
    ar: category.descriptionAr,
    en: category.descriptionEn,
  });
  return result;
}

export function findMissingMaintenanceCategoryTranslations(category: {
  nameAr: string | null | undefined;
  nameEn: string | null | undefined;
  descriptionAr: string | null | undefined;
  descriptionEn: string | null | undefined;
}): MissingTranslations {
  const result: MissingTranslations = { ar: [], en: [] };
  addMissing(result, 'name', { ar: category.nameAr, en: category.nameEn });
  addMissing(result, 'description', {
    ar: category.descriptionAr,
    en: category.descriptionEn,
  });
  return result;
}

export function findMissingMaintenanceShowcaseTranslations(showcase: {
  nameAr: string | null | undefined;
  nameEn: string | null | undefined;
  descriptionAr: string | null | undefined;
  descriptionEn: string | null | undefined;
}): MissingTranslations {
  const result: MissingTranslations = { ar: [], en: [] };
  addMissing(result, 'name', { ar: showcase.nameAr, en: showcase.nameEn });
  addMissing(result, 'description', {
    ar: showcase.descriptionAr,
    en: showcase.descriptionEn,
  });
  return result;
}

export function hasMissingTranslations(missing: MissingTranslations): boolean {
  return missing.ar.length > 0 || missing.en.length > 0;
}
