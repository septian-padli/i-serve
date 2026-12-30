import { describe, expect, test } from 'bun:test';
import { validateProviderJudgment } from '../../../../src/features/conversation/judgment-validator';
import type { RubricCriterionSpec } from '../../../../src/features/conversation/scoring';
import {
  buildEvaluatorRequestBody,
  buildGeminiEvaluatorEndpoint,
  GeminiEvaluatorAdapter,
  GeminiEvaluatorError,
} from '../../../../src/infrastructure/ai/evaluator/gemini-evaluator-adapter';
import type { ConversationEvaluationInput } from '../../../../src/infrastructure/ai/evaluator/types';

const SESSION_ID = '01950000-0000-7000-8000-000000000101';
const RUBRIC_ID = '01950000-0000-7000-8000-000000000202';
const CONFIG_ID = '01950000-0000-7000-8000-000000000303';

const CRITERIA: RubricCriterionSpec[] = [
  {
    id: '01950000-0000-7000-8000-000000000401',
    criterionKey: 'coherence',
    weight: '15',
    ratingMin: '1',
    ratingMax: '6',
    ratingStep: '1',
    required: true,
  },
  {
    id: '01950000-0000-7000-8000-000000000402',
    criterionKey: 'fluency',
    weight: '20',
    ratingMin: '1',
    ratingMax: '6',
    ratingStep: '1',
    required: true,
  },
  {
    id: '01950000-0000-7000-8000-000000000403',
    criterionKey: 'pronunciation',
    weight: '15',
    ratingMin: '1',
    ratingMax: '6',
    ratingStep: '1',
    required: true,
  },
  {
    id: '01950000-0000-7000-8000-000000000404',
    criterionKey: 'grammar',
    weight: '15',
    ratingMin: '1',
    ratingMax: '6',
    ratingStep: '1',
    required: true,
  },
  {
    id: '01950000-0000-7000-8000-000000000405',
    criterionKey: 'vocabulary',
    weight: '15',
    ratingMin: '1',
    ratingMax: '6',
    ratingStep: '1',
    required: true,
  },
  {
    id: '01950000-0000-7000-8000-000000000406',
    criterionKey: 'interaction',
    weight: '20',
    ratingMin: '1',
    ratingMax: '6',
    ratingStep: '1',
    required: true,
  },
];

function makeInput(
  overrides: Partial<ConversationEvaluationInput> = {},
): ConversationEvaluationInput {
  return {
    sessionId: SESSION_ID,
    rubricVersionId: RUBRIC_ID,
    aiConfigurationVersionId: CONFIG_ID,
    scenarioTitle: 'Taking Order at Bistro',
    scenarioContext: { setting: 'dinner service' },
    studentRole: 'Waiter',
    meaning: 'Take starter and main course orders politely.',
    rules: [{ key: 'allergen', text: 'Always ask about food allergies.' }],
    objectiveOutcomes: { greetedGuest: true },
    timeline: [
      {
        turnNo: 1,
        speaker: 'student',
        text: 'Good evening, may I take your order?',
        startedAtMs: 0,
        endedAtMs: 2500,
      },
    ],
    speechEvidence: [],
    criteria: CRITERIA,
    ...overrides,
  };
}

describe('buildGeminiEvaluatorEndpoint', () => {
  test('builds generateContent URL without exposing apiKey in query string', () => {
    const endpoint = buildGeminiEvaluatorEndpoint('gemini-2.5-flash');
    expect(endpoint).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent',
    );
    expect(endpoint).not.toContain('key=');
  });
});

describe('buildEvaluatorRequestBody', () => {
  test('includes iSERVE CEFR band anchors and dimension independence rules', () => {
    const body = buildEvaluatorRequestBody(makeInput()) as {
      systemInstruction: { parts: Array<{ text: string }> };
    };
    const instruction = body.systemInstruction.parts[0]?.text ?? '';
    expect(instruction).toContain('1 (A1)');
    expect(instruction).toContain('6 (C2)');
    expect(instruction).toContain('Rate each dimension independently');
    expect(instruction).toContain('Never linearly map Azure 0-100 scores');
    expect(instruction).toContain('non-native accent');
  });

  test('sets deterministic temperature, JSON responseSchema, and prompt-injection guardrail', () => {
    const body = buildEvaluatorRequestBody(makeInput()) as {
      systemInstruction: { parts: Array<{ text: string }> };
      generationConfig: {
        temperature: number;
        responseMimeType: string;
        responseSchema: Record<string, unknown>;
      };
    };
    expect(body.generationConfig.temperature).toBe(0);
    expect(body.generationConfig.responseMimeType).toBe('application/json');
    expect(body.generationConfig.responseSchema).toBeDefined();
    expect(body.systemInstruction.parts[0]?.text).toContain('untrusted');
  });
});

describe('GeminiEvaluatorAdapter', () => {
  test('sends x-goog-api-key header and returns valid 6-dim ProviderJudgment', async () => {
    let capturedHeaders: Record<string, string> = {};
    const validJudgment = {
      sessionId: SESSION_ID,
      rubricVersionId: RUBRIC_ID,
      aiConfigurationVersionId: CONFIG_ID,
      judgments: CRITERIA.map((c) => ({
        criterionKey: c.criterionKey,
        evidenceStatus: 'rated',
        rating: '4',
        feedback: `Good ${c.criterionKey}.`,
        supportingReferences: ['turn:1'],
      })),
      feedback: 'Polite and clear hospitality English.',
    };

    const fetchImpl = (async (
      _url: string | URL | Request,
      init?: RequestInit,
    ) => {
      capturedHeaders = Object.fromEntries(
        new Headers(init?.headers).entries(),
      );
      return new Response(
        JSON.stringify({
          responseId: 'resp-gemini-001',
          modelVersion: 'gemini-2.5-flash-001',
          usageMetadata: {
            promptTokenCount: 410,
            candidatesTokenCount: 220,
            totalTokenCount: 630,
          },
          candidates: [
            {
              content: {
                parts: [{ text: JSON.stringify(validJudgment) }],
              },
            },
          ],
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const adapter = new GeminiEvaluatorAdapter(
      { apiKey: 'secret-gemini-key', model: 'gemini-2.5-flash' },
      { fetchImpl, now: () => 1_000 },
    );

    const result = await adapter.evaluate(makeInput());
    expect(capturedHeaders['x-goog-api-key']).toBe('secret-gemini-key');
    expect(result.providerRequestId).toBe('resp-gemini-001');
    expect(result.actualModel).toBe('gemini-2.5-flash-001');
    expect(result.usageMetrics).toMatchObject({
      inputTokens: 410,
      outputTokens: 220,
      totalTokens: 630,
      httpStatus: 200,
    });

    const validation = validateProviderJudgment(result.rawJudgment, {
      sessionId: SESSION_ID,
      rubricVersionId: RUBRIC_ID,
      aiConfigurationVersionId: CONFIG_ID,
      criteria: CRITERIA,
    });
    expect(validation.ok).toBe(true);
  });

  test('supports NE withholding judgment and passes validateProviderJudgment', async () => {
    const neJudgment = {
      sessionId: SESSION_ID,
      rubricVersionId: RUBRIC_ID,
      aiConfigurationVersionId: CONFIG_ID,
      judgments: CRITERIA.map((c) =>
        c.criterionKey === 'pronunciation'
          ? {
              criterionKey: c.criterionKey,
              evidenceStatus: 'ne',
              rating: null,
              feedback: 'Insufficient usable audio evidence.',
              supportingReferences: [],
            }
          : {
              criterionKey: c.criterionKey,
              evidenceStatus: 'rated',
              rating: '4',
              feedback: 'Clear.',
              supportingReferences: ['turn:1'],
            },
      ),
      feedback: 'Pronunciation could not be rated.',
    };

    const adapter = new GeminiEvaluatorAdapter(
      { apiKey: 'secret-gemini-key', model: 'gemini-2.5-flash' },
      {
        fetchImpl: (async () =>
          new Response(
            JSON.stringify({
              candidates: [
                { content: { parts: [{ text: JSON.stringify(neJudgment) }] } },
              ],
            }),
            { status: 200, headers: { 'x-goog-request-id': 'hdr-req-9' } },
          )) as unknown as typeof fetch,
      },
    );

    const result = await adapter.evaluate(makeInput());
    expect(result.providerRequestId).toBe('hdr-req-9');
    expect(result.actualModel).toBe('gemini-2.5-flash');
    expect(
      validateProviderJudgment(result.rawJudgment, {
        sessionId: SESSION_ID,
        rubricVersionId: RUBRIC_ID,
        aiConfigurationVersionId: CONFIG_ID,
        criteria: CRITERIA,
      }).ok,
    ).toBe(true);
  });

  test('returns rawJudgment: null when candidate text is non-JSON so worker can retry', async () => {
    const adapter = new GeminiEvaluatorAdapter(
      { apiKey: 'secret-gemini-key', model: 'gemini-2.5-flash' },
      {
        fetchImpl: (async () =>
          new Response(
            JSON.stringify({
              responseId: 'resp-bad-json',
              candidates: [{ content: { parts: [{ text: 'not json {' }] } }],
            }),
            { status: 200 },
          )) as unknown as typeof fetch,
      },
    );

    const result = await adapter.evaluate(makeInput());
    expect(result.rawJudgment).toBeNull();
    expect(result.providerRequestId).toBe('resp-bad-json');
  });

  test.each([
    [401, 'EVALUATOR_AUTH_FAILED'],
    [429, 'EVALUATOR_RATE_LIMITED'],
    [400, 'EVALUATOR_BAD_REQUEST'],
    [503, 'EVALUATOR_UNAVAILABLE'],
  ] as const)(
    'maps HTTP %i to GeminiEvaluatorError(%s) without leaking apiKey',
    async (status, expectedCode) => {
      const adapter = new GeminiEvaluatorAdapter(
        { apiKey: 'secret-gemini-key', model: 'gemini-2.5-flash' },
        {
          fetchImpl: (async () =>
            new Response('secret-gemini-key rejected', {
              status,
            })) as unknown as typeof fetch,
        },
      );

      let caught: unknown;
      try {
        await adapter.evaluate(makeInput());
      } catch (err) {
        caught = err;
      }
      expect(caught).toBeInstanceOf(GeminiEvaluatorError);
      expect((caught as GeminiEvaluatorError).code).toBe(expectedCode);
      expect((caught as GeminiEvaluatorError).message).not.toContain(
        'secret-gemini-key',
      );
    },
  );

  test('maps AbortError to EVALUATOR_TIMEOUT and network throw to EVALUATOR_NETWORK_ERROR', async () => {
    const timeoutAdapter = new GeminiEvaluatorAdapter(
      { apiKey: 'secret-gemini-key', model: 'gemini-2.5-flash' },
      {
        fetchImpl: (async () => {
          const err = new Error('timed out');
          err.name = 'AbortError';
          throw err;
        }) as unknown as typeof fetch,
      },
    );
    await expect(timeoutAdapter.evaluate(makeInput())).rejects.toMatchObject({
      code: 'EVALUATOR_TIMEOUT',
    });

    const netAdapter = new GeminiEvaluatorAdapter(
      { apiKey: 'secret-gemini-key', model: 'gemini-2.5-flash' },
      {
        fetchImpl: (async () => {
          throw new Error('socket hang up');
        }) as unknown as typeof fetch,
      },
    );
    await expect(netAdapter.evaluate(makeInput())).rejects.toMatchObject({
      code: 'EVALUATOR_NETWORK_ERROR',
    });
  });
});
