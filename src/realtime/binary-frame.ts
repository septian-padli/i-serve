import type { RawData } from 'ws';

export const BINARY_PROTOCOL_VERSION = 1;
export const BINARY_HEADER_BYTES = 25;

export interface BinaryAudioFrame {
  protocolVersion: number;
  audioSequence: bigint;
  playbackGeneration: bigint;
  captureOffsetMs: bigint;
  payload: Uint8Array;
}

export type ParseBinaryFrameResult =
  { ok: true; frame: BinaryAudioFrame } | { ok: false; reason: string };

export function rawDataToUint8Array(data: RawData): Uint8Array {
  if (Array.isArray(data)) {
    const total = data.reduce((sum, chunk) => sum + chunk.byteLength, 0);
    const merged = new Uint8Array(total);
    let offset = 0;
    for (const chunk of data) {
      merged.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return merged;
  }
  if (data instanceof ArrayBuffer) {
    return new Uint8Array(data);
  }
  return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
}

export function frameByteLength(data: RawData): number {
  if (Array.isArray(data)) {
    return data.reduce((total, chunk) => total + chunk.byteLength, 0);
  }
  return data.byteLength;
}

/**
 * Decodes the 25-byte big-endian binary audio frame specified in
 * `docs/contracts/realtime/conversation.yaml`.
 */
export function parseBinaryAudioFrame(raw: Uint8Array): ParseBinaryFrameResult {
  if (raw.byteLength <= BINARY_HEADER_BYTES) {
    return {
      ok: false,
      reason:
        'Binary audio frame must include 25-byte header and nonempty payload',
    };
  }

  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const protocolVersion = view.getUint8(0);
  if (protocolVersion !== BINARY_PROTOCOL_VERSION) {
    return {
      ok: false,
      reason: `Unsupported binary protocolVersion: ${protocolVersion}`,
    };
  }

  const audioSequence = view.getBigUint64(1, false);
  if (audioSequence < 1n) {
    return {
      ok: false,
      reason: 'audioSequence must start at 1',
    };
  }

  const playbackGeneration = view.getBigUint64(9, false);
  const captureOffsetMs = view.getBigUint64(17, false);
  const payload = raw.subarray(BINARY_HEADER_BYTES);

  return {
    ok: true,
    frame: {
      protocolVersion,
      audioSequence,
      playbackGeneration,
      captureOffsetMs,
      payload,
    },
  };
}

export function encodeBinaryAudioFrame(frame: {
  protocolVersion?: number;
  audioSequence: bigint;
  playbackGeneration: bigint;
  captureOffsetMs: bigint;
  payload: Uint8Array;
}): Uint8Array {
  if (frame.payload.byteLength === 0) {
    throw new Error('Binary audio payload must be nonempty');
  }
  if (frame.audioSequence < 1n) {
    throw new Error('audioSequence must be >= 1');
  }

  const out = new Uint8Array(BINARY_HEADER_BYTES + frame.payload.byteLength);
  const view = new DataView(out.buffer, out.byteOffset, out.byteLength);
  view.setUint8(0, frame.protocolVersion ?? BINARY_PROTOCOL_VERSION);
  view.setBigUint64(1, frame.audioSequence, false);
  view.setBigUint64(9, frame.playbackGeneration, false);
  view.setBigUint64(17, frame.captureOffsetMs, false);
  out.set(frame.payload, BINARY_HEADER_BYTES);
  return out;
}
