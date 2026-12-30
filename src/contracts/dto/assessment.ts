import { z } from 'zod';
import { dateTime } from '../formats';
import {
  assessmentStatusSchema,
  decimalStringSchema,
  feedbackStatusSchema,
  sessionSummarySchema,
  unsignedIntStringSchema,
  uuidV7Schema,
  versionPinsSchema,
} from './session';

/** Canonical source: urn:iserve:contract:1:PhonemeMetric (docs/contracts/schemas/assessment/PhonemeMetric.schema.json). */
export const PHONEME_METRIC_SOURCE_ID = 'urn:iserve:contract:1:PhonemeMetric';

export const phonemeMetricSchema = z.strictObject({
  phoneme: z.string().min(1),
  accuracyScore: decimalStringSchema.nullable(),
});

/** Canonical source: urn:iserve:contract:1:WordMetric (docs/contracts/schemas/assessment/WordMetric.schema.json). */
export const WORD_METRIC_SOURCE_ID = 'urn:iserve:contract:1:WordMetric';

export const wordMetricSchema = z.strictObject({
  word: z.string().min(1),
  accuracyScore: decimalStringSchema.nullable(),
  errorType: z.string().min(1).nullable().optional(),
  phonemes: z.array(phonemeMetricSchema),
});

/** Canonical source: urn:iserve:contract:1:SpeechMetrics (docs/contracts/schemas/assessment/SpeechMetrics.schema.json). */
export const SPEECH_METRICS_SOURCE_ID = 'urn:iserve:contract:1:SpeechMetrics';

export const speechMetricsSchema = z.strictObject({
  accuracyScore: decimalStringSchema.nullable(),
  fluencyScore: decimalStringSchema.nullable(),
  completenessScore: decimalStringSchema.nullable(),
  prosodyScore: decimalStringSchema.nullable(),
  pronunciationScore: decimalStringSchema.nullable(),
  recognizedText: z.string().min(1).nullable().optional(),
  words: z.array(wordMetricSchema),
});

/** Canonical source: urn:iserve:contract:1:NormalizedSpeechEvidence (docs/contracts/schemas/assessment/NormalizedSpeechEvidence.schema.json). */
export const NORMALIZED_SPEECH_EVIDENCE_SOURCE_ID =
  'urn:iserve:contract:1:NormalizedSpeechEvidence';

export const normalizedSpeechEvidenceSchema = z
  .strictObject({
    sessionId: uuidV7Schema,
    aiConfigurationVersionId: uuidV7Schema,
    source: z.discriminatedUnion('kind', [
      z.strictObject({
        kind: z.literal('conversation'),
        conversationSessionId: uuidV7Schema,
      }),
      z.strictObject({
        kind: z.literal('activity_answer'),
        activityAnswerId: uuidV7Schema,
      }),
      z.strictObject({
        kind: z.literal('vocab_attempt'),
        vocabAttemptId: uuidV7Schema,
      }),
    ]),
    segmentNo: z.number().int().min(1),
    status: z.enum(['valid', 'insufficient', 'technical_failed']),
    provider: z.literal('azure'),
    actualModel: z.string().min(1).nullable(),
    locale: z.string().min(1),
    assessmentMode: z.enum(['scripted', 'unscripted']),
    metrics: speechMetricsSchema.nullable(),
    audioDurationMs: unsignedIntStringSchema.nullable(),
    failureCode: z.string().min(1).nullable(),
  })
  .superRefine((value, ctx) => {
    if (value.status === 'technical_failed') {
      if (value.metrics !== null) {
        ctx.addIssue({
          code: 'custom',
          path: ['metrics'],
          message: 'technical_failed speech evidence must have null metrics',
        });
      }
      if (value.failureCode === null || value.failureCode.length < 1) {
        ctx.addIssue({
          code: 'custom',
          path: ['failureCode'],
          message: 'technical_failed speech evidence requires failureCode',
        });
      }
    }
  });

/** Canonical source: urn:iserve:contract:1:CriterionJudgment (docs/contracts/schemas/assessment/CriterionJudgment.schema.json). */
export const CRITERION_JUDGMENT_SOURCE_ID =
  'urn:iserve:contract:1:CriterionJudgment';

export const evidenceStatusSchema = z.enum(['rated', 'ne', 'not_applicable']);

export const criterionJudgmentSchema = z
  .strictObject({
    criterionKey: z.string().min(1),
    evidenceStatus: evidenceStatusSchema,
    rating: decimalStringSchema.nullable(),
    feedback: z.string().nullable(),
    supportingReferences: z.array(z.string().min(1)),
  })
  .superRefine((value, ctx) => {
    if (value.evidenceStatus === 'rated') {
      if (value.rating === null) {
        ctx.addIssue({
          code: 'custom',
          path: ['rating'],
          message: 'Rated criterion requires non-null rating',
        });
      }
    } else if (value.rating !== null) {
      ctx.addIssue({
        code: 'custom',
        path: ['rating'],
        message: 'Non-rated criterion must have null rating',
      });
    }
  });

/** Canonical source: urn:iserve:contract:1:ProviderJudgment (docs/contracts/schemas/assessment/ProviderJudgment.schema.json). */
export const PROVIDER_JUDGMENT_SOURCE_ID =
  'urn:iserve:contract:1:ProviderJudgment';

export const providerJudgmentSchema = z.strictObject({
  sessionId: uuidV7Schema,
  rubricVersionId: uuidV7Schema,
  aiConfigurationVersionId: uuidV7Schema,
  judgments: z.array(criterionJudgmentSchema),
  feedback: z.string().nullable(),
});

/** Canonical source: urn:iserve:contract:1:DimensionResult (docs/contracts/schemas/assessment/DimensionResult.schema.json). */
export const DIMENSION_RESULT_SOURCE_ID =
  'urn:iserve:contract:1:DimensionResult';

export const dimensionResultSchema = z
  .strictObject({
    criterionKey: z.string().min(1),
    label: z.string().min(1),
    evidenceStatus: evidenceStatusSchema,
    rating: decimalStringSchema.nullable(),
    weightedScore: decimalStringSchema.nullable(),
    feedback: z.string().nullable(),
  })
  .superRefine((value, ctx) => {
    if (value.evidenceStatus === 'rated') {
      if (value.rating === null) {
        ctx.addIssue({
          code: 'custom',
          path: ['rating'],
          message: 'Rated dimension requires non-null rating',
        });
      }
    } else {
      if (value.rating !== null) {
        ctx.addIssue({
          code: 'custom',
          path: ['rating'],
          message: 'Non-rated dimension must have null rating',
        });
      }
      if (value.weightedScore !== null) {
        ctx.addIssue({
          code: 'custom',
          path: ['weightedScore'],
          message: 'Non-rated dimension must have null weightedScore',
        });
      }
    }
  });

/** Canonical source: urn:iserve:contract:1:Assessment (docs/contracts/schemas/assessment/Assessment.schema.json). */
export const ASSESSMENT_SOURCE_ID = 'urn:iserve:contract:1:Assessment';

const TERMINAL_ASSESSMENT_STATUSES = new Set([
  'completed',
  'withheld',
  'failed',
  'not_applicable',
]);

export const assessmentSchema = z
  .strictObject({
    status: assessmentStatusSchema,
    finalScore: decimalStringSchema.nullable(),
    weightedMean: decimalStringSchema.nullable(),
    cefrLevel: z.enum(['A1', 'A2', 'B1', 'B2', 'C1', 'C2']).nullable(),
    feedbackStatus: feedbackStatusSchema,
    feedback: z.string().nullable(),
    feedbackLanguage: z.enum(['en', 'id']).nullable(),
    assessedAt: dateTime().nullable(),
    dimensions: z.array(dimensionResultSchema),
  })
  .superRefine((value, ctx) => {
    if (value.status === 'completed') {
      if (value.finalScore === null) {
        ctx.addIssue({
          code: 'custom',
          path: ['finalScore'],
          message: 'Completed assessment requires finalScore',
        });
      }
    } else {
      if (value.finalScore !== null) {
        ctx.addIssue({
          code: 'custom',
          path: ['finalScore'],
          message: 'Non-completed assessment requires null finalScore',
        });
      }
      if (value.weightedMean !== null) {
        ctx.addIssue({
          code: 'custom',
          path: ['weightedMean'],
          message: 'Non-completed assessment requires null weightedMean',
        });
      }
      if (value.cefrLevel !== null) {
        ctx.addIssue({
          code: 'custom',
          path: ['cefrLevel'],
          message: 'Non-completed assessment requires null cefrLevel',
        });
      }
    }

    if (value.feedbackStatus === 'completed') {
      if (value.feedback === null) {
        ctx.addIssue({
          code: 'custom',
          path: ['feedback'],
          message: 'Completed feedbackStatus requires non-null feedback',
        });
      }
    } else if (value.feedback !== null) {
      ctx.addIssue({
        code: 'custom',
        path: ['feedback'],
        message: 'Non-completed feedbackStatus requires null feedback',
      });
    }

    if (value.cefrLevel === null && value.weightedMean !== null) {
      ctx.addIssue({
        code: 'custom',
        path: ['weightedMean'],
        message: 'Null cefrLevel requires null weightedMean',
      });
    } else if (value.cefrLevel !== null && value.weightedMean === null) {
      ctx.addIssue({
        code: 'custom',
        path: ['weightedMean'],
        message: 'Non-null cefrLevel requires non-null weightedMean',
      });
    }

    if (TERMINAL_ASSESSMENT_STATUSES.has(value.status)) {
      if (value.assessedAt === null) {
        ctx.addIssue({
          code: 'custom',
          path: ['assessedAt'],
          message: 'Terminal assessment status requires assessedAt',
        });
      }
    } else if (value.assessedAt !== null) {
      ctx.addIssue({
        code: 'custom',
        path: ['assessedAt'],
        message: 'Non-terminal assessment status requires null assessedAt',
      });
    }
  });

/** Canonical source: urn:iserve:contract:1:SpeechEvidenceView (docs/contracts/schemas/assessment/SpeechEvidenceView.schema.json). */
export const SPEECH_EVIDENCE_VIEW_SOURCE_ID =
  'urn:iserve:contract:1:SpeechEvidenceView';

export const speechEvidenceViewSchema = z.strictObject({
  source: z.discriminatedUnion('kind', [
    z.strictObject({
      kind: z.literal('conversation'),
      segmentNo: z.number().int().min(1),
    }),
    z.strictObject({
      kind: z.literal('activity_answer'),
      position: z.number().int().min(1).max(5),
      submissionNo: z.number().int().min(1),
      segmentNo: z.number().int().min(1),
    }),
    z.strictObject({
      kind: z.literal('vocab_attempt'),
      position: z.number().int().min(1),
      submissionNo: z.number().int().min(1),
      segmentNo: z.number().int().min(1),
    }),
  ]),
  status: z.enum(['valid', 'insufficient', 'technical_failed']),
  metrics: speechMetricsSchema.nullable(),
  locale: z.string().min(1),
  assessedAt: dateTime(),
});

/** Canonical source: urn:iserve:contract:1:AnswerSubmission (docs/contracts/schemas/practice/AnswerSubmission.schema.json). */
export const ANSWER_SUBMISSION_SOURCE_ID =
  'urn:iserve:contract:1:AnswerSubmission';

export const answerSubmissionSchema = z.strictObject({
  submissionNo: z.number().int().min(1),
  position: z.number().int().min(1).max(5),
  answerType: z.enum(['audio', 'boolean']),
  /** Actual True/False choice for boolean submissions; null for spoken ones. */
  booleanValue: z.boolean().nullable(),
  status: z.enum([
    'pending',
    'accepted',
    'superseded',
    'rejected',
    'technical_failed',
  ]),
  acceptedAt: dateTime().nullable(),
  failureCode: z.string().min(1).nullable(),
  stateRevision: unsignedIntStringSchema,
});

/** Canonical source: urn:iserve:contract:1:HistoricalQuestion (docs/contracts/schemas/assessment/HistoricalQuestion.schema.json). */
export const HISTORICAL_QUESTION_SOURCE_ID =
  'urn:iserve:contract:1:HistoricalQuestion';

export const historicalQuestionSchema = z.strictObject({
  position: z.number().int().min(1).max(5),
  questionText: z.string().nullable(),
  acceptedSubmissionNo: z.number().int().min(1).nullable(),
  /** True/false outcome once assessed; null for spoken or unassessed slots. */
  comprehensionResult: z.enum(['correct', 'incorrect']).nullable(),
  submissions: z.array(answerSubmissionSchema),
});

/** Canonical source: urn:iserve:contract:1:VocabAttempt (docs/contracts/schemas/practice/VocabAttempt.schema.json). */
export const VOCAB_ATTEMPT_SOURCE_ID = 'urn:iserve:contract:1:VocabAttempt';

export const vocabAttemptSchema = z
  .strictObject({
    position: z.number().int().min(1),
    submissionNo: z.number().int().min(1),
    academicAttemptNo: z.number().int().min(1).nullable(),
    status: z.enum([
      'pending',
      'processing',
      'assessed',
      'insufficient',
      'rejected',
      'technical_failed',
    ]),
    itemScore: decimalStringSchema.nullable(),
    meetsThreshold: z.boolean().nullable(),
    feedback: z.string().nullable(),
    metrics: speechMetricsSchema.nullable(),
    stateRevision: unsignedIntStringSchema,
    assessedAt: dateTime().nullable(),
  })
  .superRefine((value, ctx) => {
    if (value.status === 'assessed') {
      if (value.academicAttemptNo === null) {
        ctx.addIssue({
          code: 'custom',
          path: ['academicAttemptNo'],
          message: 'Assessed vocab attempt requires academicAttemptNo',
        });
      }
      if (value.itemScore === null) {
        ctx.addIssue({
          code: 'custom',
          path: ['itemScore'],
          message: 'Assessed vocab attempt requires itemScore',
        });
      }
      if (value.meetsThreshold === null) {
        ctx.addIssue({
          code: 'custom',
          path: ['meetsThreshold'],
          message: 'Assessed vocab attempt requires meetsThreshold',
        });
      }
    } else {
      if (value.itemScore !== null) {
        ctx.addIssue({
          code: 'custom',
          path: ['itemScore'],
          message: 'Non-assessed vocab attempt requires null itemScore',
        });
      }
      if (value.meetsThreshold !== null) {
        ctx.addIssue({
          code: 'custom',
          path: ['meetsThreshold'],
          message: 'Non-assessed vocab attempt requires null meetsThreshold',
        });
      }
    }

    if (
      (value.status === 'rejected' || value.status === 'technical_failed') &&
      value.academicAttemptNo !== null
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['academicAttemptNo'],
        message: 'Rejected/technical_failed attempt requires null attempt no',
      });
    }

    if (value.status === 'pending' || value.status === 'processing') {
      if (value.academicAttemptNo !== null) {
        ctx.addIssue({
          code: 'custom',
          path: ['academicAttemptNo'],
          message: 'Pending/processing attempt requires null academicAttemptNo',
        });
      }
      if (value.assessedAt !== null) {
        ctx.addIssue({
          code: 'custom',
          path: ['assessedAt'],
          message: 'Pending/processing attempt requires null assessedAt',
        });
      }
    } else if (value.assessedAt === null) {
      ctx.addIssue({
        code: 'custom',
        path: ['assessedAt'],
        message: 'Terminal vocab attempt requires assessedAt',
      });
    }
  });

/** Canonical source: urn:iserve:contract:1:HistoricalVocabItem (docs/contracts/schemas/assessment/HistoricalVocabItem.schema.json). */
export const HISTORICAL_VOCAB_ITEM_SOURCE_ID =
  'urn:iserve:contract:1:HistoricalVocabItem';

export const historicalVocabItemSchema = z.strictObject({
  position: z.number().int().min(1),
  referenceText: z.string().min(1),
  textKind: z.enum(['word', 'phrase', 'sentence']),
  status: z.enum([
    'pending',
    'in_progress',
    'passed',
    'exhausted',
    'failed',
    'skipped',
  ]),
  selectedSubmissionNo: z.number().int().min(1).nullable(),
  attempts: z.array(vocabAttemptSchema),
});

/** Canonical source: urn:iserve:contract:1:ResultProvenance (docs/contracts/schemas/assessment/ResultProvenance.schema.json). */
export const RESULT_PROVENANCE_SOURCE_ID =
  'urn:iserve:contract:1:ResultProvenance';

/**
 * Academic version provenance only. Effective provider/model diagnostics stay
 * in internal usage records and never enter ordinary Student/Lecturer DTOs.
 */
export const resultProvenanceSchema = z.strictObject({
  rubricLabel: z.string().min(1),
  rubricVersion: z.number().int().min(1),
  aiConfigurationVersion: z.number().int().min(1),
});

/** Canonical source: urn:iserve:contract:1:ResultDetail (docs/contracts/schemas/assessment/ResultDetail.schema.json). */
export const RESULT_DETAIL_SOURCE_ID = 'urn:iserve:contract:1:ResultDetail';

export const resultDetailSchema = z.strictObject({
  session: sessionSummarySchema,
  versions: versionPinsSchema,
  assessment: assessmentSchema.nullable(),
  speechMetrics: z.array(speechEvidenceViewSchema),
  activityQuestions: z.array(historicalQuestionSchema).max(5),
  vocabItems: z.array(historicalVocabItemSchema),
  provenance: resultProvenanceSchema.nullable(),
});

export type SpeechMetrics = z.infer<typeof speechMetricsSchema>;
export type NormalizedSpeechEvidence = z.infer<
  typeof normalizedSpeechEvidenceSchema
>;
export type CriterionJudgment = z.infer<typeof criterionJudgmentSchema>;
export type ProviderJudgment = z.infer<typeof providerJudgmentSchema>;
export type DimensionResult = z.infer<typeof dimensionResultSchema>;
export type Assessment = z.infer<typeof assessmentSchema>;
export type SpeechEvidenceView = z.infer<typeof speechEvidenceViewSchema>;
export type AnswerSubmission = z.infer<typeof answerSubmissionSchema>;
export type VocabAttempt = z.infer<typeof vocabAttemptSchema>;
export type ResultProvenance = z.infer<typeof resultProvenanceSchema>;
export type ResultDetail = z.infer<typeof resultDetailSchema>;
