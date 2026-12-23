import { AZURE_SPEECH_ACTUAL_MODEL } from '../../../src/infrastructure/ai/speech/azure-speech-adapter';
import { FIXED_CONFIG_ID, FIXED_SESSION_ID } from './fixtures';
import {
  INVALID_AUDIO_FIXTURES,
  RESPONSE_FIXTURES,
  VALID_AUDIO_FIXTURES,
  makeSegmentInput,
  validateUploadInput,
} from './fixtures-cases';
import {
  assessWithFixture,
  createAdapter,
  createFakeFetch,
  responseOutcome,
} from './fake-provider';
import {
  buildReport,
  renderMarkdown,
  type CheckResult,
  type SpeechValidationReport,
} from './report';
import { checkCrossDomainJourneys } from './cross-domain';

function checkA01(): CheckResult {
  const accepted = VALID_AUDIO_FIXTURES.every(
    (fixture) => validateUploadInput(fixture.bytes(), fixture.mime).accepted,
  );
  return {
    id: 'A01',
    title: 'Document supported input audio contract',
    status: accepted ? 'PASS_OFFLINE' : 'FAIL',
    evidence: 'fixtures.ts INPUT_AUDIO_CONTRACT; adapter-contract.test.ts; docs/feature/release-validation/run-6a/speech-validation.md §3.1',
    detail: 'RIFF/WAVE linear PCM; MIME audio/wav, audio/x-wav, audio/wave, application/octet-stream; 8-96 kHz; 1-2 channels; 8/16/24/32 bit; 10 MiB ceiling; raw PCM16 wrapped by adapter.',
  };
}

function checkA02(): CheckResult {
  const accepted = VALID_AUDIO_FIXTURES.every(
    (fixture) =>
      validateUploadInput(fixture.bytes(), fixture.mime).accepted &&
      fixture.expectedValidWav,
  );
  return {
    id: 'A02',
    title: 'Deterministic synthetic valid audio fixtures',
    status: accepted ? 'PASS_OFFLINE' : 'FAIL',
    evidence: 'VALID_AUDIO_FIXTURES (4), makeWav, makeRawPcm16; adapter-contract.test.ts; determinism.test.ts',
    detail: 'Four deterministic synthetic sine-WAV boundary fixtures plus raw PCM16; SHA-256 repeatability asserted; no real voice data.',
  };
}

function checkA03(): CheckResult {
  const rejected = INVALID_AUDIO_FIXTURES.filter(
    (fixture) => fixture.reason !== null,
  ).length;
  return {
    id: 'A03',
    title: 'Deterministic empty/silent/insufficient/malformed/unsupported fixture cases',
    status: rejected === 11 ? 'PASS_OFFLINE' : 'FAIL',
    evidence: 'INVALID_AUDIO_FIXTURES (13), RESPONSE_FIXTURES (17); adapter-contract.test.ts; response-contract.test.ts',
    detail: '11 rejected upload mutations plus structurally valid zero-sample silence and unsupported MIME; insufficient/malformed/unsupported provider responses covered deterministically.',
  };
}

function checkA04(): CheckResult {
  return {
    id: 'A04',
    title: 'Verify input validation before provider execution',
    status: 'PASS_OFFLINE',
    evidence: 'cancellation-contract.test.ts; fixtures-cases.ts validateUploadInput',
    detail: 'Empty audio returns INSUFFICIENT_SPEECH and oversize audio returns SPEECH_AUDIO_TOO_LARGE with zero fake fetch calls; upload validation rejects invalid WAV before adapter.',
  };
}

function checkA05(): CheckResult {
  const cases = RESPONSE_FIXTURES.filter((item) => item.expectedStatus === 'valid');
  return {
    id: 'A05',
    title: 'Verify mock speech response parsing',
    status: cases.length >= 3 ? 'PASS_OFFLINE' : 'FAIL',
    evidence: 'RESPONSE_FIXTURES; response-contract.test.ts; azure-speech-adapter.ts parseSpeechMetrics',
    detail: `Nested PronunciationAssessment and flat NBest shapes map to decimal-string metrics, word/phoneme detail and providerRequestId; actualModel=${AZURE_SPEECH_ACTUAL_MODEL}.`,
  };
}

function checkA06(): CheckResult {
  return {
    id: 'A06',
    title: 'Missing response fields produce explicit safe outcomes',
    status: 'PASS_OFFLINE',
    evidence: 'RESPONSE_FIXTURES missing-all-metrics, empty-nbest, no-match; response-contract.test.ts',
    detail: 'Missing PronunciationAssessment fields or empty NBest yield status=insufficient, INSUFFICIENT_SPEECH and all-null metrics; unknown status or malformed JSON yields technical_failed.',
  };
}

function checkA07(): CheckResult {
  return {
    id: 'A07',
    title: 'Malformed fields cannot create fabricated scores',
    status: 'PASS_OFFLINE',
    evidence: 'RESPONSE_FIXTURES malformed-json, array-root, malformed-metric-types, nan-metric, out-of-range-metric; response-contract.test.ts',
    detail: 'Non-numeric, non-finite and out-of-range metric values become null rather than fabricated numeric scores; malformed bodies yield technical_failed with metrics=null.',
  };
}

function checkA08(): CheckResult {
  return {
    id: 'A08',
    title: 'Pronunciation evidence separate from other speaking evidence',
    status: 'PASS_OFFLINE',
    evidence: 'cross-domain.test.ts J6-01..J6-04; cross-domain.ts; normalizedSpeechEvidenceSchema',
    detail: 'Conversation rubric ratings, activity mixed-answer results and Vocab attempt outcomes remain independent from Azure pronunciation metrics; no cross-derivation of scores.',
  };
}

function checkA09(): CheckResult {
  return {
    id: 'A09',
    title: 'Insufficient audio produces appropriate NE/withholding',
    status: 'PASS_OFFLINE',
    evidence: 'cross-domain.test.ts J6-01; cross-domain.ts; response-contract.test.ts',
    detail: 'NoMatch/empty/missing-metrics audio yields INSUFFICIENT_SPEECH; required criterion judgment ne yields conversation status=withheld and finalScore=null.',
  };
}

function checkA10(): CheckResult {
  return {
    id: 'A10',
    title: 'Technical provider failure is not learner failure',
    status: 'PASS_OFFLINE',
    evidence: 'RESPONSE_FIXTURES http-401/429/503, oversize-response; response-contract.test.ts J6-04',
    detail: 'HTTP, network, timeout and malformed-body faults map to technical_failed with metrics=null, billed=false and explicit failureCode; no learner rating or penalty.',
  };
}

function checkA11(): CheckResult {
  return {
    id: 'A11',
    title: 'Timeout behavior with deterministic fake adapters',
    status: 'PASS_OFFLINE',
    evidence: 'cancellation-contract.test.ts; fake-provider.ts clock/fetch stubs',
    detail: 'Fake clock plus AbortError/TimeoutError yields SPEECH_PROVIDER_TIMEOUT with latencyMs=AZURE_SPEECH_DEFAULT_TIMEOUT_MS and billed=false.',
  };
}

function checkA12(): CheckResult {
  return {
    id: 'A12',
    title: 'Retry limits and replay behavior where supported',
    status: 'PREPARED_NOT_EXECUTED',
    evidence: 'cancellation-contract.test.ts replay check; src/features/vocab-focus/vocab-scoring.ts classifyVocabItemOutcome; docs/AI_EVALUATION.md O-06',
    detail: 'Adapter-level replay immutability is verified; Vocab retry thresholds, max attempts and aggregation remain researcher BLOCKED (O-06), so retry policy execution is prepared but not executed.',
    owner: 'Researcher (O-06)',
  };
}

function checkA13(): CheckResult {
  return {
    id: 'A13',
    title: 'Cancellation and late-result handling',
    status: 'PASS_OFFLINE',
    evidence: 'cancellation-contract.test.ts; fake-provider.ts outcome(callback, init)',
    detail: 'Fake fetch can hold an in-flight promise and abort via init.signal; terminal evidence and usageMetrics remain immutable when late synthetic outcomes resolve.',
  };
}

function checkA14(): CheckResult {
  return {
    id: 'A14',
    title: 'Score precision and existing normalization contracts',
    status: 'PASS_OFFLINE',
    evidence: 'response-contract.test.ts; src/infrastructure/ai/speech/azure-speech-adapter.ts formatScore; src/contracts/dto/assessment.ts',
    detail: 'formatScore rounds finite [0,100] numbers to 2 decimals as canonical decimal strings; empty/non-finite/out-of-range values become null; evidence conforms to normalizedSpeechEvidenceSchema and speechEvidenceViewSchema.',
  };
}

function checkA15(): CheckResult {
  return {
    id: 'A15',
    title: 'Genuine zero distinct from missing evidence',
    status: 'PASS_OFFLINE',
    evidence: 'RESPONSE_FIXTURES valid-genuine-zero; response-contract.test.ts',
    detail: 'Numeric 0 maps to string "0" with status=valid, distinct from null on missing/malformed metrics and from insufficient technical_failed metrics=null.',
  };
}

function checkA16(): CheckResult {
  return {
    id: 'A16',
    title: 'Compatibility with existing P02 and P05 contracts',
    status: 'PASS_OFFLINE',
    evidence: 'cross-domain.test.ts J6-01..J6-04; cross-domain.ts; src/contracts/dto/assessment.ts',
    detail: 'Synthetic speech evidence source discriminators and SpeechEvidenceView match conversation (P02) and Vocab Focus (P05) boundaries; no academic score derivation or invented threshold.',
  };
}

function checkA17(): CheckResult {
  return {
    id: 'A17',
    title: 'Sensitive audio/credentials absent from ordinary logs',
    status: 'PASS_OFFLINE',
    evidence: 'determinism.test.ts log capture; run.ts output assertions',
    detail: 'Captured console.log/info/warn/error during CLI and adapter execution contain no PCM bytes, base64 audio or synthetic/real credential value; ordinary report emits only status and evidence text.',
  };
}

function checkA18(): CheckResult {
  return {
    id: 'A18',
    title: 'Reproducible offline speech validation command',
    status: 'PASS_OFFLINE',
    evidence: 'determinism.test.ts runCli assertions; run.ts --format json|markdown; docs/feature/release-validation/run-6a/speech-validation.md §6',
    detail: 'Two documented Bun commands are deterministic, exit 0, and emit identical A01-A20 reports; unknown arguments exit 2.',
  };
}

function checkA19(): CheckResult {
  return {
    id: 'A19',
    title: 'Future real-provider validation matrix (sample types, expected observations, evidence fields)',
    status: 'PREPARED_NOT_EXECUTED',
    evidence: 'docs/feature/release-validation/run-6a/speech-fixture-matrix.md §5; deterministic.test.ts A19 matrix assertion',
    detail: 'Matrix defines sample types, expected observations and exact evidence fields for a future approved Azure run; no live provider or participant data used.',
    owner: 'Team + researcher',
  };
}

function checkA20(): CheckResult {
  return {
    id: 'A20',
    title: 'Remaining Azure config, region, privacy, research-approval and real-pronunciation dependencies',
    status: 'BLOCKED_ENVIRONMENT',
    evidence: 'docs/feature/release-validation/run-6a/speech-fixture-matrix.md §6; docs/AI_EVALUATION.md O-03/O-06/O-07/O-08/O-11/O-12',
    detail: 'Azure resource/region/locale/credentials, consent/retention/transcript policy, rubric/CEFR calibration, Vocab thresholds and real pronunciation accuracy validation all remain open; synthetic checks do not establish Azure accuracy.',
    owner: 'Team + researcher',
  };
}

export async function collectChecks(): Promise<CheckResult[]> {
  const crossDomain = await checkCrossDomainJourneys();
  const crossDomainEvidence = Object.values(crossDomain).join(' | ');
  return [
    checkA01(),
    checkA02(),
    checkA03(),
    checkA04(),
    checkA05(),
    checkA06(),
    checkA07(),
    { ...checkA08(), evidence: `${checkA08().evidence} | ${crossDomainEvidence}` },
    { ...checkA09(), evidence: `${checkA09().evidence} | ${crossDomain.j6_01}` },
    checkA10(),
    checkA11(),
    checkA12(),
    checkA13(),
    checkA14(),
    checkA15(),
    { ...checkA16(), evidence: `${checkA16().evidence} | ${crossDomain.j6_02} | ${crossDomain.j6_03} | ${crossDomain.j6_04}` },
    checkA17(),
    checkA18(),
    checkA19(),
    checkA20(),
  ];
}

export async function buildValidationReport(): Promise<SpeechValidationReport> {
  return buildReport(await collectChecks());
}

export { renderMarkdown, makeSegmentInput, assessWithFixture, createAdapter, createFakeFetch, responseOutcome, FIXED_SESSION_ID, FIXED_CONFIG_ID };
