import { describe, expect, test } from 'bun:test';
import { isWavMimeType, parsePcmWavBytes } from './audio-validation';

function makeWav(
  durationMs: number,
  options: {
    sampleRate?: number;
    channels?: number;
    bitsPerSample?: number;
  } = {},
): Uint8Array {
  const sampleRate = options.sampleRate ?? 16_000;
  const channels = options.channels ?? 1;
  const bitsPerSample = options.bitsPerSample ?? 16;
  const blockAlign = channels * (bitsPerSample / 8);
  const frames = Math.max(1, Math.floor((sampleRate * durationMs) / 1000));
  const dataSize = frames * blockAlign;
  const bytes = new Uint8Array(44 + dataSize);
  const view = new DataView(bytes.buffer);
  const write = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i += 1) {
      view.setUint8(offset + i, text.charCodeAt(i));
    }
  };
  write(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  write(8, 'WAVE');
  write(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  write(36, 'data');
  view.setUint32(40, dataSize, true);
  return bytes;
}

describe('PCM WAV server validation', () => {
  test('accepts a valid PCM WAV and derives its duration and format', () => {
    const parsed = parsePcmWavBytes(makeWav(400));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.durationMs).toBe(400);
    expect(parsed.sampleRateHz).toBe(16_000);
    expect(parsed.channels).toBe(1);
    expect(parsed.bitsPerSample).toBe(16);
  });

  test('accepts valid stereo PCM WAV metadata', () => {
    const parsed = parsePcmWavBytes(
      makeWav(250, { sampleRate: 48_000, channels: 2 }),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.channels).toBe(2);
    expect(parsed.sampleRateHz).toBe(48_000);
    expect(parsed.durationMs).toBe(250);
  });

  test('rejects arbitrary bytes labelled as WAV', () => {
    const bytes = new TextEncoder().encode('not really a wav payload');
    expect(parsePcmWavBytes(bytes).ok).toBe(false);
  });

  test('rejects truncated and mismatched RIFF lengths', () => {
    const valid = makeWav(400);
    const truncated = valid.slice(0, valid.byteLength - 100);
    expect(parsePcmWavBytes(truncated).ok).toBe(false);
    const appended = new Uint8Array(valid.byteLength + 4);
    appended.set(valid);
    expect(parsePcmWavBytes(appended).ok).toBe(false);
  });

  test('rejects empty data chunks and non-PCM formats', () => {
    const empty = makeWav(400);
    const view = new DataView(empty.buffer);
    view.setUint32(4, 36, true);
    view.setUint32(40, 0, true);
    expect(parsePcmWavBytes(empty.slice(0, 44)).ok).toBe(false);

    const nonPcm = makeWav(400);
    new DataView(nonPcm.buffer).setUint16(20, 3, true);
    expect(parsePcmWavBytes(nonPcm).ok).toBe(false);
  });

  test('rejects inconsistent byte rate or block alignment', () => {
    const badRate = makeWav(400);
    new DataView(badRate.buffer).setUint32(28, 1234, true);
    expect(parsePcmWavBytes(badRate).ok).toBe(false);

    const badAlign = makeWav(400);
    new DataView(badAlign.buffer).setUint16(32, 4, true);
    expect(parsePcmWavBytes(badAlign).ok).toBe(false);
  });

  test('rejects unsupported MIME labels and byte sizes not frame aligned', () => {
    expect(isWavMimeType('audio/wav')).toBe(true);
    expect(isWavMimeType('audio/webm')).toBe(false);
    const wav = makeWav(400);
    const badDataSize = new Uint8Array(wav.byteLength - 1);
    badDataSize.set(wav.subarray(0, badDataSize.byteLength));
    new DataView(badDataSize.buffer).setUint32(
      4,
      badDataSize.byteLength - 8,
      true,
    );
    new DataView(badDataSize.buffer).setUint32(
      40,
      badDataSize.byteLength - 44,
      true,
    );
    expect(parsePcmWavBytes(badDataSize).ok).toBe(false);
  });
});
