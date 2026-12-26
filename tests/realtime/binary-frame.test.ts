import type { TimelineEntry } from '../../src/infrastructure/evidence/types';
import { LiveTranscript } from '../../src/realtime/live-transcript';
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

const at = (nowMs: number, guestIndex: number | null = null) => ({
  startedAtMs: nowMs,
  nowMs,
  guestIndex,
});

const guestTurn = (turnNo: number, text: string): TimelineEntry => ({
  turnNo,
  speaker: 'guest',
  text,
  startedAtMs: 0,
  endedAtMs: 0,
});

const lines = (timeline: TimelineEntry[]) =>
  timeline.map((entry) => `${entry.turnNo} ${entry.speaker}: ${entry.text}`);

describe('LiveTranscript with fragments that are never flagged final', () => {
  test('records one turn per exchange for both speakers', () => {
    const transcript = new LiveTranscript();
    const timeline: TimelineEntry[] = [];

    expect(transcript.addStudent(timeline, ' Good', false, at(1))).toBe(true);
    expect(transcript.addStudent(timeline, ' evening.', false, at(2))).toBe(
      false,
    );
    // Guest text can precede the audio that starts its turn.
    transcript.addGuest(null, 'Hi,', false, false);
    timeline.push(guestTurn(2, transcript.startGuestTurn()));
    transcript.addGuest(timeline[1]!, ' there.', false, true);
    transcript.closeStudentTurn();
    expect(transcript.addStudent(timeline, ' Sorry.', false, at(3))).toBe(true);

    expect(lines(timeline)).toEqual([
      '1 student: Good evening.',
      '2 guest: Hi, there.',
      '3 student: Sorry.',
    ]);
  });

  test('places speech transcribed late before the answer to it', () => {
    const transcript = new LiveTranscript();
    const timeline = [guestTurn(1, 'Certainly.')];

    transcript.addStudent(timeline, 'A table, please.', false, at(1, 0));

    expect(lines(timeline)).toEqual([
      '1 student: A table, please.',
      '2 guest: Certainly.',
    ]);
  });

  test('keeps flagged final sentences apart and ignores blank speech', () => {
    const transcript = new LiveTranscript();
    const timeline: TimelineEntry[] = [];

    expect(transcript.addStudent(timeline, '  ', false, at(1))).toBe(false);
    transcript.addStudent(timeline, 'One.', true, at(2));
    transcript.addStudent(timeline, 'Two.', true, at(3));
    timeline.push(guestTurn(3, transcript.startGuestTurn()));
    transcript.addGuest(timeline[2]!, 'Yes.', true, true);
    transcript.addGuest(timeline[2]!, 'Of course.', true, true);

    expect(lines(timeline)).toEqual([
      '1 student: One.',
      '2 student: Two.',
      '3 guest: Yes. Of course.',
    ]);
  });

  test('closes the audio segment once per student turn', () => {
    const transcript = new LiveTranscript();
    transcript.addStudent([], 'Hello', false, at(1));

    expect(transcript.takeAudioSegment()).toBe(true);
    expect(transcript.takeAudioSegment()).toBe(false);
  });
});
