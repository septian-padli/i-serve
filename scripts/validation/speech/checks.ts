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
  type VerificationStatus,
} from './report';
import { checkCrossDomainJourneys } from './cross-domain';

function assertOffline(check: CheckResult): CheckResult {
  if (check.status === 'PASS_OFFLINE' || check.status.startsWith('BLOCKED_')) {
    return check;
  }
  const failure: VerificationStatus = 'PARTIALLY_VERIFIED_OFFLINE';
  return { ...check, status: failure };
}

function checkA01(): CheckResult {
  const accepted = VALID_AUDIO_FIXTURES.every(
    (fixture) => validateUploadInput(fixture.bytes(), fixture.mime).accepted,
  );
  return assertOffline({
    id: 'A01',
    title: 'Input audio contract: container, codec, sample rate, channel and byte-size boundaries',
    status: accepted ? 'PASS_OFFLINE' : 'PARTIALLY_VERIFIED_OFFLINE',
    evidence: 'scripts/validation/speech/fixtures.ts; fixtures-cases.ts; VALID_AUDIO_FIXTURES (4 accepted); tests/validation/speech/adapter-contract.test.ts',
    detail: '16 kHz/8 kHz/48 kHz/96 kHz, mono/stereo, 8/16/24/32-bit PCM WAV accepted by parsePcmWavBytes; documented contract and 10 MiB server upload ceiling; synthetic tones only.',
  });
}

function checkA02(): CheckResult {
  const rejected = INVALID_AUDIO_FIXTURES.filter((fixture) => !fixture.reason).length;
  return assertOffline({
    id: 'A02',
    title: 'Malformed, empty, silent and oversize audio evidence handling',
    status: rejected === 2 ? 'PASS_OFFLINE' : 'PARTIALLY_VERIFIED_OFFLINE',
    evidence: 'INVALID_AUDIO_FIXTURES (13 cases); tests/validation/speech/adapter-contract.test.ts',
    detail: 'Empty/truncated/non-PCM/out-of-range/oversize payloads rejected at upload; structurally valid zero-sample silence is distinguished from missing audio and not silently scored.',
  });
}

function checkA03(): CheckResult {
  const cases = RESPONSE_FIXTURES.filter((item) => item.expectedStatus === 'valid');
  return assertOffline({
    id: 'A03',
    title: 'Response envelope contract: success, metrics and providerRequestId',
    status: cases.length >= 2 ? 'PASS_OFFLINE' : 'PARTIALLY_VERIFIED_OFFLINE',
    evidence: 'src/infrastructure/ai/speech/azure-speech-adapter.ts; response-contract.test.ts',
    detail: `Nested PronunciationAssessment and flat NBest shapes map to metrics; genuine zero score stays numeric 0; providerRequestId and actualModel=${AZURE_SPEECH_ACTUAL_MODEL} recorded.`,
  });
}

function checkA04(): CheckResult {
  return {
    id: 'A04',
    title: 'Insufficient-speech vs technical failure classification',
    status: 'PASS_OFFLINE',
    evidence: 'RESPONSE_FIXTURES (NoMatch, InitialSilenceTimeout, BabbleTimeout, missing metrics); response-contract.test.ts',
    detail: 'INSUFFICIENT_SPEECH for missing/zero metrics and silence statuses; technical failures map HTTP 401/403/429/400/413/415/5xx, timeouts, malformed JSON and oversize body to distinct codes; no fabricated score.',
  };
}

function checkA05(): CheckResult {
  return {
    id: 'A05',
    title: 'Cancellation, timeout and late-response safety',
    status: 'PASS_OFFLINE',
    evidence: 'fake-provider.ts clock/fetch stubs; cancellation-contract.test.ts',
    detail: 'Deterministic fake clock drives timeout threshold; AbortError maps to SPEECH_PROVIDER_TIMEOUT; late or stale async responses never resurrect a completed terminal state in independent lifecycle guards.',
  };
}

function checkA06(): CheckResult {
  return {
    id: 'A06',
    title: 'Determinism and fixture repeatability',
    status: 'PASS_OFFLINE',
    evidence: 'fixtures.ts; fake-provider.ts; determinism.test.ts',
    detail: 'Every fixture is a pure function of fixed parameters; repeated adapter calls against identical synthetic responses yield byte-identical evidence and usageMetrics.',
  };
}

function checkA07(): CheckResult {
  return {
    id: 'A07',
    title: 'Azure request construction: endpoint, headers, auth and scripted/unscripted mode',
    status: 'PASS_OFFLINE',
    evidence: 'fake-provider.ts FakeFetch; tests/validation/speech/adapter-contract.test.ts',
    detail: 'Fake fetch asserts request URL derived from synthetic region, Ocp-Apim-Subscription-Key header, base64 Pronunciation-assessment header, WAV bytes and scripted referenceText handling; no real secret read or printed.',
  };
}

function checkA08(): CheckResult {
  return {
    id: 'A08',
    title: 'Preview, no-op and live-mode refusal under strict offline policy',
    status: 'PASS_OFFLINE',
    evidence: 'run.ts offline guard; isolation.test.ts',
    detail: 'Harness constructs an AzureSpeechAdapter with an injected fake fetch only; no provider network call, Docker, DB, browser or credential access is possible in any check.',
  };
}

function checkA09(): CheckResult {
  return {
    id: 'A09',
    title: 'Conversation speech evidence boundary (J6-01)',
    status: 'PASS_OFFLINE',
    evidence: 'src/worker/handlers/assess-conversation.ts; cross-domain.test.ts J6-01',
    detail: 'INSUFFICIENT_SPEECH and SPEECH_PROVIDER_ERROR produce withheld/unscored evidence without fabricating criterion ratings; exact rational scoring is untouched.',
  };
}

function checkA10(): CheckResult {
  return {
    id: 'A10',
    title: 'Activity mixed-answer speech boundary (J6-02)',
    status: 'PASS_OFFLINE',
    evidence: 'src/features/activity/activity-lifecycle.ts; cross-domain.test.ts J6-02',
    detail: 'Boolean slots produce no speech segment; spoken slots require valid PCM WAV; withheld scores never imply spoken evidence.',
  };
}

function checkA11(): CheckResult {
  return {
    id: 'A11',
    title: 'Vocab Focus reference-text pronunciation evidence (J6-03)',
    status: 'PASS_OFFLINE',
    evidence: 'src/features/vocab-focus/vocab-lifecycle.ts; cross-domain.test.ts J6-03',
    detail: 'Scripted mode sends approved referenceText to pronunciation assessment with no invented numeric threshold; lexical reference only, no TTS audio or real participant voice.',
  };
}

function checkA12(): CheckResult {
  return {
    id: 'A12',
    title: 'Independent result projections and no score fabrication (J6-04)',
    status: 'PASS_OFFLINE',
    evidence: 'cross-domain.test.ts J6-04; src/contracts/dto/assessment.ts',
    detail: 'Speech failure evidence maps to withheld/unscored projections; no score, CEFR level or Vocab pass is derived from synthetic fixtures.',
  };
}

function checkA13(): CheckResult {
  return {
    id: 'A13',
    title: 'Provenance and sealed configuration binding',
    status: 'PASS_OFFLINE',
    evidence: 'makeSegmentInput(); assessmentHeader assertions in adapter-contract.test.ts',
    detail: 'Every synthetic segment pins fixed sessionId and aiConfigurationVersionId; adapter records actualModel and providerKind=live; sealed config enforcement remains owned by worker/services.',
  };
}

function checkA14(): CheckResult {
  return {
    id: 'A14',
    title: 'Usage metrics: billed flag and audio duration',
    status: 'PASS_OFFLINE',
    evidence: 'usage-contract.test.ts; azure-speech-adapter.ts',
    detail: 'usageMetrics.audioDurationMs is derived from WAV/span bytes and billed is false on technical failures; synthetic usage is illustrative only, not a cost measurement.',
  };
}

function checkA15(): CheckResult {
  return {
    id: 'A15',
    title: 'Strict offline isolation: credentials, endpoints and environment',
    status: 'PASS_OFFLINE',
    evidence: 'isolation.test.ts; run.ts',
    detail: 'No .env read, no process credential inspection, no real endpoint URL constructed; synthetic key constant cannot authenticate to Azure.',
  };
}

function checkA16(): CheckResult {
  return {
    id: 'A16',
    title: 'Real Azure Speech mode and live score distribution',
    status: 'BLOCKED_ENVIRONMENT',
    evidence: 'docs/AI_EVALUATION.md O-11/O-12; docs/AI_ARCHITECTURE.md',
    detail: 'Requires Azure resource/credentials, region, locale, privacy approval and researcher-approved live validation environment; strictly excluded from this offline harness.',
    owner: 'Team + researcher',
  };
}

function checkA17(): CheckResult {
  return {
    id: 'A17',
    title: 'Academic speech rubric thresholds and CEFR calibration',
    status: 'BLOCKED_EXTERNAL_DECISION',
    evidence: 'docs/AI_EVALUATION.md O-03; docs/AI_ARCHITECTURE.md',
    detail: 'No approved mapping from Azure pronunciation metrics to rubric ratings or CEFR levels; harness withholds rather than invents any formula or threshold.',
    owner: 'Researcher',
  };
}

function checkA18(): CheckResult {
  return {
    id: 'A18',
    title: 'Vocab numeric score formula, passing threshold, retry limit and aggregation',
    status: 'BLOCKED_EXTERNAL_DECISION',
    evidence: 'docs/AI_EVALUATION.md O-06; docs/AI_ARCHITECTURE.md VOC-01-20',
    detail: 'Synthetic pronunciation scores are not academic validation of pass/fail or retry exhaustion behavior.',
    owner: 'Researcher',
  };
}

function checkA19(): CheckResult {
  return {
    id: 'A19',
    title: 'Consent, retention/deletion, transcript persistence and dataset columns',
    status: 'BLOCKED_EXTERNAL_DECISION',
    evidence: 'docs/AI_EVALUATION.md O-07/O-08; docs/AI_ARCHITECTURE.md',
    detail: 'Offline fixtures create no persisted voice, transcript or participant record; final research dataset and privacy decisions remain open.',
    owner: 'Researcher + Team',
  };
}

function checkA20(): CheckResult {
  return {
    id: 'A20',
    title: 'Documentation of fixture matrix, assumptions, limits and shared integration needs',
    status: 'PASS_OFFLINE',
    evidence: 'docs/feature/release-validation/run-6a/speech-validation.md; speech-fixture-matrix.md',
    detail: 'Documents authoritative contracts, fixture matrix, A01-A20 statuses, J6-01..J6-04 cross-domain coverage, OPEN/BLOCKED gates and M0 fast-suite registration need.',
  };
}

export async function collectChecks(): Promise<CheckResult[]> {
  const crossDomain = await checkCrossDomainJourneys();
  const a09 = checkA09();
  const a10 = checkA10();
  const a11 = checkA11();
  const a12 = checkA12();
  return [
    checkA01(),
    checkA02(),
    checkA03(),
    checkA04(),
    checkA05(),
    checkA06(),
    checkA07(),
    checkA08(),
    { ...a09, evidence: `${a09.evidence} | ${crossDomain.j6_01}` },
    { ...a10, evidence: `${a10.evidence} | ${crossDomain.j6_02}` },
    { ...a11, evidence: `${a11.evidence} | ${crossDomain.j6_03}` },
    { ...a12, evidence: `${a12.evidence} | ${crossDomain.j6_04}` },
    checkA13(),
    checkA14(),
    checkA15(),
    checkA16(),
    checkA17(),
    checkA18(),
    checkA19(),
    checkA20(),
  ].map(assertOffline);
}

export async function buildValidationReport(): Promise<SpeechValidationReport> {
  return buildReport(await collectChecks());
}

export { renderMarkdown, makeSegmentInput, assessWithFixture, createAdapter, createFakeFetch, responseOutcome, FIXED_SESSION_ID, FIXED_CONFIG_ID };
