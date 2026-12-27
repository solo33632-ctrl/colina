import { describe, expect, it } from 'vitest';
import {
  findMissingCategoryTranslations,
  findMissingMachineTranslations,
  findMissingMaintenanceCategoryTranslations,
  findMissingMaintenanceShowcaseTranslations,
  hasMissingTranslations,
} from './review-missing-translations';

const COMPLETE_MACHINE = {
  nameAr: 'آلة',
  nameEn: 'Machine',
  shortDescriptionAr: 'وصف قصير',
  shortDescriptionEn: 'Short description',
  descriptionAr: 'وصف',
  descriptionEn: 'Description',
  specsAr: 'مواصفات',
  specsEn: 'Specs',
};

const COMPLETE_CATEGORY = {
  nameAr: 'فئة',
  nameEn: 'Category',
  descriptionAr: 'وصف',
  descriptionEn: 'Description',
};

describe('review missing translations', () => {
  it('reports nothing when every field is present in both languages', () => {
    expect(findMissingMachineTranslations(COMPLETE_MACHINE)).toEqual({
      ar: [],
      en: [],
    });
    expect(findMissingCategoryTranslations(COMPLETE_CATEGORY)).toEqual({
      ar: [],
      en: [],
    });
    expect(
      hasMissingTranslations(findMissingMachineTranslations(COMPLETE_MACHINE))
    ).toBe(false);
  });

  it('lists missing Arabic fields including empty specs', () => {
    const missing = findMissingMachineTranslations({
      ...COMPLETE_MACHINE,
      nameAr: '   ',
      shortDescriptionAr: '',
      descriptionAr: '',
      specsAr: '',
    });
    expect(missing).toEqual({
      ar: ['name', 'shortDescription', 'description', 'specs'],
      en: [],
    });
    expect(hasMissingTranslations(missing)).toBe(true);
  });

  it('treats null and undefined as missing and checks each field independently', () => {
    expect(
      findMissingMachineTranslations({
        nameAr: 'آلة',
        nameEn: 'Machine',
        shortDescriptionAr: 'وصف',
        shortDescriptionEn: null,
        descriptionAr: undefined,
        descriptionEn: 'Description',
        specsAr: 'مواصفات',
        specsEn: '  ',
      })
    ).toEqual({
      ar: ['description'],
      en: ['shortDescription', 'specs'],
    });
  });

  it('checks category name and description in both languages', () => {
    expect(
      findMissingCategoryTranslations({
        nameAr: '',
        nameEn: 'Category',
        descriptionAr: 'وصف',
        descriptionEn: '',
      })
    ).toEqual({
      ar: ['name'],
      en: ['description'],
    });
  });

  it('checks maintenance category and maintenance machine name and description', () => {
    expect(
      findMissingMaintenanceCategoryTranslations({
        nameAr: 'تصنيف صيانة',
        nameEn: 'Maintenance category',
        descriptionAr: 'وصف',
        descriptionEn: 'Description',
      })
    ).toEqual({ ar: [], en: [] });

    expect(
      findMissingMaintenanceCategoryTranslations({
        nameAr: '',
        nameEn: 'Maintenance category',
        descriptionAr: null,
        descriptionEn: '  ',
      })
    ).toEqual({
      ar: ['name', 'description'],
      en: ['description'],
    });

    expect(
      findMissingMaintenanceShowcaseTranslations({
        nameAr: 'ماكينة صيانة',
        nameEn: 'Maintenance machine',
        descriptionAr: undefined,
        descriptionEn: 'Description',
      })
    ).toEqual({
      ar: ['description'],
      en: [],
    });

    expect(
      hasMissingTranslations(
        findMissingMaintenanceShowcaseTranslations({
          nameAr: 'ماكينة صيانة',
          nameEn: 'Maintenance machine',
          descriptionAr: 'وصف',
          descriptionEn: 'Description',
        })
      )
    ).toBe(false);
  });
});
