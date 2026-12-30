/**
 * P04 mixed-answer assessment boundary.
 *
 * Boolean answers carry comprehension evidence only and are kept separate from
 * the CEFR speaking rubric; audio answers carry speaking evidence only.
 * `evaluateMixedAnswerAssessment` computes comprehension/submission details and
 * provides the withheld fallback when no speaking slots are available.
 */

export const MIXED_ANSWER_POLICY_ID = 'per-question-comprehension-v1';
export const MIXED_ANSWER_POLICY_VERSION = 1;

export const WITHHELD_REASONS = {
  finalFormulaUnapproved: 'mixed_answer_final_formula_unapproved_v1',
  invalidAnswerKey: 'mixed_answer_invalid_key_v1',
  inactivity: 'mixed_answer_no_accepted_answers_v1',
  incomplete: 'mixed_answer_incomplete_submission_v1',
} as const;

export type BooleanParseOutcome =
  | { status: 'true'; value: true }
  | { status: 'false'; value: false }
  | { status: 'invalid' }
  | { status: 'missing' };

/**
 * Evidenced allowlist for published true/false reference keys (RUN 3.1):
 *
 * 1. `canonical`: case-insensitive `true` or `false`, optional surrounding
 *    whitespace, optional single trailing period (`True`, `True.`, ` false `).
 *    Evidenced in all four Catch the Point primary extraction snapshots and
 *    academic indexes (7 of 20 seeded keys).
 * 2. `canonical_explanatory_em_dash`: canonical leading token followed by
 *    exactly ` — ` (U+2014 em dash with single ASCII spaces) and a non-empty
 *    explanatory suffix containing alphanumeric text; optional single trailing
 *    period on the suffix. Evidenced in 13 of 20 seeded keys, e.g.
 *    `False — she prefers something light and cannot tolerate spicy food.`
 *    and `False — 35 minutes.`. The suffix is explanatory text only and never
 *    participates in the judgment.
 *
 * Everything else fails closed as `invalid`: no semantic guessing, no AI, no
 * heuristics, no substring matching, no alternative separators, and no parsing
 * of conflicting judgments anywhere in the key.
 */
export const BOOLEAN_KEY_FORMAT_ALLOWLIST = [
  'canonical',
  'canonical_explanatory_em_dash',
] as const;

const CANONICAL_BARE_KEY = /^(true|false)\.?$/i;
const CANONICAL_EXPLANATORY_KEY = /^(true|false) — (.+)$/i;
const CONFLICTING_SUFFIX_JUDGMENT = /^(true|false)\b/i;
const EXPLANATORY_TEXT = /[a-z0-9]/i;

export function parseBooleanReferenceAnswer(
  referenceAnswer: string | null | undefined,
): BooleanParseOutcome {
  if (referenceAnswer === null || referenceAnswer === undefined) {
    return { status: 'missing' };
  }
  const trimmed = referenceAnswer.trim();
  const bare = CANONICAL_BARE_KEY.exec(trimmed);
  if (bare) {
    return bare[1]!.toLowerCase() === 'true'
      ? { status: 'true', value: true }
      : { status: 'false', value: false };
  }
  const explanatory = CANONICAL_EXPLANATORY_KEY.exec(trimmed);
  if (explanatory) {
    const suffix = explanatory[2]!.trim();
    if (
      !EXPLANATORY_TEXT.test(suffix) ||
      CONFLICTING_SUFFIX_JUDGMENT.test(suffix)
    ) {
      return { status: 'invalid' };
    }
    return explanatory[1]!.toLowerCase() === 'true'
      ? { status: 'true', value: true }
      : { status: 'false', value: false };
  }
  return { status: 'invalid' };
}

export interface ComprehensionSlotInput {
  position: number;
  questionId: string;
  questionType: string | null;
  configurationVersionId: string;
  referenceAnswer: string | null;
  answerType: string;
  status: string;
  booleanValue: boolean | null;
}

export type ComprehensionItemState =
  | 'correct'
  | 'incorrect'
  | 'missing'
  | 'unanswered'
  | 'invalid_representation'
  | 'invalid_key'
  | 'not_applicable';

export interface ComprehensionItemDetail {
  position: number;
  questionId: string;
  state: ComprehensionItemState;
  /** True/False boolean choice only when the representation is valid. */
  answer: boolean | null;
  expectedAnswer: boolean | null;
}

export interface ComprehensionAssessment {
  kind: 'comprehension';
  status: 'scored' | 'insufficient_key_evidence' | 'no_boolean_slots';
  answered: number;
  correct: number;
  incorrect: number;
  missing: number;
  unanswered: number;
  invalidRepresentations: number;
  invalidKeys: number;
  earnedPoints: number | null;
  maxComprehensionPoints: number | null;
  policyId: typeof MIXED_ANSWER_POLICY_ID;
  policyVersion: number;
  items: ComprehensionItemDetail[];
}

export interface SpeakingAssessment {
  kind: 'speaking';
  status: 'scored' | 'not_scored' | 'evidence_unavailable';
  audioSlotCount: number;
  assessedAudioSlotCount: number;
  policyId: typeof MIXED_ANSWER_POLICY_ID;
  policyVersion: number;
}

export interface MixedAnswerScoreDetails {
  kind: 'activity_mixed_answer';
  withheldReason?: string;
  policyId: typeof MIXED_ANSWER_POLICY_ID;
  policyVersion: number;
  completion: 'complete' | 'partial' | 'incomplete' | 'abandoned';
  submission: {
    totalSlots: number;
    acceptedSlots: number;
    booleanSlots: number;
    audioSlots: number;
    acceptedBooleanSlots: number;
    acceptedAudioSlots: number;
  };
  comprehension: ComprehensionAssessment;
  speaking: SpeakingAssessment;
}

export interface MixedAnswerInput {
  interactionStatus: string;
  endReason: string | null;
  slots: ComprehensionSlotInput[];
  speechEvidenceCount: number;
}

export interface MixedAnswerResult {
  kind: 'withheld';
  reason: string;
  scoreDetails: MixedAnswerScoreDetails;
}

function classifyCompletion(
  input: MixedAnswerInput,
): MixedAnswerScoreDetails['completion'] {
  const accepted = input.slots.filter(
    (slot) => slot.status === 'accepted',
  ).length;
  if (accepted === 0) {
    return input.interactionStatus === 'cancelled' ||
      input.interactionStatus === 'failed'
      ? 'abandoned'
      : 'incomplete';
  }
  if (accepted === input.slots.length) return 'complete';
  return 'partial';
}

function computeComprehension(
  slots: readonly ComprehensionSlotInput[],
): ComprehensionAssessment {
  const items: ComprehensionItemDetail[] = [];
  let answered = 0;
  let correct = 0;
  let incorrect = 0;
  let missing = 0;
  let unanswered = 0;
  let invalidRepresentations = 0;
  let invalidKeys = 0;
  let maxComprehensionPoints = 0;

  for (const slot of slots) {
    if (slot.questionType !== 'true_false') {
      items.push({
        position: slot.position,
        questionId: slot.questionId,
        state: 'not_applicable',
        answer: null,
        expectedAnswer: null,
      });
      continue;
    }

    maxComprehensionPoints += 1;
    const key = parseBooleanReferenceAnswer(slot.referenceAnswer);
    const accepted = slot.status === 'accepted';
    const validAnswer =
      slot.answerType === 'boolean' && typeof slot.booleanValue === 'boolean';
    let state: ComprehensionItemState;

    if (key.status === 'missing' || key.status === 'invalid') {
      state = 'invalid_key';
      if (key.status === 'missing') missing += 1;
      else invalidKeys += 1;
    } else if (!accepted) {
      state = 'unanswered';
      unanswered += 1;
    } else if (!validAnswer) {
      state = 'invalid_representation';
      invalidRepresentations += 1;
    } else {
      answered += 1;
      state = slot.booleanValue === key.value ? 'correct' : 'incorrect';
      if (state === 'correct') correct += 1;
      else incorrect += 1;
    }

    items.push({
      position: slot.position,
      questionId: slot.questionId,
      state,
      answer: validAnswer ? slot.booleanValue : null,
      expectedAnswer:
        key.status === 'true' || key.status === 'false' ? key.value : null,
    });
  }

  const status: ComprehensionAssessment['status'] =
    items.length === 0
      ? 'no_boolean_slots'
      : invalidKeys > 0 || missing > 0 || answered === 0
        ? 'insufficient_key_evidence'
        : 'scored';

  return {
    kind: 'comprehension',
    status,
    answered,
    correct,
    incorrect,
    missing,
    unanswered,
    invalidRepresentations,
    invalidKeys,
    earnedPoints: status === 'scored' ? correct : null,
    maxComprehensionPoints: status === 'scored' ? maxComprehensionPoints : null,
    policyId: MIXED_ANSWER_POLICY_ID,
    policyVersion: MIXED_ANSWER_POLICY_VERSION,
    items,
  };
}

/** Per-question comprehension results; never derives a final score. */
export function evaluateMixedAnswerAssessment(
  input: MixedAnswerInput,
): MixedAnswerResult {
  const acceptedBooleanSlots = input.slots.filter(
    (slot) => slot.status === 'accepted' && slot.answerType === 'boolean',
  ).length;
  const acceptedAudioSlots = input.slots.filter(
    (slot) => slot.status === 'accepted' && slot.answerType === 'audio',
  ).length;
  const audioSlots = input.slots.filter(
    (slot) => slot.answerType === 'audio',
  ).length;
  const booleanSlots = input.slots.filter(
    (slot) => slot.answerType === 'boolean',
  ).length;
  const acceptedSlots = acceptedBooleanSlots + acceptedAudioSlots;
  const completion = classifyCompletion(input);
  const comprehension = computeComprehension(input.slots);
  const speaking: SpeakingAssessment = {
    kind: 'speaking',
    status:
      input.speechEvidenceCount > 0 || audioSlots === 0
        ? 'not_scored'
        : 'evidence_unavailable',
    assessedAudioSlotCount: Math.min(
      input.speechEvidenceCount,
      acceptedAudioSlots,
    ),
    audioSlotCount: audioSlots,
    policyId: MIXED_ANSWER_POLICY_ID,
    policyVersion: MIXED_ANSWER_POLICY_VERSION,
  };

  const base: MixedAnswerScoreDetails = {
    kind: 'activity_mixed_answer',
    policyId: MIXED_ANSWER_POLICY_ID,
    policyVersion: MIXED_ANSWER_POLICY_VERSION,
    completion,
    submission: {
      totalSlots: input.slots.length,
      acceptedSlots,
      booleanSlots,
      audioSlots,
      acceptedBooleanSlots,
      acceptedAudioSlots,
    },
    comprehension,
    speaking,
  };

  let reason: string = WITHHELD_REASONS.finalFormulaUnapproved;
  if (acceptedSlots === 0) {
    reason = WITHHELD_REASONS.inactivity;
  } else if (completion !== 'complete') {
    reason = WITHHELD_REASONS.incomplete;
  } else if (comprehension.status === 'insufficient_key_evidence') {
    reason = WITHHELD_REASONS.invalidAnswerKey;
  }
  return {
    kind: 'withheld',
    reason,
    scoreDetails: { ...base, withheldReason: reason },
  };
}

export interface MixedAnswerCefrScoreDetails {
  formulaKey: 'cefr-weighted-v1';
  exactRational: unknown;
  kind: 'activity_mixed_answer_provisional';
  policyId: typeof MIXED_ANSWER_POLICY_ID;
  policyVersion: number;
  completion: MixedAnswerScoreDetails['completion'];
  submission: MixedAnswerScoreDetails['submission'];
  comprehension: ComprehensionAssessment;
  speaking: SpeakingAssessment;
}

/**
 * Combines CEFR speaking score metadata with separate True/False comprehension
 * evidence so `comprehensionResult` remains projected without affecting the
 * speaking score.
 */
export function buildMixedAnswerCefrScoreDetails(
  baseDetails: MixedAnswerScoreDetails,
  speakingStatus: 'scored' | 'not_scored',
  exactRational: unknown,
): MixedAnswerCefrScoreDetails {
  return {
    formulaKey: 'cefr-weighted-v1',
    exactRational,
    kind: 'activity_mixed_answer_provisional',
    policyId: baseDetails.policyId,
    policyVersion: baseDetails.policyVersion,
    completion: baseDetails.completion,
    submission: baseDetails.submission,
    comprehension: baseDetails.comprehension,
    speaking: {
      ...baseDetails.speaking,
      status: speakingStatus,
    },
  };
}
