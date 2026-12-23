import {
  isWavMimeType,
  parsePcmWavBytes,
  type WavValidationResult,
} from '../../../src/features/activity/audio-validation';
import {
  AZURE_SPEECH_MAX_AUDIO_BYTES,
  AZURE_SPEECH_MAX_RESPONSE_BYTES,
} from '../../../src/infrastructure/ai/speech/azure-speech-adapter';
import type { SpeechSegmentInput } from '../../../src/infrastructure/ai/speech/types';
import {
  FIXED_ANSWER_ID,
  FIXED_ATTEMPT_ID,
  FIXED_CONFIG_ID,
  FIXED_SESSION_ID,
  VALID_AUDIO_FIXTURES,
  makeRawPcm16,
  makeWav,
} from './fixtures';

export const INVALID_AUDIO_FIXTURES = [
  {
    id: 'empty-bytes',
    label: 'Empty payload',
    mime: 'audio/wav',
    bytes: () => new Uint8Array(0),
    reason: 'WAV payload is shorter than a valid header',
  },
  {
    id: 'truncated-header',
    label: 'Truncated WAV header',
    mime: 'audio/wav',
    bytes: () => makeWav({ frames: 100 }).subarray(0, 30),
    reason: 'WAV payload is shorter than a valid header',
  },
  {
    id: 'not-riff',
    label: 'Malformed container (not RIFF/WAVE)',
    mime: 'audio/wav',
    bytes: () => {
      const bytes = makeWav({ frames: 100 });
      bytes[0] = 0x58;
      return bytes;
    },
    reason: 'Not a RIFF/WAVE container',
  },
  {
    id: 'riff-size-mismatch',
    label: 'Declared RIFF size mismatch',
    mime: 'audio/wav',
    bytes: () => {
      const bytes = makeWav({ frames: 100 });
      new DataView(bytes.buffer).setUint32(4, 999, true);
      return bytes;
    },
    reason: 'RIFF declared size does not match submitted byte length',
  },
  {
    id: 'empty-data-chunk',
    label: 'Silent/empty data chunk (no audio frames)',
    mime: 'audio/wav',
    bytes: () => {
      const bytes = makeWav({ frames: 0 });
      return bytes;
    },
    reason: 'WAV data chunk is empty',
  },
  {
    id: 'zero-valued-silence',
    label: 'Full zero-sample silence (WAV structurally valid)',
    mime: 'audio/wav',
    bytes: () => makeWav({ frames: 16_000, silence: true }),
    reason: null,
  },
  {
    id: 'sample-rate-too-low',
    label: 'Unsupported sample rate (4 kHz)',
    mime: 'audio/wav',
    bytes: () => makeWav({ sampleRateHz: 4_000, frames: 400 }),
    reason: 'WAV sample rate is out of range',
  },
  {
    id: 'sample-rate-too-high',
    label: 'Unsupported sample rate (128 kHz)',
    mime: 'audio/wav',
    bytes: () => makeWav({ sampleRateHz: 128_000, frames: 1_280 }),
    reason: 'WAV sample rate is out of range',
  },
  {
    id: 'unsupported-channels',
    label: 'Unsupported channel count (3 channels)',
    mime: 'audio/wav',
    bytes: () => makeWav({ channels: 3, frames: 100 }),
    reason: 'WAV channels must be mono or stereo',
  },
  {
    id: 'unsupported-bit-depth',
    label: 'Unsupported bit depth (12-bit)',
    mime: 'audio/wav',
    bytes: () => makeWav({ frames: 100 }).map((v, i) => (i === 34 ? 12 : v)),
    reason: 'WAV bit depth is unsupported',
  },
  {
    id: 'non-pcm-format',
    label: 'Non-linear-PCM WAV format tag',
    mime: 'audio/wav',
    bytes: () => {
      const bytes = makeWav({ frames: 100 });
      new DataView(bytes.buffer).setUint16(20, 3, true);
      return bytes;
    },
    reason: 'Only linear PCM WAV is supported',
  },
  {
    id: 'oversize-upload',
    label: 'Oversize WAV payload (> 10 MiB)',
    mime: 'audio/wav',
    bytes: () => new Uint8Array(AZURE_SPEECH_MAX_AUDIO_BYTES + 44),
    reason: 'Audio upload exceeds maximum allowed byte size',
  },
  {
    id: 'unsupported-mime',
    label: 'Unsupported media type (audio/mpeg)',
    mime: 'audio/mpeg',
    bytes: () => makeWav({ frames: 100 }),
    reason: 'Unsupported audio media type',
  },
] as const;

export interface ResponseCase {
  id: string;
  label: string;
  body: () => string;
  status: number;
  headers?: Record<string, string>;
  expectedStatus: 'valid' | 'insufficient' | 'technical_failed';
  expectedFailureCode: string | null;
}

function validAzureJson(score: number): string {
  return JSON.stringify({
    RecognitionStatus: 'Success',
    Duration: 1_000_000,
    NBest: [
      {
        AccuracyScore: score,
        FluencyScore: 80,
        CompletenessScore: 95,
        ProsodyScore: 78.5,
        PronunciationScore: score,
        PronScore: score,
        Words: [
          {
            Word: 'welcome',
            AccuracyScore: score,
            Phonemes: [{ Phoneme: 'w', AccuracyScore: score }],
          },
        ],
      },
    ],
  });
}

export const RESPONSE_FIXTURES: readonly ResponseCase[] = [
  {
    id: 'valid-nested',
    label: 'Valid nested PronunciationAssessment response',
    status: 200,
    headers: { 'x-ms-request-id': 'fix-req-valid' },
    body: () =>
      JSON.stringify({
        RecognitionStatus: 'Success',
        Duration: 1_500_000,
        NBest: [
          {
            PronunciationAssessment: {
              AccuracyScore: 88.456,
              FluencyScore: 82.1,
              CompletenessScore: 95,
              ProsodyScore: 84,
              PronScore: 86.2,
            },
            Words: [
              {
                Word: 'welcome',
                PronunciationAssessment: { AccuracyScore: 90 },
                Phonemes: [
                  {
                    Phoneme: 'w',
                    PronunciationAssessment: { AccuracyScore: 92 },
                  },
                ],
              },
            ],
          },
        ],
      }),
    expectedStatus: 'valid',
    expectedFailureCode: null,
  },
  {
    id: 'valid-genuine-zero',
    label: 'Valid response with genuine numeric zero score',
    status: 200,
    body: () => validAzureJson(0),
    expectedStatus: 'valid',
    expectedFailureCode: null,
  },
  {
    id: 'missing-all-metrics',
    label: 'Success with missing PronunciationAssessment fields',
    status: 200,
    body: () =>
      JSON.stringify({
        RecognitionStatus: 'Success',
        Duration: 1_000_000,
        NBest: [{}],
      }),
    expectedStatus: 'insufficient',
    expectedFailureCode: 'INSUFFICIENT_SPEECH',
  },
  {
    id: 'empty-nbest',
    label: 'Success with empty NBest',
    status: 200,
    body: () =>
      JSON.stringify({
        RecognitionStatus: 'Success',
        Duration: 1_000_000,
        NBest: [],
      }),
    expectedStatus: 'insufficient',
    expectedFailureCode: 'INSUFFICIENT_SPEECH',
  },
  {
    id: 'no-match',
    label: 'RecognitionStatus=NoMatch',
    status: 200,
    body: () => JSON.stringify({ RecognitionStatus: 'NoMatch' }),
    expectedStatus: 'insufficient',
    expectedFailureCode: 'INSUFFICIENT_SPEECH',
  },
  {
    id: 'initial-silence-timeout',
    label: 'RecognitionStatus=InitialSilenceTimeout',
    status: 200,
    body: () => JSON.stringify({ RecognitionStatus: 'InitialSilenceTimeout' }),
    expectedStatus: 'insufficient',
    expectedFailureCode: 'INSUFFICIENT_SPEECH',
  },
  {
    id: 'babble-timeout',
    label: 'RecognitionStatus=BabbleTimeout',
    status: 200,
    body: () => JSON.stringify({ RecognitionStatus: 'BabbleTimeout' }),
    expectedStatus: 'insufficient',
    expectedFailureCode: 'INSUFFICIENT_SPEECH',
  },
  {
    id: 'malformed-json',
    label: 'Malformed JSON body',
    status: 200,
    body: () => '{not-json',
    expectedStatus: 'technical_failed',
    expectedFailureCode: 'SPEECH_PROVIDER_MALFORMED_RESPONSE',
  },
  {
    id: 'array-root',
    label: 'Malformed shape (JSON array root)',
    status: 200,
    body: () => '[]',
    expectedStatus: 'technical_failed',
    expectedFailureCode: 'SPEECH_PROVIDER_MALFORMED_RESPONSE',
  },
  {
    id: 'unknown-recognition-status',
    label: 'Unknown RecognitionStatus',
    status: 200,
    body: () => JSON.stringify({ RecognitionStatus: 'SomethingElse' }),
    expectedStatus: 'technical_failed',
    expectedFailureCode: 'SPEECH_PROVIDER_MALFORMED_RESPONSE',
  },
  {
    id: 'malformed-metric-types',
    label:
      'Malformed metric field types (strings, objects, booleans, negative)',
    status: 200,
    body: () =>
      JSON.stringify({
        RecognitionStatus: 'Success',
        Duration: 1_000_000,
        NBest: [
          {
            PronunciationAssessment: {
              AccuracyScore: '88.5',
              FluencyScore: { value: 90 },
              CompletenessScore: true,
              ProsodyScore: -1,
              PronScore: [],
            },
            Words: [
              {
                Word: 'welcome',
                AccuracyScore: 'NaN',
                Phonemes: [{ Phoneme: 'w', AccuracyScore: {} }],
              },
            ],
          },
        ],
      }),
    expectedStatus: 'insufficient',
    expectedFailureCode: 'INSUFFICIENT_SPEECH',
  },
  {
    id: 'out-of-range-metric',
    label: 'Out-of-range numeric metric (140)',
    status: 200,
    body: () => validAzureJson(140),
    expectedStatus: 'valid',
    expectedFailureCode: null,
  },
  {
    id: 'nan-metric',
    label: 'Non-finite metric (string "NaN")',
    status: 200,
    body: () =>
      JSON.stringify({
        RecognitionStatus: 'Success',
        Duration: 1_000_000,
        NBest: [{ PronunciationAssessment: { PronScore: 'NaN' } }],
      }),
    expectedStatus: 'insufficient',
    expectedFailureCode: 'INSUFFICIENT_SPEECH',
  },
  {
    id: 'http-401',
    label: 'HTTP 401 authentication failure',
    status: 401,
    body: () => 'synthetic-unauthorized-response',
    expectedStatus: 'technical_failed',
    expectedFailureCode: 'SPEECH_PROVIDER_AUTH_FAILED',
  },
  {
    id: 'http-429',
    label: 'HTTP 429 throttling',
    status: 429,
    body: () => 'rate limited',
    expectedStatus: 'technical_failed',
    expectedFailureCode: 'SPEECH_PROVIDER_RATE_LIMITED',
  },
  {
    id: 'http-503',
    label: 'HTTP 503 provider unavailable',
    status: 503,
    body: () => 'unavailable',
    expectedStatus: 'technical_failed',
    expectedFailureCode: 'SPEECH_PROVIDER_UNAVAILABLE',
  },
  {
    id: 'oversize-response',
    label: 'Response body exceeding 4 MiB limit',
    status: 200,
    body: () => 'x'.repeat(AZURE_SPEECH_MAX_RESPONSE_BYTES + 10),
    expectedStatus: 'technical_failed',
    expectedFailureCode: 'SPEECH_PROVIDER_MALFORMED_RESPONSE',
  },
];

export function makeSegmentInput(
  overrides: Partial<SpeechSegmentInput> = {},
): SpeechSegmentInput {
  return {
    sessionId: FIXED_SESSION_ID,
    aiConfigurationVersionId: FIXED_CONFIG_ID,
    segmentNo: 1,
    startMs: 0,
    endMs: 1000,
    sampleRateHz: 16_000,
    channels: 1,
    pcmBytes: makeWav({ frames: 16_000 }),
    ...overrides,
  };
}

export function validateUploadInput(
  bytes: Uint8Array,
  mime: string,
): {
  accepted: boolean;
  wav: WavValidationResult | null;
  reason: string | null;
} {
  if (!isWavMimeType(mime)) {
    return {
      accepted: false,
      wav: null,
      reason: 'Unsupported audio media type',
    };
  }
  if (bytes.byteLength > AZURE_SPEECH_MAX_AUDIO_BYTES) {
    return {
      accepted: false,
      wav: null,
      reason: 'Audio upload exceeds maximum allowed byte size',
    };
  }
  const wav = parsePcmWavBytes(bytes);
  return { accepted: wav.ok, wav, reason: wav.ok ? null : wav.reason };
}

export {
  makeRawPcm16,
  makeWav,
  VALID_AUDIO_FIXTURES,
  FIXED_ANSWER_ID,
  FIXED_ATTEMPT_ID,
};
