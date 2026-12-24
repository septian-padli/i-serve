import { describe, expect, test } from 'bun:test';
import { resolve } from 'node:path';
import { MockLiveAdapter } from '../../src/infrastructure/ai/live/mock-live-adapter';
import { containsNonSilentPcm } from '../../src/infrastructure/ai/live/pcm';
import type {
  LiveSessionCallbacks,
  LiveSessionConfig,
} from '../../src/infrastructure/ai/live/types';

const WAV_PATH = resolve(
  process.cwd(),
  'public/assets/audio/tts/questions/dummy-audio.wav',
);

const BASE_CONFIG: LiveSessionConfig = {
  sessionId: 'session-test-1',
  sessionSlug: 'test-slug',
  systemInstruction: 'Act as a hotel guest.',
  initiator: 'ai',
  inputFormat: {
    codec: 'pcm_s16le',
    sampleRateHz: 16_000,
    channels: 1,
    frameDurationMs: 100,
  },
  outputFormat: {
    codec: 'pcm_s16le',
    sampleRateHz: 24_000,
    channels: 1,
    frameDurationMs: 100,
  },
};

function makeRecorder() {
  const events: string[] = [];
  const chunks: Uint8Array[] = [];
  let turnCompleteResolve: (() => void) | null = null;
  const turnCompletePromise = new Promise<void>((res) => {
    turnCompleteResolve = res;
  });

  const callbacks: LiveSessionCallbacks = {
    onTurnStart: () => {
      events.push('turn_start');
    },
    onAudioChunk: (pcmOutput) => {
      chunks.push(new Uint8Array(pcmOutput));
    },
    onTurnComplete: () => {
      events.push('turn_complete');
      turnCompleteResolve?.();
    },
    onInterrupted: () => {
      events.push('interrupted');
    },
    onInputTranscript: () => {},
    onOutputTranscript: () => {},
    onObjectiveSignal: () => {},
    onResumptionUpdate: () => {},
    onGoAway: () => {},
    onError: (err) => {
      events.push(`error:${err.code}`);
    },
  };

  return { events, chunks, callbacks, turnCompletePromise };
}

function hasVaryingBytes(chunk: Uint8Array): boolean {
  const first = chunk[0];
  for (let i = 1; i < chunk.length; i += 1) {
    if (chunk[i] !== first) return true;
  }
  return false;
}

describe('MockLiveAdapter WAV audio streaming', () => {
  test('streams non-constant real PCM chunks from dummy-audio.wav and completes turn', async () => {
    const adapter = new MockLiveAdapter({
      audioWavPath: WAV_PATH,
      chunkDelayMs: 2,
    });
    const { events, chunks, callbacks, turnCompletePromise } = makeRecorder();

    const handle = await adapter.connect(BASE_CONFIG, callbacks);
    await handle.triggerAiGreeting();
    await turnCompletePromise;
    await handle.close();

    expect(events).toEqual(['turn_start', 'turn_complete']);
    // dummy-audio.wav contains 240,000 bytes of 24kHz 16-bit mono PCM -> 50 chunks of 4,800 bytes
    expect(chunks.length).toBe(50);
    expect(chunks[0]!.byteLength).toBe(4800);
    const totalBytes = chunks.reduce((sum, c) => sum + c.byteLength, 0);
    expect(totalBytes).toBe(240_000);
    expect(chunks.some((c) => hasVaryingBytes(c))).toBe(true);
  });

  test('supports mid-stream cancelCurrentResponse() interruption during WAV playback', async () => {
    const adapter = new MockLiveAdapter({ audioWavPath: WAV_PATH });
    const { events, chunks, callbacks } = makeRecorder();

    const handle = await adapter.connect(BASE_CONFIG, callbacks);
    await handle.triggerAiGreeting();

    // Wait briefly so at least one 4800-byte chunk is emitted at the default 85ms cadence,
    // well before all 50 chunks finish.
    await Bun.sleep(150);
    await handle.cancelCurrentResponse();
    const countAtCancel = chunks.length;

    await Bun.sleep(200);
    await handle.close();

    expect(events).toEqual(['turn_start']);
    expect(countAtCancel).toBeGreaterThanOrEqual(1);
    expect(countAtCancel).toBeLessThan(50);
    expect(chunks.length).toBe(countAtCancel);
    expect(chunks[0]!.byteLength).toBe(4800);
    expect(adapter.cancelCount).toBe(1);
  });

  test('without audioWavPath preserves 3 deterministic synthetic chunks of 960 bytes', async () => {
    const adapter = new MockLiveAdapter();
    const { events, chunks, callbacks, turnCompletePromise } = makeRecorder();

    const handle = await adapter.connect(BASE_CONFIG, callbacks);
    await handle.triggerAiGreeting();
    await turnCompletePromise;
    await handle.close();

    expect(events).toEqual(['turn_start', 'turn_complete']);
    expect(chunks.length).toBe(3);
    expect(chunks.map((c) => c.byteLength)).toEqual([960, 960, 960]);
    expect(chunks[0]!.every((b) => b === 1)).toBe(true);
    expect(chunks[1]!.every((b) => b === 2)).toBe(true);
    expect(chunks[2]!.every((b) => b === 3)).toBe(true);
  });

  test('containsNonSilentPcm handles empty, trailing, and offset views', () => {
    expect(containsNonSilentPcm(new Uint8Array())).toBe(false);
    expect(containsNonSilentPcm(new Uint8Array(320))).toBe(false);
    expect(containsNonSilentPcm(new Uint8Array([0, 0, 0, 1]))).toBe(true);
    const bytes = new Uint8Array([0, 0, 9, 0, 0]);
    expect(containsNonSilentPcm(bytes.subarray(0, 2))).toBe(false);
    expect(containsNonSilentPcm(bytes.subarray(3))).toBe(false);
    expect(containsNonSilentPcm(bytes.subarray(2, 3))).toBe(true);
  });
  test('resetTurnCounterOnSilence keeps one continuous speech burst as one turn', async () => {
    const adapter = new MockLiveAdapter({
      framesPerStudentTurn: 2,
      resetTurnCounterOnSilence: true,
    });
    const { events, callbacks, turnCompletePromise } = makeRecorder();
    const handle = await adapter.connect(BASE_CONFIG, callbacks);
    const audible = new Uint8Array(320).fill(7);
    const silent = new Uint8Array(320);
    await handle.sendAudio(audible);
    await Bun.sleep(10);
    expect(events).toEqual([]);
    await handle.sendAudio(silent);
    await handle.sendAudio(audible);
    await Bun.sleep(10);
    expect(events).toEqual([]);
    await handle.sendAudio(audible);
    await turnCompletePromise;
    await handle.sendAudio(audible);
    await Bun.sleep(10);
    expect(events).toEqual(['turn_start', 'turn_complete']);
    await handle.close();
  });
  test('ignores exact digital silence for synthetic student turns but accepts nonzero audio frames', async () => {
    const adapter = new MockLiveAdapter({ framesPerStudentTurn: 1 });
    const { events, callbacks, turnCompletePromise } = makeRecorder();
    const handle = await adapter.connect(BASE_CONFIG, callbacks);
    await handle.sendAudio(new Uint8Array(320));
    await Bun.sleep(20);
    expect(events).toEqual([]);
    await handle.sendAudio(new Uint8Array(320).fill(7));
    await turnCompletePromise;
    await handle.close();
    expect(events).toEqual(['turn_start', 'turn_complete']);
  });
  test('with nonexistent audioWavPath falls back gracefully to synthetic chunks', async () => {
    const adapter = new MockLiveAdapter({
      audioWavPath: resolve(
        process.cwd(),
        'public/assets/audio/tts/questions/does-not-exist.wav',
      ),
    });
    const { events, chunks, callbacks, turnCompletePromise } = makeRecorder();

    const handle = await adapter.connect(BASE_CONFIG, callbacks);
    await handle.triggerAiGreeting();
    await turnCompletePromise;
    await handle.close();

    expect(events).toEqual(['turn_start', 'turn_complete']);
    expect(chunks.length).toBe(3);
    expect(chunks.map((c) => c.byteLength)).toEqual([960, 960, 960]);
    expect(chunks[0]!.every((b) => b === 1)).toBe(true);
  });
});
