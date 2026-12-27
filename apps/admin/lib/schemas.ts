import { z } from './zod';
import { normalizeWhatsappNumber } from './whatsapp';

// Admin form validation. Same factory pattern as apps/web/lib/schemas.ts:
// rules live here once, messages are injected (admin strings are hardcoded
// English per the Phase 3 admin-stays-English decision — no message files).

export const ADMIN_PASSWORD_MIN_LENGTH = 12;

export type LoginFieldMessages = {
  email: string;
  password: string;
};

export function loginInputSchema(messages: LoginFieldMessages) {
  return z.object({
    email: z.email({ error: messages.email }),
    password: z.string().min(1, { error: messages.password }),
  });
}

export type LoginInput = z.infer<ReturnType<typeof loginInputSchema>>;

export function forgotPasswordInputSchema(messages: { email: string }) {
  return z.object({
    email: z.email({ error: messages.email }),
  });
}

export function resetPasswordInputSchema(messages: {
  token: string;
  password: string;
}) {
  return z.object({
    token: z.string().min(1, { error: messages.token }),
    password: z
      .string()
      .min(ADMIN_PASSWORD_MIN_LENGTH, { error: messages.password }),
  });
}

// Stage 4b: the admin creates editor accounts with a name, a unique email and
// an initial password. Role is never an input — the action fixes it to EDITOR.
export function adminUserCreateSchema(messages: {
  name: string;
  email: string;
  password: string;
}) {
  return z.object({
    name: z.string().trim().min(1, { error: messages.name }).max(100, {
      error: messages.name,
    }),
    email: z.email({ error: messages.email }),
    password: z
      .string()
      .min(ADMIN_PASSWORD_MIN_LENGTH, { error: messages.password }),
  });
}

export type AdminUserCreateFieldMessages = {
  name: string;
  email: string;
  password: string;
};

export type AdminUserCreateInput = z.infer<
  ReturnType<typeof adminUserCreateSchema>
>;

export function adminUserPasswordResetSchema(messages: { password: string }) {
  return z.object({
    id: z.string().trim().min(1).max(64),
    password: z
      .string()
      .min(ADMIN_PASSWORD_MIN_LENGTH, { error: messages.password }),
  });
}

export type AdminUserPasswordResetInput = z.infer<
  ReturnType<typeof adminUserPasswordResetSchema>
>;

// Stage 5d: deleting an editor can carry a bounded item/image selection.
// The ids are validated against the database inside the deletion transaction;
// these limits exist so a crafted payload cannot make the action fan out or
// bloat the request.
export const USER_CONTENT_PLAN_LIMITS = {
  machines: 200,
  categories: 200,
  maintenanceShowcases: 200,
  maintenanceCategories: 200,
  imageGroups: 200,
  imagesPerMachine: 50,
  totalImages: 500,
  bytes: 32 * 1024,
} as const;

const contentIdSchema = z.string().trim().min(1).max(64);

export const userContentPlanSchema = z
  .object({
    deleteMachineIds: z
      .array(contentIdSchema)
      .max(USER_CONTENT_PLAN_LIMITS.machines)
      .default([]),
    deleteCategoryIds: z
      .array(contentIdSchema)
      .max(USER_CONTENT_PLAN_LIMITS.categories)
      .default([]),
    deleteMaintenanceShowcaseIds: z
      .array(contentIdSchema)
      .max(USER_CONTENT_PLAN_LIMITS.maintenanceShowcases)
      .default([]),
    deleteMaintenanceCategoryIds: z
      .array(contentIdSchema)
      .max(USER_CONTENT_PLAN_LIMITS.maintenanceCategories)
      .default([]),
    removeMachineImages: z
      .array(
        z
          .object({
            machineId: contentIdSchema,
            imageIds: z
              .array(contentIdSchema)
              .min(1)
              .max(USER_CONTENT_PLAN_LIMITS.imagesPerMachine),
          })
          .strict()
      )
      .max(USER_CONTENT_PLAN_LIMITS.imageGroups)
      .default([]),
    removeCategoryImages: z
      .array(contentIdSchema)
      .max(USER_CONTENT_PLAN_LIMITS.categories)
      .default([]),
  })
  .strict()
  .superRefine((plan, ctx) => {
    const checkUnique = (ids: string[], path: (string | number)[]) => {
      const seen = new Set<string>();
      ids.forEach((id, index) => {
        if (seen.has(id)) {
          ctx.addIssue({
            code: 'custom',
            path: [...path, index],
            message: 'Duplicate id',
          });
        }
        seen.add(id);
      });
    };

    checkUnique(plan.deleteMachineIds, ['deleteMachineIds']);
    checkUnique(plan.deleteCategoryIds, ['deleteCategoryIds']);
    checkUnique(
      plan.deleteMaintenanceShowcaseIds,
      ['deleteMaintenanceShowcaseIds']
    );
    checkUnique(
      plan.deleteMaintenanceCategoryIds,
      ['deleteMaintenanceCategoryIds']
    );
    checkUnique(plan.removeCategoryImages, ['removeCategoryImages']);

    const seenGroups = new Set<string>();
    let totalImages = 0;
    plan.removeMachineImages.forEach((group, index) => {
      if (seenGroups.has(group.machineId)) {
        ctx.addIssue({
          code: 'custom',
          path: ['removeMachineImages', index, 'machineId'],
          message: 'Duplicate machine',
        });
      }
      seenGroups.add(group.machineId);
      checkUnique(group.imageIds, ['removeMachineImages', index, 'imageIds']);
      totalImages += group.imageIds.length;
    });
    if (totalImages > USER_CONTENT_PLAN_LIMITS.totalImages) {
      ctx.addIssue({
        code: 'custom',
        path: ['removeMachineImages'],
        message: 'Too many image removals',
      });
    }

    const deleteMachines = new Set(plan.deleteMachineIds);
    for (const group of plan.removeMachineImages) {
      if (deleteMachines.has(group.machineId)) {
        ctx.addIssue({
          code: 'custom',
          path: ['removeMachineImages'],
          message: 'A deleted machine cannot also select individual images',
        });
      }
    }

    const deleteCategories = new Set(plan.deleteCategoryIds);
    for (const id of plan.removeCategoryImages) {
      if (deleteCategories.has(id)) {
        ctx.addIssue({
          code: 'custom',
          path: ['removeCategoryImages'],
          message: 'A deleted category cannot also keep its image removal',
        });
      }
    }

    if (
      new TextEncoder().encode(JSON.stringify(plan)).length >
      USER_CONTENT_PLAN_LIMITS.bytes
    ) {
      ctx.addIssue({
        code: 'custom',
        path: [],
        message: 'Content selection is too large',
      });
    }
  });

export type UserContentPlan = z.infer<typeof userContentPlanSchema>;

// Deletion input. `mode` is the account/audit choice; `confirmEmail` is
// checked against the target row server-side whenever a destructive part is
// chosen. Stage 5d adds `content`, the item/image selection from the dialog;
// the legacy `deleteContent` flag stays optional for older callers.
export const adminUserDeleteSchema = z.object({
  id: z.string().trim().min(1).max(64),
  mode: z.enum(['account', 'account_and_audit']),
  deleteContent: z.boolean().optional().default(false),
  content: userContentPlanSchema.optional(),
  confirmEmail: z.string().trim().max(254).default(''),
});

export type AdminUserDeleteInput = z.infer<typeof adminUserDeleteSchema>;

const slugRule = (message: string) =>
  z
    .string()
    .min(2, { error: message })
    .regex(/^[a-z0-9-]+$/, { error: message });

// Stored links render into <a href> on the public site, so only absolute
// http(s) URLs are accepted — javascript:, data:, etc. are rejected at
// validation time (XSS / protocol-smuggling hardening, Phase 13).
//
// Stage 4c moved the *media* fields (images, gallery, datasheet, logos) to a
// stricter server-side rule in `lib/media-url.ts`: only the project's own
// Cloudinary account is allowed, and an exact legacy stored value is accepted
// unchanged on update. Those fields are plain strings here because the client
// has no access to the stored row; the update actions enforce the rule after
// loading it. The external-link rules below (`websiteUrl`, `mapsUrl`) stay
// here because they are typed links, not media.
export function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

type CategoryBaseMessages = {
  nameAr: string;
  nameEn: string;
  slug: string;
};

export type CategoryFieldMessages = CategoryBaseMessages & {
  image: string;
};

export function categoryInputSchema(messages: CategoryFieldMessages) {
  return z.object({
    nameAr: z.string().min(2, { error: messages.nameAr }),
    nameEn: z.string().min(2, { error: messages.nameEn }),
    slug: slugRule(messages.slug),
    // Fully optional: an admin can save a category with the description
    // left completely blank, and the public page then renders no
    // description block at all (Phase 26). The column stays a required
    // Text in the database — blank means the empty string, which the
    // Server Actions normalise from `undefined` here.
    descriptionAr: z.string().optional(),
    descriptionEn: z.string().optional(),
    // Cloudinary uploads store their delivered secure URL here. The host/cloud
    // allowlist lives in the Server Action (`lib/media-url.ts`), which also
    // grandfathers an unchanged legacy value; the client schema only carries
    // the field and its generic message.
    image: z.string().optional(),
    // Stage 4e: the full admin's publish switch. Optional so the editor's
    // form (which has no control) still validates; the Server Action decides
    // the stored value from the role, not from this field.
    isPublished: z.boolean().optional(),
  });
}

export type CategoryInput = z.infer<ReturnType<typeof categoryInputSchema>>;

export type MaintenanceCategoryFieldMessages = CategoryBaseMessages & {
  imageUrl: string;
  sortOrder: string;
};

// A maintenance category is one complete production line. It follows the
// machine-category shape (same slug rule, same optional absolute-URL cover),
// plus an explicit display order. Descriptions are optional because a line can
// be named and assigned before anyone writes copy for it.
export function maintenanceCategoryInputSchema(
  messages: MaintenanceCategoryFieldMessages
) {
  return z.object({
    nameAr: z.string().min(2, { error: messages.nameAr }),
    nameEn: z.string().min(2, { error: messages.nameEn }),
    slug: slugRule(messages.slug),
    descriptionAr: z.string().optional(),
    descriptionEn: z.string().optional(),
    imageUrl: z.string().optional(),
    sortOrder: z
      .number()
      .int()
      .min(0, { error: messages.sortOrder })
      .default(0),
    // Stage 7b: the full admin's publish switch. Optional so an editor's form
    // (which has no control) still validates; the Server Action decides the
    // stored value from the role, never from this field for an EDITOR.
    isPublished: z.boolean().optional(),
  });
}

export type MaintenanceCategoryInput = z.infer<
  ReturnType<typeof maintenanceCategoryInputSchema>
>;

// The form's field values: `sortOrder` has a schema default, so it is optional
// on the way in but always a number on the way out.
export type MaintenanceCategoryFormInput = z.input<
  ReturnType<typeof maintenanceCategoryInputSchema>
>;

export type MachineFieldMessages = CategoryBaseMessages & {
  categoryId: string;
  shortDescriptionAr: string;
  shortDescriptionEn: string;
  imageUrl: string;
  imagePosition: string;
  datasheetUrl: string;
};

export function machineInputSchema(messages: MachineFieldMessages) {
  return z.object({
    nameAr: z.string().min(2, { error: messages.nameAr }),
    nameEn: z.string().min(2, { error: messages.nameEn }),
    slug: slugRule(messages.slug),
    categoryId: z.string().min(1, { error: messages.categoryId }),
    // The short description is deliberately still required (min 10): it is
    // the machine page's lead paragraph and the page's meta description /
    // Product JSON-LD, so a blank one would leave the page without its
    // summary. Only the long-form fields below were relaxed (Phase 26).
    shortDescriptionAr: z
      .string()
      .min(10, { error: messages.shortDescriptionAr }),
    shortDescriptionEn: z
      .string()
      .min(10, { error: messages.shortDescriptionEn }),
    // Long-form fields, fully optional: a machine can be saved with the
    // full description and specs blank, and the public page then hides
    // those sections entirely. Same empty-string normalisation as the
    // category description.
    descriptionAr: z.string().optional(),
    descriptionEn: z.string().optional(),
    specsAr: z.string().optional(),
    specsEn: z.string().optional(),
    datasheetUrl: z.string().optional(),
    // Stage 4e: the full admin's publish switch. Optional so the editor's
    // form (which has no control) still validates; the Server Action decides
    // the stored value from the role, not from this field.
    isPublished: z.boolean().optional(),
    images: z.array(
      z.object({
        url: z.string().min(1, { error: messages.imageUrl }),
        position: z.number().int().min(0, { error: messages.imagePosition }),
      })
    ),
    relatedIds: z.array(z.string().min(1)),
    // No `featured` field. The column still exists in the database and is
    // deliberately left alone (see Machine.featured in the Prisma schema),
    // but nothing in the admin reads or writes it any more, so a form control
    // for it would only look like it did something. Leaving the key out of the
    // update also means an ordinary edit never resets the stored value.
  });
}

export type MachineInput = z.infer<ReturnType<typeof machineInputSchema>>;

export type PartnerFieldMessages = {
  nameAr: string;
  nameEn: string;
  logo: string;
};

export function partnerInputSchema(messages: PartnerFieldMessages) {
  return z.object({
    nameAr: z.string().min(2, { error: messages.nameAr }),
    nameEn: z.string().min(2, { error: messages.nameEn }),
    // Uploaded logos land here as Cloudinary secure URLs. Optional, like the
    // category and news images: a partner exists before its logo does, and the
    // form's own clear control sets an empty string, which a required rule
    // would then refuse to save. The allowlist is enforced server-side.
    logo: z.string().optional(),
  });
}

export type PartnerInput = z.infer<ReturnType<typeof partnerInputSchema>>;

export type ShowcaseFieldMessages = {
  nameAr: string;
  nameEn: string;
  categoryId: string;
  beforeImageUrl: string;
  afterImageUrl: string;
};

export function showcaseInputSchema(messages: ShowcaseFieldMessages) {
  return z.object({
    nameAr: z.string().min(2, { error: messages.nameAr }),
    nameEn: z.string().min(2, { error: messages.nameEn }),
    // Required on every save: an item belongs to exactly one production line.
    // The column stays nullable for rows that predate categories, and the edit
    // form starts those with an empty select — which fails this rule until the
    // admin chooses one.
    categoryId: z.string().min(1, { error: messages.categoryId }),
    // Fully optional, same rule as the category and machine long-form fields:
    // a blank description saves and simply renders nothing.
    descriptionAr: z.string().optional(),
    descriptionEn: z.string().optional(),
    // BOTH photos required. Required — not optional like a partner's logo —
    // on purpose: the row exists to be a before/after comparison, so a single
    // photo is not a half-finished record but a different thing entirely, and
    // saving it would only produce a card the public section cannot render.
    // Presence is checked here; the Cloudinary allowlist is server-side.
    beforeImageUrl: z.string().min(1, { error: messages.beforeImageUrl }),
    afterImageUrl: z.string().min(1, { error: messages.afterImageUrl }),
    // Stage 7b: the full admin's publish switch, optional for editor forms.
    isPublished: z.boolean().optional(),
  });
}

export type ShowcaseInput = z.infer<ReturnType<typeof showcaseInputSchema>>;

export type ServiceFieldMessages = {
  slug: string;
  titleAr: string;
  titleEn: string;
  descriptionAr: string;
  descriptionEn: string;
  scopeAr: string;
  scopeEn: string;
  icon: string;
};

export function serviceInputSchema(messages: ServiceFieldMessages) {
  return z.object({
    slug: slugRule(messages.slug),
    titleAr: z.string().min(2, { error: messages.titleAr }),
    titleEn: z.string().min(2, { error: messages.titleEn }),
    descriptionAr: z.string().min(10, { error: messages.descriptionAr }),
    descriptionEn: z.string().min(10, { error: messages.descriptionEn }),
    scopeAr: z.string().min(10, { error: messages.scopeAr }),
    scopeEn: z.string().min(10, { error: messages.scopeEn }),
    // Plain text field, no icon picker (icons render as initial tiles on
    // the public site until final content/iconography lands).
    icon: z.string().min(1, { error: messages.icon }),
  });
}

export type ServiceInput = z.infer<ReturnType<typeof serviceInputSchema>>;

export type NewsFieldMessages = {
  slug: string;
  titleAr: string;
  titleEn: string;
  bodyAr: string;
  bodyEn: string;
  image: string;
  publishedAt: string;
};

export function newsInputSchema(messages: NewsFieldMessages) {
  return z.object({
    slug: slugRule(messages.slug),
    titleAr: z.string().min(2, { error: messages.titleAr }),
    titleEn: z.string().min(2, { error: messages.titleEn }),
    bodyAr: z.string().min(10, { error: messages.bodyAr }),
    bodyEn: z.string().min(10, { error: messages.bodyEn }),
    image: z.string().optional(),
    // YYYY-MM-DD from a date input; converted to DateTime server-side.
    publishedAt: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, { error: messages.publishedAt })
      .optional(),
  });
}

export type NewsInput = z.infer<ReturnType<typeof newsInputSchema>>;

export type AgentFieldMessages = {
  countryAr: string;
  countryEn: string;
  nameAr: string;
  nameEn: string;
  websiteUrl: string;
  websiteUrlLength: string;
  logoUrl: string;
};

// A saved agent needs an identity: the public page and the admin list name
// an agent, and rows that predate the columns simply have no name yet — they
// stay listable, and the form asks for both names the next time they are
// edited. 120 characters keeps the country section's card titles sane.
export const AGENT_NAME_MAX_LENGTH = 120;

// Longest website URL the form accepts. Real agent websites sit far below
// this; 2048 is the practical ceiling above which browsers and crawlers
// start refusing links, and strings past it are almost always paste errors.
export const AGENT_WEBSITE_URL_MAX_LENGTH = 2048;

// Optional external website. Trimmed; blank saves as null ("no site").
// Absolute http(s) only — the same protocol rule every other stored URL
// follows — and never with credentials embedded in the authority part
// (`user:pass@example.com` would echo a secret straight into a public href).
// The trim/length/format order reports the clearest reason first, matching
// the settings schema's URL transform.
function websiteUrl(
  value: string | null | undefined,
  messages: {
    format: string;
    length: string;
  }
): { value: string | null } | { issue: string } {
  const trimmed = value?.trim() ?? '';
  if (trimmed === '') {
    return { value: null };
  }
  if (trimmed.length > AGENT_WEBSITE_URL_MAX_LENGTH) {
    return { issue: messages.length };
  }
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return { issue: messages.format };
  }
  if (
    (url.protocol !== 'http:' && url.protocol !== 'https:') ||
    url.username !== '' ||
    url.password !== ''
  ) {
    return { issue: messages.format };
  }
  return { value: trimmed };
}

export function agentInputSchema(messages: AgentFieldMessages) {
  return z.object({
    countryAr: z.string().min(2, { error: messages.countryAr }),
    countryEn: z.string().min(2, { error: messages.countryEn }),
    nameAr: z
      .string()
      .min(2, { error: messages.nameAr })
      .max(AGENT_NAME_MAX_LENGTH, { error: messages.nameAr }),
    nameEn: z
      .string()
      .min(2, { error: messages.nameEn })
      .max(AGENT_NAME_MAX_LENGTH, { error: messages.nameEn }),
    cityAr: z.string().optional(),
    cityEn: z.string().optional(),
    addressAr: z.string().optional(),
    addressEn: z.string().optional(),
    phone: z.string().optional(),
    email: z.string().optional(),
    websiteUrl: z
      .string()
      .nullable()
      .optional()
      .transform((value, ctx) => {
        const result = websiteUrl(value, {
          format: messages.websiteUrl,
          length: messages.websiteUrlLength,
        });
        if ('issue' in result) {
          ctx.addIssue({ code: 'custom', message: result.issue });
          return z.NEVER;
        }
        return result.value;
      }),
    // Filled by the Cloudinary uploader or a pasted URL. Blank stays blank
    // ("no logo yet"); the host/cloud allowlist is enforced by the action.
    logoUrl: z.string().optional(),
    // The hide switch. Undefined keeps the stored value on an update (the
    // form always sends it, so undefined only arrives from other clients);
    // the create action defaults it to published.
    isPublished: z.boolean().optional(),
  });
}

export type AgentInput = z.infer<ReturnType<typeof agentInputSchema>>;

// What the form holds before the schema's transform runs: website/logo are
// raw strings (empty means cleared), isPublished a boolean.
export type AgentFormInput = z.input<ReturnType<typeof agentInputSchema>>;

export type SiteSettingsFieldMessages = {
  whatsappNumber: string;
  whatsappNumberLeadingZero: string;
  whatsappMessageEn: string;
  whatsappMessageAr: string;
  contactPhone: string;
  contactPhoneLength: string;
  contactEmail: string;
  contactEmailLength: string;
  factoryAddressEn: string;
  factoryAddressAr: string;
  workingHoursEn: string;
  workingHoursAr: string;
  mapsUrl: string;
  mapsUrlLength: string;
};

// Optional free text: trimmed, blank becomes null, and the limit is checked
// after trimming so trailing spaces cannot push a valid value over the edge.
function optionalText(max: number, message: string) {
  return z
    .string()
    .nullable()
    .optional()
    .transform((value, ctx) => {
      const trimmed = value?.trim() ?? '';
      if (trimmed === '') {
        return null;
      }
      if (trimmed.length > max) {
        ctx.addIssue({ code: 'custom', message });
        return z.NEVER;
      }
      return trimmed;
    });
}

// Site-wide settings. The WhatsApp field accepts anything a person might type
// (spaces, "+", "00", brackets) and its OUTPUT is the normalized digits — or
// null for a blank field, which is the valid "hide the button" state. The
// Server Action writes `parsed.data`, so the raw input is never stored.
//
// The contact phone and email are display values: the phone is stored exactly
// as typed (trimmed), and the email is trimmed and lowercased. Neither is
// coerced into a canonical machine format. Blank means null, which hides that
// row on the public contact page. Addresses and hours are trimmed
// optional text; `mapsUrl` is a full https URL, never http and never a bare
// path. There is deliberately no coordinates field any more: the columns stay
// for the web app, but the admin no longer reads or writes them.
export function siteSettingsInputSchema(messages: SiteSettingsFieldMessages) {
  return z.object({
    // `null` is accepted because the form's resolver has already run this
    // transform before the Server Action is called: a blank field arrives as
    // null, not as the raw empty string. Both mean "no WhatsApp".
    whatsappNumber: z
      .string()
      .nullable()
      .optional()
      .transform((value, ctx) => {
        const result = normalizeWhatsappNumber(value ?? '');
        if (!result.ok) {
          ctx.addIssue({
            code: 'custom',
            message:
              result.reason === 'leading_zero'
                ? messages.whatsappNumberLeadingZero
                : messages.whatsappNumber,
          });
          return z.NEVER;
        }
        return result.value;
      }),
    // Both greetings are optional and independent: an English-only or
    // Arabic-only greeting is a complete save. 300 characters is enough for
    // the pre-filled WhatsApp line without becoming a second message body.
    whatsappMessageEn: z
      .string()
      .max(300, { error: messages.whatsappMessageEn })
      .optional(),
    whatsappMessageAr: z
      .string()
      .max(300, { error: messages.whatsappMessageAr })
      .optional(),
    // A display value, so the formatting is kept: "the way visitors should
    // read it" is the owner's choice, not the schema's. The rule is still
    // strict about what may appear (no letters or other punctuation) and
    // counts real digits rather than characters, so "+20 100 123 4567" is
    // accepted while "12345" and "ext 5" are not. Trimmed before the length
    // check so trailing spaces cannot push a valid number over 30 characters.
    contactPhone: z
      .string()
      .nullable()
      .optional()
      .transform((value, ctx) => {
        const trimmed = value?.trim() ?? '';
        if (trimmed === '') {
          return null;
        }
        if (trimmed.length > 30) {
          ctx.addIssue({
            code: 'custom',
            message: messages.contactPhoneLength,
          });
          return z.NEVER;
        }
        if (!/^[0-9+\-(). ]+$/.test(trimmed)) {
          ctx.addIssue({ code: 'custom', message: messages.contactPhone });
          return z.NEVER;
        }
        const digits = trimmed.replace(/[^0-9]/g, '');
        if (digits.length < 6) {
          ctx.addIssue({ code: 'custom', message: messages.contactPhone });
          return z.NEVER;
        }
        return trimmed;
      }),
    // Emails are case-insensitive but stored lowercased, so the same address
    // typed with different capitals is one value. The length limit is checked
    // before the format rule so an overlong address reports the clearer
    // reason. Blank means "hide the email row".
    contactEmail: z
      .string()
      .nullable()
      .optional()
      .transform((value, ctx) => {
        const normalized = value?.trim().toLowerCase() ?? '';
        if (normalized === '') {
          return null;
        }
        if (normalized.length > 254) {
          ctx.addIssue({
            code: 'custom',
            message: messages.contactEmailLength,
          });
          return z.NEVER;
        }
        if (!z.email().safeParse(normalized).success) {
          ctx.addIssue({ code: 'custom', message: messages.contactEmail });
          return z.NEVER;
        }
        return normalized;
      }),
    factoryAddressEn: optionalText(300, messages.factoryAddressEn),
    factoryAddressAr: optionalText(300, messages.factoryAddressAr),
    workingHoursEn: optionalText(200, messages.workingHoursEn),
    workingHoursAr: optionalText(200, messages.workingHoursAr),
    mapsUrl: z
      .string()
      .nullable()
      .optional()
      .transform((value, ctx) => {
        const trimmed = value?.trim() ?? '';
        if (trimmed === '') {
          return null;
        }
        if (trimmed.length > 500) {
          ctx.addIssue({ code: 'custom', message: messages.mapsUrlLength });
          return z.NEVER;
        }
        try {
          const url = new URL(trimmed);
          // Absolute https only: `javascript:`, `data:` and relative paths
          // either parse with another protocol or fail `new URL` outright.
          if (url.protocol !== 'https:' || url.hostname === '') {
            throw new Error('not an absolute https URL');
          }
        } catch {
          ctx.addIssue({ code: 'custom', message: messages.mapsUrl });
          return z.NEVER;
        }
        return trimmed;
      }),
  });
}

export type SiteSettingsInput = z.infer<
  ReturnType<typeof siteSettingsInputSchema>
>;

// What the form holds before the schema's transform runs: both greetings may
// be omitted, and the number is the raw string in the input.
export type SiteSettingsFormInput = z.input<
  ReturnType<typeof siteSettingsInputSchema>
>;
