import type {
  NormalizedSpeechEvidence,
  SpeechMetrics,
} from '../../../contracts/dto';

type WordMetric = SpeechMetrics['words'][number];
type PhonemeMetric = WordMetric['phonemes'][number];
import type {
  SpeechAssessmentAdapter,
  SpeechAssessmentCallResult,
  SpeechSegmentInput,
} from './types';

export const AZURE_SPEECH_ACTUAL_MODEL = 'azure-speech-pronunciation-v1';
export const AZURE_SPEECH_DEFAULT_TIMEOUT_MS = 15_000;
export const AZURE_SPEECH_MAX_AUDIO_BYTES = 10 * 1024 * 1024;
export const AZURE_SPEECH_MAX_RESPONSE_BYTES = 4 * 1024 * 1024;

const STT_RECOGNITION_PATH =
  '/speech/recognition/conversation/cognitiveservices/v1';

export interface AzureSpeechAdapterConfig {
  key: string;
  region: string;
  endpoint: string | null;
  locale: string;
  timeoutMs?: number;
}

export interface AzureSpeechAdapterDependencies {
  fetchImpl?: typeof fetch;
  now?: () => number;
}

export function resolveAzureSpeechEndpoint(
  region: string,
  endpoint: string | null,
  locale: string,
): string {
  const trimmedEndpoint = endpoint?.trim() ?? '';
  let url: URL;
  if (trimmedEndpoint === '') {
    url = new URL(`https://${region}.stt.speech.microsoft.com`);
    url.pathname = STT_RECOGNITION_PATH;
  } else {
    const parsed = new URL(trimmedEndpoint);
    if (parsed.hostname.endsWith('.api.cognitive.microsoft.com')) {
      url = new URL(`https://${region}.stt.speech.microsoft.com`);
      url.pathname = STT_RECOGNITION_PATH;
    } else {
      url = parsed;
      if (!url.pathname.includes('/speech/recognition/')) {
        url.pathname = STT_RECOGNITION_PATH;
      }
    }
  }
  url.searchParams.set('language', locale);
  url.searchParams.set('format', 'detailed');
  return url.toString();
}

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

function wrapPcm16AsWav(
  pcm: Uint8Array,
  sampleRateHz: number,
  channels: number,
): Uint8Array {
  const byteRate = sampleRateHz * channels * 2;
  const blockAlign = channels * 2;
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
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRateHz, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeAscii(36, 'data');
  view.setUint32(40, pcm.byteLength, true);

  const wav = new Uint8Array(44 + pcm.byteLength);
  wav.set(new Uint8Array(header), 0);
  wav.set(pcm, 44);
  return wav;
}

function readWavDurationMs(
  bytes: Uint8Array,
  fallbackSampleRateHz: number,
  fallbackChannels: number,
): number {
  if (!isRiffWave(bytes)) {
    return Math.max(
      1,
      Math.round(
        (bytes.byteLength * 1000) /
          Math.max(1, fallbackSampleRateHz * fallbackChannels * 2),
      ),
    );
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let byteRate = Math.max(1, fallbackSampleRateHz * fallbackChannels * 2);
  let dataSize = Math.max(0, bytes.byteLength - 44);
  let offset = 12;
  while (offset + 8 <= bytes.byteLength) {
    const chunkId = ascii(bytes, offset, 4);
    const chunkSize = view.getUint32(offset + 4, true);
    const chunkStart = offset + 8;
    if (chunkStart + chunkSize > bytes.byteLength) break;
    if (chunkId === 'fmt ' && chunkSize >= 16) {
      const parsedByteRate = view.getUint32(chunkStart + 8, true);
      if (parsedByteRate > 0) byteRate = parsedByteRate;
    } else if (chunkId === 'data') {
      dataSize = chunkSize;
      break;
    }
    offset = chunkStart + chunkSize + (chunkSize % 2);
  }
  return Math.max(1, Math.round((dataSize * 1000) / byteRate));
}

function ensureWavPayload(input: SpeechSegmentInput): {
  wavBytes: Uint8Array;
  durationMs: number;
} {
  if (isRiffWave(input.pcmBytes)) {
    const spanMs = Math.round(input.endMs - input.startMs);
    const durationMs =
      spanMs > 0
        ? spanMs
        : readWavDurationMs(input.pcmBytes, input.sampleRateHz, input.channels);
    return { wavBytes: input.pcmBytes, durationMs };
  }

  const wavBytes = wrapPcm16AsWav(
    input.pcmBytes,
    input.sampleRateHz,
    input.channels,
  );
  const durationMs = Math.max(
    1,
    Math.round(
      (input.pcmBytes.byteLength * 1000) /
        Math.max(1, input.sampleRateHz * input.channels * 2),
    ),
  );
  return { wavBytes, durationMs };
}

function buildPronunciationAssessmentHeader(input: SpeechSegmentInput): string {
  const assessmentMode = input.assessmentMode ?? 'unscripted';
  const trimmedRef = input.referenceText?.trim() ?? '';
  const isScripted = assessmentMode === 'scripted' && trimmedRef.length > 0;
  const payload = {
    GradingSystem: 'HundredMark',
    Granularity: 'Phoneme',
    Dimension: 'Comprehensive',
    EnableProsodyAssessment: true,
    ReferenceText: isScripted ? trimmedRef : '',
    EnableMiscue: isScripted,
  };
  return Buffer.from(JSON.stringify(payload), 'utf8').toString('base64');
}

function formatScore(value: unknown): string | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  if (value < 0 || value > 100) return null;
  return String(Number(value.toFixed(2)));
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, unknown>;
}

function readMetricScore(
  item: Record<string, unknown>,
  nested: Record<string, unknown> | null,
  field: string,
): string | null {
  const direct = formatScore(item[field]);
  if (direct !== null) return direct;
  if (nested) return formatScore(nested[field]);
  return null;
}

function parseWords(nbestItem: Record<string, unknown>): WordMetric[] {
  const rawWords = nbestItem.Words;
  if (!Array.isArray(rawWords)) return [];
  const words: WordMetric[] = [];
  for (const entry of rawWords) {
    const wordRec = asRecord(entry);
    if (!wordRec) continue;
    const rawWord = typeof wordRec.Word === 'string' ? wordRec.Word.trim() : '';
    if (rawWord.length === 0) continue;
    const nested = asRecord(wordRec.PronunciationAssessment);
    const accuracyScore = readMetricScore(wordRec, nested, 'AccuracyScore');

    const rawPhonemes = wordRec.Phonemes;
    const phonemes: PhonemeMetric[] = [];
    if (Array.isArray(rawPhonemes)) {
      for (const pEntry of rawPhonemes) {
        const pRec = asRecord(pEntry);
        if (!pRec) continue;
        const rawPhoneme =
          typeof pRec.Phoneme === 'string' ? pRec.Phoneme.trim() : '';
        if (rawPhoneme.length === 0) continue;
        const pNested = asRecord(pRec.PronunciationAssessment);
        phonemes.push({
          phoneme: rawPhoneme,
          accuracyScore: readMetricScore(pRec, pNested, 'AccuracyScore'),
        });
      }
    }

    words.push({
      word: rawWord,
      accuracyScore,
      phonemes,
    });
  }
  return words;
}

function parseSpeechMetrics(
  nbestItem: Record<string, unknown>,
): SpeechMetrics | null {
  const nested = asRecord(nbestItem.PronunciationAssessment);
  const accuracyScore = readMetricScore(nbestItem, nested, 'AccuracyScore');
  const fluencyScore = readMetricScore(nbestItem, nested, 'FluencyScore');
  const completenessScore = readMetricScore(
    nbestItem,
    nested,
    'CompletenessScore',
  );
  const prosodyScore = readMetricScore(nbestItem, nested, 'ProsodyScore');
  const pronunciationScore = readMetricScore(nbestItem, nested, 'PronScore');

  if (
    accuracyScore === null &&
    fluencyScore === null &&
    completenessScore === null &&
    prosodyScore === null &&
    pronunciationScore === null
  ) {
    return null;
  }

  return {
    accuracyScore,
    fluencyScore,
    completenessScore,
    prosodyScore,
    pronunciationScore,
    words: parseWords(nbestItem),
  };
}

function mapHttpErrorCode(status: number): string {
  if (status === 401 || status === 403) return 'SPEECH_PROVIDER_AUTH_FAILED';
  if (status === 429) return 'SPEECH_PROVIDER_RATE_LIMITED';
  if (status === 400 || status === 413 || status === 415) {
    return 'SPEECH_PROVIDER_BAD_REQUEST';
  }
  return 'SPEECH_PROVIDER_UNAVAILABLE';
}

function isTimeoutError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return error.name === 'AbortError' || error.name === 'TimeoutError';
}

function throwIfCallerAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) {
    throw signal.reason ?? new DOMException('Aborted', 'AbortError');
  }
}

async function readBoundedText(
  response: Response,
  maxBytes: number,
): Promise<string | null> {
  if (!response.body) {
    const text = await response.text();
    if (Buffer.byteLength(text, 'utf8') > maxBytes) return null;
    return text;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        totalBytes += value.byteLength;
        if (totalBytes > maxBytes) {
          await reader.cancel();
          return null;
        }
        chunks.push(value);
      }
    }
  } finally {
    reader.releaseLock();
  }

  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder('utf-8').decode(combined);
}

export class AzureSpeechAdapter implements SpeechAssessmentAdapter {
  private readonly config: AzureSpeechAdapterConfig;
  private readonly fetchImpl: typeof fetch;
  private readonly now: () => number;

  constructor(
    config: AzureSpeechAdapterConfig,
    dependencies: AzureSpeechAdapterDependencies = {},
  ) {
    this.config = config;
    this.fetchImpl = dependencies.fetchImpl ?? fetch;
    this.now = dependencies.now ?? (() => Date.now());
  }

  async assessSegment(
    input: SpeechSegmentInput,
  ): Promise<SpeechAssessmentCallResult> {
    throwIfCallerAborted(input.signal);
    const assessmentMode = input.assessmentMode ?? 'unscripted';
    const locale = input.locale ?? this.config.locale;
    const source: NormalizedSpeechEvidence['source'] = input.source ?? {
      kind: 'conversation',
      conversationSessionId: input.sessionId,
    };

    const buildInsufficient = (
      durationMs: number,
      providerRequestId: string | null,
      billed: boolean,
      usageExtra: Record<string, unknown> = {},
    ): SpeechAssessmentCallResult => ({
      evidence: {
        sessionId: input.sessionId,
        aiConfigurationVersionId: input.aiConfigurationVersionId,
        source,
        segmentNo: input.segmentNo,
        status: 'insufficient',
        provider: 'azure',
        actualModel: AZURE_SPEECH_ACTUAL_MODEL,
        locale,
        assessmentMode,
        metrics: {
          accuracyScore: null,
          fluencyScore: null,
          completenessScore: null,
          prosodyScore: null,
          pronunciationScore: null,
          words: [],
        },
        audioDurationMs: String(durationMs),
        failureCode: 'INSUFFICIENT_SPEECH',
      },
      providerRequestId,
      actualModel: AZURE_SPEECH_ACTUAL_MODEL,
      providerKind: 'live',
      usageMetrics: {
        audioDurationMs: durationMs,
        billed,
        ...usageExtra,
      },
    });

    const buildTechnicalFailed = (
      durationMs: number,
      failureCode: string,
      providerRequestId: string | null,
      usageExtra: Record<string, unknown> = {},
    ): SpeechAssessmentCallResult => ({
      evidence: {
        sessionId: input.sessionId,
        aiConfigurationVersionId: input.aiConfigurationVersionId,
        source,
        segmentNo: input.segmentNo,
        status: 'technical_failed',
        provider: 'azure',
        actualModel: AZURE_SPEECH_ACTUAL_MODEL,
        locale,
        assessmentMode,
        metrics: null,
        audioDurationMs: String(durationMs),
        failureCode,
      },
      providerRequestId,
      actualModel: AZURE_SPEECH_ACTUAL_MODEL,
      providerKind: 'live',
      usageMetrics: {
        audioDurationMs: durationMs,
        billed: false,
        ...usageExtra,
      },
    });

    if (input.pcmBytes.byteLength === 0) {
      return buildInsufficient(1, null, false);
    }

    const { wavBytes, durationMs } = ensureWavPayload(input);
    if (wavBytes.byteLength > AZURE_SPEECH_MAX_AUDIO_BYTES) {
      return buildTechnicalFailed(durationMs, 'SPEECH_AUDIO_TOO_LARGE', null);
    }

    const endpointUrl = resolveAzureSpeechEndpoint(
      this.config.region,
      this.config.endpoint,
      locale,
    );
    const timeoutMs = this.config.timeoutMs ?? AZURE_SPEECH_DEFAULT_TIMEOUT_MS;
    const startedAt = this.now();
    const timeoutSignal = AbortSignal.timeout(timeoutMs);
    const requestSignal = input.signal
      ? AbortSignal.any([input.signal, timeoutSignal])
      : timeoutSignal;

    let response: Response;
    try {
      const bodyBuffer = new ArrayBuffer(wavBytes.byteLength);
      new Uint8Array(bodyBuffer).set(wavBytes);
      response = await this.fetchImpl(endpointUrl, {
        method: 'POST',
        headers: {
          'Ocp-Apim-Subscription-Key': this.config.key,
          'Content-Type': `audio/wav; codecs=audio/pcm; samplerate=${input.sampleRateHz}`,
          Accept: 'application/json;text/xml',
          'Pronunciation-Assessment': buildPronunciationAssessmentHeader(input),
        },
        body: bodyBuffer,
        signal: requestSignal,
      });
    } catch (error) {
      throwIfCallerAborted(input.signal);
      const latencyMs = Math.max(0, this.now() - startedAt);
      const failureCode = isTimeoutError(error)
        ? 'SPEECH_PROVIDER_TIMEOUT'
        : 'SPEECH_PROVIDER_NETWORK_ERROR';
      return buildTechnicalFailed(durationMs, failureCode, null, { latencyMs });
    }

    throwIfCallerAborted(input.signal);
    const latencyMs = Math.max(0, this.now() - startedAt);
    const providerRequestId =
      response.headers.get('x-ms-request-id') ??
      response.headers.get('apim-request-id') ??
      null;

    if (!response.ok) {
      return buildTechnicalFailed(
        durationMs,
        mapHttpErrorCode(response.status),
        providerRequestId,
        { latencyMs, httpStatus: response.status },
      );
    }

    let rawText: string | null;
    try {
      rawText = await readBoundedText(
        response,
        AZURE_SPEECH_MAX_RESPONSE_BYTES,
      );
    } catch (error) {
      throwIfCallerAborted(input.signal);
      const failureCode = isTimeoutError(error)
        ? 'SPEECH_PROVIDER_TIMEOUT'
        : 'SPEECH_PROVIDER_MALFORMED_RESPONSE';
      return buildTechnicalFailed(durationMs, failureCode, providerRequestId, {
        latencyMs,
        httpStatus: response.status,
      });
    }

    throwIfCallerAborted(input.signal);
    if (rawText === null) {
      return buildTechnicalFailed(
        durationMs,
        'SPEECH_PROVIDER_MALFORMED_RESPONSE',
        providerRequestId,
        { latencyMs, httpStatus: response.status },
      );
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawText);
    } catch {
      return buildTechnicalFailed(
        durationMs,
        'SPEECH_PROVIDER_MALFORMED_RESPONSE',
        providerRequestId,
        { latencyMs, httpStatus: response.status },
      );
    }

    const root = asRecord(parsedJson);
    if (!root) {
      return buildTechnicalFailed(
        durationMs,
        'SPEECH_PROVIDER_MALFORMED_RESPONSE',
        providerRequestId,
        { latencyMs, httpStatus: response.status },
      );
    }

    const recognitionStatus =
      typeof root.RecognitionStatus === 'string'
        ? root.RecognitionStatus
        : 'Unknown';
    const providerDurationTicks =
      typeof root.Duration === 'number' &&
      Number.isFinite(root.Duration) &&
      root.Duration > 0
        ? Math.max(1, Math.round(root.Duration / 10_000))
        : durationMs;

    if (
      recognitionStatus === 'NoMatch' ||
      recognitionStatus === 'InitialSilenceTimeout' ||
      recognitionStatus === 'BabbleTimeout'
    ) {
      return buildInsufficient(providerDurationTicks, providerRequestId, true, {
        latencyMs,
        httpStatus: response.status,
        recognitionStatus,
      });
    }

    if (recognitionStatus !== 'Success') {
      return buildTechnicalFailed(
        providerDurationTicks,
        'SPEECH_PROVIDER_MALFORMED_RESPONSE',
        providerRequestId,
        { latencyMs, httpStatus: response.status, recognitionStatus },
      );
    }

    const nbest = Array.isArray(root.NBest) ? root.NBest : [];
    const firstNbest = nbest.length > 0 ? asRecord(nbest[0]) : null;
    if (!firstNbest) {
      return buildInsufficient(providerDurationTicks, providerRequestId, true, {
        latencyMs,
        httpStatus: response.status,
        recognitionStatus,
      });
    }

    const metrics = parseSpeechMetrics(firstNbest);
    if (!metrics) {
      return buildInsufficient(providerDurationTicks, providerRequestId, true, {
        latencyMs,
        httpStatus: response.status,
        recognitionStatus,
      });
    }

    return {
      evidence: {
        sessionId: input.sessionId,
        aiConfigurationVersionId: input.aiConfigurationVersionId,
        source,
        segmentNo: input.segmentNo,
        status: 'valid',
        provider: 'azure',
        actualModel: AZURE_SPEECH_ACTUAL_MODEL,
        locale,
        assessmentMode,
        metrics,
        audioDurationMs: String(providerDurationTicks),
        failureCode: null,
      },
      providerRequestId,
      actualModel: AZURE_SPEECH_ACTUAL_MODEL,
      providerKind: 'live',
      usageMetrics: {
        audioDurationMs: providerDurationTicks,
        billed: true,
        latencyMs,
        httpStatus: response.status,
        recognitionStatus,
      },
    };
  }
}
