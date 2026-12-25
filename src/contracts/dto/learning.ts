import { z } from 'zod';
import { uri } from '../formats';
import {
  activityTypeSchema,
  slugSchema,
  unsignedIntStringSchema,
  uuidV7Schema,
} from './session';

/** Canonical source: urn:iserve:contract:1:OffsetMeta (docs/contracts/common/OffsetMeta.schema.json). */
export const OFFSET_META_SOURCE_ID = 'urn:iserve:contract:1:OffsetMeta';

export const offsetMetaSchema = z.strictObject({
  page: z.number().int().min(1),
  pageSize: z.number().int().min(1).max(100),
  total: unsignedIntStringSchema,
});

export type OffsetMeta = z.infer<typeof offsetMetaSchema>;

/** Canonical source: urn:iserve:contract:1:RichTextNode (docs/contracts/schemas/learning/RichTextNode.schema.json). */
export const RICH_TEXT_NODE_SOURCE_ID = 'urn:iserve:contract:1:RichTextNode';

export interface RichTextNode {
  type:
    | 'doc'
    | 'paragraph'
    | 'text'
    | 'heading'
    | 'bulletList'
    | 'orderedList'
    | 'listItem'
    | 'blockquote'
    | 'hardBreak'
    | 'table'
    | 'tableRow'
    | 'tableCell'
    | 'tableHeader'
    | 'image'
    | 'horizontalRule';
  text?: string;
  attrs?: {
    level?: number;
    assetId?: string;
    alt?: string;
    title?: string;
    colspan?: number;
    rowspan?: number;
    colwidth?: number[] | null;
    start?: number;
  };
  marks?: Array<{
    type: 'bold' | 'italic' | 'underline' | 'strike' | 'code' | 'link';
    attrs?: {
      href?: string;
    };
  }>;
  content?: RichTextNode[];
}

export const richTextNodeSchema: z.ZodType<RichTextNode> = z.lazy(() =>
  z.strictObject({
    type: z.enum([
      'doc',
      'paragraph',
      'text',
      'heading',
      'bulletList',
      'orderedList',
      'listItem',
      'blockquote',
      'hardBreak',
      'table',
      'tableRow',
      'tableCell',
      'tableHeader',
      'image',
      'horizontalRule',
    ]),
    text: z.string().optional(),
    attrs: z
      .strictObject({
        level: z.number().int().min(1).max(6).optional(),
        assetId: uuidV7Schema.optional(),
        alt: z.string().optional(),
        title: z.string().optional(),
        colspan: z.number().int().min(1).optional(),
        rowspan: z.number().int().min(1).optional(),
        colwidth: z.array(z.number().int().min(1)).nullable().optional(),
        start: z.number().int().min(1).optional(),
      })
      .optional(),
    marks: z
      .array(
        z.strictObject({
          type: z.enum([
            'bold',
            'italic',
            'underline',
            'strike',
            'code',
            'link',
          ]),
          attrs: z
            .strictObject({
              href: uri().optional(),
            })
            .optional(),
        }),
      )
      .optional(),
    content: z.array(richTextNodeSchema).optional(),
  }),
);

/** Canonical source: urn:iserve:contract:1:Material (docs/contracts/schemas/learning/Material.schema.json). */
export const MATERIAL_SOURCE_ID = 'urn:iserve:contract:1:Material';

export const materialSchema = z.strictObject({
  type: z.literal('doc'),
  content: z.array(richTextNodeSchema),
});

export type Material = z.infer<typeof materialSchema>;

/** Canonical source: urn:iserve:contract:1:Objective (docs/contracts/schemas/learning/Objective.schema.json). */
export const OBJECTIVE_SOURCE_ID = 'urn:iserve:contract:1:Objective';

export const objectiveSchema = z.strictObject({
  key: z.string().min(1),
  text: z.string().min(1),
});

export type Objective = z.infer<typeof objectiveSchema>;

/** Canonical source: urn:iserve:contract:1:PublicContext (docs/contracts/schemas/learning/PublicContext.schema.json). */
export const PUBLIC_CONTEXT_SOURCE_ID = 'urn:iserve:contract:1:PublicContext';

export const publicContextSchema = z.strictObject({
  setting: z.string().min(1).optional(),
  studentRole: z.string().min(1).optional(),
  brief: z.string().min(1).optional(),
});

export type PublicContext = z.infer<typeof publicContextSchema>;

/** Canonical source: urn:iserve:contract:1:Fact (docs/contracts/schemas/learning/Fact.schema.json). */
export const FACT_SOURCE_ID = 'urn:iserve:contract:1:Fact';

export const factSchema = z.strictObject({
  key: z.string().min(1),
  description: z.string().min(1),
  value: z.union([z.string(), z.number(), z.boolean(), z.array(z.string())]),
});

export type Fact = z.infer<typeof factSchema>;

/** Canonical source: urn:iserve:contract:1:ScenarioContext (docs/contracts/schemas/learning/ScenarioContext.schema.json). */
export const SCENARIO_CONTEXT_SOURCE_ID =
  'urn:iserve:contract:1:ScenarioContext';

export const scenarioContextSchema = z.strictObject({
  publicContext: publicContextSchema,
  facts: z.array(factSchema),
  notes: z.string().nullable(),
});

export type ScenarioContext = z.infer<typeof scenarioContextSchema>;

/** Canonical source: urn:iserve:contract:1:ActivityAvailability (docs/contracts/schemas/learning/ActivityAvailability.schema.json). */
export const ACTIVITY_AVAILABILITY_SOURCE_ID =
  'urn:iserve:contract:1:ActivityAvailability';

export const activityAvailabilitySchema = z.strictObject({
  activityType: activityTypeSchema,
  available: z.boolean(),
});

export type ActivityAvailability = z.infer<typeof activityAvailabilitySchema>;

/** Canonical source: urn:iserve:contract:1:UnitPublicSummary (docs/contracts/schemas/learning/UnitPublicSummary.schema.json). */
export const UNIT_PUBLIC_SUMMARY_SOURCE_ID =
  'urn:iserve:contract:1:UnitPublicSummary';

export const unitPublicSummarySchema = z.strictObject({
  slug: slugSchema,
  title: z.string().min(1),
  summary: z.string().nullable(),
});

export type UnitPublicSummary = z.infer<typeof unitPublicSummarySchema>;

/** Canonical source: urn:iserve:contract:1:ScenarioPublicSummary (docs/contracts/schemas/learning/ScenarioPublicSummary.schema.json). */
export const SCENARIO_PUBLIC_SUMMARY_SOURCE_ID =
  'urn:iserve:contract:1:ScenarioPublicSummary';

export const scenarioPublicSummarySchema = z.strictObject({
  slug: slugSchema,
  title: z.string().min(1),
  summary: z.string().nullable(),
  activities: z.array(activityAvailabilitySchema).max(3),
});

export type ScenarioPublicSummary = z.infer<typeof scenarioPublicSummarySchema>;

/** Canonical source: urn:iserve:contract:1:UnitPublic (docs/contracts/schemas/learning/UnitPublic.schema.json). */
export const UNIT_PUBLIC_SOURCE_ID = 'urn:iserve:contract:1:UnitPublic';

export const unitPublicSchema = z.strictObject({
  slug: slugSchema,
  title: z.string().min(1),
  summary: z.string().nullable(),
  objectives: z.array(objectiveSchema),
  materials: materialSchema,
  version: z.number().int().min(1),
  scenarios: z.array(scenarioPublicSummarySchema),
});

export type UnitPublic = z.infer<typeof unitPublicSchema>;

/** Canonical source: urn:iserve:contract:1:PublicUnitPage (docs/contracts/schemas/learning/PublicUnitPage.schema.json). */
export const PUBLIC_UNIT_PAGE_SOURCE_ID =
  'urn:iserve:contract:1:PublicUnitPage';
export const publicUnitPageSchema = z.strictObject({
  items: z.array(unitPublicSummarySchema),
  pagination: offsetMetaSchema,
});
export type PublicUnitPage = z.infer<typeof publicUnitPageSchema>;
/** Canonical source: urn:iserve:contract:1:UnitCard (docs/contracts/schemas/learning/UnitCard.schema.json). */
export const UNIT_CARD_SOURCE_ID = 'urn:iserve:contract:1:UnitCard';
export const unitCardSchema = z.strictObject({
  slug: slugSchema,
  title: z.string().min(1),
  summary: z.string().nullable(),
  objectives: z.array(objectiveSchema).max(2),
  objectiveCount: z.number().int().min(0),
  scenarioCount: z.number().int().min(0),
  availableActivities: z.array(activityTypeSchema).max(3),
  version: z.number().int().min(1),
});
export type UnitCard = z.infer<typeof unitCardSchema>;
/** Canonical source: urn:iserve:contract:1:UnitCardPage (docs/contracts/schemas/learning/UnitCardPage.schema.json). */
export const UNIT_CARD_PAGE_SOURCE_ID = 'urn:iserve:contract:1:UnitCardPage';
export const unitCardPageSchema = z.strictObject({
  items: z.array(unitCardSchema),
  pagination: offsetMetaSchema,
  revision: z.string().min(1).max(128),
});
export type UnitCardPage = z.infer<typeof unitCardPageSchema>;

/** Canonical source: urn:iserve:contract:1:ScenarioPublic (docs/contracts/schemas/learning/ScenarioPublic.schema.json). */
export const SCENARIO_PUBLIC_SOURCE_ID = 'urn:iserve:contract:1:ScenarioPublic';

export const scenarioPublicSchema = z.strictObject({
  slug: slugSchema,
  unitSlug: slugSchema,
  title: z.string().min(1),
  summary: z.string().nullable(),
  objectives: z.array(objectiveSchema),
  context: publicContextSchema,
  materials: materialSchema.nullable(),
  version: z.number().int().min(1),
  activities: z.array(activityAvailabilitySchema).max(3),
});

export type ScenarioPublic = z.infer<typeof scenarioPublicSchema>;

/** Canonical source: urn:iserve:contract:1:Readiness (docs/contracts/schemas/learning/Readiness.schema.json). */
export const READINESS_SOURCE_ID = 'urn:iserve:contract:1:Readiness';

export const readinessIssueSchema = z.strictObject({
  code: z.string().min(1),
  path: z.string().min(1),
  message: z.string().min(1),
});

export const readinessActivitySchema = z.strictObject({
  activityType: activityTypeSchema,
  ready: z.boolean(),
  issues: z.array(readinessIssueSchema),
  questionBankMode: z.enum(['legacy', 'categorized']).nullable(),
});

export const readinessSchema = z.strictObject({
  ready: z.boolean(),
  issues: z.array(readinessIssueSchema),
  activities: z.array(readinessActivitySchema).max(3),
});

export type Readiness = z.infer<typeof readinessSchema>;
