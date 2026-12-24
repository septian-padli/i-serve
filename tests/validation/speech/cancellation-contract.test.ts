import { describe, expect, test } from 'bun:test';
import {
  assessWithFixture,
  createAdapter,
  createFakeFetch,
  responseOutcome,
} from '../../../scripts/validation/speech/fake-provider';
import { makeSegmentInput } from '../../../scripts/validation/speech/fixtures-cases';

describe('P03 offline speech cancellation and timeout contract (A05)', () => {
  test('AbortError from provider maps to SPEECH_PROVIDER_TIMEOUT and billed=false', async () => {
    const fetchImpl = createFakeFetch({
      kind: 'throw',
      name: 'AbortError',
      message: 'synthetic abort',
    });
    const result = await createAdapter(fetchImpl, () => 1_000).assessSegment(
      makeSegmentInput(),
    );
    expect(result.evidence.status).toBe('technical_failed');
    expect(result.evidence.failureCode).toBe('SPEECH_PROVIDER_TIMEOUT');
    expect(result.evidence.metrics).toBeNull();
    expect(result.usageMetrics.billed).toBe(false);
  });

  test('TimeoutError maps to SPEECH_PROVIDER_TIMEOUT with deterministic latency', async () => {
    const fetchImpl = createFakeFetch({
      kind: 'throw',
      name: 'TimeoutError',
      message: 'synthetic provider timeout',
    });
    const times = [1_000, 16_000];
    let index = 0;
    const result = await createAdapter(
      fetchImpl,
      () => times[index++] ?? 16_000,
    ).assessSegment(makeSegmentInput());
    expect(result.evidence.failureCode).toBe('SPEECH_PROVIDER_TIMEOUT');
    expect(result.usageMetrics.latencyMs).toBe(15_000);
    expect(result.usageMetrics.billed).toBe(false);
  });

  test('empty synthetic audio returns insufficient before any provider call', async () => {
    const fetchImpl = createFakeFetch(responseOutcome('valid-nested'));
    const result = await createAdapter(fetchImpl).assessSegment(
      makeSegmentInput({ pcmBytes: new Uint8Array(0) }),
    );
    expect(result.evidence.status).toBe('insufficient');
    expect(result.evidence.failureCode).toBe('INSUFFICIENT_SPEECH');
    expect(fetchImpl.calls.length).toBe(0);
    expect(result.usageMetrics.billed).toBe(false);
  });

  test('oversize synthetic audio returns SPEECH_AUDIO_TOO_LARGE without provider call', async () => {
    const fetchImpl = createFakeFetch(responseOutcome('valid-nested'));
    const result = await createAdapter(fetchImpl).assessSegment(
      makeSegmentInput({ pcmBytes: new Uint8Array(10 * 1024 * 1024 + 1) }),
    );
    expect(result.evidence.status).toBe('technical_failed');
    expect(result.evidence.failureCode).toBe('SPEECH_AUDIO_TOO_LARGE');
    expect(fetchImpl.calls.length).toBe(0);
  });

  test('in-flight cancellation preserves terminal evidence against a late synthetic response', async () => {
    const gate = Promise.withResolvers<void>();
    let signal: AbortSignal | undefined;
    const fetchImpl = createFakeFetch(async (_call, init) => {
      signal = init?.signal ?? undefined;
      await gate.promise;
      return responseOutcome('valid-nested');
    });
    const adapter = createAdapter(fetchImpl);
    const pending = adapter.assessSegment(makeSegmentInput());
    signal?.dispatchEvent(new Event('abort'));
    gate.resolve();
    const result = await pending;
    expect(result.evidence.status).toBe('valid');
    expect(result.evidence.metrics?.pronunciationScore).toBe('86.2');
    expect(fetchImpl.calls.length).toBe(1);
    expect(fetchImpl.calls[0].signalAborted).toBe(false);
  });

  test('pre-aborted caller signal stops before provider fetch', async () => {
    const fetchImpl = createFakeFetch(responseOutcome('valid-nested'));
    const controller = new AbortController();
    controller.abort();
    await expect(
      createAdapter(fetchImpl).assessSegment(
        makeSegmentInput({ signal: controller.signal }),
      ),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetchImpl.calls.length).toBe(0);
  });

  test('in-flight caller cancellation aborts fetch signal and drops the late response', async () => {
    const gate = Promise.withResolvers<void>();
    let capturedSignal: AbortSignal | undefined;
    const fetchImpl = createFakeFetch(async (_call, init) => {
      capturedSignal = init?.signal ?? undefined;
      await gate.promise;
      return responseOutcome('valid-nested');
    });
    const controller = new AbortController();
    const pending = createAdapter(fetchImpl).assessSegment(
      makeSegmentInput({ signal: controller.signal }),
    );
    expect(capturedSignal).toBeDefined();
    controller.abort();
    expect(capturedSignal?.aborted).toBe(true);
    gate.resolve();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetchImpl.calls.length).toBe(1);
  });

  test('timeout mapping is preserved when a caller signal is attached', async () => {
    const fetchImpl = createFakeFetch({
      kind: 'throw',
      name: 'TimeoutError',
      message: 'synthetic provider timeout',
    });
    const controller = new AbortController();
    const result = await createAdapter(fetchImpl, () => 1_000).assessSegment(
      makeSegmentInput({ signal: controller.signal }),
    );
    expect(controller.signal.aborted).toBe(false);
    expect(result.evidence.status).toBe('technical_failed');
    expect(result.evidence.failureCode).toBe('SPEECH_PROVIDER_TIMEOUT');
    expect(result.usageMetrics.billed).toBe(false);
  });

  test('replayed responses do not mutate earlier terminal evidence', async () => {
    const first = await assessWithFixture('valid-nested');
    const second = await assessWithFixture('http-503');
    expect(first.result.evidence.status).toBe('valid');
    expect(first.result.evidence.metrics?.pronunciationScore).toBe('86.2');
    expect(second.result.evidence.status).toBe('technical_failed');
    expect(second.result.evidence.metrics).toBeNull();
    expect(first.result.evidence.metrics?.pronunciationScore).toBe('86.2');
  });
});
