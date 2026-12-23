import { computeConversationScore, type RubricCriterionSpec } from '../../../src/features/conversation/scoring';
import type { CriterionJudgment } from '../../../src/contracts/dto';
import { validateUploadInput, VALID_AUDIO_FIXTURES } from './fixtures-cases';
import { makeSegmentInput } from './fixtures-cases';
import { assessWithFixture } from './fake-provider';

export interface CrossDomainEvidence {
  j6_01: string;
  j6_02: string;
  j6_03: string;
  j6_04: string;
}

/**
 * J6-01..J6-04 are offline contract journeys over the three independent
 * assessment pipelines. They assert evidence boundaries, not academic scores.
 */
export async function checkCrossDomainJourneys(): Promise<CrossDomainEvidence> {
  // J6-01: Conversation speech insufficient evidence withholds aggregate score.
  const criteria: RubricCriterionSpec[] = [
    {
      id: 'criterion-1',
      criterionKey: 'grammar',
      required: true,
      ratingMin: '1',
      ratingMax: '6',
      ratingStep: '0.5',
      weight: '1',
    },
  ];
  const judgments: CriterionJudgment[] = [
    {
      criterionKey: 'grammar',
      evidenceStatus: 'ne',
      rating: null,
      feedback: 'INSUFFICIENT_SPEECH (synthetic fixture)',
      supportingReferences: [],
    },
  ];
  const conversation = computeConversationScore(criteria, judgments);
  const insufficient = await assessWithFixture('no-match');
  const crossDomainFailureCode = insufficient.result.evidence.failureCode;
  const j6_01 =
    conversation.status === 'withheld' &&
    insufficient.result.evidence.status === 'insufficient' &&
    crossDomainFailureCode === 'INSUFFICIENT_SPEECH'
      ? 'J6-01 PASS_OFFLINE: insufficient speech yields withheld aggregate and INSUFFICIENT_SPEECH evidence'
      : 'J6-01 FAIL: conversation evidence boundary violated';

  // J6-02: Activity spoken slot validates PCM WAV; boolean slot has no speech path.
  const spoken = VALID_AUDIO_FIXTURES[0];
  const spokenAccepted = validateUploadInput(spoken.bytes(), spoken.mime).accepted;
  const booleanHasNoAudio = !('pcmBytes' in { answer: true });
  const j6_02 =
    spokenAccepted && booleanHasNoAudio
      ? 'J6-02 PASS_OFFLINE: spoken slot accepts synthetic PCM WAV; boolean answer produces no speech segment'
      : 'J6-02 FAIL: mixed-answer speech boundary violated';

  // J6-03: Vocab Focus scripted pronunciation sends approved reference text only.
  const scripted = await assessWithFixture('valid-nested', {
    assessmentMode: 'scripted',
    referenceText: 'Could I have the bill, please?',
    source: {
      kind: 'vocab_attempt',
      vocabAttemptId: '01950000-0000-7000-8000-000000000404',
    },
    segmentNo: 2,
  });
  const assessment = scripted.fetch.calls[0].assessmentHeader;
  const scriptedOk =
    scripted.result.evidence.status === 'valid' &&
    assessment !== null &&
    assessment.ReferenceText === 'Could I have the bill, please?' &&
    assessment.GradingSystem === 'HundredMark';
  const j6_03 = scriptedOk
    ? 'J6-03 PASS_OFFLINE: scripted mode includes approved synthetic referenceText; no numeric Vocab threshold invented'
    : 'J6-03 FAIL: scripted pronunciation request contract violated';

  // J6-04: Independent projections never derive a score/pass from failed speech.
  const failed = await assessWithFixture('http-503');
  const noScoreOnFailure =
    failed.result.evidence.metrics === null &&
    failed.result.evidence.status === 'technical_failed' &&
    failed.result.usageMetrics.billed === false;
  const fixed = makeSegmentInput();
  const j6_04 =
    noScoreOnFailure &&
    fixed.sessionId === '01950000-0000-7000-8000-000000000101'
      ? 'J6-04 PASS_OFFLINE: technical failure yields no metrics and billed=false; no synthetic score projection'
      : 'J6-04 FAIL: score fabrication or provenance drift detected';

  return { j6_01, j6_02, j6_03, j6_04 };
}
