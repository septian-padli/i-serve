import { z } from 'zod';
import {
  CALIBRATION_FORMAT_VERSION,
  SUPPORTED_RUBRIC_VERSION,
  humanCaseRefSchema,
  ratingValueSchema,
} from './fixture-schema';

export const evidenceAvailabilitySchema = z.enum([
  'available',
  'partial',
  'missing',
  'not_applicable',
]);
export type EvidenceAvailability = z.infer<typeof evidenceAvailabilitySchema>;

export const adjudicationStatusSchema = z.enum([
  'not_started',
  'pending',
  'resolved',
  'escalated',
]);
export type AdjudicationStatus = z.infer<typeof adjudicationStatusSchema>;

/**
 * Human-rating template: anonymized case reference only. Never include student
 * names, account IDs, recordings, audio links, transcripts or free-text evidence.
 */
export const humanRatingRowSchema = z
  .strictObject({
    caseRef: humanCaseRefSchema,
    rubricVersion: z.literal(SUPPORTED_RUBRIC_VERSION),
    activity: z.enum(['conversation', 'activity']),
    evaluatorReference: z.string().min(1).max(64),
    evidenceAvailability: evidenceAvailabilitySchema,
    pronunciationAudioAvailable: z.boolean(),
    ratings: z.strictObject({
      coherence: ratingValueSchema,
      fluency: ratingValueSchema,
      pronunciation: ratingValueSchema,
      grammar: ratingValueSchema,
      vocabulary: ratingValueSchema,
      interaction: ratingValueSchema,
    }),
    adjudication: z.strictObject({
      status: adjudicationStatusSchema,
      note: z.string().max(500),
      resolvedByReference: z.string().max(64).nullable(),
    }),
  })
  .superRefine((row, ctx) => {
    if (
      row.ratings.pronunciation !== 'NE' &&
      !row.pronunciationAudioAvailable
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['pronunciationAudioAvailable'],
        message:
          'Pronunciation rating requires usable audio evidence; otherwise use NE',
      });
    }
  });

export type HumanRatingRow = z.infer<typeof humanRatingRowSchema>;

export const humanRatingTemplateSchema = z
  .strictObject({
    formatVersion: z.literal(CALIBRATION_FORMAT_VERSION),
    templateKind: z.literal('human-rating-template'),
    rubricVersion: z.literal(SUPPORTED_RUBRIC_VERSION),
    privacyNotice: z.string().min(1),
    rows: z.array(humanRatingRowSchema),
  })
  .superRefine((template, ctx) => {
    const seen = new Set<string>();
    for (const [index, row] of template.rows.entries()) {
      if (seen.has(row.caseRef)) {
        ctx.addIssue({
          code: 'custom',
          path: ['rows', index, 'caseRef'],
          message: `Duplicate human caseRef: ${row.caseRef}`,
        });
      }
      seen.add(row.caseRef);
    }
  });

export type HumanRatingTemplate = z.infer<typeof humanRatingTemplateSchema>;

export const PRIVACY_NOTICE =
  'Anonymized case references only. Do not commit participant identity, account IDs, recordings, audio links, transcripts or verbatim utterances.';

export function createHumanRatingTemplate(
  caseRefs: readonly string[],
): HumanRatingTemplate {
  return {
    formatVersion: CALIBRATION_FORMAT_VERSION,
    templateKind: 'human-rating-template',
    rubricVersion: SUPPORTED_RUBRIC_VERSION,
    privacyNotice: PRIVACY_NOTICE,
    rows: caseRefs.map((caseRef) => ({
      caseRef,
      rubricVersion: SUPPORTED_RUBRIC_VERSION,
      activity: 'conversation',
      evaluatorReference: 'EVALUATOR-REF-PENDING',
      evidenceAvailability: 'not_applicable',
      pronunciationAudioAvailable: false,
      ratings: {
        coherence: 'NE',
        fluency: 'NE',
        pronunciation: 'NE',
        grammar: 'NE',
        vocabulary: 'NE',
        interaction: 'NE',
      },
      adjudication: {
        status: 'not_started',
        note: '',
        resolvedByReference: null,
      },
    })),
  };
}

export interface TemplateValidationIssue {
  path: string;
  message: string;
}

export interface TemplateValidationResult {
  ok: boolean;
  issues: TemplateValidationIssue[];
  rowCount: number;
  labeledRowCount: number;
  incompleteRows: string[];
}

/** Checks duplicates, missing human labels and incomplete datasets. */
export function validateHumanRatingTemplate(
  raw: unknown,
): TemplateValidationResult {
  const parsed = humanRatingTemplateSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      issues: parsed.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      })),
      rowCount: 0,
      labeledRowCount: 0,
      incompleteRows: [],
    };
  }
  const template = parsed.data;
  const incompleteRows: string[] = [];
  let labeledRowCount = 0;
  for (const row of template.rows) {
    const ratings = Object.values(row.ratings);
    const ratedCount = ratings.filter((value) => value !== 'NE').length;
    const hasAllRatings = ratedCount === ratings.length;
    const hasEvaluator = row.evaluatorReference !== 'EVALUATOR-REF-PENDING';
    const hasEvidence = row.evidenceAvailability !== 'not_applicable';
    const adjudicationComplete =
      row.adjudication.status !== 'pending' &&
      (row.adjudication.status !== 'resolved' ||
        row.adjudication.resolvedByReference !== null);
    if (hasAllRatings && hasEvaluator && hasEvidence && adjudicationComplete) {
      labeledRowCount += 1;
    } else {
      incompleteRows.push(row.caseRef);
    }
  }
  return {
    ok: template.rows.length > 0 && incompleteRows.length === 0,
    issues:
      template.rows.length === 0
        ? [
            {
              path: 'rows',
              message: 'Template has no rows (incomplete dataset)',
            },
          ]
        : incompleteRows.length > 0
          ? [
              {
                path: 'rows',
                message: `Missing human labels or incomplete fields for: ${incompleteRows.join(', ')}`,
              },
            ]
          : [],
    rowCount: template.rows.length,
    labeledRowCount,
    incompleteRows,
  };
}
