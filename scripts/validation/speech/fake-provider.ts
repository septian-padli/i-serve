import { AzureSpeechAdapter } from '../../../src/infrastructure/ai/speech/azure-speech-adapter';
import type {
  SpeechAssessmentCallResult,
  SpeechSegmentInput,
} from '../../../src/infrastructure/ai/speech/types';
import { makeSegmentInput, RESPONSE_FIXTURES } from './fixtures-cases';
export { makeSegmentInput } from './fixtures-cases';

export const SYNTHETIC_KEY = 'synthetic-key-not-a-real-secret';

export type FetchOutcome =
  | {
      kind: 'response';
      status: number;
      body: string;
      headers?: Record<string, string>;
    }
  | {
      kind: 'throw';
      name: 'AbortError' | 'TimeoutError' | 'Error';
      message: string;
    };

export interface FakeFetchRecord {
  url: string;
  headers: Record<string, string>;
  bodyBytes: number;
  assessmentHeader: Record<string, unknown> | null;
  signalAborted: boolean;
}

export interface FakeFetch {
  (url: string | URL | Request, init?: RequestInit): Promise<Response>;
  preconnect: typeof fetch.preconnect;
  calls: FakeFetchRecord[];
}

export function createFakeFetch(
  outcome:
    | FetchOutcome
    | ((
        call: number,
        init?: RequestInit,
      ) => FetchOutcome | Promise<FetchOutcome>),
): FakeFetch {
  const calls: FakeFetchRecord[] = [];
  const fake = (async (
    url: string | URL | Request,
    init?: RequestInit,
  ): Promise<Response> => {
    const headerEntries =
      init?.headers instanceof Headers
        ? Array.from(init.headers.entries())
        : Object.entries(init?.headers ?? {});
    const headers = Object.fromEntries(
      headerEntries.map(([key, value]) => [key, String(value)]),
    );
    const headerKey = Object.keys(headers).find(
      (key) => key.toLowerCase() === 'pronunciation-assessment',
    );
    let assessmentHeader: Record<string, unknown> | null = null;
    if (headerKey) {
      assessmentHeader = JSON.parse(
        Buffer.from(headers[headerKey], 'base64').toString('utf8'),
      ) as Record<string, unknown>;
    }
    calls.push({
      url: String(url),
      headers,
      bodyBytes: init?.body instanceof ArrayBuffer ? init.body.byteLength : 0,
      assessmentHeader,
      signalAborted: Boolean(init?.signal?.aborted),
    });
    const resolved =
      typeof outcome === 'function'
        ? await outcome(calls.length - 1, init)
        : outcome;
    if (resolved.kind === 'throw') {
      const error = new Error(resolved.message);
      error.name = resolved.name;
      throw error;
    }
    return new Response(resolved.body, {
      status: resolved.status,
      headers: resolved.headers,
    });
  }) as FakeFetch;
  fake.preconnect = (() => undefined) as typeof fetch.preconnect;
  fake.calls = calls;
  return fake;
}

export function createAdapter(
  fetchImpl: typeof fetch,
  clock: () => number = () => 1_000,
  timeoutMs?: number,
): AzureSpeechAdapter {
  return new AzureSpeechAdapter(
    {
      key: SYNTHETIC_KEY,
      region: 'southeastasia',
      endpoint: null,
      locale: 'en-US',
      timeoutMs,
    },
    { fetchImpl, now: clock },
  );
}

export function responseOutcome(id: string): FetchOutcome {
  const fixture = RESPONSE_FIXTURES.find((item) => item.id === id);
  if (!fixture) throw new Error(`Unknown response fixture: ${id}`);
  return {
    kind: 'response',
    status: fixture.status,
    body: fixture.body(),
    headers: fixture.headers,
  };
}

export async function assessWithFixture(
  responseId: string,
  input: Partial<SpeechSegmentInput> = {},
  clock: () => number = () => 1_000,
): Promise<{
  result: SpeechAssessmentCallResult;
  fetch: FakeFetch;
}> {
  const fetchImpl = createFakeFetch(responseOutcome(responseId));
  const adapter = createAdapter(fetchImpl, clock);
  const result = await adapter.assessSegment(makeSegmentInput(input));
  return { result, fetch: fetchImpl };
}
