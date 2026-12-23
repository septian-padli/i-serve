import { AZURE_SPEECH_ACTUAL_MODEL } from '../../../src/infrastructure/ai/speech/azure-speech-adapter';
import { computeAudioSha256Hex } from '../../../src/features/activity/audio-validation';
import {
  INVALID_AUDIO_FIXTURES,
  RESPONSE_FIXTURES,
  validateUploadInput,
} from './fixtures-cases';
import { GOLDEN_AUDIO_HASHES, VALID_AUDIO_FIXTURES } from './fixtures';
import { makeSegmentInput } from './fixtures-cases';
import {
  assessWithFixture,
  createAdapter,
  createFakeFetch,
  responseOutcome,
} from './fake-provider';

export async function probeInvalidUploads(): Promise<boolean> {
  for (const fixture of INVALID_AUDIO_FIXTURES) {
    const actual = validateUploadInput(fixture.bytes(), fixture.mime);
    if (
      fixture.reason !== null &&
      (actual.accepted || actual.reason !== fixture.reason)
    ) {
      return false;
    }
  }
  return true;
}

export async function probeValidUploads(): Promise<boolean> {
  return VALID_AUDIO_FIXTURES.every(
    (fixture) =>
      fixture.expectedValidWav &&
      validateUploadInput(fixture.bytes(), fixture.mime).accepted &&
      computeAudioSha256Hex(fixture.bytes()) ===
        GOLDEN_AUDIO_HASHES[fixture.id],
  );
}

export async function probeResponseMatrix(): Promise<{
  parse: boolean;
  safeFields: boolean;
  missingSafe: boolean;
  genuineZero: boolean;
  precision: boolean;
  technical: boolean;
}> {
  let parse = false;
  let safeFields = true;
  let missingSafe = true;
  let genuineZero = false;
  let precision = false;
  let technical = true;

  for (const fixture of RESPONSE_FIXTURES) {
    const { result } = await assessWithFixture(fixture.id);
    const evidence = result.evidence;
    if (
      evidence.status !== fixture.expectedStatus ||
      (evidence.failureCode ?? null) !== fixture.expectedFailureCode ||
      result.actualModel !== AZURE_SPEECH_ACTUAL_MODEL
    ) {
      safeFields = false;
    }

    const metrics = evidence.metrics;
    if (fixture.expectedStatus === 'technical_failed') {
      if (metrics !== null || result.usageMetrics.billed !== false)
        technical = false;
    } else if (fixture.expectedStatus === 'insufficient') {
      const allMetricsNull =
        metrics !== null &&
        metrics.accuracyScore === null &&
        metrics.fluencyScore === null &&
        metrics.completenessScore === null &&
        metrics.prosodyScore === null &&
        metrics.pronunciationScore === null &&
        Array.isArray(metrics.words) &&
        metrics.words.length === 0;
      if (!allMetricsNull) missingSafe = false;
    } else if (fixture.id === 'valid-genuine-zero') {
      genuineZero =
        evidence.status === 'valid' && metrics?.pronunciationScore === '0';
    } else if (fixture.id === 'valid-nested') {
      precision =
        metrics?.accuracyScore === '88.46' &&
        metrics?.fluencyScore === '82.1' &&
        metrics?.pronunciationScore === '86.2';
    } else if (fixture.id === 'out-of-range-metric') {
      if (
        metrics?.accuracyScore !== null ||
        metrics?.pronunciationScore !== null ||
        metrics?.fluencyScore !== '80'
      ) {
        safeFields = false;
      }
    }
  }
  parse =
    RESPONSE_FIXTURES.filter((f) => f.expectedStatus === 'valid').length >= 3 &&
    safeFields &&
    missingSafe &&
    genuineZero &&
    precision &&
    technical;
  return { parse, safeFields, missingSafe, genuineZero, precision, technical };
}

export async function probeInputGuards(): Promise<boolean> {
  const emptyFetch = createFakeFetch(responseOutcome('valid-nested'));
  const empty = await createAdapter(emptyFetch).assessSegment(
    makeSegmentInput({ pcmBytes: new Uint8Array(0) }),
  );
  const oversizeFetch = createFakeFetch(responseOutcome('valid-nested'));
  const oversize = await createAdapter(oversizeFetch).assessSegment(
    makeSegmentInput({ pcmBytes: new Uint8Array(10 * 1024 * 1024 + 1) }),
  );
  return (
    empty.evidence.status === 'insufficient' &&
    empty.evidence.failureCode === 'INSUFFICIENT_SPEECH' &&
    emptyFetch.calls.length === 0 &&
    oversize.evidence.status === 'technical_failed' &&
    oversize.evidence.failureCode === 'SPEECH_AUDIO_TOO_LARGE' &&
    oversizeFetch.calls.length === 0
  );
}

export async function probeTimeoutAndCancellation(): Promise<{
  timeout: boolean;
  cancellation: boolean;
}> {
  const timeoutFetch = createFakeFetch({
    kind: 'throw',
    name: 'TimeoutError',
    message: 'synthetic provider timeout',
  });
  const times = [1_000, 16_000];
  let index = 0;
  const timed = await createAdapter(
    timeoutFetch,
    () => times[index++] ?? 16_000,
  ).assessSegment(makeSegmentInput());
  const timeout =
    timed.evidence.failureCode === 'SPEECH_PROVIDER_TIMEOUT' &&
    timed.usageMetrics.latencyMs === 15_000 &&
    timed.usageMetrics.billed === false;

  const gate = Promise.withResolvers<void>();
  let signal: AbortSignal | undefined;
  const cancelFetch = createFakeFetch(async (_call, init) => {
    signal = init?.signal ?? undefined;
    await gate.promise;
    return responseOutcome('valid-nested');
  });
  const pending = createAdapter(cancelFetch).assessSegment(makeSegmentInput());
  signal?.dispatchEvent(new Event('abort'));
  gate.resolve();
  const late = await pending;
  const cancellation =
    late.evidence.status === 'valid' &&
    late.evidence.metrics?.pronunciationScore === '86.2' &&
    cancelFetch.calls.length === 1 &&
    cancelFetch.calls[0].signalAborted === false;
  return { timeout, cancellation };
}

export async function probeReplay(): Promise<boolean> {
  const first = await assessWithFixture('valid-nested');
  const second = await assessWithFixture('http-503');
  return (
    first.result.evidence.metrics?.pronunciationScore === '86.2' &&
    second.result.evidence.status === 'technical_failed' &&
    first.result.evidence.metrics?.pronunciationScore === '86.2'
  );
}

export async function probeNoSensitiveLogs(): Promise<boolean> {
  const logs: string[] = [];
  const methods = ['log', 'info', 'warn', 'error'] as const;
  const spies = methods.map((method) =>
    spyOnConsole(method, (...args: unknown[]) => {
      logs.push(args.map(String).join(' '));
    }),
  );
  try {
    await assessWithFixture('valid-nested');
    const combined = logs.join('\n');
    return (
      !combined.includes('synthetic-key-not-a-real-secret') &&
      !combined.includes('Ocp-Apim-Subscription-Key') &&
      !combined.includes('"bodyBytes"')
    );
  } finally {
    for (const restore of spies) restore();
  }
}

function spyOnConsole(
  method: 'log' | 'info' | 'warn' | 'error',
  impl: (...args: unknown[]) => void,
): () => void {
  const original: (...args: unknown[]) => void = console[method];
  console[method] = impl as (...args: unknown[]) => void;
  return () => {
    console[method] = original as typeof console.log;
  };
}
