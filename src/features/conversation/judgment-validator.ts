import {
  normalizedSpeechEvidenceSchema,
  providerJudgmentSchema,
  type NormalizedSpeechEvidence,
  type ProviderJudgment,
} from '../../contracts/dto';
import {
  compareRationals,
  divRationals,
  isIntegerRational,
  parseDecimalToRational,
  subRationals,
  type RubricCriterionSpec,
} from './scoring';

export type ProviderJudgmentValidationResult =
  | { ok: true; judgment: ProviderJudgment }
  | { ok: false; code: 'INVALID_PROVIDER_JUDGMENT'; reasons: string[] };

export type SpeechEvidenceValidationResult =
  | { ok: true; evidence: NormalizedSpeechEvidence }
  | { ok: false; code: 'INVALID_SPEECH_EVIDENCE'; reasons: string[] };

/**
 * Pronunciation ratings require usable provider speech evidence. When no
 * valid speech segment carries a pronunciation score, a provider rating for
 * the pronunciation criterion is withheld as `ne` instead of fabricating
 * evidence. Missing ratings are never invented and other criteria keep the
 * provider's validated judgments.
 */
export function enforceSpeechPronunciationPolicy(
  judgment: ProviderJudgment,
  criteria: readonly RubricCriterionSpec[],
  speechEvidence: readonly NormalizedSpeechEvidence[],
): ProviderJudgment {
  const pronunciation = criteria.find(
    (criterion) => criterion.criterionKey === 'pronunciation',
  );
  if (!pronunciation) return judgment;
  const hasUsableSpeech = speechEvidence.some(
    (evidence) =>
      evidence.status === 'valid' &&
      evidence.metrics !== null &&
      evidence.metrics.pronunciationScore !== null,
  );
  if (hasUsableSpeech) return judgment;
  let changed = false;
  const judgments = judgment.judgments.map((item) => {
    if (
      item.criterionKey !== 'pronunciation' ||
      item.evidenceStatus !== 'rated'
    ) {
      return item;
    }
    changed = true;
    return {
      ...item,
      evidenceStatus: 'ne' as const,
      rating: null,
      feedback:
        'Pronunciation cannot be rated without usable speech assessment evidence.',
      supportingReferences: [],
    };
  });
  return changed ? { ...judgment, judgments } : judgment;
}

const ZERO_R = { num: 0n, den: 1n };
const HUNDRED_R = { num: 100n, den: 1n };

export function validateProviderJudgment(
  raw: unknown,
  context: {
    sessionId: string;
    rubricVersionId: string;
    aiConfigurationVersionId: string;
    criteria: readonly RubricCriterionSpec[];
  },
): ProviderJudgmentValidationResult {
  const parsed = providerJudgmentSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      code: 'INVALID_PROVIDER_JUDGMENT',
      reasons: parsed.error.issues.map(
        (issue) => `${issue.path.join('.') || 'root'}: ${issue.message}`,
      ),
    };
  }

  const judgment = parsed.data;
  const reasons: string[] = [];

  if (judgment.sessionId !== context.sessionId) {
    reasons.push('sessionId does not match claimed practice session');
  }
  if (judgment.rubricVersionId !== context.rubricVersionId) {
    reasons.push('rubricVersionId does not match pinned rubric version');
  }
  if (judgment.aiConfigurationVersionId !== context.aiConfigurationVersionId) {
    reasons.push(
      'aiConfigurationVersionId does not match pinned AI configuration',
    );
  }

  const criteriaByKey = new Map(
    context.criteria.map((criterion) => [criterion.criterionKey, criterion]),
  );
  const seenKeys = new Set<string>();

  for (const item of judgment.judgments) {
    if (seenKeys.has(item.criterionKey)) {
      reasons.push(`Duplicate criterionKey: ${item.criterionKey}`);
      continue;
    }
    seenKeys.add(item.criterionKey);

    const spec = criteriaByKey.get(item.criterionKey);
    if (!spec) {
      reasons.push(`Unknown criterionKey: ${item.criterionKey}`);
      continue;
    }

    if (spec.required && item.evidenceStatus === 'not_applicable') {
      reasons.push(
        `Required criterion ${item.criterionKey} cannot be not_applicable`,
      );
    }

    if (item.evidenceStatus === 'rated') {
      if (item.rating === null) {
        reasons.push(
          `Rated criterion ${item.criterionKey} must provide rating`,
        );
      } else {
        try {
          const ratingR = parseDecimalToRational(item.rating);
          const minR = parseDecimalToRational(spec.ratingMin);
          const maxR = parseDecimalToRational(spec.ratingMax);
          const stepR = parseDecimalToRational(spec.ratingStep);

          if (
            compareRationals(ratingR, minR) < 0 ||
            compareRationals(ratingR, maxR) > 0
          ) {
            reasons.push(
              `Rating ${item.rating} for ${item.criterionKey} outside [${spec.ratingMin}, ${spec.ratingMax}]`,
            );
          } else {
            const steps = divRationals(subRationals(ratingR, minR), stepR);
            if (!isIntegerRational(steps)) {
              reasons.push(
                `Rating ${item.rating} for ${item.criterionKey} does not align with step ${spec.ratingStep}`,
              );
            }
          }
        } catch {
          reasons.push(`Invalid numeric rating for ${item.criterionKey}`);
        }
      }

      if (item.supportingReferences.length === 0) {
        reasons.push(
          `Rated criterion ${item.criterionKey} requires at least one supporting reference`,
        );
      }
    } else if (item.rating !== null) {
      reasons.push(
        `Non-rated criterion ${item.criterionKey} must have null rating`,
      );
    }
  }

  for (const criterion of context.criteria) {
    if (!seenKeys.has(criterion.criterionKey)) {
      reasons.push(`Missing criterionKey: ${criterion.criterionKey}`);
    }
  }

  if (reasons.length > 0) {
    return {
      ok: false,
      code: 'INVALID_PROVIDER_JUDGMENT',
      reasons,
    };
  }

  return { ok: true, judgment };
}

function checkPercentMetric(
  value: string | null,
  field: string,
  reasons: string[],
): void {
  if (value === null) return;
  try {
    const r = parseDecimalToRational(value);
    if (compareRationals(r, ZERO_R) < 0 || compareRationals(r, HUNDRED_R) > 0) {
      reasons.push(`${field} outside [0, 100]`);
    }
  } catch {
    reasons.push(`${field} is not a valid finite decimal`);
  }
}

export function validateSpeechEvidence(
  raw: unknown,
  expected: {
    sessionId: string;
    aiConfigurationVersionId: string;
    segmentNo: number;
    source?: NormalizedSpeechEvidence['source'];
  },
): SpeechEvidenceValidationResult {
  const parsed = normalizedSpeechEvidenceSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      code: 'INVALID_SPEECH_EVIDENCE',
      reasons: parsed.error.issues.map(
        (issue) => `${issue.path.join('.') || 'root'}: ${issue.message}`,
      ),
    };
  }

  const evidence = parsed.data;
  const reasons: string[] = [];

  if (evidence.sessionId !== expected.sessionId) {
    reasons.push('sessionId mismatch on speech evidence');
  }
  if (evidence.aiConfigurationVersionId !== expected.aiConfigurationVersionId) {
    reasons.push('aiConfigurationVersionId mismatch on speech evidence');
  }
  const expectedSource = expected.source ?? {
    kind: 'conversation' as const,
    conversationSessionId: expected.sessionId,
  };
  if (expectedSource.kind === 'conversation') {
    if (
      evidence.source.kind !== 'conversation' ||
      evidence.source.conversationSessionId !==
        expectedSource.conversationSessionId
    ) {
      reasons.push('source must match conversation sessionId');
    }
  } else if (expectedSource.kind === 'activity_answer') {
    if (
      evidence.source.kind !== 'activity_answer' ||
      evidence.source.activityAnswerId !== expectedSource.activityAnswerId
    ) {
      reasons.push('source must match activityAnswerId');
    }
  } else if (expectedSource.kind === 'vocab_attempt') {
    if (
      evidence.source.kind !== 'vocab_attempt' ||
      evidence.source.vocabAttemptId !== expectedSource.vocabAttemptId
    ) {
      reasons.push('source must match vocabAttemptId');
    }
  }
  if (evidence.segmentNo !== expected.segmentNo) {
    reasons.push('segmentNo mismatch on speech evidence');
  }

  if (evidence.metrics) {
    checkPercentMetric(
      evidence.metrics.accuracyScore,
      'metrics.accuracyScore',
      reasons,
    );
    checkPercentMetric(
      evidence.metrics.fluencyScore,
      'metrics.fluencyScore',
      reasons,
    );
    checkPercentMetric(
      evidence.metrics.completenessScore,
      'metrics.completenessScore',
      reasons,
    );
    checkPercentMetric(
      evidence.metrics.prosodyScore,
      'metrics.prosodyScore',
      reasons,
    );
    checkPercentMetric(
      evidence.metrics.pronunciationScore,
      'metrics.pronunciationScore',
      reasons,
    );
    for (const word of evidence.metrics.words) {
      checkPercentMetric(word.accuracyScore, `word.${word.word}`, reasons);
      for (const phoneme of word.phonemes) {
        checkPercentMetric(
          phoneme.accuracyScore,
          `phoneme.${phoneme.phoneme}`,
          reasons,
        );
      }
    }
  }

  if (reasons.length > 0) {
    return { ok: false, code: 'INVALID_SPEECH_EVIDENCE', reasons };
  }

  return { ok: true, evidence };
}
