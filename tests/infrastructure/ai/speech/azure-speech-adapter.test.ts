import { describe, expect, test } from 'bun:test';
import { validateSpeechEvidence } from '../../../../src/features/conversation/judgment-validator';
import {
  AZURE_SPEECH_ACTUAL_MODEL,
  AZURE_SPEECH_MAX_AUDIO_BYTES,
  AzureSpeechAdapter,
  resolveAzureSpeechEndpoint,
} from '../../../../src/infrastructure/ai/speech/azure-speech-adapter';
import type { SpeechSegmentInput } from '../../../../src/infrastructure/ai/speech/types';

const SESSION_ID = '01950000-0000-7000-8000-000000000101';
const CONFIG_ID = '01950000-0000-7000-8000-000000000202';
const ANSWER_ID = '01950000-0000-7000-8000-000000000303';
const VOCAB_ATTEMPT_ID = '01950000-0000-7000-8000-000000000404';

function makePcm16(samples: number): Uint8Array {
  return new Uint8Array(samples * 2);
}

function makeWav(pcmBytes: Uint8Array, sampleRateHz = 16_000): Uint8Array {
  const header = new ArrayBuffer(44);
  const view = new DataView(header);
  const writeAscii = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i += 1) {
      view.setUint8(offset + i, value.charCodeAt(i));
    }
  };
  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + pcmBytes.byteLength, true);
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
  view.setUint32(40, pcmBytes.byteLength, true);
  const out = new Uint8Array(44 + pcmBytes.byteLength);
  out.set(new Uint8Array(header), 0);
  out.set(pcmBytes, 44);
  return out;
}

function baseInput(
  overrides: Partial<SpeechSegmentInput> = {},
): SpeechSegmentInput {
  return {
    sessionId: SESSION_ID,
    aiConfigurationVersionId: CONFIG_ID,
    segmentNo: 1,
    startMs: 0,
    endMs: 1000,
    sampleRateHz: 16_000,
    channels: 1,
    pcmBytes: makePcm16(16_000),
    ...overrides,
  };
}

describe('resolveAzureSpeechEndpoint', () => {
  test('uses regional stt host when endpoint is null', () => {
    expect(resolveAzureSpeechEndpoint('southeastasia', null, 'en-US')).toBe(
      'https://southeastasia.stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1?language=en-US&format=detailed',
    );
  });

  test('normalizes generic cognitive services endpoint to stt host', () => {
    expect(
      resolveAzureSpeechEndpoint(
        'southeastasia',
        'https://southeastasia.api.cognitive.microsoft.com/1',
        'en-GB',
      ),
    ).toBe(
      'https://southeastasia.stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1?language=en-GB&format=detailed',
    );
  });

  test('preserves custom subdomain host and appends recognition path', () => {
    expect(
      resolveAzureSpeechEndpoint(
        'southeastasia',
        'https://my-custom-speech.cognitiveservices.azure.com/',
        'en-US',
      ),
    ).toBe(
      'https://my-custom-speech.cognitiveservices.azure.com/speech/recognition/conversation/cognitiveservices/v1?language=en-US&format=detailed',
    );
  });
});

describe('AzureSpeechAdapter', () => {
  test('wraps raw PCM16 as WAV and normalizes flat Azure NBest response', async () => {
    let capturedUrl = '';
    let capturedHeaders: Record<string, string> = {};
    let capturedBody = new Uint8Array();

    const fetchImpl = (async (
      url: string | URL | Request,
      init?: RequestInit,
    ) => {
      capturedUrl = String(url);
      capturedHeaders = Object.fromEntries(
        new Headers(init?.headers).entries(),
      );
      capturedBody = new Uint8Array(init?.body as ArrayBuffer);
      return new Response(
        JSON.stringify({
          RecognitionStatus: 'Success',
          Duration: 15_000_000,
          NBest: [
            {
              AccuracyScore: 88.456,
              FluencyScore: 82.1,
              CompletenessScore: 95,
              PronScore: 86.2,
              Words: [
                {
                  Word: 'welcome',
                  AccuracyScore: 90,
                  Phonemes: [
                    { Phoneme: 'w', AccuracyScore: 92 },
                    { Phoneme: 'eh', AccuracyScore: 88 },
                  ],
                },
              ],
            },
          ],
        }),
        {
          status: 200,
          headers: { 'x-ms-request-id': 'az-req-123' },
        },
      );
    }) as typeof fetch;

    const adapter = new AzureSpeechAdapter(
      {
        key: 'secret-azure-key',
        region: 'southeastasia',
        endpoint: null,
        locale: 'en-US',
      },
      { fetchImpl, now: () => 1_000 },
    );

    const result = await adapter.assessSegment(baseInput());
    expect(capturedUrl).toContain('southeastasia.stt.speech.microsoft.com');
    expect(capturedHeaders['ocp-apim-subscription-key']).toBe(
      'secret-azure-key',
    );
    expect(String.fromCharCode(...capturedBody.subarray(0, 4))).toBe('RIFF');
    expect(String.fromCharCode(...capturedBody.subarray(8, 12))).toBe('WAVE');
    expect(capturedBody.byteLength).toBe(44 + 32_000);

    const paHeader = JSON.parse(
      Buffer.from(
        capturedHeaders['pronunciation-assessment'] ?? '',
        'base64',
      ).toString('utf8'),
    );
    expect(paHeader.ReferenceText).toBe('');
    expect(paHeader.EnableMiscue).toBe(false);
    expect(paHeader.EnableProsodyAssessment).toBe(true);

    expect(result.providerKind).toBe('live');
    expect(result.actualModel).toBe(AZURE_SPEECH_ACTUAL_MODEL);
    expect(result.providerRequestId).toBe('az-req-123');
    expect(result.evidence.status).toBe('valid');
    expect(result.evidence.audioDurationMs).toBe('1500');
    expect(result.evidence.metrics).toEqual({
      accuracyScore: '88.46',
      fluencyScore: '82.1',
      completenessScore: '95',
      prosodyScore: null,
      pronunciationScore: '86.2',
      words: [
        {
          word: 'welcome',
          accuracyScore: '90',
          phonemes: [
            { phoneme: 'w', accuracyScore: '92' },
            { phoneme: 'eh', accuracyScore: '88' },
          ],
        },
      ],
    });

    const validation = validateSpeechEvidence(result.evidence, {
      sessionId: SESSION_ID,
      aiConfigurationVersionId: CONFIG_ID,
      segmentNo: 1,
    });
    expect(validation.ok).toBe(true);
  });

  test('passes pre-framed WAV without double header and sends scripted ReferenceText', async () => {
    let capturedBody = new Uint8Array();
    let capturedPaHeader: Record<string, unknown> = {};
    const wavInput = makeWav(makePcm16(8_000));

    const fetchImpl = (async (
      _url: string | URL | Request,
      init?: RequestInit,
    ) => {
      const headers = new Headers(init?.headers);
      capturedPaHeader = JSON.parse(
        Buffer.from(
          headers.get('pronunciation-assessment') ?? '',
          'base64',
        ).toString('utf8'),
      );
      capturedBody = new Uint8Array(init?.body as ArrayBuffer);
      return new Response(
        JSON.stringify({
          RecognitionStatus: 'Success',
          Duration: 5_000_000,
          NBest: [
            {
              PronunciationAssessment: {
                AccuracyScore: 91,
                FluencyScore: 87,
                CompletenessScore: 100,
                ProsodyScore: 84,
                PronScore: 89,
              },
              Words: [
                {
                  Word: 'allergy',
                  PronunciationAssessment: { AccuracyScore: 91 },
                  Phonemes: [
                    {
                      Phoneme: 'ae',
                      PronunciationAssessment: { AccuracyScore: 93 },
                    },
                  ],
                },
              ],
            },
          ],
        }),
        { status: 200, headers: { 'apim-request-id': 'apim-456' } },
      );
    }) as typeof fetch;

    const adapter = new AzureSpeechAdapter(
      {
        key: 'secret-azure-key',
        region: 'southeastasia',
        endpoint: null,
        locale: 'en-US',
      },
      { fetchImpl },
    );

    const result = await adapter.assessSegment(
      baseInput({
        source: { kind: 'vocab_attempt', vocabAttemptId: VOCAB_ATTEMPT_ID },
        pcmBytes: wavInput,
        endMs: 500,
        assessmentMode: 'scripted',
        referenceText: '  Food allergy  ',
      }),
    );

    expect(capturedBody.byteLength).toBe(wavInput.byteLength);
    expect(capturedPaHeader.ReferenceText).toBe('Food allergy');
    expect(capturedPaHeader.EnableMiscue).toBe(true);
    expect(result.providerRequestId).toBe('apim-456');
    expect(result.evidence.assessmentMode).toBe('scripted');
    expect(result.evidence.metrics?.prosodyScore).toBe('84');

    const validation = validateSpeechEvidence(result.evidence, {
      sessionId: SESSION_ID,
      aiConfigurationVersionId: CONFIG_ID,
      segmentNo: 1,
      source: { kind: 'vocab_attempt', vocabAttemptId: VOCAB_ATTEMPT_ID },
    });
    expect(validation.ok).toBe(true);
  });

  test('returns insufficient for empty PCM without calling network', async () => {
    let called = false;
    const adapter = new AzureSpeechAdapter(
      {
        key: 'secret-azure-key',
        region: 'southeastasia',
        endpoint: null,
        locale: 'en-US',
      },
      {
        fetchImpl: (async () => {
          called = true;
          throw new Error('should not be called');
        }) as unknown as typeof fetch,
      },
    );

    const result = await adapter.assessSegment(
      baseInput({ pcmBytes: new Uint8Array(0) }),
    );
    expect(called).toBe(false);
    expect(result.evidence.status).toBe('insufficient');
    expect(result.evidence.failureCode).toBe('INSUFFICIENT_SPEECH');
    expect(result.usageMetrics.billed).toBe(false);
  });

  test('returns technical_failed when payload exceeds max audio size', async () => {
    const adapter = new AzureSpeechAdapter({
      key: 'secret-azure-key',
      region: 'southeastasia',
      endpoint: null,
      locale: 'en-US',
    });

    const result = await adapter.assessSegment(
      baseInput({
        pcmBytes: new Uint8Array(AZURE_SPEECH_MAX_AUDIO_BYTES + 1),
      }),
    );
    expect(result.evidence.status).toBe('technical_failed');
    expect(result.evidence.metrics).toBeNull();
    expect(result.evidence.failureCode).toBe('SPEECH_AUDIO_TOO_LARGE');
    expect(result.usageMetrics.billed).toBe(false);
  });

  test.each(['NoMatch', 'InitialSilenceTimeout', 'BabbleTimeout'])(
    'maps RecognitionStatus=%s to insufficient',
    async (recognitionStatus) => {
      const adapter = new AzureSpeechAdapter(
        {
          key: 'secret-azure-key',
          region: 'southeastasia',
          endpoint: null,
          locale: 'en-US',
        },
        {
          fetchImpl: (async () =>
            new Response(
              JSON.stringify({ RecognitionStatus: recognitionStatus }),
              { status: 200, headers: { 'x-ms-request-id': 'req-insuff' } },
            )) as unknown as typeof fetch,
        },
      );

      const result = await adapter.assessSegment(
        baseInput({
          source: { kind: 'activity_answer', activityAnswerId: ANSWER_ID },
        }),
      );
      expect(result.evidence.status).toBe('insufficient');
      expect(result.evidence.failureCode).toBe('INSUFFICIENT_SPEECH');
      expect(result.usageMetrics.billed).toBe(true);
      expect(
        validateSpeechEvidence(result.evidence, {
          sessionId: SESSION_ID,
          aiConfigurationVersionId: CONFIG_ID,
          segmentNo: 1,
          source: { kind: 'activity_answer', activityAnswerId: ANSWER_ID },
        }).ok,
      ).toBe(true);
    },
  );

  test.each([
    [401, 'SPEECH_PROVIDER_AUTH_FAILED'],
    [429, 'SPEECH_PROVIDER_RATE_LIMITED'],
    [400, 'SPEECH_PROVIDER_BAD_REQUEST'],
    [503, 'SPEECH_PROVIDER_UNAVAILABLE'],
  ])(
    'maps HTTP %i to technical_failed (%s) without leaking secrets',
    async (status, expectedCode) => {
      const adapter = new AzureSpeechAdapter(
        {
          key: 'secret-azure-key',
          region: 'southeastasia',
          endpoint: null,
          locale: 'en-US',
        },
        {
          fetchImpl: (async () =>
            new Response('secret-azure-key unauthorized', {
              status,
              headers: { 'x-ms-request-id': 'err-req-1' },
            })) as unknown as typeof fetch,
        },
      );

      const result = await adapter.assessSegment(baseInput());
      expect(result.evidence.status).toBe('technical_failed');
      expect(result.evidence.metrics).toBeNull();
      expect(result.evidence.failureCode).toBe(expectedCode);
      expect(result.usageMetrics.billed).toBe(false);
      expect(JSON.stringify(result)).not.toContain('secret-azure-key');
    },
  );

  test('pre-aborted caller signal stops before any provider fetch', async () => {
    let called = false;
    const adapter = new AzureSpeechAdapter(
      {
        key: 'secret-azure-key',
        region: 'southeastasia',
        endpoint: null,
        locale: 'en-US',
      },
      {
        fetchImpl: (async () => {
          called = true;
          throw new Error('should not be called');
        }) as unknown as typeof fetch,
      },
    );
    const controller = new AbortController();
    controller.abort();
    await expect(
      adapter.assessSegment(baseInput({ signal: controller.signal })),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(called).toBe(false);
  });

  test('in-flight caller cancellation aborts fetch signal and suppresses late response', async () => {
    const gate = Promise.withResolvers<void>();
    let capturedSignal: AbortSignal | null | undefined;
    const adapter = new AzureSpeechAdapter(
      {
        key: 'secret-azure-key',
        region: 'southeastasia',
        endpoint: null,
        locale: 'en-US',
      },
      {
        fetchImpl: (async (
          _url: string | URL | Request,
          init?: RequestInit,
        ) => {
          capturedSignal = init?.signal;
          await gate.promise;
          return new Response(
            JSON.stringify({
              RecognitionStatus: 'Success',
              Duration: 1_000_000,
              NBest: [{ PronScore: 90 }],
            }),
            { status: 200 },
          );
        }) as unknown as typeof fetch,
      },
    );
    const controller = new AbortController();
    const pending = adapter.assessSegment(
      baseInput({ signal: controller.signal }),
    );
    expect(capturedSignal).toBeDefined();
    controller.abort();
    expect(capturedSignal?.aborted).toBe(true);
    gate.resolve();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  });

  test('timeout still maps to SPEECH_PROVIDER_TIMEOUT with billed=false when caller signal is present', async () => {
    const adapter = new AzureSpeechAdapter(
      {
        key: 'secret-azure-key',
        region: 'southeastasia',
        endpoint: null,
        locale: 'en-US',
        timeoutMs: 5,
      },
      {
        fetchImpl: ((_url: string | URL | Request, init?: RequestInit) => {
          const { promise, reject } = Promise.withResolvers<Response>();
          const signal = init?.signal;
          if (!signal) {
            reject(new Error('missing request signal'));
            return promise;
          }
          signal.addEventListener(
            'abort',
            () => reject(signal.reason ?? new Error('aborted')),
            { once: true },
          );
          return promise;
        }) as unknown as typeof fetch,
      },
    );
    const controller = new AbortController();
    const result = await adapter.assessSegment(
      baseInput({ signal: controller.signal }),
    );
    expect(controller.signal.aborted).toBe(false);
    expect(result.evidence.status).toBe('technical_failed');
    expect(result.evidence.failureCode).toBe('SPEECH_PROVIDER_TIMEOUT');
    expect(result.usageMetrics.billed).toBe(false);
  });

  test('maps AbortError to SPEECH_PROVIDER_TIMEOUT and malformed JSON to SPEECH_PROVIDER_MALFORMED_RESPONSE', async () => {
    const timeoutAdapter = new AzureSpeechAdapter(
      {
        key: 'secret-azure-key',
        region: 'southeastasia',
        endpoint: null,
        locale: 'en-US',
      },
      {
        fetchImpl: (async () => {
          const err = new Error('timed out');
          err.name = 'AbortError';
          throw err;
        }) as unknown as typeof fetch,
      },
    );
    const timeoutResult = await timeoutAdapter.assessSegment(baseInput());
    expect(timeoutResult.evidence.status).toBe('technical_failed');
    expect(timeoutResult.evidence.failureCode).toBe('SPEECH_PROVIDER_TIMEOUT');

    const malformedAdapter = new AzureSpeechAdapter(
      {
        key: 'secret-azure-key',
        region: 'southeastasia',
        endpoint: null,
        locale: 'en-US',
      },
      {
        fetchImpl: (async () =>
          new Response('{not-json', {
            status: 200,
          })) as unknown as typeof fetch,
      },
    );
    const malformedResult = await malformedAdapter.assessSegment(baseInput());
    expect(malformedResult.evidence.status).toBe('technical_failed');
    expect(malformedResult.evidence.failureCode).toBe(
      'SPEECH_PROVIDER_MALFORMED_RESPONSE',
    );
  });

  test('disables prosody for 1-2 word scripted items and enables it for >=3 words', async () => {
    const headers: Array<Record<string, unknown>> = [];
    const adapter = new AzureSpeechAdapter(
      {
        key: 'secret-azure-key',
        region: 'southeastasia',
        endpoint: null,
        locale: 'en-US',
      },
      {
        fetchImpl: (async (
          _url: string | URL | Request,
          init?: RequestInit,
        ) => {
          const encoded = new Headers(init?.headers).get(
            'Pronunciation-Assessment',
          );
          if (encoded) {
            headers.push(
              JSON.parse(
                Buffer.from(encoded, 'base64').toString('utf8'),
              ) as Record<string, unknown>,
            );
          }
          return new Response(
            JSON.stringify({
              RecognitionStatus: 'Success',
              Duration: 10_000_000,
              NBest: [
                {
                  Lexical: 'dissatisfaction',
                  AccuracyScore: 80,
                  CompletenessScore: 100,
                  PronScore: 82,
                  Words: [
                    {
                      Word: 'Dissatisfaction',
                      ErrorType: 'Mispronunciation',
                      AccuracyScore: 60,
                      Phonemes: [],
                    },
                  ],
                },
              ],
            }),
            { status: 200 },
          );
        }) as unknown as typeof fetch,
      },
    );

    const single = await adapter.assessSegment(
      baseInput({
        assessmentMode: 'scripted',
        referenceText: 'Dissatisfaction',
      }),
    );
    await adapter.assessSegment(
      baseInput({ assessmentMode: 'scripted', referenceText: 'check in' }),
    );
    await adapter.assessSegment(
      baseInput({
        assessmentMode: 'scripted',
        referenceText: 'I apologize for the delay',
      }),
    );

    expect(headers[0]?.EnableProsodyAssessment).toBe(false);
    expect(headers[1]?.EnableProsodyAssessment).toBe(false);
    expect(headers[2]?.EnableProsodyAssessment).toBe(true);
    expect(single.evidence.metrics?.recognizedText).toBe('dissatisfaction');
    expect(single.evidence.metrics?.words[0]?.errorType).toBe(
      'Mispronunciation',
    );
  });

  test('chunks unscripted audio longer than 25 seconds and aggregates weighted scores', async () => {
    let callCount = 0;
    const adapter = new AzureSpeechAdapter(
      {
        key: 'secret-azure-key',
        region: 'southeastasia',
        endpoint: null,
        locale: 'en-US',
      },
      {
        fetchImpl: (async () => {
          callCount += 1;
          const accuracy = callCount === 1 ? 80 : 90;
          const lexical = callCount === 1 ? 'good evening' : 'thank you';
          return new Response(
            JSON.stringify({
              RecognitionStatus: 'Success',
              Duration: 100_000_000,
              NBest: [
                {
                  Lexical: lexical,
                  AccuracyScore: accuracy,
                  FluencyScore: accuracy,
                  CompletenessScore: 100,
                  PronScore: accuracy,
                  Words: [
                    {
                      Word: lexical.split(' ')[0],
                      ErrorType: 'None',
                      AccuracyScore: accuracy,
                      Phonemes: [],
                    },
                  ],
                },
              ],
            }),
            { status: 200 },
          );
        }) as unknown as typeof fetch,
      },
    );

    // 30s at 16 kHz mono PCM16
    const result = await adapter.assessSegment(
      baseInput({
        assessmentMode: 'unscripted',
        startMs: 0,
        endMs: 30_000,
        pcmBytes: makePcm16(16_000 * 30),
      }),
    );

    expect(callCount).toBe(2);
    expect(result.evidence.status).toBe('valid');
    expect(result.evidence.metrics?.accuracyScore).toBe('85');
    expect(result.evidence.metrics?.recognizedText).toBe(
      'good evening thank you',
    );
    expect(result.evidence.metrics?.words).toHaveLength(2);
    expect(result.usageMetrics.chunkCount).toBe(2);
  });
});
