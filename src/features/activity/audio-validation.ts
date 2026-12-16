import { createHash } from 'node:crypto';

export function computeAudioSha256Hex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

/**
 * Strict server-side validation for PCM WAV evidence. The browser records
 * through MediaRecorder and converts its output to PCM WAV before upload, so
 * every accepted spoken answer carries a self-describing, measurable payload.
 */
export interface VerifiedPcmWav {
  ok: true;
  durationMs: number;
  sampleRateHz: number;
  channels: number;
  bitsPerSample: number;
  dataSize: number;
}

export type WavValidationResult =
  VerifiedPcmWav | { ok: false; reason: string };

const MIN_SAMPLE_RATE = 8_000;
const MAX_SAMPLE_RATE = 96_000;
const ALLOWED_BITS = new Set([8, 16, 24, 32]);
const WAV_MIME_TYPES = new Set([
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
  'application/octet-stream',
]);

export function isWavMimeType(mime: string): boolean {
  return WAV_MIME_TYPES.has(mime);
}

function ascii(bytes: Uint8Array, offset: number, length: number): string {
  return String.fromCharCode(...bytes.subarray(offset, offset + length));
}

export function parsePcmWavBytes(bytes: Uint8Array): WavValidationResult {
  if (bytes.byteLength < 44) {
    return { ok: false, reason: 'WAV payload is shorter than a valid header' };
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (ascii(bytes, 0, 4) !== 'RIFF' || ascii(bytes, 8, 4) !== 'WAVE') {
    return { ok: false, reason: 'Not a RIFF/WAVE container' };
  }
  const riffSize = view.getUint32(4, true);
  if (riffSize + 8 !== bytes.byteLength) {
    return {
      ok: false,
      reason: 'RIFF declared size does not match submitted byte length',
    };
  }

  let fmt: {
    channels: number;
    sampleRate: number;
    bitsPerSample: number;
    blockAlign: number;
  } | null = null;
  let dataSize = 0;
  let offset = 12;
  while (offset < bytes.byteLength) {
    if (offset + 8 > bytes.byteLength) {
      return { ok: false, reason: 'Truncated WAV chunk header' };
    }
    const chunkId = ascii(bytes, offset, 4);
    const chunkSize = view.getUint32(offset + 4, true);
    const chunkStart = offset + 8;
    const chunkEnd = chunkStart + chunkSize;
    if (chunkSize > bytes.byteLength || chunkEnd > bytes.byteLength) {
      return { ok: false, reason: `WAV chunk ${chunkId} exceeds payload` };
    }
    if (chunkId === 'fmt ') {
      if (fmt !== null) {
        return { ok: false, reason: 'Duplicate fmt chunk' };
      }
      if (chunkSize < 16) {
        return { ok: false, reason: 'fmt chunk is too short' };
      }
      const audioFormat = view.getUint16(chunkStart, true);
      const channels = view.getUint16(chunkStart + 2, true);
      const sampleRate = view.getUint32(chunkStart + 4, true);
      const byteRate = view.getUint32(chunkStart + 8, true);
      const blockAlign = view.getUint16(chunkStart + 12, true);
      const bitsPerSample = view.getUint16(chunkStart + 14, true);
      if (audioFormat !== 1) {
        return { ok: false, reason: 'Only linear PCM WAV is supported' };
      }
      if (channels < 1 || channels > 2) {
        return { ok: false, reason: 'WAV channels must be mono or stereo' };
      }
      if (sampleRate < MIN_SAMPLE_RATE || sampleRate > MAX_SAMPLE_RATE) {
        return { ok: false, reason: 'WAV sample rate is out of range' };
      }
      if (!ALLOWED_BITS.has(bitsPerSample)) {
        return { ok: false, reason: 'WAV bit depth is unsupported' };
      }
      const expectedBlockAlign = channels * (bitsPerSample / 8);
      if (blockAlign !== expectedBlockAlign) {
        return { ok: false, reason: 'WAV block alignment is inconsistent' };
      }
      if (byteRate !== sampleRate * blockAlign) {
        return { ok: false, reason: 'WAV byte rate is inconsistent' };
      }
      fmt = { channels, sampleRate, bitsPerSample, blockAlign };
    } else if (chunkId === 'data') {
      if (fmt === null) {
        return { ok: false, reason: 'data chunk precedes fmt chunk' };
      }
      if (dataSize > 0) {
        return { ok: false, reason: 'Duplicate data chunk' };
      }
      if (chunkSize === 0) {
        return { ok: false, reason: 'WAV data chunk is empty' };
      }
      if (chunkSize % fmt.blockAlign !== 0) {
        return { ok: false, reason: 'WAV data size is not frame aligned' };
      }
      dataSize = chunkSize;
    }
    offset = chunkEnd + (chunkSize % 2);
    if (offset > bytes.byteLength) {
      return { ok: false, reason: 'WAV chunk padding exceeds payload' };
    }
  }

  if (fmt === null || dataSize === 0) {
    return { ok: false, reason: 'WAV fmt or data chunk is missing' };
  }
  const byteRate = fmt.sampleRate * fmt.blockAlign;
  const durationMs = Math.round((dataSize / byteRate) * 1000);
  if (!Number.isFinite(durationMs) || durationMs <= 0) {
    return { ok: false, reason: 'WAV duration could not be established' };
  }
  return {
    ok: true,
    durationMs,
    sampleRateHz: fmt.sampleRate,
    channels: fmt.channels,
    bitsPerSample: fmt.bitsPerSample,
    dataSize,
  };
}
