import {
  AZURE_SPEECH_DEFAULT_TIMEOUT_MS,
  AZURE_SPEECH_MAX_AUDIO_BYTES,
  AZURE_SPEECH_MAX_RESPONSE_BYTES,
} from '../../../src/infrastructure/ai/speech/azure-speech-adapter';

export const FIXED_SESSION_ID = '01950000-0000-7000-8000-000000000101';
export const FIXED_CONFIG_ID = '01950000-0000-7000-8000-000000000202';
export const FIXED_ANSWER_ID = '01950000-0000-7000-8000-000000000303';
export const FIXED_ATTEMPT_ID = '01950000-0000-7000-8000-000000000404';

/** Documented server-side input audio contract observed in the current build. */
export const INPUT_AUDIO_CONTRACT = {
  container:
    'RIFF/WAVE, linear PCM (format tag 1); adapter wraps raw PCM16 when no RIFF/WAVE header is present',
  mimeTypes: [
    'audio/wav',
    'audio/x-wav',
    'audio/wave',
    'application/octet-stream',
  ],
  sampleRateHz: { min: 8_000, max: 96_000 },
  channels: [1, 2],
  bitsPerSample: [8, 16, 24, 32],
  maxUploadBytes: 10 * 1024 * 1024,
  maxAdapterAudioBytes: AZURE_SPEECH_MAX_AUDIO_BYTES,
  maxAdapterResponseBytes: AZURE_SPEECH_MAX_RESPONSE_BYTES,
  defaultTimeoutMs: AZURE_SPEECH_DEFAULT_TIMEOUT_MS,
  sourceKinds: ['conversation', 'activity_answer', 'vocab_attempt'],
  assessmentModes: ['unscripted', 'scripted'],
  filePath:
    'src/features/activity/audio-validation.ts; src/features/activity/activity-lifecycle.ts; src/features/vocab-focus/vocab-lifecycle.ts',
} as const;

export interface SyntheticWavOptions {
  sampleRateHz?: number;
  channels?: number;
  bitsPerSample?: 8 | 16 | 24 | 32;
  frames?: number;
  silence?: boolean;
  frequencyHz?: number;
  amplitude?: number;
}

function writeAscii(bytes: Uint8Array, offset: number, value: string): void {
  for (let i = 0; i < value.length; i += 1) {
    bytes[offset + i] = value.charCodeAt(i);
  }
}

/** Deterministic PCM16 synthetic audio fixture; no real speech or voice data. */
export function makeWav(options: SyntheticWavOptions = {}): Uint8Array {
  const sampleRateHz = options.sampleRateHz ?? 16_000;
  const channels = options.channels ?? 1;
  const bitsPerSample = options.bitsPerSample ?? 16;
  const frames = options.frames ?? sampleRateHz;
  const bytesPerSample = bitsPerSample / 8;
  const blockAlign = channels * bytesPerSample;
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
  view.setUint32(28, sampleRateHz * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeAscii(bytes, 36, 'data');
  view.setUint32(40, dataSize, true);

  const amplitude = options.amplitude ?? 0.25;
  const frequencyHz = options.frequencyHz ?? 220;
  for (let frame = 0; frame < frames; frame += 1) {
    // Deterministic phase; silence fixtures write exact zero samples.
    const sample = options.silence
      ? 0
      : Math.round(
          amplitude *
            Math.sin((2 * Math.PI * frequencyHz * frame) / sampleRateHz) *
            32767,
        );
    for (let channel = 0; channel < channels; channel += 1) {
      const offset = 44 + frame * blockAlign + channel * bytesPerSample;
      if (bitsPerSample === 16) view.setInt16(offset, sample, true);
      else if (bitsPerSample === 8)
        view.setUint8(offset, 128 + Math.round(sample / 256));
      else if (bitsPerSample === 24) {
        const int24 = sample << 8;
        bytes[offset] = int24 & 0xff;
        bytes[offset + 1] = (int24 >> 8) & 0xff;
        bytes[offset + 2] = (int24 >> 16) & 0xff;
      } else view.setInt32(offset, sample << 16, true);
    }
  }
  return bytes;
}

export function makeRawPcm16(sampleCount = 16_000): Uint8Array {
  const pcm = new Uint8Array(sampleCount * 2);
  const view = new DataView(pcm.buffer);
  for (let i = 0; i < sampleCount; i += 1) {
    view.setInt16(
      i * 2,
      Math.round(0.2 * Math.sin((2 * Math.PI * 220 * i) / 16_000) * 32767),
      true,
    );
  }
  return pcm;
}

export interface AudioFixtureCase {
  id: string;
  label: string;
  expectedValidWav: boolean;
  expectedStatus: 'valid_input' | 'rejected_input';
  mime: string;
  bytes: () => Uint8Array;
  note: string;
}

export const VALID_AUDIO_FIXTURES: readonly AudioFixtureCase[] = [
  {
    id: 'pcm16-mono-16k',
    label: '16 kHz mono 16-bit PCM WAV (1 s sine)',
    expectedValidWav: true,
    expectedStatus: 'valid_input',
    mime: 'audio/wav',
    bytes: () => makeWav({ frames: 16_000 }),
    note: 'Synthetic tone only; not speech or a pronunciation reference.',
  },
  {
    id: 'pcm16-stereo-48k',
    label: '48 kHz stereo 16-bit PCM WAV',
    expectedValidWav: true,
    expectedStatus: 'valid_input',
    mime: 'audio/x-wav',
    bytes: () => makeWav({ sampleRateHz: 48_000, channels: 2, frames: 4_800 }),
    note: ' stereo boundary accepted by parsePcmWavBytes',
  },
  {
    id: 'pcm24-mono-8k',
    label: '8 kHz mono 24-bit PCM WAV (minimum sample rate)',
    expectedValidWav: true,
    expectedStatus: 'valid_input',
    mime: 'audio/wave',
    bytes: () =>
      makeWav({ sampleRateHz: 8_000, bitsPerSample: 24, frames: 800 }),
    note: 'Minimum allowed sample rate boundary',
  },
  {
    id: 'pcm32-mono-96k',
    label: '96 kHz mono 32-bit PCM WAV (maximum sample rate)',
    expectedValidWav: true,
    expectedStatus: 'valid_input',
    mime: 'application/octet-stream',
    bytes: () =>
      makeWav({ sampleRateHz: 96_000, bitsPerSample: 32, frames: 960 }),
    note: 'Maximum allowed sample rate boundary',
  },
  {
    id: 'pcm8-mono-16k',
    label: '16 kHz mono 8-bit PCM WAV (minimum bit depth)',
    expectedValidWav: true,
    expectedStatus: 'valid_input',
    mime: 'audio/wav',
    bytes: () => makeWav({ bitsPerSample: 8, frames: 16_000 }),
    note: 'Minimum allowed bit-depth boundary; unsigned 8-bit PCM sine',
  },
];

/** Pinned SHA-256 digests guarding deterministic synthetic audio fixtures. */
export const GOLDEN_AUDIO_HASHES: Readonly<Record<string, string>> = {
  'pcm16-mono-16k':
    '3fed6d60af2a17721847d66f5e0882c2bd55e47f53ce03f999040b970d1b5ecc',
  'pcm16-stereo-48k':
    'f69484fbe484194537fd9bd317baf7388c35c8e58914179249e800ae75c3547f',
  'pcm24-mono-8k':
    'f5637a369f5fae450b1a5e7e47cda9b26e19eedfc3f152df0722d674a6096280',
  'pcm32-mono-96k':
    'c8e9189df243ecdcf8196a173550cdbc3000bbe6ab4af99e18ce315c8637922b',
  'pcm8-mono-16k':
    '068cec8fadf05095e82c832af1da44f119d23745d15ac6a61270681f5d8e2d7f',
};
