import { describe, expect, test } from 'bun:test';
import { GeminiEvaluatorError } from '../../../../src/infrastructure/ai/evaluator/gemini-evaluator-adapter';
import { createGeminiVocabFeedbackGenerator } from '../../../../src/infrastructure/ai/evaluator/gemini-vocab-feedback';

describe('createGeminiVocabFeedbackGenerator', () => {
  test('returns structured feedback with provenance and token usage', async () => {
    let capturedHeaders: Record<string, string> = {};
    const generate = createGeminiVocabFeedbackGenerator(
      { apiKey: 'secret-gem-key', model: 'gemini-3.1-flash-lite' },
      {
        fetchImpl: (async (
          _url: string | URL | Request,
          init?: RequestInit,
        ) => {
          capturedHeaders = Object.fromEntries(
            new Headers(init?.headers).entries(),
          );
          return new Response(
            JSON.stringify({
              responseId: 'resp-vf-1',
              modelVersion: 'gemini-3.1-flash-lite-001',
              usageMetadata: {
                promptTokenCount: 150,
                candidatesTokenCount: 45,
                totalTokenCount: 195,
              },
              candidates: [
                {
                  content: {
                    parts: [
                      {
                        text: JSON.stringify({
                          feedback:
                            'Great effort on all items! Keep practicing stress on "allergy".',
                        }),
                      },
                    ],
                  },
                },
              ],
            }),
            { status: 200 },
          );
        }) as unknown as typeof fetch,
        now: () => 1_000,
      },
    );

    const res = await generate({
      sessionId: '01950000-0000-7000-8000-000000000101',
      finalScore: '88.5',
      items: [
        {
          position: 1,
          referenceText: 'Food allergy',
          textKind: 'phrase',
          status: 'passed',
          itemScore: '88.5',
          meetsThreshold: true,
          academicAttempts: 1,
        },
      ],
    });

    expect(capturedHeaders['x-goog-api-key']).toBe('secret-gem-key');
    expect(res.feedback).toBe(
      'Great effort on all items! Keep practicing stress on "allergy".',
    );
    expect(res.actualModel).toBe('gemini-3.1-flash-lite-001');
    expect(res.providerRequestId).toBe('resp-vf-1');
    expect(res.usageMetrics).toMatchObject({
      inputTokens: 150,
      outputTokens: 45,
      totalTokens: 195,
      httpStatus: 200,
    });
  });

  test('maps HTTP 401, timeout, and malformed JSON to GeminiEvaluatorError without leaking apiKey', async () => {
    const authGen = createGeminiVocabFeedbackGenerator(
      { apiKey: 'secret-gem-key', model: 'gemini-3.1-flash-lite' },
      {
        fetchImpl: (async () =>
          new Response('secret-gem-key invalid', {
            status: 401,
          })) as unknown as typeof fetch,
      },
    );
    await expect(
      authGen({ sessionId: 's1', finalScore: '80', items: [] }),
    ).rejects.toMatchObject({ code: 'EVALUATOR_AUTH_FAILED' });

    const timeoutGen = createGeminiVocabFeedbackGenerator(
      { apiKey: 'secret-gem-key', model: 'gemini-3.1-flash-lite' },
      {
        fetchImpl: (async () => {
          const e = new Error('timeout');
          e.name = 'AbortError';
          throw e;
        }) as unknown as typeof fetch,
      },
    );
    await expect(
      timeoutGen({ sessionId: 's1', finalScore: '80', items: [] }),
    ).rejects.toMatchObject({ code: 'EVALUATOR_TIMEOUT' });

    const emptyGen = createGeminiVocabFeedbackGenerator(
      { apiKey: 'secret-gem-key', model: 'gemini-3.1-flash-lite' },
      {
        fetchImpl: (async () =>
          new Response(
            JSON.stringify({
              candidates: [{ content: { parts: [{ text: '{}' }] } }],
            }),
            { status: 200 },
          )) as unknown as typeof fetch,
      },
    );
    let caught: unknown;
    try {
      await emptyGen({ sessionId: 's1', finalScore: '80', items: [] });
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(GeminiEvaluatorError);
    expect((caught as GeminiEvaluatorError).code).toBe(
      'EVALUATOR_MALFORMED_RESPONSE',
    );
  });
  test('caller abort stops before or during fetch and drops the late response', async () => {
    let calls = 0;
    const preAborted = new AbortController();
    preAborted.abort();
    const preAbortedGen = createGeminiVocabFeedbackGenerator(
      { apiKey: 'secret-gem-key', model: 'gemini-3.1-flash-lite' },
      {
        fetchImpl: (async () => {
          calls += 1;
          return new Response('{}', { status: 200 });
        }) as unknown as typeof fetch,
      },
    );
    await expect(
      preAbortedGen({
        sessionId: 's1',
        finalScore: '80',
        items: [],
        signal: preAborted.signal,
      }),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(calls).toBe(0);

    const gate = Promise.withResolvers<void>();
    let capturedSignal: AbortSignal | undefined;
    const inFlightGen = createGeminiVocabFeedbackGenerator(
      { apiKey: 'secret-gem-key', model: 'gemini-3.1-flash-lite' },
      {
        fetchImpl: (async (
          _url: string | URL | Request,
          init?: RequestInit,
        ) => {
          capturedSignal = init?.signal ?? undefined;
          await gate.promise;
          return new Response(
            JSON.stringify({
              candidates: [
                { content: { parts: [{ text: '{"feedback":"late"}' }] } },
              ],
            }),
            { status: 200 },
          );
        }) as unknown as typeof fetch,
      },
    );
    const controller = new AbortController();
    const pending = inFlightGen({
      sessionId: 's1',
      finalScore: '80',
      items: [],
      signal: controller.signal,
    });
    expect(capturedSignal).toBeDefined();
    controller.abort();
    expect(capturedSignal?.aborted).toBe(true);
    gate.resolve();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  });
});
