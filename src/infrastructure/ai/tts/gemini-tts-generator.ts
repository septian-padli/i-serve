import { createHash } from 'node:crypto';
import { z } from 'zod';
import {
  computeTtsSourceDigest,
  DEFAULT_TTS_VOICE_KEY,
} from './mock-tts-generator';
import { TtsQuotaGate } from './rate-limiter';
import {
  TtsProviderError,
  type TtsGeneratorPort,
  type TtsSynthesisInput,
  type TtsSynthesisResult,
} from './types';

export const GEMINI_TTS_ENDPOINT =
  'https://generativelanguage.googleapis.com/v1beta/interactions';
/**
 * Canonical provider identity persisted in `ai_usage_records.provider`. The
 * database check constraint allows `google`, `azure` and `mock-tts` only.
 */
export const GEMINI_TTS_PROVIDER = 'google';
export const GEMINI_TTS_MAX_TEXT_CHARS = 1_500;
export const GEMINI_TTS_MAX_AUDIO_BYTES = 8 * 1024 * 1024;
const GEMINI_TTS_MAX_RESPONSE_BYTES = 24 * 1024 * 1024;
const GEMINI_TTS_DEFAULT_SAMPLE_RATE_HZ = 24_000;
const GEMINI_TTS_WAV_MIME = 'audio/wav';
const GEMINI_TTS_PCM_MIME = 'audio/l16';

export interface GeminiTtsAdapterConfig {
  apiKey: string;
  model: string;
  voice: string;
  timeoutMs: number;
  requestsPerMinute: number;
  maxQueueWaitMs: number;
}

export interface GeminiTtsDependencies {
  fetchImpl?: typeof fetch;
  now?: () => number;
  sleep?: (milliseconds: number) => Promise<void>;
}

const audioContentSchema = z.object({
  type: z.string(),
  data: z.string().optional(),
  mime_type: z.string().optional(),
  mimeType: z.string().optional(),
});

const interactionResponseSchema = z.object({
  steps: z.array(
    z.object({
      type: z.string(),
      content: z.array(audioContentSchema).optional(),
    }),
  ),
});

const providerErrorBodySchema = z.object({
  error: z
    .object({
      code: z.union([z.string(), z.number()]).optional(),
      status: z.string().optional(),
    })
    .optional(),
});

interface WavFormat {
  sampleRateHz: number;
  channels: number;
  bitsPerSample: number;
  dataSize: number;
}
const ALLOWED_WAV_BITS = new Set([8, 16, 24, 32]);
const MIN_WAV_SAMPLE_RATE = 8_000;
const MAX_WAV_SAMPLE_RATE = 96_000;
const MAX_ERROR_BODY_BYTES = 64 * 1024;

function ascii(bytes: Uint8Array, offset: number, length: number): string {
  return String.fromCharCode(...bytes.subarray(offset, offset + length));
}

function isRiffWave(bytes: Uint8Array): boolean {
  return (
    bytes.byteLength >= 12 &&
    ascii(bytes, 0, 4) === 'RIFF' &&
    ascii(bytes, 8, 4) === 'WAVE'
  );
}

function readWavFormat(bytes: Uint8Array): WavFormat | null {
  if (!isRiffWave(bytes)) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let format: WavFormat | null = null;
  let offset = 12;
  while (offset + 8 <= bytes.byteLength) {
    const chunkId = ascii(bytes, offset, 4);
    const chunkSize = view.getUint32(offset + 4, true);
    const chunkStart = offset + 8;
    if (
      chunkSize > bytes.byteLength ||
      chunkStart + chunkSize > bytes.byteLength
    ) {
      return null;
    }
    if (chunkId === 'fmt ' && chunkSize >= 16) {
      const audioFormat = view.getUint16(chunkStart, true);
      const channels = view.getUint16(chunkStart + 2, true);
      const sampleRateHz = view.getUint32(chunkStart + 4, true);
      const byteRate = view.getUint32(chunkStart + 8, true);
      const blockAlign = view.getUint16(chunkStart + 12, true);
      const bitsPerSample = view.getUint16(chunkStart + 14, true);
      if (
        audioFormat !== 1 ||
        channels < 1 ||
        channels > 2 ||
        !ALLOWED_WAV_BITS.has(bitsPerSample) ||
        sampleRateHz < MIN_WAV_SAMPLE_RATE ||
        sampleRateHz > MAX_WAV_SAMPLE_RATE ||
        blockAlign !== channels * (bitsPerSample / 8) ||
        byteRate !== sampleRateHz * blockAlign
      ) {
        return null;
      }
      format = { channels, sampleRateHz, bitsPerSample, dataSize: 0 };
    } else if (chunkId === 'data' && format !== null) {
      format.dataSize = chunkSize;
    }
    offset = chunkStart + chunkSize + (chunkSize % 2);
  }
  return format !== null && format.dataSize > 0 ? format : null;
}

function wrapPcmAsWav(pcm: Uint8Array, sampleRateHz: number): Uint8Array {
  if (pcm.byteLength === 0 || pcm.byteLength % 2 !== 0) {
    throw new TtsProviderError(
      'malformed_response',
      'Gemini TTS returned an unusable PCM payload',
    );
  }
  const header = new ArrayBuffer(44);
  const view = new DataView(header);
  const writeAscii = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i += 1) {
      view.setUint8(offset + i, value.charCodeAt(i));
    }
  };
  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + pcm.byteLength, true);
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
  view.setUint32(40, pcm.byteLength, true);
  const output = new Uint8Array(44 + pcm.byteLength);
  output.set(new Uint8Array(header), 0);
  output.set(pcm, 44);
  return output;
}

function decodeAudioBase64(value: string): Uint8Array {
  const normalized = value.replace(/\s+/g, '');
  if (
    normalized.length === 0 ||
    normalized.length % 4 !== 0 ||
    !/^[A-Za-z0-9+/]*={0,2}$/.test(normalized)
  ) {
    throw new TtsProviderError(
      'malformed_response',
      'Gemini TTS returned invalid Base64 audio',
    );
  }
  const bytes = new Uint8Array(Buffer.from(normalized, 'base64'));
  if (bytes.byteLength > GEMINI_TTS_MAX_AUDIO_BYTES) {
    throw new TtsProviderError(
      'malformed_response',
      'Gemini TTS audio exceeds the bounded output size',
    );
  }
  return bytes;
}

/**
 * Normalizes provider audio into a PCM WAV container accepted by the shared
 * generation pipeline: a RIFF header with an exact declared size, or raw
 * 16-bit mono PCM wrapped with a 24 kHz header when requested.
 */
function normalizeProviderAudio(
  bytes: Uint8Array,
  declaredMime: string | undefined,
): { wav: Uint8Array; format: WavFormat } {
  if (isRiffWave(bytes)) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const declaredSize = view.getUint32(4, true);
    if (declaredSize + 8 > bytes.byteLength) {
      throw new TtsProviderError(
        'malformed_response',
        'Gemini TTS returned a truncated WAV container',
      );
    }
    const wav =
      declaredSize + 8 === bytes.byteLength
        ? bytes
        : (() => {
            const copy = bytes.slice();
            new DataView(
              copy.buffer,
              copy.byteOffset,
              copy.byteLength,
            ).setUint32(4, copy.byteLength - 8, true);
            return copy;
          })();
    const format = readWavFormat(wav);
    if (format === null) {
      throw new TtsProviderError(
        'malformed_response',
        'Gemini TTS returned an invalid WAV container',
      );
    }
    return { wav, format };
  }
  const mime = (declaredMime ?? '').split(';', 1)[0].trim().toLowerCase();
  if (mime === GEMINI_TTS_PCM_MIME) {
    // Gemini documents audio/l16 as 24 kHz mono 16-bit signed little-endian
    // PCM; only that documented shape is wrapped, never guessed. Every
    // parameter must be a known, single, well-formed value.
    const parameters = (declaredMime ?? '')
      .split(';')
      .slice(1)
      .map((parameter) => parameter.trim().toLowerCase());
    const parsedParameters = new Map<string, string>();
    for (const parameter of parameters) {
      const match = /^([a-z]+)=(\d+)$/.exec(parameter);
      const key = match?.[1];
      if (!match || key === undefined) {
        throw new TtsProviderError(
          'unsupported_audio',
          'Gemini TTS returned unsupported PCM parameters',
        );
      }
      if (key !== 'rate' && key !== 'channels') {
        throw new TtsProviderError(
          'unsupported_audio',
          'Gemini TTS returned unsupported PCM parameters',
        );
      }
      if (parsedParameters.has(key)) {
        throw new TtsProviderError(
          'unsupported_audio',
          'Gemini TTS returned conflicting PCM parameters',
        );
      }
      parsedParameters.set(key, match[2]!);
    }
    if (
      (parsedParameters.has('rate') &&
        Number(parsedParameters.get('rate')) !==
          GEMINI_TTS_DEFAULT_SAMPLE_RATE_HZ) ||
      (parsedParameters.has('channels') &&
        Number(parsedParameters.get('channels')) !== 1)
    ) {
      throw new TtsProviderError(
        'unsupported_audio',
        'Gemini TTS returned unsupported PCM parameters',
      );
    }
    const wav = wrapPcmAsWav(bytes, GEMINI_TTS_DEFAULT_SAMPLE_RATE_HZ);
    const format = readWavFormat(wav);
    if (format === null) {
      throw new TtsProviderError(
        'malformed_response',
        'Gemini TTS PCM payload could not be wrapped as WAV',
      );
    }
    return { wav, format };
  }
  if (bytes.byteLength >= 4 && !isRiffWave(bytes)) {
    throw new TtsProviderError(
      'unsupported_audio',
      `Gemini TTS returned unsupported audio format ${mime || 'unknown'}`,
    );
  }
  throw new TtsProviderError(
    'malformed_response',
    'Gemini TTS returned an empty audio payload',
  );
}

function parseRetryAfter(
  headerValue: string | null,
  nowMs: number,
): number | undefined {
  if (headerValue === null) return undefined;
  const trimmed = headerValue.trim();
  if (/^\d+$/.test(trimmed)) {
    const seconds = Number(trimmed);
    return Number.isFinite(seconds) ? Math.max(0, seconds) : undefined;
  }
  const timestamp = Date.parse(trimmed);
  if (Number.isNaN(timestamp)) return undefined;
  return Math.max(0, Math.ceil((timestamp - nowMs) / 1000));
}

/**
 * Production Gemini TTS adapter for the Gemini 3.8 TTS Interactions API.
 *
 * Unary requests return a complete 24 kHz mono 16-bit PCM WAV container by
 * default. The adapter performs exactly one provider attempt per synthesis:
 * transient failures surface as retryable domain failures and are never
 * retried automatically inside the request.
 */
export class GeminiTtsGenerator implements TtsGeneratorPort {
  private readonly quotaGate: TtsQuotaGate;
  private readonly fetchImpl: typeof fetch;
  private readonly now: () => number;

  get model(): string {
    return this.config.model;
  }

  identity(input: TtsSynthesisInput) {
    return {
      provider: GEMINI_TTS_PROVIDER,
      model: this.config.model,
      voiceKey: input.voiceKey ?? DEFAULT_TTS_VOICE_KEY,
      locale: 'en-US',
      format: GEMINI_TTS_WAV_MIME,
      revision: 'gemini-tts-interactions-v1',
      settings: {
        endpoint: GEMINI_TTS_ENDPOINT,
        model: this.config.model,
        voice: this.config.voice,
        input: [
          {
            type: 'user_input',
            content: [{ type: 'text' }],
          },
        ],
        response_format: {
          type: 'audio',
          mime_type: GEMINI_TTS_WAV_MIME,
        },
        generation_config: {
          speech_config: [{ voice: this.config.voice }],
        },
        output: 'pcm-wav',
      },
    };
  }

  constructor(
    private readonly config: GeminiTtsAdapterConfig,
    dependencies: GeminiTtsDependencies = {},
  ) {
    this.fetchImpl = dependencies.fetchImpl ?? globalThis.fetch;
    this.now = dependencies.now ?? Date.now;
    this.quotaGate = new TtsQuotaGate({
      requestsPerMinute: config.requestsPerMinute,
      maxQueueWaitMs: config.maxQueueWaitMs,
      now: dependencies.now,
      sleep: dependencies.sleep,
    });
  }

  async synthesize(input: TtsSynthesisInput): Promise<TtsSynthesisResult> {
    // The provider recites the exact stored source text; the digest binds it.
    const text = input.text;
    if (text.trim().length === 0) {
      throw new TtsProviderError(
        'invalid_request',
        'Synthesis source text must not be empty',
        { upstreamAttempted: false },
      );
    }
    if (text.length > GEMINI_TTS_MAX_TEXT_CHARS) {
      throw new TtsProviderError(
        'input_too_large',
        `Synthesis source text exceeds ${GEMINI_TTS_MAX_TEXT_CHARS} characters`,
        { upstreamAttempted: false },
      );
    }

    return this.quotaGate.run(async () => {
      try {
        const response = await this.requestProvider(text);
        const body = await this.readBoundedBody(response);
        const parsed = this.parseSuccessPayload(body);
        const bytes = decodeAudioBase64(parsed.data);
        const { wav, format } = normalizeProviderAudio(bytes, parsed.mimeType);
        const sha256 = createHash('sha256').update(wav).digest('hex');
        const voiceKey = input.voiceKey ?? DEFAULT_TTS_VOICE_KEY;
        return {
          audioBytes: wav,
          contentType: GEMINI_TTS_WAV_MIME,
          sha256,
          sourceDigest: computeTtsSourceDigest(input),
          generationMetadata: {
            synthetic: false,
            provider: GEMINI_TTS_PROVIDER,
            model: this.config.model,
            // Canonical source-digest key shared with review and eligibility
            // checks; the actual provider voice is recorded in `voiceName`.
            voiceKey,
            voiceName: this.config.voice,
            locale: 'en-US',
            kind: input.kind,
            textLength: input.text.length,
            audio: {
              container: 'wav',
              sampleRateHz: format.sampleRateHz,
              channels: format.channels,
              bitsPerSample: format.bitsPerSample,
              durationMs: Math.round(
                (format.dataSize /
                  (format.sampleRateHz *
                    format.channels *
                    (format.bitsPerSample / 8))) *
                  1000,
              ),
            },
          },
        };
      } catch (error) {
        if (
          error instanceof TtsProviderError &&
          error.upstreamAttempted === null
        ) {
          throw new TtsProviderError(error.kind, error.message, {
            providerStatus: error.providerStatus,
            retryAfterSeconds: error.retryAfterSeconds,
            upstreamAttempted: true,
          });
        }
        throw error;
      }
    });
  }

  private async requestProvider(text: string): Promise<Response> {
    let response: Response;
    try {
      response = await this.fetchImpl(GEMINI_TTS_ENDPOINT, {
        method: 'POST',
        redirect: 'error',
        headers: {
          'content-type': 'application/json',
          'x-goog-api-key': this.config.apiKey,
        },
        body: JSON.stringify({
          model: this.config.model,
          input: [
            {
              type: 'user_input',
              content: [{ type: 'text', text }],
            },
          ],
          response_format: { type: 'audio', mime_type: GEMINI_TTS_WAV_MIME },
          generation_config: {
            speech_config: [{ voice: this.config.voice }],
          },
        }),
        signal: AbortSignal.timeout(this.config.timeoutMs),
      });
    } catch (error) {
      const name = error instanceof Error ? error.name : '';
      if (name === 'TimeoutError' || name === 'AbortError') {
        throw new TtsProviderError('timeout', 'Gemini TTS request timed out', {
          upstreamAttempted: true,
        });
      }
      throw new TtsProviderError(
        'provider_unavailable',
        'Gemini TTS request could not be completed',
        { upstreamAttempted: true },
      );
    }
    if (!response.ok) {
      throw await this.mapHttpFailure(response);
    }
    return response;
  }

  private async mapHttpFailure(response: Response): Promise<TtsProviderError> {
    const retryAfterSeconds = parseRetryAfter(
      response.headers.get('retry-after'),
      this.now(),
    );
    let providerCode = '';
    try {
      const text = await this.readBoundedErrorBody(response);
      const parsed = providerErrorBodySchema.safeParse(JSON.parse(text));
      if (parsed.success && parsed.data.error) {
        const code = parsed.data.error.status ?? parsed.data.error.code;
        const candidate = typeof code === 'string' ? code : String(code);
        const token = candidate.match(/^[A-Za-z0-9_.:-]{1,64}$/)?.[0];
        providerCode = token ?? '';
      }
    } catch {
      providerCode = '';
    }
    const suffix = providerCode ? ` (${providerCode})` : '';
    if (response.status === 429) {
      return new TtsProviderError(
        'rate_limited',
        `Gemini TTS rate limit reached${suffix}`,
        {
          providerStatus: response.status,
          retryAfterSeconds,
          upstreamAttempted: true,
        },
      );
    }
    if (response.status === 401 || response.status === 403) {
      return new TtsProviderError(
        'unauthorized',
        `Gemini TTS rejected the configured credentials${suffix}`,
        { providerStatus: response.status, upstreamAttempted: true },
      );
    }
    if (
      response.status === 400 ||
      response.status === 404 ||
      response.status === 422
    ) {
      return new TtsProviderError(
        'invalid_request',
        `Gemini TTS rejected the request${suffix}`,
        { providerStatus: response.status, upstreamAttempted: true },
      );
    }
    return new TtsProviderError(
      'provider_unavailable',
      `Gemini TTS is unavailable${suffix}`,
      {
        providerStatus: response.status,
        retryAfterSeconds,
        upstreamAttempted: true,
      },
    );
  }

  private async readBoundedBody(response: Response): Promise<string> {
    const declaredLength = Number(response.headers.get('content-length') ?? '');
    if (
      Number.isFinite(declaredLength) &&
      declaredLength > GEMINI_TTS_MAX_RESPONSE_BYTES
    ) {
      await response.body?.cancel().catch(() => undefined);
      throw new TtsProviderError(
        'malformed_response',
        'Gemini TTS response exceeds the bounded size',
      );
    }
    const bytes = await this.readCappedBody(
      response,
      GEMINI_TTS_MAX_RESPONSE_BYTES,
      'throw',
    );
    return new TextDecoder().decode(bytes);
  }

  /**
   * Reads at most 64 KiB of an error body. Provider error text is untrusted
   * and only a short status code is ever surfaced.
   */
  private async readBoundedErrorBody(response: Response): Promise<string> {
    const declaredLength = Number(response.headers.get('content-length') ?? '');
    if (
      Number.isFinite(declaredLength) &&
      declaredLength > MAX_ERROR_BODY_BYTES
    ) {
      await response.body?.cancel().catch(() => undefined);
      return '';
    }
    const bytes = await this.readCappedBody(
      response,
      MAX_ERROR_BODY_BYTES,
      'truncate',
    ).catch(() => new Uint8Array());
    return new TextDecoder().decode(bytes);
  }

  /**
   * Reads a response body while enforcing a hard byte cap, independent of the
   * declared Content-Length. Streaming bodies are cancelled as soon as the cap
   * is exceeded instead of being buffered in full.
   */
  private async readCappedBody(
    response: Response,
    limit: number,
    overflow: 'throw' | 'truncate',
  ): Promise<Uint8Array> {
    const stream = response.body;
    if (!stream) {
      let buffer: ArrayBuffer;
      try {
        buffer = await response.arrayBuffer();
      } catch (error) {
        throw this.bodyReadFailure(error);
      }
      if (buffer.byteLength > limit) {
        if (overflow === 'throw') {
          throw new TtsProviderError(
            'malformed_response',
            'Gemini TTS response exceeds the bounded size',
          );
        }
        return new Uint8Array(buffer).subarray(0, limit);
      }
      return new Uint8Array(buffer);
    }
    const reader = stream.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value === undefined) continue;
        total += value.byteLength;
        if (total > limit) {
          await reader.cancel().catch(() => undefined);
          if (overflow === 'throw') {
            throw new TtsProviderError(
              'malformed_response',
              'Gemini TTS response exceeds the bounded size',
            );
          }
          const kept = new Uint8Array(limit);
          let offset = 0;
          for (const chunk of chunks) {
            const take = Math.min(chunk.byteLength, limit - offset);
            kept.set(chunk.subarray(0, take), offset);
            offset += take;
            if (offset >= limit) break;
          }
          if (offset < limit) {
            kept.set(value.subarray(0, limit - offset), offset);
          }
          return kept;
        }
        chunks.push(value);
      }
    } catch (error) {
      if (error instanceof TtsProviderError) throw error;
      throw this.bodyReadFailure(error);
    } finally {
      reader.releaseLock();
    }
    const combined = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      combined.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return combined;
  }

  private bodyReadFailure(error: unknown): TtsProviderError {
    const name = error instanceof Error ? error.name : '';
    if (name === 'TimeoutError' || name === 'AbortError') {
      return new TtsProviderError('timeout', 'Gemini TTS response timed out');
    }
    return new TtsProviderError(
      'provider_unavailable',
      'Gemini TTS response could not be read',
    );
  }

  private parseSuccessPayload(body: string): {
    data: string;
    mimeType: string | undefined;
  } {
    let json: unknown;
    try {
      json = JSON.parse(body);
    } catch {
      throw new TtsProviderError(
        'malformed_response',
        'Gemini TTS returned a non-JSON response',
      );
    }
    const parsed = interactionResponseSchema.safeParse(json);
    if (!parsed.success) {
      throw new TtsProviderError(
        'malformed_response',
        'Gemini TTS returned an unexpected response shape',
      );
    }
    for (
      let stepIndex = parsed.data.steps.length - 1;
      stepIndex >= 0;
      stepIndex -= 1
    ) {
      const step = parsed.data.steps[stepIndex];
      if (step?.type !== 'model_output') continue;
      const content = step.content ?? [];
      for (let index = content.length - 1; index >= 0; index -= 1) {
        const item = content[index];
        if (item?.type !== 'audio') continue;
        if (item.data === undefined || item.data === '') {
          throw new TtsProviderError(
            'malformed_response',
            'Gemini TTS response contained empty audio',
          );
        }
        return {
          data: item.data,
          mimeType: item.mime_type ?? item.mimeType,
        };
      }
    }
    throw new TtsProviderError(
      'malformed_response',
      'Gemini TTS response contained no audio',
    );
  }
}
