import {
  speechMetricsSchema,
  type NormalizedSpeechEvidence,
  type SpeechMetrics,
} from '../../../src/contracts/dto';
import {
  computeAudioSha256Hex,
  parsePcmWavBytes,
  type VerifiedPcmWav,
} from '../../../src/features/activity/audio-validation';
import {
  decideVocabAssessment,
  type VocabAssessmentDecision,
} from '../../../src/features/vocab-focus/vocab-scoring';

export const SYNTHETIC_AUDIO_SAMPLE_RATE_HZ = 16_000;
export const SYNTHETIC_AUDIO_CHANNELS = 1;

export interface SyntheticPcmWavOptions {
  durationMs: number;
  seed: number;
  sampleRateHz?: number;
  channels?: number;
}

export interface SyntheticPcmWavResult {
  bytes: Uint8Array;
  durationMs: number;
  sampleRateHz: number;
  channels: number;
  sha256: string;
  verified: VerifiedPcmWav;
}

function writeAscii(bytes: Uint8Array, offset: number, value: string): void {
  for (let index = 0; index < value.length; index += 1) {
    bytes[offset + index] = value.charCodeAt(index);
  }
}

/**
 * Deterministic local PCM WAV tone for synthetic Student evidence. It is not a
 * participant recording and is never paired with provider provenance.
 */
export function generateSyntheticPcmWav(
  options: SyntheticPcmWavOptions,
): SyntheticPcmWavResult {
  const sampleRateHz = options.sampleRateHz ?? SYNTHETIC_AUDIO_SAMPLE_RATE_HZ;
  const channels = options.channels ?? SYNTHETIC_AUDIO_CHANNELS;
  if (
    !Number.isFinite(options.durationMs) ||
    options.durationMs <= 0 ||
    !Number.isInteger(options.durationMs)
  ) {
    throw new Error('Synthetic WAV durationMs must be a positive integer');
  }
  if (
    !Number.isInteger(sampleRateHz) ||
    sampleRateHz < 8_000 ||
    sampleRateHz > 96_000
  ) {
    throw new Error(
      'Synthetic WAV sampleRateHz is outside the supported range',
    );
  }
  if (!Number.isInteger(channels) || channels < 1 || channels > 2) {
    throw new Error('Synthetic WAV channels must be 1 or 2');
  }

  const frames = Math.max(
    1,
    Math.round((sampleRateHz * options.durationMs) / 1000),
  );
  const blockAlign = channels * 2;
  const byteRate = sampleRateHz * blockAlign;
  const dataSize = frames * blockAlign;
  const bytes = new Uint8Array(44 + dataSize);
  const view = new DataView(bytes.buffer);

  writeAscii(bytes, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(bytes, 8, 'WAVE');
  writeAscii(bytes, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRateHz, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeAscii(bytes, 36, 'data');
  view.setUint32(40, dataSize, true);

  const frequencyHz = 220 + ((Math.abs(options.seed) * 37) % 440);
  const phase = ((Math.abs(options.seed) % 17) / 17) * Math.PI;
  const amplitude = 6_000 + ((Math.abs(options.seed) * 13) % 4_000);
  let offset = 44;
  for (let frame = 0; frame < frames; frame += 1) {
    const timeSec = frame / sampleRateHz;
    for (let channel = 0; channel < channels; channel += 1) {
      const sample = Math.round(
        Math.sin(2 * Math.PI * frequencyHz * timeSec + phase + channel * 0.4) *
          amplitude,
      );
      view.setInt16(offset, sample, true);
      offset += 2;
    }
  }

  const verified = parsePcmWavBytes(bytes);
  if (!verified.ok) {
    throw new Error(`Generated synthetic WAV is invalid: ${verified.reason}`);
  }
  return {
    bytes,
    durationMs: verified.durationMs,
    sampleRateHz: verified.sampleRateHz,
    channels: verified.channels,
    sha256: computeAudioSha256Hex(bytes),
    verified,
  };
}

/** Matches the lifecycle decimal formatting for attempt/item scores. */
export function formatDecimalScore(value: number): string {
  if (!Number.isFinite(value) || value < 0) return '0';
  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded)
    ? String(rounded)
    : rounded.toFixed(2).replace(/\.?0+$/, '');
}

export interface SyntheticSpeechMetricsInput {
  seed: number;
  pronunciationScore: number;
  referenceText?: string;
}

function boundedMetric(value: number): string {
  return formatDecimalScore(Math.min(100, Math.max(0, value)));
}

/**
 * Normalized mock speech metrics in the canonical DTO shape. Values are
 * deterministic fixture measurements used only by local synthetic scoring.
 */
export function syntheticSpeechMetrics(
  input: SyntheticSpeechMetricsInput,
): SpeechMetrics {
  const pronunciation = Math.min(
    100,
    Math.max(0, Math.round(input.pronunciationScore * 100) / 100),
  );
  const seed = Math.abs(Math.trunc(input.seed));
  const accuracy = Math.min(
    100,
    Math.max(0, pronunciation + ((seed * 5) % 7) - 3),
  );
  const fluency = Math.min(
    100,
    Math.max(0, pronunciation + ((seed * 7) % 9) - 4),
  );
  const completeness = Math.min(
    100,
    Math.max(0, pronunciation + ((seed * 11) % 5) - 2),
  );
  const prosody = Math.min(
    100,
    Math.max(0, pronunciation + ((seed * 3) % 9) - 4),
  );
  const referenceWord =
    input.referenceText?.trim().split(/\s+/)[0] ?? 'synthetic';
  const word = referenceWord.length > 0 ? referenceWord : 'synthetic';
  return speechMetricsSchema.parse({
    accuracyScore: boundedMetric(accuracy),
    fluencyScore: boundedMetric(fluency),
    completenessScore: boundedMetric(completeness),
    prosodyScore: boundedMetric(prosody),
    pronunciationScore: boundedMetric(pronunciation),
    words: [
      {
        word,
        accuracyScore: boundedMetric(Math.max(0, accuracy - 1)),
        phonemes: [
          {
            phoneme: word[0]?.toLowerCase() ?? 's',
            accuracyScore: boundedMetric(Math.max(0, accuracy + 1)),
          },
        ],
      },
    ],
  });
}

/**
 * Feeds normalized mock metrics through the existing provisional vocabulary
 * decision service. The temporary value is never persisted as provider
 * provenance; only the derived item attempt score/outcome is stored.
 */
export function decideSyntheticVocabAssessment(input: {
  status?: NormalizedSpeechEvidence['status'];
  metrics: SpeechMetrics | null;
  failureCode?: string | null;
}): VocabAssessmentDecision {
  const status = input.status ?? 'valid';
  const ephemeral = {
    status,
    metrics: status === 'valid' ? input.metrics : null,
    failureCode: input.failureCode ?? null,
  } as unknown as NormalizedSpeechEvidence;
  return decideVocabAssessment(ephemeral);
}
