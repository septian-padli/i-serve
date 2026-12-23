import { checkCrossDomainJourneys } from './cross-domain';
import { AZURE_SPEECH_ACTUAL_MODEL } from '../../../src/infrastructure/ai/speech/azure-speech-adapter';
import { FIXED_SESSION_ID, FIXED_CONFIG_ID } from './fixtures';
import { renderMarkdown, buildReport, type CheckResult } from './report';
import {
  probeInputGuards,
  probeInvalidUploads,
  probeNoSensitiveLogs,
  probeResponseMatrix,
  probeTimeoutAndCancellation,
  probeValidUploads,
} from './probes';

function status(ok: boolean): 'PASS_OFFLINE' | 'FAIL' {
  return ok ? 'PASS_OFFLINE' : 'FAIL';
}

export async function collectChecks(): Promise<CheckResult[]> {
  const [
    validUploads,
    invalidUploads,
    responses,
    guards,
    timeoutCancel,
    logs,
    journeys,
  ] = await Promise.all([
    probeValidUploads(),
    probeInvalidUploads(),
    probeResponseMatrix(),
    probeInputGuards(),
    probeTimeoutAndCancellation(),
    probeNoSensitiveLogs(),
    checkCrossDomainJourneys(),
  ]);
  const journeysOk = Object.entries(journeys).every(
    ([key, value]) => key === 'retryOk' || value.includes('PASS_OFFLINE'),
  );
  const allJourneyEvidence = Object.values(journeys).join(' | ');

  return [
    {
      id: 'A01',
      title: 'Document supported input audio contract',
      status: status(validUploads && invalidUploads),
      evidence:
        'fixtures.ts INPUT_AUDIO_CONTRACT; adapter-contract.test.ts; docs/feature/release-validation/run-6a/speech-validation.md §3.1',
      detail:
        'RIFF/WAVE linear PCM; MIME audio/wav, audio/x-wav, audio/wave, application/octet-stream; 8-96 kHz; 1-2 channels; 8/16/24/32 bit; 10 MiB ceiling; raw PCM16 wrapped by adapter.',
    },
    {
      id: 'A02',
      title: 'Deterministic synthetic valid audio fixtures',
      status: status(validUploads),
      evidence:
        'VALID_AUDIO_FIXTURES (5), GOLDEN_AUDIO_HASHES, makeWav, makeRawPcm16; adapter-contract.test.ts; determinism.test.ts',
      detail:
        'Five deterministic synthetic sine-WAV boundary fixtures including 8-bit PCM, pinned SHA-256 golden hashes and raw PCM16; no real voice data.',
    },
    {
      id: 'A03',
      title:
        'Deterministic empty/silent/insufficient/malformed/unsupported fixture cases',
      status: status(
        invalidUploads && responses.missingSafe && responses.safeFields,
      ),
      evidence:
        'INVALID_AUDIO_FIXTURES (13), RESPONSE_FIXTURES (17); adapter-contract.test.ts; response-contract.test.ts',
      detail:
        '11 rejected upload mutations with asserted reasons, structurally valid zero-sample silence, unsupported MIME, plus insufficient/malformed/unsupported provider responses; silence is not a server-detected insufficiency.',
    },
    {
      id: 'A04',
      title: 'Verify input validation before provider execution',
      status: status(guards && invalidUploads),
      evidence:
        'cancellation-contract.test.ts; adapter-contract.test.ts; fixtures-cases.ts validateUploadInput',
      detail:
        'Empty audio returns INSUFFICIENT_SPEECH and oversize audio returns SPEECH_AUDIO_TOO_LARGE with zero fake fetch calls; upload validation rejects invalid WAV and unsupported MIME before adapter.',
    },
    {
      id: 'A05',
      title: 'Verify mock speech response parsing',
      status: status(responses.parse),
      evidence:
        'RESPONSE_FIXTURES; response-contract.test.ts; azure-speech-adapter.ts parseSpeechMetrics',
      detail: `Nested PronunciationAssessment and flat NBest shapes map to decimal-string metrics, word/phoneme detail and providerRequestId; actualModel=${AZURE_SPEECH_ACTUAL_MODEL}.`,
    },
    {
      id: 'A06',
      title: 'Missing response fields produce explicit safe outcomes',
      status: status(
        responses.missingSafe && journeys.j6_01.includes('PASS_OFFLINE'),
      ),
      evidence:
        'RESPONSE_FIXTURES missing-all-metrics, empty-nbest, no-match; response-contract.test.ts; cross-domain.ts J6-01',
      detail:
        'Missing PronunciationAssessment fields or empty NBest yield status=insufficient, INSUFFICIENT_SPEECH and all-null metrics; unknown status or malformed JSON yields technical_failed.',
    },
    {
      id: 'A07',
      title: 'Malformed fields cannot create fabricated scores',
      status: status(
        responses.safeFields && responses.missingSafe && responses.technical,
      ),
      evidence:
        'RESPONSE_FIXTURES malformed-json, array-root, malformed-metric-types, nan-metric, out-of-range-metric; response-contract.test.ts',
      detail:
        'Non-numeric, non-finite and out-of-range metric values become null rather than fabricated numeric scores; malformed bodies yield technical_failed with metrics=null. Out-of-range pronunciation score null is withheld as ne by P02 (cross-domain.test.ts); adapter status remains valid pending researcher decision.',
    },
    {
      id: 'A08',
      title: 'Pronunciation evidence separate from other speaking evidence',
      status: status(journeysOk && journeys.j6_03.includes('PASS_OFFLINE')),
      evidence: `cross-domain.test.ts J6-01..J6-04; cross-domain.ts; normalizedSpeechEvidenceSchema | ${allJourneyEvidence}`,
      detail:
        'Conversation rubric ratings, activity mixed-answer results and Vocab attempt outcomes remain independent from Azure pronunciation metrics; no cross-derivation of scores.',
    },
    {
      id: 'A09',
      title: 'Insufficient audio produces appropriate NE/withholding',
      status: status(
        journeys.j6_01.includes('PASS_OFFLINE') && responses.missingSafe,
      ),
      evidence: `cross-domain.ts J6-01; enforceSpeechPronunciationPolicy; response-contract.test.ts | ${journeys.j6_01}`,
      detail:
        'NoMatch/empty/missing-metrics audio yields INSUFFICIENT_SPEECH; P02 policy rewrites an unbacked pronunciation rating to ne, yielding withheld and finalScore=null.',
    },
    {
      id: 'A10',
      title: 'Technical provider failure is not learner failure',
      status: status(
        responses.technical && journeys.j6_04.includes('PASS_OFFLINE'),
      ),
      evidence: `RESPONSE_FIXTURES http-401/429/503, oversize-response; response-contract.test.ts; cross-domain.ts J6-04 | ${journeys.j6_04}`,
      detail:
        'HTTP, network, timeout and malformed-body faults map to technical_failed with metrics=null, billed=false and explicit failureCode; P02 policy withholds pronunciation instead of penalising the learner.',
    },
    {
      id: 'A11',
      title: 'Timeout behavior with deterministic fake adapters',
      status: status(timeoutCancel.timeout),
      evidence:
        'cancellation-contract.test.ts; fake-provider.ts clock/fetch stubs',
      detail:
        'Fake clock plus AbortError/TimeoutError yields SPEECH_PROVIDER_TIMEOUT with latencyMs=AZURE_SPEECH_DEFAULT_TIMEOUT_MS and billed=false; caller-facing cancellation is not exposed by the adapter.',
    },
    {
      id: 'A12',
      title: 'Retry limits and replay behavior where supported',
      status: 'PREPARED_NOT_EXECUTED',
      evidence: `cancellation-contract.test.ts replay check; cross-domain.ts classifyVocabItemOutcome probe (retryOk=${journeys.retryOk}); docs/AI_EVALUATION.md O-06`,
      detail:
        'Adapter-level replay immutability and synthetic retry-boundary mechanics are verified; Vocab retry thresholds, max attempts and aggregation remain researcher BLOCKED (O-06), so retry policy execution is prepared but not executed.',
      owner: 'Researcher (O-06)',
    },
    {
      id: 'A13',
      title:
        'Cancellation and late-result handling (partial: no caller cancellation hook)',
      status: 'PARTIALLY_VERIFIED_OFFLINE',
      evidence:
        'cancellation-contract.test.ts; fake-provider.ts outcome(callback, init)',
      detail:
        'Fake fetch holds an in-flight promise with timeout init.signal; a late synthetic outcome cannot mutate reused fixtures. The adapter exposes no caller cancellation parameter, so caller cancellation and post-terminal late-result overwrite are NOT verified; documented as partial.',
    },
    {
      id: 'A14',
      title: 'Score precision and existing normalization contracts',
      status: status(
        responses.precision &&
          responses.safeFields &&
          journeys.j6_03.includes('PASS_OFFLINE'),
      ),
      evidence:
        'response-contract.test.ts; azure-speech-adapter.ts formatScore; src/contracts/dto/assessment.ts; cross-domain.ts J6-03',
      detail:
        'formatScore rounds finite [0,100] numbers to 2 decimals as canonical decimal strings; empty/non-finite/out-of-range values become null; evidence conforms to normalizedSpeechEvidenceSchema and speechEvidenceViewSchema.',
    },
    {
      id: 'A15',
      title: 'Genuine zero distinct from missing evidence',
      status: status(responses.genuineZero && responses.missingSafe),
      evidence:
        'RESPONSE_FIXTURES valid-genuine-zero; response-contract.test.ts',
      detail:
        'Numeric 0 maps to string "0" with status=valid, distinct from null on missing/malformed metrics and from insufficient technical_failed metrics=null.',
    },
    {
      id: 'A16',
      title: 'Compatibility with existing P02 and P05 contracts',
      status: status(journeysOk),
      evidence: `cross-domain.test.ts J6-01..J6-04; enforceSpeechPronunciationPolicy; evaluateMixedAnswerAssessment; assertVocabScoringAllowed | ${allJourneyEvidence}`,
      detail:
        'Synthetic speech evidence drives real P02/P05 policy functions and shared DTO schemas; no academic score derivation or invented threshold.',
    },
    {
      id: 'A17',
      title: 'Sensitive audio/credentials absent from ordinary logs',
      status: 'PREPARED_NOT_EXECUTED',
      evidence:
        'determinism.test.ts log capture + CLI output assertion; probes.ts local log probe; run.ts output assertions',
      detail:
        'Log/report hygiene is verified by tests/validation/speech/determinism.test.ts (49-test suite), not by this generated probe; the probe only captures console during one synthetic adapter call. Kept PREPARED here to avoid overstating probe coverage.',
    },
    {
      id: 'A18',
      title: 'Reproducible offline speech validation command',
      status: 'PREPARED_NOT_EXECUTED',
      evidence:
        'determinism.test.ts runCli assertions; run.ts --format json|markdown; docs/feature/release-validation/run-6a/speech-validation.md §6',
      detail:
        'Repeatability is verified by tests/validation/speech/determinism.test.ts (two CLI JSON runs byte-identical, markdown exit 0, unknown arg exit 2), not by this generated probe. Kept PREPARED here to avoid recursive CLI probing.',
    },
    {
      id: 'A19',
      title:
        'Future real-provider validation matrix (sample types, expected observations, evidence fields)',
      status: 'PREPARED_NOT_EXECUTED',
      evidence:
        'docs/feature/release-validation/run-6a/speech-fixture-matrix.md §5; determinism.test.ts A19 matrix assertion',
      detail:
        'Matrix defines sample types, expected observations and exact evidence fields for a future approved Azure run; no live provider or participant data used.',
      owner: 'Team + researcher',
    },
    {
      id: 'A20',
      title:
        'Remaining Azure config, region, privacy, research-approval and real-pronunciation dependencies',
      status: 'BLOCKED_ENVIRONMENT',
      evidence:
        'docs/feature/release-validation/run-6a/speech-fixture-matrix.md §6; docs/AI_EVALUATION.md O-03/O-06/O-07/O-08/O-11/O-12',
      detail:
        'Azure resource/region/locale/credentials, consent/retention/transcript policy, rubric/CEFR calibration, Vocab thresholds and real pronunciation accuracy validation all remain open; synthetic checks do not establish Azure accuracy.',
      owner: 'Team + researcher',
    },
  ];
}

export async function buildValidationReport() {
  return buildReport(await collectChecks());
}

export { renderMarkdown };
export {
  makeSegmentInput,
  assessWithFixture,
  createAdapter,
  createFakeFetch,
  responseOutcome,
} from './fake-provider';
export { FIXED_SESSION_ID, FIXED_CONFIG_ID };
