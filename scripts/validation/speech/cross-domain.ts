import {
  computeConversationScore,
  type RubricCriterionSpec,
} from '../../../src/features/conversation/scoring';
import { enforceSpeechPronunciationPolicy } from '../../../src/features/conversation/judgment-validator';
import {
  assertVocabScoringAllowed,
  classifyVocabItemOutcome,
} from '../../../src/features/vocab-focus/vocab-scoring';
import {
  evaluateMixedAnswerAssessment,
  type ComprehensionSlotInput,
} from '../../../src/features/activity/mixed-answer-assessment';
import {
  normalizedSpeechEvidenceSchema,
  speechEvidenceViewSchema,
  type NormalizedSpeechEvidence,
} from '../../../src/contracts/dto';
import { FIXED_ATTEMPT_ID, VALID_AUDIO_FIXTURES } from './fixtures';
import { makeSegmentInput, validateUploadInput } from './fixtures-cases';
import { assessWithFixture } from './fake-provider';

export interface CrossDomainEvidence {
  j6_01: string;
  j6_02: string;
  j6_03: string;
  j6_04: string;
  retryOk: string;
}

const CONVERSATION_CRITERIA: readonly RubricCriterionSpec[] = [
  {
    id: 'criterion-1',
    criterionKey: 'pronunciation',
    required: true,
    ratingMin: '1',
    ratingMax: '6',
    ratingStep: '0.5',
    weight: '1',
  },
];

function pronouncedJudgment(): Parameters<
  typeof enforceSpeechPronunciationPolicy
>[0] {
  return {
    sessionId: FIXED_ATTEMPT_ID,
    rubricVersionId: FIXED_ATTEMPT_ID,
    aiConfigurationVersionId: FIXED_ATTEMPT_ID,
    judgments: [
      {
        criterionKey: 'pronunciation',
        evidenceStatus: 'rated',
        rating: '4',
        feedback: 'synthetic provisional rating',
        supportingReferences: [],
      },
    ],
    feedback: 'synthetic provisional feedback',
  };
}

function speechView(evidence: NormalizedSpeechEvidence): boolean {
  return speechEvidenceViewSchema.safeParse({
    source: {
      kind: 'vocab_attempt',
      position: 1,
      submissionNo: 1,
      segmentNo: 1,
    },
    status: evidence.status,
    metrics: evidence.metrics,
    locale: evidence.locale,
    assessedAt: new Date().toISOString(),
  }).success;
}

/**
 * J6-01..J6-04 drive real P02 conversation policy, P05 activity/vocab policy
 * and shared DTO schemas over synthetic adapter evidence. No academic score,
 * threshold or CEFR level is invented.
 */
export async function checkCrossDomainJourneys(): Promise<CrossDomainEvidence> {
  // J6-01: insufficient audio -> P02 pronunciation policy -> NE -> withheld aggregate.
  const insufficient = await assessWithFixture('no-match');
  const insufficientEvidence = insufficient.result.evidence;
  const withheldJudgment = enforceSpeechPronunciationPolicy(
    pronouncedJudgment(),
    CONVERSATION_CRITERIA,
    [insufficientEvidence],
  );
  const withheldScore = computeConversationScore(
    CONVERSATION_CRITERIA,
    withheldJudgment.judgments,
  );
  const j6_01 =
    insufficientEvidence.status === 'insufficient' &&
    insufficientEvidence.failureCode === 'INSUFFICIENT_SPEECH' &&
    withheldJudgment.judgments[0]?.evidenceStatus === 'ne' &&
    withheldJudgment.judgments[0]?.rating === null &&
    withheldScore.status === 'withheld' &&
    withheldScore.finalScore === null &&
    normalizedSpeechEvidenceSchema.safeParse(insufficientEvidence).success
      ? 'J6-01 PASS_OFFLINE: insufficient speech -> P02 enforceSpeechPronunciationPolicy ne -> withheld aggregate'
      : 'J6-01 FAIL: insufficient speech evidence boundary violated';

  // J6-02: real mixed-answer evaluator separates boolean comprehension from audio slots.
  const spoken = VALID_AUDIO_FIXTURES[0];
  const spokenAccepted = validateUploadInput(
    spoken.bytes(),
    spoken.mime,
  ).accepted;
  const slots: ComprehensionSlotInput[] = [
    {
      position: 1,
      questionId: 'synthetic-boolean-q',
      questionType: 'true_false',
      configurationVersionId: FIXED_ATTEMPT_ID,
      referenceAnswer: 'true',
      answerType: 'boolean',
      status: 'accepted',
      booleanValue: true,
    },
    {
      position: 2,
      questionId: 'synthetic-audio-q',
      questionType: null,
      configurationVersionId: FIXED_ATTEMPT_ID,
      referenceAnswer: null,
      answerType: 'audio',
      status: 'accepted',
      booleanValue: null,
    },
  ];
  const mixed = evaluateMixedAnswerAssessment({
    synthetic: true,
    policyCheck: {
      provenance: {
        status: 'authorized',
        synthetic: true,
        rowId: FIXED_ATTEMPT_ID,
      },
      rubricApprovedAt: null,
    },
    interactionStatus: 'completed',
    endReason: null,
    slots,
    speechEvidenceCount: 1,
  });
  const j6_02 =
    spokenAccepted &&
    mixed.scoreDetails.comprehension.items.length === 2 &&
    mixed.scoreDetails.comprehension.items[0]?.state === 'correct' &&
    mixed.scoreDetails.comprehension.items[1]?.state === 'not_applicable' &&
    mixed.scoreDetails.speaking.kind === 'speaking' &&
    mixed.scoreDetails.speaking.status === 'not_scored' &&
    mixed.scoreDetails.speaking.audioSlotCount === 1
      ? 'J6-02 PASS_OFFLINE: P05 mixed-answer comprehension scored separately from non-scored speaking slot'
      : 'J6-02 FAIL: mixed-answer speech boundary violated';

  // J6-03: scripted Vocab request + real P05 policy gate rejects real-participant scoring.
  const scripted = await assessWithFixture('valid-nested', {
    assessmentMode: 'scripted',
    referenceText: 'Could I have the bill, please?',
    source: { kind: 'vocab_attempt', vocabAttemptId: FIXED_ATTEMPT_ID },
    segmentNo: 2,
  });
  const assessment = scripted.fetch.calls[0].assessmentHeader;
  const realVocabGate = assertVocabScoringAllowed({ synthetic: false });
  const syntheticVocabGate = assertVocabScoringAllowed({ synthetic: true });
  const scriptedOk =
    scripted.result.evidence.status === 'valid' &&
    speechView(scripted.result.evidence) &&
    assessment !== null &&
    assessment.ReferenceText === 'Could I have the bill, please?' &&
    assessment.GradingSystem === 'HundredMark' &&
    !realVocabGate.ok &&
    realVocabGate.failure.code === 'ACADEMIC_POLICY_REQUIRED' &&
    syntheticVocabGate.ok &&
    syntheticVocabGate.provisional === true;
  const j6_03 = scriptedOk
    ? 'J6-03 PASS_OFFLINE: scripted header + P05 DTO view conform; real Vocab scoring blocked until O-06 approval'
    : 'J6-03 FAIL: scripted pronunciation or P05 policy contract violated';

  // J6-04: technical failure cannot produce a learner rating or billed usage.
  const failed = await assessWithFixture('http-503');
  const failedEvidence = failed.result.evidence;
  const preservedJudgment = enforceSpeechPronunciationPolicy(
    pronouncedJudgment(),
    CONVERSATION_CRITERIA,
    [failedEvidence],
  );
  const fixed = makeSegmentInput();
  const j6_04 =
    failedEvidence.status === 'technical_failed' &&
    failedEvidence.metrics === null &&
    failed.result.usageMetrics.billed === false &&
    preservedJudgment.judgments[0]?.evidenceStatus === 'ne' &&
    fixed.sessionId === '01950000-0000-7000-8000-000000000101'
      ? 'J6-04 PASS_OFFLINE: technical failure yields no metrics, billed=false and NE pronunciation policy'
      : 'J6-04 FAIL: score fabrication or provenance drift detected';

  // A12 synthetic retry-mechanics probe; boundary values are NOT academic thresholds.
  const retryBoundary = {
    minimumScore: 100,
    retryThreshold: 0,
    maxAcademicAttempts: 2,
  };
  const retryOk =
    classifyVocabItemOutcome({
      score: 100,
      nextAcademicNo: 1,
      ...retryBoundary,
    }) === 'passed' &&
    classifyVocabItemOutcome({
      score: 50,
      nextAcademicNo: 1,
      ...retryBoundary,
    }) === 'in_progress' &&
    classifyVocabItemOutcome({
      score: 50,
      nextAcademicNo: 2,
      ...retryBoundary,
    }) === 'exhausted';

  return { j6_01, j6_02, j6_03, j6_04, retryOk: retryOk ? 'true' : 'false' };
}
