import { describe, expect, test } from 'bun:test';
import {
  BINARY_HEADER_BYTES,
  encodeBinaryAudioFrame,
  parseBinaryAudioFrame,
} from '../../src/realtime/binary-frame';

describe('25-byte big-endian binary audio framing', () => {
  test('round-trips a valid student input audio frame', () => {
    const payload = new Uint8Array([1, 2, 3, 4, 5, 6]);
    const encoded = encodeBinaryAudioFrame({
      audioSequence: 42n,
      playbackGeneration: 0n,
      captureOffsetMs: 1250n,
      payload,
    });

    expect(encoded.byteLength).toBe(BINARY_HEADER_BYTES + payload.byteLength);
    expect(encoded[0]).toBe(1);

    const decoded = parseBinaryAudioFrame(encoded);
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) return;
    expect(decoded.frame.protocolVersion).toBe(1);
    expect(decoded.frame.audioSequence).toBe(42n);
    expect(decoded.frame.playbackGeneration).toBe(0n);
    expect(decoded.frame.captureOffsetMs).toBe(1250n);
    expect([...decoded.frame.payload]).toEqual([1, 2, 3, 4, 5, 6]);
  });

  test('round-trips large 64-bit sequence and generation values in big endian', () => {
    const payload = new Uint8Array([0xaa, 0xbb]);
    const encoded = encodeBinaryAudioFrame({
      audioSequence: 0x0102030405060708n,
      playbackGeneration: 0x0a0b0c0d0e0f1011n,
      captureOffsetMs: 999999999n,
      payload,
    });

    const decoded = parseBinaryAudioFrame(encoded);
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) return;
    expect(decoded.frame.audioSequence).toBe(0x0102030405060708n);
    expect(decoded.frame.playbackGeneration).toBe(0x0a0b0c0d0e0f1011n);
    expect(decoded.frame.captureOffsetMs).toBe(999999999n);
  });

  test('rejects frames without payload, wrong protocolVersion, or zero audioSequence', () => {
    expect(parseBinaryAudioFrame(new Uint8Array(25)).ok).toBe(false);
    expect(parseBinaryAudioFrame(new Uint8Array(10)).ok).toBe(false);

    const wrongVersion = encodeBinaryAudioFrame({
      protocolVersion: 2,
      audioSequence: 1n,
      playbackGeneration: 0n,
      captureOffsetMs: 0n,
      payload: new Uint8Array([1]),
    });
    expect(parseBinaryAudioFrame(wrongVersion).ok).toBe(false);

    const zeroSeq = new Uint8Array(26);
    zeroSeq[0] = 1;
    zeroSeq[25] = 0x11;
    expect(parseBinaryAudioFrame(zeroSeq).ok).toBe(false);
  });
});
