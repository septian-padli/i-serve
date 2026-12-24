import { z } from 'zod';

/** Versioned calibration fixture format owned by P06 (not an API contract). */
export const CALIBRATION_FORMAT_VERSION = '1.0.0' as const;
export const SUPPORTED_RUBRIC_VERSION = 'iserve-cefr-speaking-1.0' as const;

export const CEFR_DIMENSION_KEYS = [
  'coherence',
  'fluency',
  'pronunciation',
  'grammar',
  'vocabulary',
  'interaction',
] as const;

export type CefrDimensionKey = (typeof CEFR_DIMENSION_KEYS)[number];
export type CefrBand = 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';

/** Authoritative proposed weights from docs/academic/cefr-speaking-rubric.md §2. */
export const RUBRIC_WEIGHTS: Readonly<Record<CefrDimensionKey, string>> = {
  coherence: '15',
  fluency: '20',
  pronunciation: '15',
  grammar: '15',
  vocabulary: '15',
  interaction: '20',
};

export const RUBRIC_BANDS: readonly {
  band: CefrBand;
  minInclusive: string;
  maxExclusiveOrInclusive: string;
  maxInclusive: boolean;
}[] = [
  {
    band: 'A1',
    minInclusive: '1',
    maxExclusiveOrInclusive: '1.5',
    maxInclusive: false,
  },
  {
    band: 'A2',
    minInclusive: '1.5',
    maxExclusiveOrInclusive: '2.5',
    maxInclusive: false,
  },
  {
    band: 'B1',
    minInclusive: '2.5',
    maxExclusiveOrInclusive: '3.5',
    maxInclusive: false,
  },
  {
    band: 'B2',
    minInclusive: '3.5',
    maxExclusiveOrInclusive: '4.5',
    maxInclusive: false,
  },
  {
    band: 'C1',
    minInclusive: '4.5',
    maxExclusiveOrInclusive: '5.5',
    maxInclusive: false,
  },
  {
    band: 'C2',
    minInclusive: '5.5',
    maxExclusiveOrInclusive: '6',
    maxInclusive: true,
  },
];

export const rubricVersionSchema = z.literal(SUPPORTED_RUBRIC_VERSION);
export const formatVersionSchema = z.literal(CALIBRATION_FORMAT_VERSION);

export const calibratedActivitySchema = z.enum(['conversation', 'activity']);
export type CalibratedActivity = z.infer<typeof calibratedActivitySchema>;

export const syntheticCaseRefSchema = z
  .string()
  .regex(
    /^SYN-[A-Z0-9][A-Z0-9-]*$/,
    'Synthetic case refs must start with SYN-',
  );
export const humanCaseRefSchema = z
  .string()
  .regex(
    /^ANON-[A-Z0-9][A-Z0-9-]*$/,
    'Anonymized case refs must start with ANON-',
  );

/** Dimension ratings: integer 1..6 or NE (insufficient evidence). */
export const ratingValueSchema = z.union([
  z.number().int().min(1).max(6),
  z.literal('NE'),
]);
export type RatingValue = z.infer<typeof ratingValueSchema>;

export const dimensionRatingsSchema = z
  .strictObject({
    coherence: ratingValueSchema,
    fluency: ratingValueSchema,
    pronunciation: ratingValueSchema,
    grammar: ratingValueSchema,
    vocabulary: ratingValueSchema,
    interaction: ratingValueSchema,
  })
  .refine(
    (value) => CEFR_DIMENSION_KEYS.every((key) => key in value),
    'All six rubric dimensions are required',
  );

export const cefrBandSchema = z.enum(['A1', 'A2', 'B1', 'B2', 'C1', 'C2']);

/** Exact rational serialized as decimal strings, avoiding JSON number precision loss. */
export const rationalStringSchema = z.strictObject({
  num: z.string().regex(/^-?\d+$/),
  den: z.string().regex(/^[1-9]\d*$/),
});

export const scoreOutcomeSchema = z
  .strictObject({
    status: z.enum(['completed', 'withheld']),
    finalScore: z.string().nullable(),
    weightedMean: z.string().nullable(),
    band: cefrBandSchema.nullable(),
    exactRational: z
      .strictObject({
        finalScore: rationalStringSchema,
        weightedMean: rationalStringSchema,
      })
      .nullable(),
  })
  .superRefine((value, ctx) => {
    if (value.status === 'withheld') {
      if (
        value.finalScore !== null ||
        value.weightedMean !== null ||
        value.band !== null ||
        value.exactRational !== null
      ) {
        ctx.addIssue({
          code: 'custom',
          path: ['status'],
          message:
            'Withheld outcome must not carry score, mean, band or exactRational',
        });
      }
    } else if (
      value.finalScore === null ||
      value.weightedMean === null ||
      value.band === null ||
      value.exactRational === null
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['status'],
        message:
          'Completed outcome requires finalScore, weightedMean, band and exactRational',
      });
    }
  });

export type ScoreOutcome = z.infer<typeof scoreOutcomeSchema>;

export const goldenCaseSchema = z.strictObject({
  caseRef: syntheticCaseRefSchema,
  activity: calibratedActivitySchema,
  rubricVersion: rubricVersionSchema,
  description: z.string().min(1),
  category: z.enum([
    'golden-example',
    'boundary',
    'minimum',
    'maximum',
    'withheld',
    'precision',
    'invalid-rating',
    'invalid-weight',
    'missing-dimension',
    'malformed',
    'unknown-rubric-version',
    'pronunciation-audio',
  ]),
  ratings: dimensionRatingsSchema,
  expected: scoreOutcomeSchema,
});
export type GoldenCase = z.infer<typeof goldenCaseSchema>;

export const goldenDatasetSchema = z
  .strictObject({
    formatVersion: formatVersionSchema,
    rubricVersion: rubricVersionSchema,
    datasetKind: z.literal('synthetic-golden'),
    datasetId: z.string().min(1),
    cases: z.array(goldenCaseSchema).min(1),
  })
  .superRefine((value, ctx) => {
    const seen = new Set<string>();
    for (const [index, item] of value.cases.entries()) {
      if (seen.has(item.caseRef)) {
        ctx.addIssue({
          code: 'custom',
          path: ['cases', index, 'caseRef'],
          message: `Duplicate caseRef: ${item.caseRef}`,
        });
      }
      seen.add(item.caseRef);
      if (item.rubricVersion !== value.rubricVersion) {
        ctx.addIssue({
          code: 'custom',
          path: ['cases', index, 'rubricVersion'],
          message: 'Case rubricVersion must match dataset rubricVersion',
        });
      }
    }
  });
export type GoldenDataset = z.infer<typeof goldenDatasetSchema>;

/** Observed scores captured offline from a system under calibration. */
export const observedCaseSchema = z.strictObject({
  caseRef: z.string().min(1),
  rubricVersion: rubricVersionSchema,
  activity: calibratedActivitySchema,
  ratings: dimensionRatingsSchema,
  observed: scoreOutcomeSchema,
});
export type ObservedCase = z.infer<typeof observedCaseSchema>;

export const observedDatasetSchema = z
  .strictObject({
    formatVersion: formatVersionSchema,
    rubricVersion: rubricVersionSchema,
    datasetKind: z.enum(['synthetic-observed', 'human-labeled']),
    datasetId: z.string().min(1),
    cases: z.array(observedCaseSchema).min(1),
  })
  .superRefine((value, ctx) => {
    const seen = new Set<string>();
    for (const [index, item] of value.cases.entries()) {
      if (seen.has(item.caseRef)) {
        ctx.addIssue({
          code: 'custom',
          path: ['cases', index, 'caseRef'],
          message: `Duplicate caseRef: ${item.caseRef}`,
        });
      }
      seen.add(item.caseRef);
    }
  });
export type ObservedDataset = z.infer<typeof observedDatasetSchema>;

export interface ValidationIssue {
  path: string;
  message: string;
}

export function formatZodIssues(error: z.ZodError): ValidationIssue[] {
  return error.issues.map((issue) => ({
    path: issue.path.join('.'),
    message: issue.message,
  }));
}
