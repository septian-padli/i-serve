import { createHash } from 'node:crypto';
import type {
  TtsGeneratorPort,
  TtsSynthesisInput,
  TtsSynthesisResult,
} from './types';

function sha256Hex(data: string | Uint8Array): string {
  return createHash('sha256').update(data).digest('hex');
}

export const DEFAULT_TTS_VOICE_KEY = 'synthetic-en-us-neutral';

/** Canonical digest binding an asset to the exact text and generator intent. */
export function computeTtsSourceDigest(input: TtsSynthesisInput): string {
  return sha256Hex(
    JSON.stringify({
      text: input.text,
      kind: input.kind,
      voiceKey: input.voiceKey ?? DEFAULT_TTS_VOICE_KEY,
    }),
  );
}

/** Builds a valid deterministic 16kHz 16-bit mono PCM WAV buffer. */
function buildDeterministicWav(seedText: string): Uint8Array {
  const sampleRate = 16_000;
  const durationSamples = 1600; // 100ms
  const dataBytes = durationSamples * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);

  const writeAscii = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i += 1) {
      view.setUint8(offset + i, value.charCodeAt(i));
    }
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(36, 'data');
  view.setUint32(40, dataBytes, true);

  const hash = createHash('sha256').update(seedText).digest();
  for (let i = 0; i < durationSamples; i += 1) {
    const sample = ((hash[i % hash.length] ?? 0) - 128) * 64;
    view.setInt16(44 + i * 2, sample, true);
  }

  return new Uint8Array(buffer);
}

/**
 * Deterministic mock TTS generator producing valid WAV bytes and explicit
 * synthetic provenance. Selected when `AI_TTS_MODE=mock` (the default).
 */
export class MockTtsGenerator implements TtsGeneratorPort {
  identity(input: TtsSynthesisInput) {
    return {
      provider: 'mock-tts',
      model: 'mock-tts-v1',
      voiceKey: input.voiceKey ?? DEFAULT_TTS_VOICE_KEY,
      locale: 'en-US',
      format: 'audio/wav',
      revision: 'mock-tts-deterministic-v1',
      settings: {
        canonicalSource: ['text', 'kind', 'voiceKey'],
        output: 'pcm-wav',
      },
    };
  }

  async synthesize(input: TtsSynthesisInput): Promise<TtsSynthesisResult> {
    const voiceKey = input.voiceKey ?? DEFAULT_TTS_VOICE_KEY;
    const canonicalSource = JSON.stringify({
      text: input.text,
      kind: input.kind,
      voiceKey,
    });
    const sourceDigest = computeTtsSourceDigest(input);
    const audioBytes = buildDeterministicWav(canonicalSource);
    const sha256 = sha256Hex(audioBytes);

    return {
      audioBytes,
      contentType: 'audio/wav',
      sha256,
      sourceDigest,
      generationMetadata: {
        synthetic: true,
        provider: 'mock-tts',
        model: 'mock-tts-v1',
        voiceKey,
        kind: input.kind,
        textLength: input.text.length,
      },
    };
  }
}
