import { describe, expect, test } from 'bun:test';
import {
  GeminiEvaluatorAdapter,
  GeminiEvaluatorError,
} from '../../../../src/infrastructure/ai/evaluator/gemini-evaluator-adapter';
import { classifyEvaluatorFailure } from '../../../../src/infrastructure/ai/evaluator/retry-policy';
import type { ConversationEvaluationInput } from '../../../../src/infrastructure/ai/evaluator/types';

function makeInput(
  overrides: Partial<ConversationEvaluationInput> = {},
): ConversationEvaluationInput {
  return {
    sessionId: '01950000-0000-7000-8000-000000000101',
    rubricVersionId: '01950000-0000-7000-8000-000000000202',
    aiConfigurationVersionId: '01950000-0000-7000-8000-000000000303',
    scenarioTitle: 'Taking Order at Bistro',
    scenarioContext: {},
    studentRole: 'Waiter',
    meaning: null,
    rules: [],
    objectiveOutcomes: null,
    timeline: [],
    speechEvidence: [],
    criteria: [],
    ...overrides,
  };
}

describe('GeminiEvaluatorAdapter retry metadata and cancellation', () => {
  test('parses Retry-After seconds and HTTP dates on provider errors', async () => {
    const fixedNow = Date.parse('2026-12-24T00:00:00.000Z');
    const secondsAdapter = new GeminiEvaluatorAdapter(
      { apiKey: 'secret-gemini-key', model: 'gemini-2.5-flash' },
      {
        now: () => fixedNow,
        fetchImpl: (async () =>
          new Response('rate limited', {
            status: 429,
            headers: { 'retry-after': '2' },
          })) as unknown as typeof fetch,
      },
    );
    let caught: unknown;
    try {
      await secondsAdapter.evaluate(makeInput());
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(GeminiEvaluatorError);
    expect((caught as GeminiEvaluatorError).code).toBe(
      'EVALUATOR_RATE_LIMITED',
    );
    expect((caught as GeminiEvaluatorError).retryAfterMs).toBe(2_000);
    expect(classifyEvaluatorFailure(caught)).toEqual({
      failureClass: 'transient',
      retryAfterMs: 2_000,
    });

    const dateAdapter = new GeminiEvaluatorAdapter(
      { apiKey: 'secret-gemini-key', model: 'gemini-2.5-flash' },
      {
        now: () => fixedNow,
        fetchImpl: (async () =>
          new Response('unavailable', {
            status: 503,
            headers: {
              'retry-after': new Date(fixedNow + 5_000).toUTCString(),
            },
          })) as unknown as typeof fetch,
      },
    );
    let dateCaught: unknown;
    try {
      await dateAdapter.evaluate(makeInput());
    } catch (error) {
      dateCaught = error;
    }
    expect(dateCaught).toBeInstanceOf(GeminiEvaluatorError);
    expect((dateCaught as GeminiEvaluatorError).code).toBe(
      'EVALUATOR_UNAVAILABLE',
    );
    expect((dateCaught as GeminiEvaluatorError).retryAfterMs).toBe(5_000);
  });

  test.each([
    [401, 'EVALUATOR_AUTH_FAILED', 'permanent'],
    [403, 'EVALUATOR_AUTH_FAILED', 'permanent'],
    [400, 'EVALUATOR_BAD_REQUEST', 'permanent'],
    [404, 'EVALUATOR_BAD_REQUEST', 'permanent'],
    [422, 'EVALUATOR_BAD_REQUEST', 'permanent'],
    [408, 'EVALUATOR_UNAVAILABLE', 'transient'],
    [429, 'EVALUATOR_RATE_LIMITED', 'transient'],
    [500, 'EVALUATOR_UNAVAILABLE', 'transient'],
    [503, 'EVALUATOR_UNAVAILABLE', 'transient'],
  ] as const)(
    'maps HTTP %i to %s (%s)',
    async (status, code, failureClass) => {
      const adapter = new GeminiEvaluatorAdapter(
        { apiKey: 'secret-gemini-key', model: 'gemini-2.5-flash' },
        {
          fetchImpl: (async () =>
            new Response('provider error', { status })) as unknown as typeof fetch,
        },
      );
      let caught: unknown;
      try {
        await adapter.evaluate(makeInput());
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(GeminiEvaluatorError);
      expect((caught as GeminiEvaluatorError).code).toBe(code);
      expect(classifyEvaluatorFailure(caught).failureClass).toBe(failureClass);
    },
  );

  test('classifies invalid JSON provider responses as malformed', async () => {
    const adapter = new GeminiEvaluatorAdapter(
      { apiKey: 'secret-gemini-key', model: 'gemini-2.5-flash' },
      {
        fetchImpl: (async () =>
          new Response('not json {', { status: 200 })) as unknown as typeof fetch,
      },
    );
    let caught: unknown;
    try {
      await adapter.evaluate(makeInput());
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(GeminiEvaluatorError);
    expect((caught as GeminiEvaluatorError).code).toBe(
      'EVALUATOR_MALFORMED_RESPONSE',
    );
    expect(classifyEvaluatorFailure(caught).failureClass).toBe('malformed');
  });

  test('pre-aborted caller signal prevents the provider request', async () => {
    let calls = 0;
    const adapter = new GeminiEvaluatorAdapter(
      { apiKey: 'secret-gemini-key', model: 'gemini-2.5-flash' },
      {
        fetchImpl: (async () => {
          calls += 1;
          return new Response('{}', { status: 200 });
        }) as unknown as typeof fetch,
      },
    );
    const controller = new AbortController();
    controller.abort();
    await expect(
      adapter.evaluate(makeInput({ signal: controller.signal })),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(calls).toBe(0);
  });

  test('caller abort during fetch rejects and suppresses a late provider response', async () => {
    const responseReady = Promise.withResolvers<void>();
    const releaseResponse = Promise.withResolvers<Response>();
    const adapter = new GeminiEvaluatorAdapter(
      { apiKey: 'secret-gemini-key', model: 'gemini-2.5-flash' },
      {
        fetchImpl: (async () => {
          responseReady.resolve();
          return await releaseResponse.promise;
        }) as unknown as typeof fetch,
      },
    );
    const controller = new AbortController();
    const pending = adapter.evaluate(
      makeInput({ signal: controller.signal }),
      { signal: controller.signal },
    );
    await responseReady.promise;
    controller.abort();
    releaseResponse.resolve(new Response('{}', { status: 200 }));
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  });

  test('forwards caller signal to the provider fetch request', async () => {
    let capturedSignal: AbortSignal | undefined;
    const adapter = new GeminiEvaluatorAdapter(
      { apiKey: 'secret-gemini-key', model: 'gemini-2.5-flash' },
      {
        fetchImpl: (async (
          _url: string | URL | Request,
          init?: RequestInit,
        ) => {
          capturedSignal = init?.signal ?? undefined;
          await new Promise<void>((resolve) => {
            if (capturedSignal?.aborted) {
              resolve();
              return;
            }
            capturedSignal?.addEventListener('abort', () => resolve(), {
              once: true,
            });
          });
          return new Response('{}', { status: 200 });
        }) as unknown as typeof fetch,
      },
    );
    const controller = new AbortController();
    const pending = adapter.evaluate(makeInput({ signal: controller.signal }));
    await Promise.resolve();
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(capturedSignal?.aborted).toBe(true);
  });

  test('expired operation deadline fails without a provider request', async () => {
    let calls = 0;
    const adapter = new GeminiEvaluatorAdapter(
      { apiKey: 'secret-gemini-key', model: 'gemini-2.5-flash' },
      {
        now: () => 1_000,
        fetchImpl: (async () => {
          calls += 1;
          return new Response('{}', { status: 200 });
        }) as unknown as typeof fetch,
      },
    );
    await expect(
      adapter.evaluate(makeInput(), { deadlineAtMs: 1_000 }),
    ).rejects.toMatchObject({ code: 'EVALUATOR_TIMEOUT' });
    expect(calls).toBe(0);
  });

  test('operation deadline caps the attempt timeout', async () => {
    const adapter = new GeminiEvaluatorAdapter(
      {
        apiKey: 'secret-gemini-key',
        model: 'gemini-2.5-flash',
        timeoutMs: 30_000,
      },
      {
        now: () => 1_000,
        fetchImpl: (async (
          _url: string | URL | Request,
          init?: RequestInit,
        ) => {
          return await new Promise<Response>((_resolve, reject) => {
            const signal = init?.signal;
            if (!signal) {
              reject(new Error('missing signal'));
              return;
            }
            if (signal.aborted) {
              reject(new DOMException('Aborted', 'AbortError'));
              return;
            }
            signal.addEventListener(
              'abort',
              () => reject(new DOMException('Aborted', 'AbortError')),
              { once: true },
            );
          });
        }) as unknown as typeof fetch,
      },
    );
    let caught: unknown;
    try {
      await adapter.evaluate(makeInput(), { deadlineAtMs: 1_015 });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(GeminiEvaluatorError);
    expect((caught as GeminiEvaluatorError).code).toBe('EVALUATOR_TIMEOUT');
    expect(classifyEvaluatorFailure(caught).failureClass).toBe('transient');
  });
});
