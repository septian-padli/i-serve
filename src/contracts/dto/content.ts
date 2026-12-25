import { z } from 'zod';
import { dateTime } from '../formats';
import {
  materialSchema,
  objectiveSchema,
  offsetMetaSchema,
  scenarioContextSchema,
} from './learning';
import { slugSchema } from './session';

export const contentStatusSchema = z.enum(['draft', 'published']);

/** Canonical source: urn:iserve:contract:1:UnitContent (docs/contracts/schemas/learning/UnitContent.schema.json). */
export const UNIT_CONTENT_SOURCE_ID = 'urn:iserve:contract:1:UnitContent';

export const unitContentSchema = z.strictObject({
  title: z.string().min(1),
  summary: z.string().nullable(),
  objectives: z.array(objectiveSchema),
  materials: materialSchema,
});

export type UnitContent = z.infer<typeof unitContentSchema>;

/** Canonical source: urn:iserve:contract:1:UnitCreate (docs/contracts/schemas/learning/UnitCreate.schema.json). */
export const UNIT_CREATE_SOURCE_ID = 'urn:iserve:contract:1:UnitCreate';

export const unitCreateSchema = z.strictObject({
  slug: slugSchema.optional(),
  title: z.string().min(1),
  summary: z.string().nullable(),
  objectives: z.array(objectiveSchema),
  materials: materialSchema,
});

export type UnitCreate = z.infer<typeof unitCreateSchema>;

/** Canonical source: urn:iserve:contract:1:UnitPatch (docs/contracts/schemas/learning/UnitPatch.schema.json). */
export const UNIT_PATCH_SOURCE_ID = 'urn:iserve:contract:1:UnitPatch';

export const unitPatchSchema = z
  .strictObject({
    slug: slugSchema.optional(),
    title: z.string().min(1).optional(),
    summary: z.string().nullable().optional(),
    objectives: z.array(objectiveSchema).optional(),
    materials: materialSchema.optional(),
  })
  .superRefine((value, ctx) => {
    if (Object.keys(value).length === 0) {
      ctx.addIssue({
        code: 'custom',
        message: 'At least one property must be provided in UnitPatch',
      });
    }
  });

export type UnitPatch = z.infer<typeof unitPatchSchema>;

/** Canonical source: urn:iserve:contract:1:UnitVersion (docs/contracts/schemas/learning/UnitVersion.schema.json). */
export const UNIT_VERSION_SOURCE_ID = 'urn:iserve:contract:1:UnitVersion';

export const unitVersionSchema = z.strictObject({
  version: z.number().int().min(1),
  sealedAt: dateTime().nullable(),
  content: unitContentSchema,
  updatedAt: dateTime(),
});

export type UnitVersion = z.infer<typeof unitVersionSchema>;

/** Canonical source: urn:iserve:contract:1:UnitVersionPage (docs/contracts/schemas/learning/UnitVersionPage.schema.json). */
export const UNIT_VERSION_PAGE_SOURCE_ID =
  'urn:iserve:contract:1:UnitVersionPage';

export const unitVersionPageSchema = z.strictObject({
  items: z.array(unitVersionSchema),
  pagination: offsetMetaSchema,
});

export type UnitVersionPage = z.infer<typeof unitVersionPageSchema>;

/** Canonical source: urn:iserve:contract:1:UnitManagement (docs/contracts/schemas/learning/UnitManagement.schema.json). */
export const UNIT_MANAGEMENT_SOURCE_ID = 'urn:iserve:contract:1:UnitManagement';

export const unitManagementSchema = z.strictObject({
  slug: slugSchema,
  status: contentStatusSchema,
  slugLocked: z.boolean(),
  published: unitVersionSchema.nullable(),
  draft: unitVersionSchema.nullable(),
  updatedAt: dateTime(),
  scenarioCount: z.number().int().min(0).nullable().optional(),
  sourceSessionCount: z.number().int().min(0).nullable().optional(),
});
export type UnitManagement = z.infer<typeof unitManagementSchema>;

/** Canonical source: urn:iserve:contract:1:UnitManagementPage (docs/contracts/schemas/learning/UnitManagementPage.schema.json). */
export const UNIT_MANAGEMENT_PAGE_SOURCE_ID =
  'urn:iserve:contract:1:UnitManagementPage';

export const unitManagementPageSchema = z.strictObject({
  items: z.array(unitManagementSchema),
  pagination: offsetMetaSchema,
});

export type UnitManagementPage = z.infer<typeof unitManagementPageSchema>;

/** Canonical source: urn:iserve:contract:1:ScenarioContent (docs/contracts/schemas/learning/ScenarioContent.schema.json). */
export const SCENARIO_CONTENT_SOURCE_ID =
  'urn:iserve:contract:1:ScenarioContent';

export const scenarioContentSchema = z.strictObject({
  title: z.string().min(1),
  summary: z.string().nullable(),
  objectives: z.array(objectiveSchema),
  context: scenarioContextSchema,
  materials: materialSchema.nullable(),
});

export type ScenarioContent = z.infer<typeof scenarioContentSchema>;

/** Canonical source: urn:iserve:contract:1:ScenarioCreate (docs/contracts/schemas/learning/ScenarioCreate.schema.json). */
export const SCENARIO_CREATE_SOURCE_ID = 'urn:iserve:contract:1:ScenarioCreate';

export const scenarioCreateSchema = z.strictObject({
  slug: slugSchema.optional(),
  title: z.string().min(1),
  summary: z.string().nullable(),
  objectives: z.array(objectiveSchema),
  context: scenarioContextSchema,
  materials: materialSchema.nullable(),
});

export type ScenarioCreate = z.infer<typeof scenarioCreateSchema>;

/** Canonical source: urn:iserve:contract:1:ScenarioPatch (docs/contracts/schemas/learning/ScenarioPatch.schema.json). */
export const SCENARIO_PATCH_SOURCE_ID = 'urn:iserve:contract:1:ScenarioPatch';

export const scenarioPatchSchema = z
  .strictObject({
    slug: slugSchema.optional(),
    title: z.string().min(1).optional(),
    summary: z.string().nullable().optional(),
    objectives: z.array(objectiveSchema).optional(),
    context: scenarioContextSchema.optional(),
    materials: materialSchema.nullable().optional(),
  })
  .superRefine((value, ctx) => {
    if (Object.keys(value).length === 0) {
      ctx.addIssue({
        code: 'custom',
        message: 'At least one property must be provided in ScenarioPatch',
      });
    }
  });

export type ScenarioPatch = z.infer<typeof scenarioPatchSchema>;

/** Canonical source: urn:iserve:contract:1:ScenarioVersion (docs/contracts/schemas/learning/ScenarioVersion.schema.json). */
export const SCENARIO_VERSION_SOURCE_ID =
  'urn:iserve:contract:1:ScenarioVersion';

export const scenarioVersionSchema = z.strictObject({
  version: z.number().int().min(1),
  sealedAt: dateTime().nullable(),
  content: scenarioContentSchema,
  updatedAt: dateTime(),
});

export type ScenarioVersion = z.infer<typeof scenarioVersionSchema>;

/** Canonical source: urn:iserve:contract:1:ScenarioVersionPage (docs/contracts/schemas/learning/ScenarioVersionPage.schema.json). */
export const SCENARIO_VERSION_PAGE_SOURCE_ID =
  'urn:iserve:contract:1:ScenarioVersionPage';

export const scenarioVersionPageSchema = z.strictObject({
  items: z.array(scenarioVersionSchema),
  pagination: offsetMetaSchema,
});

export type ScenarioVersionPage = z.infer<typeof scenarioVersionPageSchema>;

/** Canonical source: urn:iserve:contract:1:ScenarioManagement (docs/contracts/schemas/learning/ScenarioManagement.schema.json). */
export const SCENARIO_MANAGEMENT_SOURCE_ID =
  'urn:iserve:contract:1:ScenarioManagement';

export const scenarioManagementSchema = z.strictObject({
  slug: slugSchema,
  unitSlug: slugSchema,
  status: contentStatusSchema,
  slugLocked: z.boolean(),
  published: scenarioVersionSchema.nullable(),
  draft: scenarioVersionSchema.nullable(),
  updatedAt: dateTime(),
});

export type ScenarioManagement = z.infer<typeof scenarioManagementSchema>;

/** Canonical source: urn:iserve:contract:1:ScenarioManagementPage (docs/contracts/schemas/learning/ScenarioManagementPage.schema.json). */
export const SCENARIO_MANAGEMENT_PAGE_SOURCE_ID =
  'urn:iserve:contract:1:ScenarioManagementPage';

export const scenarioManagementPageSchema = z.strictObject({
  items: z.array(scenarioManagementSchema),
  pagination: offsetMetaSchema,
});

export type ScenarioManagementPage = z.infer<
  typeof scenarioManagementPageSchema
>;
