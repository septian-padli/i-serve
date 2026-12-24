import { z } from 'zod';
import { dateTime } from '../formats';
import { factSchema, offsetMetaSchema } from './learning';
import {
  activityTypeSchema,
  decimalStringSchema,
  uuidV7Schema,
} from './session';

const positiveIntStringSchema = z.string().regex(/^[1-9][0-9]*$/);

/** Canonical source: urn:iserve:contract:1:SimulationEvent (docs/contracts/schemas/learning/SimulationEvent.schema.json). */
export const SIMULATION_EVENT_SOURCE_ID =
  'urn:iserve:contract:1:SimulationEvent';

const uniqueStringList = (field: string) =>
  z.array(z.string().min(1)).superRefine((items, ctx) => {
    if (new Set(items).size !== items.length) {
      ctx.addIssue({
        code: 'custom',
        message: `${field} items must be unique`,
      });
    }
  });

export const simulationEventOutcomeSchema = z
  .strictObject({
    key: z.string().min(1),
    description: z.string().min(1),
    factKeys: uniqueStringList('factKeys'),
    invalidatesFactKeys: uniqueStringList('invalidatesFactKeys').optional(),
    requiresEventKeys: uniqueStringList('requiresEventKeys').optional(),
    requiresFactKeys: uniqueStringList('requiresFactKeys').optional(),
  })
  .superRefine((outcome, ctx) => {
    if (!outcome.invalidatesFactKeys) return;
    for (const factKey of outcome.invalidatesFactKeys) {
      if (!outcome.factKeys.includes(factKey)) {
        ctx.addIssue({
          code: 'custom',
          path: ['invalidatesFactKeys'],
          message: `invalidatesFactKeys must be a subset of factKeys: ${factKey}`,
        });
      }
    }
  });

export const simulationEventSchema = z.strictObject({
  key: z.string().min(1),
  trigger: z.string().min(1),
  requiresEventKeys: uniqueStringList('requiresEventKeys').optional(),
  requiresFactKeys: uniqueStringList('requiresFactKeys').optional(),
  outcomes: z.array(simulationEventOutcomeSchema).min(1),
});

export type SimulationEvent = z.infer<typeof simulationEventSchema>;

/** Canonical source: urn:iserve:contract:1:ConversationConfig (docs/contracts/schemas/learning/ConversationConfig.schema.json). */
export const CONVERSATION_CONFIG_SOURCE_ID =
  'urn:iserve:contract:1:ConversationConfig';

export const conversationConfigSchema = z.strictObject({
  initiator: z.enum(['student', 'ai']),
  referenceDialogues: z.array(
    z.strictObject({
      speaker: z.enum(['student', 'guest']),
      text: z.string().min(1),
    }),
  ),
  guestProfile: z.strictObject({
    name: z.string().min(1),
    personality: z.array(z.string().min(1)),
    preferences: z.array(z.string().min(1)),
    requirements: z.array(z.string().min(1)),
    brief: z.string().nullable(),
  }),
  studentRole: z.string().min(1),
  meaning: z.string().nullable(),
  rules: z.array(
    z.strictObject({
      key: z.string().min(1),
      text: z.string().min(1),
    }),
  ),
  simulationFacts: z.array(factSchema),
  simulationEvents: z.array(simulationEventSchema),
  adaptivePrompts: z.array(
    z.strictObject({
      triggerKey: z.string().min(1),
      utterance: z.string().min(1),
      competence: z.string().min(1),
    }),
  ),
  objectiveRules: z.array(
    z.strictObject({
      objectiveKey: z.string().min(1),
      rule: z.string().min(1),
      required: z.boolean(),
      closing: z.boolean().optional(),
      verifiedFactKeys: z
        .array(z.string().min(1))
        .superRefine((items, ctx) => {
          if (new Set(items).size !== items.length) {
            ctx.addIssue({
              code: 'custom',
              message: 'verifiedFactKeys items must be unique',
            });
          }
        })
        .optional(),
    }),
  ),
  expectedOutcome: z
    .strictObject({
      kind: z.string().min(1),
      requirements: z.array(z.string().min(1)),
    })
    .nullable(),
  inactivityLimitMs: positiveIntStringSchema.nullable(),
  maxDurationMs: positiveIntStringSchema.nullable(),
});

export type ConversationConfig = z.infer<typeof conversationConfigSchema>;

/** Canonical source: urn:iserve:contract:1:ConversationConfigWrite (docs/contracts/schemas/learning/ConversationConfigWrite.schema.json). */
export const CONVERSATION_CONFIG_WRITE_SOURCE_ID =
  'urn:iserve:contract:1:ConversationConfigWrite';

export const conversationConfigWriteSchema = z.strictObject({
  activityType: z.literal('conversation'),
  configuration: conversationConfigSchema,
});

export type ConversationConfigWrite = z.infer<
  typeof conversationConfigWriteSchema
>;

/** Canonical source: urn:iserve:contract:1:ActivityConfig (docs/contracts/schemas/learning/ActivityConfig.schema.json). */
export const ACTIVITY_CONFIG_SOURCE_ID = 'urn:iserve:contract:1:ActivityConfig';

export const activityConfigSchema = z.strictObject({
  replayLimit: z.number().int().min(0).nullable(),
  showQuestionText: z.boolean().nullable(),
  maxAnswerDurationMs: positiveIntStringSchema.nullable(),
  maxAnswerSubmissions: z.number().int().min(1).nullable(),
});

export type ActivityConfig = z.infer<typeof activityConfigSchema>;

/** Canonical source: urn:iserve:contract:1:ActivityConfigWrite (docs/contracts/schemas/learning/ActivityConfigWrite.schema.json). */
export const ACTIVITY_CONFIG_WRITE_SOURCE_ID =
  'urn:iserve:contract:1:ActivityConfigWrite';

export const activityConfigWriteSchema = z.strictObject({
  activityType: z.literal('activity'),
  configuration: activityConfigSchema,
});

export type ActivityConfigWrite = z.infer<typeof activityConfigWriteSchema>;

/** Canonical source: urn:iserve:contract:1:VocabConfig (docs/contracts/schemas/learning/VocabConfig.schema.json). */
export const VOCAB_CONFIG_SOURCE_ID = 'urn:iserve:contract:1:VocabConfig';

const policyRefSchema = z.strictObject({
  policyKey: z.string().min(1),
});
const vocabAssessmentPolicySchema = z
  .strictObject({
    version: z.literal(1),
    approvalState: z.literal('synthetic_fixture'),
    scope: z.literal('synthetic_only'),
    itemCount: z.number().int().min(1),
    maxAcademicAttempts: z.number().int().min(1),
    minimumScore: decimalStringSchema,
    retryThreshold: decimalStringSchema,
    aggregation: z.enum(['best', 'latest', 'average', 'first']),
    roundingDecimals: z.number().int().min(0).max(6),
    textKinds: z.array(z.enum(['word', 'phrase', 'sentence'])).min(1),
  })
  .superRefine((policy, ctx) => {
    if (new Set(policy.textKinds).size !== policy.textKinds.length) {
      ctx.addIssue({
        code: 'custom',
        path: ['textKinds'],
        message: 'textKinds must not contain duplicates',
      });
    }
  });
const selectionPolicySchema = z.strictObject({
  policyKey: z.string().min(1),
  assessmentPolicy: vocabAssessmentPolicySchema.optional(),
});
export const vocabConfigSchema = z.strictObject({
  itemCount: z.number().int().min(1).nullable(),
  minimumScore: decimalStringSchema.nullable(),
  maxAcademicAttempts: z.number().int().min(1).nullable(),
  selectionPolicy: selectionPolicySchema.nullable(),
  progressionPolicy: policyRefSchema.nullable(),
  referenceAudioEnabled: z.boolean().nullable(),
  referenceAudioReplayLimit: z.number().int().min(0).nullable(),
});

export type VocabConfig = z.infer<typeof vocabConfigSchema>;

/** Canonical source: urn:iserve:contract:1:VocabConfigWrite (docs/contracts/schemas/learning/VocabConfigWrite.schema.json). */
export const VOCAB_CONFIG_WRITE_SOURCE_ID =
  'urn:iserve:contract:1:VocabConfigWrite';

export const vocabConfigWriteSchema = z.strictObject({
  activityType: z.literal('vocab_focus'),
  configuration: vocabConfigSchema,
});

export type VocabConfigWrite = z.infer<typeof vocabConfigWriteSchema>;

/** Canonical source: urn:iserve:contract:1:ConfigWrite (docs/contracts/schemas/learning/ConfigWrite.schema.json). */
export const CONFIG_WRITE_SOURCE_ID = 'urn:iserve:contract:1:ConfigWrite';

export const configWriteSchema = z.discriminatedUnion('activityType', [
  conversationConfigWriteSchema,
  activityConfigWriteSchema,
  vocabConfigWriteSchema,
]);

export type ConfigWrite = z.infer<typeof configWriteSchema>;

/** Canonical source: urn:iserve:contract:1:ConfigVersion (docs/contracts/schemas/learning/ConfigVersion.schema.json). */
export const CONFIG_VERSION_SOURCE_ID = 'urn:iserve:contract:1:ConfigVersion';

export const configVersionSchema = z.strictObject({
  version: z.number().int().min(1),
  sealedAt: dateTime().nullable(),
  content: configWriteSchema,
  aiConfigurationVersionId: uuidV7Schema.nullable(),
  updatedAt: dateTime(),
});

export type ConfigVersion = z.infer<typeof configVersionSchema>;

/** Canonical source: urn:iserve:contract:1:ConfigVersionPage (docs/contracts/schemas/learning/ConfigVersionPage.schema.json). */
export const CONFIG_VERSION_PAGE_SOURCE_ID =
  'urn:iserve:contract:1:ConfigVersionPage';

export const configVersionPageSchema = z.strictObject({
  items: z.array(configVersionSchema),
  pagination: offsetMetaSchema,
});

export type ConfigVersionPage = z.infer<typeof configVersionPageSchema>;

/** Canonical source: urn:iserve:contract:1:ConfigManagement (docs/contracts/schemas/learning/ConfigManagement.schema.json). */
export const CONFIG_MANAGEMENT_SOURCE_ID =
  'urn:iserve:contract:1:ConfigManagement';

export const configManagementSchema = z.strictObject({
  activityType: activityTypeSchema,
  enabled: z.boolean(),
  published: configVersionSchema.nullable(),
  draft: configVersionSchema.nullable(),
});

export type ConfigManagement = z.infer<typeof configManagementSchema>;

/** Canonical source: urn:iserve:contract:1:ConfigList (docs/contracts/schemas/learning/ConfigList.schema.json). */
export const CONFIG_LIST_SOURCE_ID = 'urn:iserve:contract:1:ConfigList';

export const configListSchema = z.strictObject({
  items: z.array(configManagementSchema).max(3),
});

export type ConfigList = z.infer<typeof configListSchema>;

/** Canonical source: urn:iserve:contract:1:AvailabilityPatch (docs/contracts/schemas/learning/AvailabilityPatch.schema.json). */
export const AVAILABILITY_PATCH_SOURCE_ID =
  'urn:iserve:contract:1:AvailabilityPatch';

export const availabilityPatchSchema = z.strictObject({
  enabled: z.boolean(),
});

export type AvailabilityPatch = z.infer<typeof availabilityPatchSchema>;

/**
 * Catch the Point question categories. `null` means the historical question was
 * never classified; it is never inferred.
 */
export const questionTypeSchema = z.enum([
  'true_false',
  'short_answer',
  'sentence_completion',
  'case_study',
]);

export type QuestionType = z.infer<typeof questionTypeSchema>;

/**
 * Stable academic source identifier (for example `U2-C1-01`). The identifier is
 * unique inside one configuration version; the persisted `questionKey` remains
 * the database identity.
 */
export const questionSourceKeySchema = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/);

/**
 * Documented maximum points per category. The value is derived so a bank can
 * never store a category and a conflicting point value side by side.
 */
export const QUESTION_MAX_POINTS: Record<QuestionType, 1 | 2> = {
  true_false: 1,
  short_answer: 1,
  sentence_completion: 1,
  case_study: 2,
};

/**
 * Documented attempt composition: the minimum eligible questions per category
 * that guarantee one compliant five-question package (2 + 1 + 1 + 1).
 */
export const QUESTION_CATEGORY_QUORUM: Record<QuestionType, number> = {
  true_false: 1,
  short_answer: 1,
  sentence_completion: 1,
  case_study: 2,
};

/** Canonical source: urn:iserve:contract:1:QuestionWrite (docs/contracts/schemas/learning/QuestionWrite.schema.json). */
export const QUESTION_WRITE_SOURCE_ID = 'urn:iserve:contract:1:QuestionWrite';

export const questionWriteSchema = z.strictObject({
  questionText: z.string().min(1),
  questionType: questionTypeSchema.nullable(),
  sourceKey: questionSourceKeySchema.nullable(),
  referenceAnswer: z.string().nullable(),
  expectedPoints: z.array(z.string().min(1)),
  eligible: z.boolean(),
  position: z.number().int().min(1),
  audioAssetId: uuidV7Schema.nullable(),
});

export type QuestionWrite = z.infer<typeof questionWriteSchema>;

/** Canonical source: urn:iserve:contract:1:Question (docs/contracts/schemas/learning/Question.schema.json). */
export const QUESTION_SOURCE_ID = 'urn:iserve:contract:1:Question';

export const questionSchema = z.strictObject({
  questionKey: uuidV7Schema,
  questionText: z.string().min(1),
  questionType: questionTypeSchema.nullable(),
  sourceKey: questionSourceKeySchema.nullable(),
  maxPoints: z.number().int().min(1).max(2).nullable(),
  referenceAnswer: z.string().nullable(),
  expectedPoints: z.array(z.string().min(1)),
  eligible: z.boolean(),
  position: z.number().int().min(1),
  audioAssetId: uuidV7Schema.nullable(),
});

export type Question = z.infer<typeof questionSchema>;

/** Canonical source: urn:iserve:contract:1:QuestionPage (docs/contracts/schemas/learning/QuestionPage.schema.json). */
export const QUESTION_PAGE_SOURCE_ID = 'urn:iserve:contract:1:QuestionPage';

export const questionPageSchema = z.strictObject({
  items: z.array(questionSchema),
  pagination: offsetMetaSchema,
});

export type QuestionPage = z.infer<typeof questionPageSchema>;

export const vocabTextKindSchema = z.enum(['word', 'phrase', 'sentence']);

/** Canonical source: urn:iserve:contract:1:VocabReferenceWrite (docs/contracts/schemas/learning/VocabReferenceWrite.schema.json). */
export const VOCAB_REFERENCE_WRITE_SOURCE_ID =
  'urn:iserve:contract:1:VocabReferenceWrite';

export const vocabReferenceWriteSchema = z.strictObject({
  referenceText: z.string().min(1),
  textKind: vocabTextKindSchema,
  eligible: z.boolean(),
  position: z.number().int().min(1),
  audioAssetId: uuidV7Schema.nullable(),
});

export type VocabReferenceWrite = z.infer<typeof vocabReferenceWriteSchema>;

/** Canonical source: urn:iserve:contract:1:VocabReference (docs/contracts/schemas/learning/VocabReference.schema.json). */
export const VOCAB_REFERENCE_SOURCE_ID = 'urn:iserve:contract:1:VocabReference';

export const vocabReferenceSchema = z.strictObject({
  referenceKey: uuidV7Schema,
  referenceText: z.string().min(1),
  textKind: vocabTextKindSchema,
  eligible: z.boolean(),
  position: z.number().int().min(1),
  audioAssetId: uuidV7Schema.nullable(),
});

export type VocabReference = z.infer<typeof vocabReferenceSchema>;

/** Canonical source: urn:iserve:contract:1:VocabReferencePage (docs/contracts/schemas/learning/VocabReferencePage.schema.json). */
export const VOCAB_REFERENCE_PAGE_SOURCE_ID =
  'urn:iserve:contract:1:VocabReferencePage';

export const vocabReferencePageSchema = z.strictObject({
  items: z.array(vocabReferenceSchema),
  pagination: offsetMetaSchema,
});

export type VocabReferencePage = z.infer<typeof vocabReferencePageSchema>;

/** Canonical source: urn:iserve:contract:1:QuestionBatchWrite (docs/contracts/schemas/learning/QuestionBatchWrite.schema.json). */
export const QUESTION_BATCH_WRITE_SOURCE_ID =
  'urn:iserve:contract:1:QuestionBatchWrite';

export const questionBatchItemSchema = z.strictObject({
  questionKey: uuidV7Schema,
  questionText: z.string().min(1),
  questionType: questionTypeSchema.nullable(),
  sourceKey: questionSourceKeySchema.nullable(),
  referenceAnswer: z.string().nullable(),
  expectedPoints: z.array(z.string().min(1)),
  eligible: z.boolean(),
  position: z.number().int().min(1),
});

export const questionBatchWriteSchema = z.strictObject({
  updates: z.array(questionBatchItemSchema).min(1).max(500),
});

export type QuestionBatchItem = z.infer<typeof questionBatchItemSchema>;
export type QuestionBatchWrite = z.infer<typeof questionBatchWriteSchema>;

/** Canonical source: urn:iserve:contract:1:QuestionBatchUpdate (docs/contracts/schemas/learning/QuestionBatchUpdate.schema.json). */
export const QUESTION_BATCH_UPDATE_SOURCE_ID =
  'urn:iserve:contract:1:QuestionBatchUpdate';

export const questionBatchUpdateSchema = z.strictObject({
  items: z.array(questionSchema),
});

export type QuestionBatchUpdate = z.infer<typeof questionBatchUpdateSchema>;

/** Canonical source: urn:iserve:contract:1:QuestionAudioSummary (docs/contracts/schemas/learning/QuestionAudioSummary.schema.json). */
export const QUESTION_AUDIO_SUMMARY_SOURCE_ID =
  'urn:iserve:contract:1:QuestionAudioSummary';

export const questionAudioSummarySchema = z.strictObject({
  total: z.number().int().min(0),
  notGenerated: z.number().int().min(0),
  awaitingApproval: z.number().int().min(0),
  approved: z.number().int().min(0),
  unprocessed: z.number().int().min(0),
});

export type QuestionAudioSummary = z.infer<typeof questionAudioSummarySchema>;

/** Canonical source: urn:iserve:contract:1:QuestionAudioBatchResult (docs/contracts/schemas/learning/QuestionAudioBatchResult.schema.json). */
export const QUESTION_AUDIO_BATCH_RESULT_SOURCE_ID =
  'urn:iserve:contract:1:QuestionAudioBatchResult';

export const questionAudioBatchStatusSchema = z.enum([
  'generated',
  'approved',
  'skipped',
  'failed',
]);

export const questionAudioBatchItemSchema = z.strictObject({
  questionKey: uuidV7Schema,
  status: questionAudioBatchStatusSchema,
  assetId: uuidV7Schema.nullable(),
  detail: z.string().nullable(),
});

export const questionAudioBatchResultSchema = z.strictObject({
  results: z.array(questionAudioBatchItemSchema),
  summary: questionAudioSummarySchema,
});

export type QuestionAudioBatchItem = z.infer<
  typeof questionAudioBatchItemSchema
>;
export type QuestionAudioBatchResult = z.infer<
  typeof questionAudioBatchResultSchema
>;

/** Canonical source: urn:iserve:contract:1:TtsRequest (docs/contracts/schemas/learning/TtsRequest.schema.json). */
export const TTS_REQUEST_SOURCE_ID = 'urn:iserve:contract:1:TtsRequest';

export const ttsRequestSchema = z.strictObject({});

export type TtsRequest = z.infer<typeof ttsRequestSchema>;
