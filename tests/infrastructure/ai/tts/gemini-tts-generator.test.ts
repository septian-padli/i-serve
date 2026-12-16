import { createHash } from 'node:crypto';
import { describe, expect, test } from 'bun:test';
import {
  GEMINI_TTS_ENDPOINT,
  GEMINI_TTS_MAX_TEXT_CHARS,
  GeminiTtsGenerator,
  type GeminiTtsDependencies,
} from '../../../../src/infrastructure/ai/tts/gemini-tts-generator';
import {
  computeTtsSourceDigest,
  DEFAULT_TTS_VOICE_KEY,
} from '../../../../src/infrastructure/ai/tts/mock-tts-generator';
import {
  TtsProviderError,
  type TtsProviderFailureKind,
  type TtsSynthesisInput,
} from '../../../../src/infrastructure/ai/tts/types';
import { parsePcmWavBytes } from '../../../../src/features/activity/audio-validation';

const API_KEY = 'unit-test-api-key-not-a-real-credential';
const MODEL = 'gemini-3.8-flash-lite-tts';
const VOICE = 'Kore';
const SOURCE_TEXT = 'Could you confirm the reservation?';

const INPUT: TtsSynthesisInput = {
  text: SOURCE_TEXT,
  kind: 'activity_question_audio',
};

interface RecordedCall {
  url: string;
  init: RequestInit;
}

interface Harness {
  generator: GeminiTtsGenerator;
  calls: RecordedCall[];
}

function sha256Hex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function wav(data: Uint8Array, sampleRateHz = 24_000): Uint8Array {
  const out = new Uint8Array(44 + data.byteLength);
  const view = new DataView(out.buffer);
  const writeAscii = (offset: number, value: string) => {
    for (let index = 0; index < value.length; index += 1) {
      view.setUint8(offset + index, value.charCodeAt(index));
    }
  };
  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + data.byteLength, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRateHz, true);
  view.setUint32(28, sampleRateHz * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(36, 'data');
  view.setUint32(40, data.byteLength, true);
  out.set(data, 44);
  return out;
}

const PCM = new Uint8Array(480).fill(9);
const VALID_WAV = wav(PCM);

function base64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64');
}

function successPayload(data: string, mimeType?: string): string {
  return JSON.stringify({
    steps: [
      { type: 'user_input' },
      {
        type: 'model_output',
        content: [
          { type: 'text', data: 'ignored' },
          { type: 'audio', data, ...(mimeType ? { mime_type: mimeType } : {}) },
        ],
      },
    ],
  });
}

function jsonResponse(body: string, status = 200): Response {
  return new Response(body, {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function fakeFetch(response: () => Response | Promise<Response>): {
  calls: RecordedCall[];
  fetchImpl: typeof fetch;
} {
  const calls: RecordedCall[] = [];
  const fetchImpl = (async (
    url: string | URL | Request,
    init?: RequestInit,
  ) => {
    calls.push({ url: String(url), init: init ?? {} });
    return response();
  }) as typeof fetch;
  return { calls, fetchImpl };
}

/** Generator plus the exact list of fetch calls for assertion. */
function harness(
  fetchImpl: typeof fetch,
  overrides: Partial<{
    requestsPerMinute: number;
    maxQueueWaitMs: number;
    deps: Omit<GeminiTtsDependencies, 'fetchImpl'>;
  }> = {},
): Harness {
  const calls: RecordedCall[] = [];
  const recorded = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    return fetchImpl(String(url), init);
  }) as typeof fetch;
  return {
    calls,
    generator: new GeminiTtsGenerator(
      {
        apiKey: API_KEY,
        model: MODEL,
        voice: VOICE,
        timeoutMs: 15_000,
        requestsPerMinute: overrides.requestsPerMinute ?? 60,
        maxQueueWaitMs: overrides.maxQueueWaitMs ?? 1_500,
      },
      { fetchImpl: recorded, ...overrides.deps },
    ),
  };
}

async function expectProviderKind(
  promise: Promise<unknown>,
  kind: TtsProviderFailureKind,
): Promise<TtsProviderError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(TtsProviderError);
    const providerError = error as TtsProviderError;
    expect(providerError.kind).toBe(kind);
    return providerError;
  }
  throw new Error(`Expected TtsProviderError kind ${kind}`);
}

describe('GeminiTtsGenerator request contract', () => {
  test('sends the exact unary request and returns verified provenance', async () => {
    const body = successPayload(base64(VALID_WAV), 'audio/wav');
    const { fetchImpl } = fakeFetch(() => jsonResponse(body));
    const { generator, calls: recorded } = harness(fetchImpl);
    const result = await generator.synthesize(INPUT);

    expect(recorded).toHaveLength(1);
    const call = recorded[0];
    expect(call.url).toBe(GEMINI_TTS_ENDPOINT);
    expect(call.init.method).toBe('POST');
    expect(call.init.redirect).toBe('error');
    expect(call.init.headers).toEqual({
      'content-type': 'application/json',
      'x-goog-api-key': API_KEY,
    });
    expect(call.init.signal).toBeInstanceOf(AbortSignal);
    expect(call.init.signal?.aborted).toBe(false);
    expect(JSON.parse(String(call.init.body))).toEqual({
      model: MODEL,
      input: [
        {
          type: 'user_input',
          content: [{ type: 'text', text: SOURCE_TEXT }],
        },
      ],
      response_format: { type: 'audio', mime_type: 'audio/wav' },
      generation_config: { speech_config: [{ voice: VOICE }] },
    });

    expect(result.contentType).toBe('audio/wav');
    expect(result.audioBytes).toEqual(VALID_WAV);
    expect(result.sha256).toBe(sha256Hex(VALID_WAV));
    expect(result.sourceDigest).toBe(computeTtsSourceDigest(INPUT));
    const metadata = result.generationMetadata as Record<string, unknown>;
    const audio = metadata.audio as Record<string, unknown>;
    expect(metadata.synthetic).toBe(false);
    expect(metadata.provider).toBe('google');
    expect(metadata.model).toBe(MODEL);
    expect(metadata.voiceKey).toBe(DEFAULT_TTS_VOICE_KEY);
    expect(metadata.voiceName).toBe(VOICE);
    expect(metadata.locale).toBe('en-US');
    expect(metadata.kind).toBe(INPUT.kind);
    expect(metadata.textLength).toBe(SOURCE_TEXT.length);
    expect(audio).toEqual({
      container: 'wav',
      sampleRateHz: 24_000,
      channels: 1,
      bitsPerSample: 16,
      durationMs: 10,
    });
  });

  test('passes input.voiceKey through to provenance and binds the digest', async () => {
    const input: TtsSynthesisInput = {
      text: SOURCE_TEXT,
      kind: 'vocab_example_audio',
      voiceKey: 'gemini-en-us-warm',
    };
    const { fetchImpl } = fakeFetch(() =>
      jsonResponse(successPayload(base64(VALID_WAV))),
    );
    const { generator } = harness(fetchImpl);
    const result = await generator.synthesize(input);
    const metadata = result.generationMetadata as Record<string, unknown>;
    expect(metadata.voiceKey).toBe('gemini-en-us-warm');
    expect(metadata.kind).toBe('vocab_example_audio');
    expect(result.sourceDigest).toBe(computeTtsSourceDigest(input));
  });

  test('corrects an under-declared RIFF size into helper-compatible WAV', async () => {
    const underDeclared = VALID_WAV.slice();
    new DataView(underDeclared.buffer).setUint32(4, 36, true);
    const { fetchImpl } = fakeFetch(() =>
      jsonResponse(successPayload(base64(underDeclared))),
    );
    const { generator } = harness(fetchImpl);
    const result = await generator.synthesize(INPUT);

    const view = new DataView(
      result.audioBytes.buffer,
      result.audioBytes.byteOffset,
      result.audioBytes.byteLength,
    );
    expect(view.getUint32(4, true)).toBe(result.audioBytes.byteLength - 8);
    expect(result.audioBytes).not.toEqual(underDeclared);
    expect(parsePcmWavBytes(result.audioBytes).ok).toBe(true);
    expect(result.sha256).toBe(sha256Hex(result.audioBytes));
  });

  test('wraps audio/l16 PCM in a 24kHz mono 16-bit RIFF header', async () => {
    const { fetchImpl } = fakeFetch(() =>
      jsonResponse(successPayload(base64(PCM), 'audio/l16')),
    );
    const { generator } = harness(fetchImpl);
    const result = await generator.synthesize(INPUT);
    const bytes = result.audioBytes;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const ascii = (offset: number, length: number) =>
      String.fromCharCode(...bytes.subarray(offset, offset + length));

    expect(bytes.byteLength).toBe(44 + PCM.byteLength);
    expect(ascii(0, 4)).toBe('RIFF');
    expect(view.getUint32(4, true)).toBe(36 + PCM.byteLength);
    expect(ascii(8, 4)).toBe('WAVE');
    expect(ascii(12, 4)).toBe('fmt ');
    expect(view.getUint32(16, true)).toBe(16);
    expect(view.getUint16(20, true)).toBe(1);
    expect(view.getUint16(22, true)).toBe(1);
    expect(view.getUint32(24, true)).toBe(24_000);
    expect(view.getUint16(34, true)).toBe(16);
    expect(ascii(36, 4)).toBe('data');
    expect(view.getUint32(40, true)).toBe(PCM.byteLength);
    expect(bytes.subarray(44)).toEqual(PCM);
    expect(result.sha256).toBe(sha256Hex(bytes));
    expect(
      (
        (result.generationMetadata as Record<string, unknown>).audio as Record<
          string,
          unknown
        >
      ).sampleRateHz,
    ).toBe(24_000);
    expect(parsePcmWavBytes(bytes).ok).toBe(true);
  });
});

describe('GeminiTtsGenerator input and response rejections', () => {
  const cases: Array<{
    label: string;
    input?: TtsSynthesisInput;
    body: string;
    kind: TtsProviderFailureKind;
  }> = [
    {
      label: 'empty text',
      input: { text: '', kind: 'activity_question_audio' },
      body: successPayload(base64(VALID_WAV)),
      kind: 'invalid_request',
    },
    {
      label: 'whitespace-only text',
      input: { text: '   \n ', kind: 'activity_question_audio' },
      body: successPayload(base64(VALID_WAV)),
      kind: 'invalid_request',
    },
    {
      label: `${GEMINI_TTS_MAX_TEXT_CHARS + 1}-char text`,
      input: {
        text: 'x'.repeat(GEMINI_TTS_MAX_TEXT_CHARS + 1),
        kind: 'activity_question_audio',
      },
      body: successPayload(base64(VALID_WAV)),
      kind: 'input_too_large',
    },
    {
      label: 'empty audio data',
      body: JSON.stringify({
        steps: [
          { type: 'model_output', content: [{ type: 'audio', data: '' }] },
        ],
      }),
      kind: 'malformed_response',
    },
    {
      label: 'missing audio data field',
      body: JSON.stringify({
        steps: [{ type: 'model_output', content: [{ type: 'audio' }] }],
      }),
      kind: 'malformed_response',
    },
    {
      label: 'invalid base64',
      body: successPayload('not-base64!!'),
      kind: 'malformed_response',
    },
    { label: 'non-JSON body', body: 'not json', kind: 'malformed_response' },
    {
      label: 'wrong response shape',
      body: JSON.stringify({ output: 'unexpected' }),
      kind: 'malformed_response',
    },
    {
      label: 'missing audio step',
      body: JSON.stringify({
        steps: [
          { type: 'user_input' },
          { type: 'model_output', content: [{ type: 'text', data: 'abc' }] },
        ],
      }),
      kind: 'malformed_response',
    },
    {
      label: 'non-RIFF bytes with audio/mulaw',
      body: successPayload(base64(new Uint8Array(8).fill(3)), 'audio/mulaw'),
      kind: 'unsupported_audio',
    },
    {
      label: 'truncated RIFF WAV',
      body: successPayload(base64(VALID_WAV.subarray(0, 60))),
      kind: 'malformed_response',
    },
    {
      label: 'empty l16 payload',
      body: successPayload('', 'audio/l16'),
      kind: 'malformed_response',
    },
    {
      label: 'odd-length l16 payload',
      body: successPayload(base64(new Uint8Array([1, 2, 3])), 'audio/l16'),
      kind: 'malformed_response',
    },
    {
      label: 'unknown l16 parameter',
      body: successPayload(
        base64(new Uint8Array(480).fill(4)),
        'audio/l16; foo=1',
      ),
      kind: 'unsupported_audio',
    },
    {
      label: 'conflicting l16 rate parameters',
      body: successPayload(
        base64(new Uint8Array(480).fill(4)),
        'audio/l16; rate=24000; rate=48000',
      ),
      kind: 'unsupported_audio',
    },
  ];

  for (const entry of cases) {
    test(`rejects ${entry.label} as ${entry.kind}`, async () => {
      const { fetchImpl } = fakeFetch(() => jsonResponse(entry.body));
      const { generator, calls } = harness(fetchImpl);
      await expectProviderKind(
        generator.synthesize(entry.input ?? INPUT),
        entry.kind,
      );
      const textOnlyRejection =
        entry.label.includes('text') || entry.label.includes('char text');
      expect(calls).toHaveLength(textOnlyRejection ? 0 : 1);
    });
  }

  test('the last model_output audio item wins', async () => {
    const payload = JSON.stringify({
      steps: [
        {
          type: 'model_output',
          content: [{ type: 'audio', data: 'bad!' }],
        },
        { type: 'reasoning' },
        {
          type: 'model_output',
          content: [
            { type: 'audio', data: 'bad!' },
            { type: 'audio', data: base64(VALID_WAV), mimeType: 'audio/wav' },
          ],
        },
      ],
    });
    const { fetchImpl } = fakeFetch(() => jsonResponse(payload));
    const { generator } = harness(fetchImpl);
    const result = await generator.synthesize(INPUT);
    expect(result.audioBytes).toEqual(VALID_WAV);
  });
});

describe('GeminiTtsGenerator HTTP mapping', () => {
  const statuses: Array<{
    status: number;
    kind: TtsProviderFailureKind;
    retryAfter?: string;
    retryAfterSeconds?: number;
  }> = [
    { status: 400, kind: 'invalid_request' },
    { status: 401, kind: 'unauthorized' },
    { status: 403, kind: 'unauthorized' },
    {
      status: 429,
      kind: 'rate_limited',
      retryAfter: '7',
      retryAfterSeconds: 7,
    },
    { status: 500, kind: 'provider_unavailable' },
    { status: 503, kind: 'provider_unavailable' },
  ];

  for (const entry of statuses) {
    test(`${entry.status} maps to ${entry.kind} without leaking credentials or text`, async () => {
      const errorBody = JSON.stringify({
        error: { code: 'PROVIDER_CODE_X', status: 'RESOURCE_EXHAUSTED' },
      });
      const { fetchImpl } = fakeFetch(
        () =>
          new Response(errorBody, {
            status: entry.status,
            headers: {
              'content-type': 'application/json',
              ...(entry.retryAfter ? { 'retry-after': entry.retryAfter } : {}),
            },
          }),
      );
      const { generator, calls } = harness(fetchImpl);
      const error = await expectProviderKind(
        generator.synthesize(INPUT),
        entry.kind,
      );
      expect(error.providerStatus).toBe(entry.status);
      expect(error.retryAfterSeconds).toBe(entry.retryAfterSeconds);
      expect(error.message).toContain('RESOURCE_EXHAUSTED');
      expect(error.message).not.toContain(API_KEY);
      expect(error.message).not.toContain(SOURCE_TEXT);
      expect(calls).toHaveLength(1);
    });
  }

  test('numeric provider code appears as a short suffix', async () => {
    const { fetchImpl } = fakeFetch(
      () =>
        new Response(JSON.stringify({ error: { code: 429 } }), { status: 500 }),
    );
    const { generator } = harness(fetchImpl);
    const error = await expectProviderKind(
      generator.synthesize(INPUT),
      'provider_unavailable',
    );
    expect(error.message).toContain('(429)');
  });

  test('HTTP-date retry-after is parsed into seconds deterministically', async () => {
    const fixedNow = Date.UTC(2026, 11, 15, 0, 0, 0);
    const { fetchImpl } = fakeFetch(
      () =>
        new Response(
          JSON.stringify({ error: { status: 'RESOURCE_EXHAUSTED' } }),
          {
            status: 429,
            headers: {
              'retry-after': new Date(fixedNow + 9_000).toUTCString(),
            },
          },
        ),
    );
    const { generator } = harness(fetchImpl, {
      deps: { now: () => fixedNow },
    });
    const error = await expectProviderKind(
      generator.synthesize(INPUT),
      'rate_limited',
    );
    expect(error.retryAfterSeconds).toBe(9);
  });

  test('a body read timeout maps to timeout instead of leaking AbortError', async () => {
    const timeoutError = new Error('body timed out');
    timeoutError.name = 'TimeoutError';
    const response = {
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': 'application/json' }),
      arrayBuffer: async () => {
        throw timeoutError;
      },
    } as unknown as Response;
    const { fetchImpl } = fakeFetch(() => response);
    const { generator } = harness(fetchImpl);
    await expectProviderKind(generator.synthesize(INPUT), 'timeout');
  });

  test('streamed success bodies over the cap are rejected without Content-Length', async () => {
    const oversized = new Uint8Array(24 * 1024 * 1024 + 1);
    const { fetchImpl } = fakeFetch(
      () =>
        new Response(
          new ReadableStream({
            start(controller) {
              controller.enqueue(oversized);
              controller.close();
            },
          }),
          { status: 200 },
        ),
    );
    const { generator } = harness(fetchImpl);
    await expectProviderKind(generator.synthesize(INPUT), 'malformed_response');
  });

  test('streamed error bodies are truncated at the error cap', async () => {
    const errorBody = new Uint8Array(70_000).fill(120);
    const { fetchImpl } = fakeFetch(
      () =>
        new Response(
          new ReadableStream({
            start(controller) {
              controller.enqueue(errorBody);
              controller.close();
            },
          }),
          { status: 500 },
        ),
    );
    const { generator } = harness(fetchImpl);
    const error = await expectProviderKind(
      generator.synthesize(INPUT),
      'provider_unavailable',
    );
    expect(error.message).not.toContain('(');
  });

  test('success responses declared over the size bound are rejected before parse', async () => {
    const { fetchImpl } = fakeFetch(
      () =>
        new Response('{}', {
          status: 200,
          headers: {
            'content-type': 'application/json',
            'content-length': String(25 * 1024 * 1024),
          },
        }),
    );
    const { generator } = harness(fetchImpl);
    await expectProviderKind(generator.synthesize(INPUT), 'malformed_response');
  });

  test('oversized error bodies are ignored instead of read in full', async () => {
    const { fetchImpl } = fakeFetch(
      () =>
        new Response('x'.repeat(70_000), {
          status: 500,
          headers: {
            'content-type': 'application/json',
            'content-length': '70000',
          },
        }),
    );
    const { generator } = harness(fetchImpl);
    const error = await expectProviderKind(
      generator.synthesize(INPUT),
      'provider_unavailable',
    );
    expect(error.message).not.toContain('(');
  });

  test('non-PCM WAV containers are rejected as malformed', async () => {
    const nonPcm = VALID_WAV.slice();
    new DataView(nonPcm.buffer).setUint16(20, 3, true);
    const { fetchImpl } = fakeFetch(() =>
      jsonResponse(successPayload(base64(nonPcm), 'audio/wav')),
    );
    const { generator } = harness(fetchImpl);
    await expectProviderKind(generator.synthesize(INPUT), 'malformed_response');
  });

  test('audio/l16 parameters outside 24 kHz mono are unsupported', async () => {
    const { fetchImpl } = fakeFetch(() =>
      jsonResponse(
        successPayload(
          base64(new Uint8Array(480).fill(4)),
          'audio/l16; rate=16000; channels=1',
        ),
      ),
    );
    const { generator } = harness(fetchImpl);
    await expectProviderKind(generator.synthesize(INPUT), 'unsupported_audio');
  });

  test('TimeoutError rejection maps to timeout', async () => {
    const { fetchImpl } = fakeFetch(() => {
      const error = new Error('aborted by timeout');
      error.name = 'TimeoutError';
      throw error;
    });
    const { generator, calls } = harness(fetchImpl);
    await expectProviderKind(generator.synthesize(INPUT), 'timeout');
    expect(calls).toHaveLength(1);
  });

  test('other fetch rejection maps to provider_unavailable', async () => {
    const { fetchImpl } = fakeFetch(() => {
      throw new Error('socket closed');
    });
    const { generator } = harness(fetchImpl);
    await expectProviderKind(
      generator.synthesize(INPUT),
      'provider_unavailable',
    );
  });

  test('500 and 429 each attempt fetch exactly once (no retry)', async () => {
    for (const status of [500, 429]) {
      const { fetchImpl } = fakeFetch(() => new Response('{}', { status }));
      const { generator, calls } = harness(fetchImpl);
      await expectProviderKind(
        generator.synthesize(INPUT),
        status === 429 ? 'rate_limited' : 'provider_unavailable',
      );
      expect(calls).toHaveLength(1);
    }
  });
});

describe('GeminiTtsGenerator upstreamAttempted classification', () => {
  test('local input rejections do not claim an upstream call', async () => {
    for (const input of [
      { text: '', kind: 'activity_question_audio' } as TtsSynthesisInput,
      {
        text: 'x'.repeat(GEMINI_TTS_MAX_TEXT_CHARS + 1),
        kind: 'activity_question_audio',
      } as TtsSynthesisInput,
    ]) {
      const { fetchImpl } = fakeFetch(() =>
        jsonResponse(successPayload(base64(VALID_WAV))),
      );
      const { generator, calls } = harness(fetchImpl);
      const error = await expectProviderKind(
        generator.synthesize(input),
        input.text === '' ? 'invalid_request' : 'input_too_large',
      );
      expect(error.upstreamAttempted).toBe(false);
      expect(calls).toHaveLength(0);
    }
  });

  test('HTTP status mappings claim an upstream call with safe codes', async () => {
    const cases: Array<{
      status: number;
      kind: TtsProviderFailureKind;
      retryAfter?: string;
    }> = [
      { status: 429, kind: 'rate_limited', retryAfter: '7' },
      { status: 500, kind: 'provider_unavailable' },
      { status: 401, kind: 'unauthorized' },
      { status: 403, kind: 'unauthorized' },
      { status: 400, kind: 'invalid_request' },
    ];
    for (const entry of cases) {
      const { fetchImpl } = fakeFetch(
        () =>
          new Response(
            JSON.stringify({ error: { status: 'UPSTREAM_ERROR' } }),
            {
              status: entry.status,
              headers: {
                'content-type': 'application/json',
                ...(entry.retryAfter
                  ? { 'retry-after': entry.retryAfter }
                  : {}),
              },
            },
          ),
      );
      const { generator, calls } = harness(fetchImpl);
      const error = await expectProviderKind(
        generator.synthesize(INPUT),
        entry.kind,
      );
      expect(error.upstreamAttempted).toBe(true);
      expect(error.providerStatus).toBe(entry.status);
      expect(calls).toHaveLength(1);
      expect(error.message).not.toContain(API_KEY);
      expect(error.message).not.toContain(SOURCE_TEXT);
    }
  });

  test('transport timeout and read failure stay uncertain-classifiable', async () => {
    const timeoutError = new Error('aborted by timeout');
    timeoutError.name = 'TimeoutError';
    const { fetchImpl: timeoutFetch } = fakeFetch(() => {
      throw timeoutError;
    });
    const timeout = await expectProviderKind(
      harness(timeoutFetch).generator.synthesize(INPUT),
      'timeout',
    );
    expect(timeout.upstreamAttempted).toBe(true);

    const { fetchImpl: socketFetch } = fakeFetch(() => {
      throw new Error('socket closed');
    });
    const socketFailure = await expectProviderKind(
      harness(socketFetch).generator.synthesize(INPUT),
      'provider_unavailable',
    );
    expect(socketFailure.upstreamAttempted).toBe(true);
    expect(socketFailure.providerStatus).toBeUndefined();
  });

  test('malformed and unsupported provider responses claim an upstream call', async () => {
    for (const entry of [
      { body: 'not json', kind: 'malformed_response' as const },
      {
        body: successPayload(base64(new Uint8Array(8).fill(3)), 'audio/mulaw'),
        kind: 'unsupported_audio' as const,
      },
    ]) {
      const { fetchImpl } = fakeFetch(() => jsonResponse(entry.body));
      const { generator, calls } = harness(fetchImpl);
      const error = await expectProviderKind(
        generator.synthesize(INPUT),
        entry.kind,
      );
      expect(error.upstreamAttempted).toBe(true);
      expect(calls).toHaveLength(1);
    }
  });

  test('local quota rejection does not claim an upstream call', async () => {
    const entered = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    let calls = 0;
    const fetchImpl = (async () => {
      calls += 1;
      entered.resolve();
      await release.promise;
      return jsonResponse(successPayload(base64(VALID_WAV)));
    }) as unknown as typeof fetch;
    let clock = 0;
    const { generator } = harness(fetchImpl, {
      requestsPerMinute: 60,
      maxQueueWaitMs: 1_500,
      deps: {
        now: () => clock,
        sleep: async (milliseconds) => {
          clock += milliseconds;
        },
      },
    });
    const first = generator.synthesize(INPUT);
    await entered.promise;
    const error = await expectProviderKind(
      generator.synthesize({ text: 'Another question?', kind: INPUT.kind }),
      'quota_unavailable',
    );
    expect(error.upstreamAttempted).toBe(false);
    expect(error.retryAfterSeconds).toBe(1);
    expect(calls).toBe(1);
    release.resolve();
    await first;
  });
});

describe('GeminiTtsGenerator quota behavior', () => {
  test('rejects a concurrent synthesis instead of queueing behind the first', async () => {
    const entered = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    let inFlight = 0;
    let maxInFlight = 0;
    let calls = 0;
    const fetchImpl = (async () => {
      calls += 1;
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      if (calls === 1) entered.resolve();
      await release.promise;
      inFlight -= 1;
      return jsonResponse(successPayload(base64(VALID_WAV)));
    }) as unknown as typeof fetch;

    let clock = 0;
    const sleeps: number[] = [];
    const { generator } = harness(fetchImpl, {
      requestsPerMinute: 60,
      maxQueueWaitMs: 1_500,
      deps: {
        now: () => clock,
        sleep: async (milliseconds) => {
          sleeps.push(milliseconds);
          clock += milliseconds;
        },
      },
    });
    const first = generator.synthesize(INPUT);
    await entered.promise;
    const rejection = expectProviderKind(
      generator.synthesize({
        text: 'A second question?',
        kind: 'activity_question_audio',
      }),
      'quota_unavailable',
    );
    release.resolve();
    expect((await first).audioBytes).toEqual(VALID_WAV);
    const error = await rejection;
    expect(error.retryAfterSeconds).toBe(1);
    expect(calls).toBe(1);
    expect(maxInFlight).toBe(1);

    const third = await generator.synthesize({
      text: 'A third question?',
      kind: 'activity_question_audio',
    });
    expect(third.audioBytes).toEqual(VALID_WAV);
    expect(calls).toBe(2);
    expect(sleeps).toEqual([1_000]);
  });

  test('fails fast on quota_unavailable while one request is in flight', async () => {
    const entered = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    let clock = 0;
    const sleeps: number[] = [];
    let calls = 0;
    const fetchImpl = (async () => {
      calls += 1;
      entered.resolve();
      await release.promise;
      return jsonResponse(successPayload(base64(VALID_WAV)));
    }) as unknown as typeof fetch;

    const { generator } = harness(fetchImpl, {
      requestsPerMinute: 3,
      maxQueueWaitMs: 1_500,
      deps: {
        now: () => clock,
        sleep: async (milliseconds) => {
          sleeps.push(milliseconds);
          clock += milliseconds;
        },
      },
    });
    const first = generator.synthesize(INPUT);
    await entered.promise;
    // Rejection must settle while the first request is still in flight.
    const error = await expectProviderKind(
      generator.synthesize({
        text: 'Another question?',
        kind: 'activity_question_audio',
      }),
      'quota_unavailable',
    );
    expect(calls).toBe(1);
    release.resolve();
    expect((await first).contentType).toBe('audio/wav');
    expect(calls).toBe(1);
    expect(sleeps).toEqual([]);
    expect(error.retryAfterSeconds).toBe(20);
    expect(clock).toBe(0);
  });
});
