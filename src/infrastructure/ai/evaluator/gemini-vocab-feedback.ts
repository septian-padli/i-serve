import type {
  AssessVocabDependencies,
  VocabFeedbackCallResult,
  VocabFeedbackItemSummary,
} from '../../../worker/handlers/assess-vocab';
import {
  buildGeminiEvaluatorEndpoint,
  GeminiEvaluatorError,
} from './gemini-evaluator-adapter';

const DEFAULT_VOCAB_FEEDBACK_TIMEOUT_MS = 20_000;
const MAX_VOCAB_FEEDBACK_RESPONSE_BYTES = 512 * 1024;

const VOCAB_FEEDBACK_SYSTEM_INSTRUCTION = [
  'You are an English-for-Hospitality pronunciation coach.',
  'Summarize the student vocabulary pronunciation practice session concisely (2-3 sentences) in constructive English.',
  'Reference only the provided item scores, passed/exhausted statuses, and target words/phrases.',
  'Never invent phoneme errors, never alter numeric scores, and never mention CEFR levels.',
].join(' ');

const VOCAB_FEEDBACK_SCHEMA = {
  type: 'OBJECT',
  required: ['feedback'],
  properties: {
    feedback: { type: 'STRING' },
  },
} as const;

export interface GeminiVocabFeedbackConfig {
  apiKey: string;
  model: string;
  timeoutMs?: number;
  baseUrl?: string;
}

export interface GeminiVocabFeedbackDependencies {
  fetchImpl?: typeof fetch;
  now?: () => number;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, unknown>;
}

function mapHttpErrorCode(status: number) {
  if (status === 401 || status === 403) return 'EVALUATOR_AUTH_FAILED' as const;
  if (status === 429) return 'EVALUATOR_RATE_LIMITED' as const;
  if (status === 400) return 'EVALUATOR_BAD_REQUEST' as const;
  return 'EVALUATOR_UNAVAILABLE' as const;
}

function isTimeoutError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return error.name === 'AbortError' || error.name === 'TimeoutError';
}

export function createGeminiVocabFeedbackGenerator(
  config: GeminiVocabFeedbackConfig,
  deps: GeminiVocabFeedbackDependencies = {},
): NonNullable<AssessVocabDependencies['feedbackGenerator']> {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const now = deps.now ?? (() => Date.now());

  return async (input: {
    sessionId: string;
    finalScore: string | null;
    items: VocabFeedbackItemSummary[];
    signal?: AbortSignal;
  }): Promise<VocabFeedbackCallResult> => {
    if (input.signal?.aborted) {
      throw input.signal.reason ?? new DOMException('Aborted', 'AbortError');
    }
    const endpoint = buildGeminiEvaluatorEndpoint(config.model, config.baseUrl);
    const timeoutMs = config.timeoutMs ?? DEFAULT_VOCAB_FEEDBACK_TIMEOUT_MS;
    const startedAt = now();

    const body = {
      systemInstruction: {
        parts: [{ text: VOCAB_FEEDBACK_SYSTEM_INSTRUCTION }],
      },
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: JSON.stringify({
                sessionId: input.sessionId,
                finalScore: input.finalScore,
                items: input.items,
              }),
            },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.2,
        responseMimeType: 'application/json',
        responseSchema: VOCAB_FEEDBACK_SCHEMA,
      },
    };

    const timeoutSignal = AbortSignal.timeout(timeoutMs);
    const signal = input.signal
      ? AbortSignal.any([input.signal, timeoutSignal])
      : timeoutSignal;
    let response: Response;
    try {
      response = await fetchImpl(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': config.apiKey,
        },
        body: JSON.stringify(body),
        signal,
      });
    } catch (error) {
      if (input.signal?.aborted) {
        throw input.signal.reason ?? new DOMException('Aborted', 'AbortError');
      }
      if (isTimeoutError(error)) {
        throw new GeminiEvaluatorError(
          'EVALUATOR_TIMEOUT',
          'Gemini vocab feedback request timed out',
        );
      }
      throw new GeminiEvaluatorError(
        'EVALUATOR_NETWORK_ERROR',
        'Gemini vocab feedback network request failed',
      );
    }

    const latencyMs = Math.max(0, now() - startedAt);
    if (!response.ok) {
      throw new GeminiEvaluatorError(
        mapHttpErrorCode(response.status),
        `Gemini vocab feedback request failed with status ${response.status}`,
        response.status,
      );
    }

    if (input.signal?.aborted) {
      throw input.signal.reason ?? new DOMException('Aborted', 'AbortError');
    }
    const rawText = await response.text();
    if (input.signal?.aborted) {
      throw input.signal.reason ?? new DOMException('Aborted', 'AbortError');
    }
    if (
      Buffer.byteLength(rawText, 'utf8') > MAX_VOCAB_FEEDBACK_RESPONSE_BYTES
    ) {
      throw new GeminiEvaluatorError(
        'EVALUATOR_MALFORMED_RESPONSE',
        'Gemini vocab feedback response exceeded size limit',
        response.status,
      );
    }

    let root: Record<string, unknown> | null = null;
    try {
      root = asRecord(JSON.parse(rawText));
    } catch {
      throw new GeminiEvaluatorError(
        'EVALUATOR_MALFORMED_RESPONSE',
        'Gemini vocab feedback returned invalid JSON',
        response.status,
      );
    }
    if (!root) {
      throw new GeminiEvaluatorError(
        'EVALUATOR_MALFORMED_RESPONSE',
        'Gemini vocab feedback returned non-object JSON',
        response.status,
      );
    }

    const candidates = Array.isArray(root.candidates) ? root.candidates : [];
    const first = candidates.length > 0 ? asRecord(candidates[0]) : null;
    const content = first ? asRecord(first.content) : null;
    const parts = content && Array.isArray(content.parts) ? content.parts : [];
    const text = parts
      .map((p) => asRecord(p)?.text)
      .filter((t): t is string => typeof t === 'string')
      .join('');

    let parsedFeedback: Record<string, unknown> | null = null;
    try {
      parsedFeedback = asRecord(JSON.parse(text));
    } catch {
      parsedFeedback = null;
    }

    const feedback =
      parsedFeedback && typeof parsedFeedback.feedback === 'string'
        ? parsedFeedback.feedback.trim()
        : '';

    if (feedback.length === 0) {
      throw new GeminiEvaluatorError(
        'EVALUATOR_MALFORMED_RESPONSE',
        'Gemini vocab feedback returned empty feedback',
        response.status,
      );
    }

    const usageMeta = asRecord(root.usageMetadata);
    const readCount = (field: string) =>
      usageMeta && typeof usageMeta[field] === 'number'
        ? (usageMeta[field] as number)
        : 0;

    return {
      feedback,
      actualModel:
        typeof root.modelVersion === 'string' && root.modelVersion.length > 0
          ? root.modelVersion
          : config.model,
      providerKind: 'live',
      providerRequestId:
        typeof root.responseId === 'string' && root.responseId.length > 0
          ? root.responseId
          : (response.headers.get('x-goog-request-id') ?? null),
      usageMetrics: {
        inputTokens: readCount('promptTokenCount'),
        outputTokens: readCount('candidatesTokenCount'),
        totalTokens: readCount('totalTokenCount'),
        latencyMs,
        httpStatus: response.status,
      },
    };
  };
}
