import { afterEach, describe, expect, test, vi } from 'bun:test';
import { requestMicrophoneCheck } from '../../src/features/conversation/mic-check';
import {
  ConversationRealtimeClient,
  encodeBrowserAudioFrame,
} from '../../src/features/conversation/realtime-client';

class FakeWebSocket {
  static OPEN = 1;
  static CONNECTING = 0;
  static CLOSING = 2;
  static CLOSED = 3;
  static instances: FakeWebSocket[] = [];
  static failWith: Error | null = null;

  readyState = FakeWebSocket.CONNECTING;
  binaryType = 'blob';
  sent: string[] = [];
  sentBinary: ArrayBuffer[] = [];
  closed: Array<{ code: number; reason: string }> = [];
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onclose: ((event: { code: number; reason: string }) => void) | null = null;
  onerror: (() => void) | null = null;

  constructor(
    public readonly url: string,
    public readonly protocols?: string | string[],
  ) {
    FakeWebSocket.instances.push(this);
    if (FakeWebSocket.failWith) {
      queueMicrotask(() => {
        this.readyState = FakeWebSocket.CLOSED;
        this.onerror?.();
        this.onclose?.({ code: 1006, reason: 'Offline' });
      });
    } else {
      queueMicrotask(() => {
        this.readyState = FakeWebSocket.OPEN;
        this.onopen?.();
      });
    }
  }

  send(data: string | ArrayBuffer): void {
    if (typeof data === 'string') this.sent.push(data);
    else this.sentBinary.push(data);
  }

  close(code = 1000, reason = ''): void {
    this.readyState = FakeWebSocket.CLOSED;
    this.closed.push({ code, reason });
    this.onclose?.({ code, reason });
  }

  emit(event: unknown): void {
    this.onmessage?.({ data: JSON.stringify(event) });
  }

  emitBinary(buffer: ArrayBuffer): void {
    this.onmessage?.({ data: buffer });
  }

  lastControl(): Record<string, unknown> {
    return JSON.parse(this.sent[this.sent.length - 1]);
  }
}

class FakeAudioContext {
  static instances: FakeAudioContext[] = [];
  sampleRate = 24_000;
  state = 'running';
  currentTime = 0;
  destination = {};
  fftSize = 0;
  smoothingTimeConstant = 0;
  frequencyBinCount = 4;
  closed = false;

  constructor() {
    FakeAudioContext.instances.push(this);
  }

  createMediaStreamSource(): { connect: () => void; disconnect: () => void } {
    return { connect: () => {}, disconnect: () => {} };
  }

  createAnalyser(): {
    fftSize: number;
    smoothingTimeConstant: number;
    frequencyBinCount: number;
    connect: () => void;
    disconnect: () => void;
    getByteTimeDomainData: (buffer: Uint8Array) => void;
  } {
    return {
      fftSize: this.fftSize,
      smoothingTimeConstant: this.smoothingTimeConstant,
      frequencyBinCount: this.frequencyBinCount,
      connect: () => {},
      disconnect: () => {},
      getByteTimeDomainData: (buffer: Uint8Array) => buffer.fill(128),
    };
  }

  createScriptProcessor(): {
    onaudioprocess: ((event: unknown) => void) | null;
    connect: () => void;
    disconnect: () => void;
  } {
    return { onaudioprocess: null, connect: () => {}, disconnect: () => {} };
  }

  createBuffer(): {
    duration: number;
    copyToChannel: () => void;
  } {
    return { duration: 0.1, copyToChannel: () => {} };
  }

  createBufferSource(): {
    buffer: unknown;
    onended: (() => void) | null;
    connect: () => void;
    start: () => void;
    stop: () => void;
  } {
    return {
      buffer: null,
      onended: null,
      connect: () => {},
      start: () => {},
      stop: () => {},
    };
  }

  resume(): Promise<void> {
    return Promise.resolve();
  }

  close(): Promise<void> {
    this.closed = true;
    return Promise.resolve();
  }
}

const createdStreams: FakeMediaStream[] = [];

class FakeMediaStream {
  private readonly tracks: Array<{
    stop: () => void;
    addEventListener: (type: string, listener: () => void) => void;
    ended: () => void;
  }> = [];

  constructor(public readonly trackCount = 1) {
    createdStreams.push(this);
    for (let i = 0; i < trackCount; i += 1) {
      let listener: (() => void) | null = null;
      this.tracks.push({
        stop: () => {
          this.stoppedTracks += 1;
        },
        addEventListener: (type, fn) => {
          if (type === 'ended') listener = fn;
        },
        ended: () => listener?.(),
      });
    }
  }

  public stoppedTracks = 0;

  getTracks() {
    return this.tracks;
  }

  getAudioTracks() {
    return this.tracks;
  }

  endTrack(index = 0): void {
    this.tracks[index]?.ended();
  }
}

function stubGlobals(): () => void {
  const originals = new Map<string, PropertyDescriptor | undefined>();
  for (const key of [
    'WebSocket',
    'AudioContext',
    'navigator',
    'window',
    'setTimeout',
    'clearTimeout',
  ]) {
    originals.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
  }
  Object.defineProperty(globalThis, 'WebSocket', {
    configurable: true,
    value: FakeWebSocket,
  });
  Object.defineProperty(globalThis, 'AudioContext', {
    configurable: true,
    value: FakeAudioContext,
  });
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { AudioContext: FakeAudioContext },
  });
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      mediaDevices: {
        getUserMedia: async () => new FakeMediaStream(),
      },
    },
  });
  return () => {
    for (const [key, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete (globalThis as Record<string, unknown>)[key];
    }
  };
}

let restoreGlobals: (() => void) | null = null;
afterEach(() => {
  restoreGlobals?.();
  restoreGlobals = null;
  FakeWebSocket.instances = [];
  FakeAudioContext.instances = [];
  createdStreams.length = 0;
  FakeWebSocket.failWith = null;
  vi.useRealTimers();
});

const SESSION_SLUG = 'ses-ABCDEFGHIJKLMNOPQRSTUV';

const TICKET = {
  url: 'wss://example.test/ws',
  ticket: 'tkt-test',
  expiresAt: '2027-01-01T00:00:00.000Z',
  protocolVersion: '1.0',
} as const;

async function connectClient(
  overrides: Partial<
    ConstructorParameters<typeof ConversationRealtimeClient>[0]
  > = {},
) {
  restoreGlobals = stubGlobals();
  const events: Record<string, unknown[]> = {};
  const client = new ConversationRealtimeClient({
    onReady: (payload) => (events.ready ??= []).push(payload),
    onState: (status) => (events.state ??= []).push(status),
    onPlaybackStart: (gen) => (events.playbackStart ??= []).push(gen),
    onPlaybackStop: (gen, reason) =>
      (events.playbackStop ??= []).push({ gen, reason }),
    onPlaybackIdle: () => (events.playbackIdle ??= []).push(true),
    onError: (payload) => (events.error ??= []).push(payload),
    onTerminal: (status) => (events.terminal ??= []).push(status),
    onClose: (ev) => (events.close ??= []).push(ev),
    ...overrides,
  });
  client.connect(TICKET);
  await Promise.resolve();
  await Promise.resolve();
  const socket = FakeWebSocket.instances[FakeWebSocket.instances.length - 1];
  socket.emit({
    type: 'ready',
    sequence: '1',
    payload: {
      sessionSlug: SESSION_SLUG,
      inputFormat: {
        codec: 'pcm_s16le',
        sampleRateHz: 16000,
        channels: 1,
        frameDurationMs: 100,
      },
      outputFormat: {
        codec: 'pcm_s16le',
        sampleRateHz: 24000,
        channels: 1,
        frameDurationMs: 100,
      },
      stateRevision: '3',
      connectionEpoch: '2',
      resumed: true,
    },
  });
  return { client, socket, events };
}

function statusPayload(revision: string, interactionStatus = 'active') {
  return {
    sessionSlug: SESSION_SLUG,
    activityType: 'conversation',
    interactionStatus,
    endReason: null,
    assessmentStatus: null,
    feedbackStatus: null,
    stateRevision: revision,
    startedAt: '2026-01-01T00:00:00.000Z',
    endedAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    pollAfterMs: null,
  };
}

function audioFrame(gen: bigint, seq = 1n): ArrayBuffer {
  const bytes = encodeBrowserAudioFrame({
    audioSequence: seq,
    playbackGeneration: gen,
    captureOffsetMs: 0n,
    payload: new Uint8Array(240).fill(7),
  });
  return bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer;
}

describe('Run 5 H2 - conversation resilience client', () => {
  test('P13-A04/A06: stale playback frames and post-stop generation are ignored', async () => {
    const { client, socket, events } = await connectClient();
    socket.emit({
      type: 'playback_start',
      sequence: '2',
      payload: { playbackGeneration: '7' },
    });
    socket.emitBinary(audioFrame(6n));
    socket.emitBinary(audioFrame(7n));
    expect(client.hasActivePlaybackAudio()).toBe(true);
    expect(events.playbackStart).toEqual(['7']);

    socket.emit({
      type: 'playback_stop',
      sequence: '3',
      payload: {
        playbackGeneration: '7',
        reason: 'interrupt',
      },
    });
    socket.emit({
      type: 'playback_start',
      sequence: '4',
      payload: { playbackGeneration: '7' },
    });
    socket.emitBinary(audioFrame(7n, 2n));
    expect(events.playbackStart).toEqual(['7']);
    expect(events.playbackStop).toHaveLength(1);
    expect(client.hasActivePlaybackAudio()).toBe(false);
    expect(client.currentPlaybackGeneration).toBeNull();
    client.close();
  });

  test('P13-A01/A02: interrupt sends exact generation and stop clears active playback', async () => {
    const { client, socket, events } = await connectClient();
    socket.emit({
      type: 'playback_start',
      sequence: '2',
      payload: { playbackGeneration: '9' },
    });
    client.interrupt();
    expect(socket.lastControl()).toMatchObject({
      type: 'interrupt',
      payload: { playbackGeneration: '9' },
    });
    expect(client.hasActivePlaybackAudio()).toBe(false);
    socket.emit({
      type: 'playback_stop',
      sequence: '3',
      payload: {
        playbackGeneration: '9',
        reason: 'interrupt',
      },
    });
    expect(events.playbackStop).toEqual([{ gen: '9', reason: 'interrupt' }]);
    expect(client.currentStateRevision).toBe('3');
    client.close();
  });

  test('P13-A03: terminal uses latest state revision and stops mic/playback', async () => {
    const { client, socket, events } = await connectClient();
    expect(await client.startMicrophone()).toEqual({ ok: true });
    const stream = createdStreams[0]!;
    const capture = FakeAudioContext.instances[0]!;
    socket.emit({
      type: 'state',
      sequence: '2',
      payload: { status: statusPayload('11') },
    });
    expect(client.currentStateRevision).toBe('11');
    socket.emit({
      type: 'terminal',
      sequence: '3',
      payload: {
        status: {
          ...statusPayload('12', 'finished'),
          endReason: 'manual_finish',
          assessmentStatus: 'pending',
          feedbackStatus: 'pending',
          endedAt: '2026-01-01T00:00:01.000Z',
        },
      },
    });
    expect(events.terminal ?? []).toHaveLength(1);
    expect(client.currentStateRevision).toBe('12');
    expect(client.currentPlaybackGeneration).toBeNull();
    expect(stream.stoppedTracks).toBe(1);
    expect(capture.closed).toBe(true);
    client.close();
  });

  test('P13-A07: reconnect on same client resets epoch and generation tracking safely', async () => {
    const first = await connectClient();
    expect(await first.client.startMicrophone()).toEqual({ ok: true });
    const oldStream = createdStreams[0]!;
    first.socket.emit({
      type: 'playback_start',
      sequence: '2',
      payload: { playbackGeneration: '21' },
    });
    expect(first.client.currentConnectionEpoch).toBe('2');
    expect(first.client.currentPlaybackGeneration).toBe('21');

    first.client.connect(TICKET);
    expect(first.client.currentConnectionEpoch).toBe('0');
    expect(first.client.currentStateRevision).toBe('1');
    expect(first.client.currentPlaybackGeneration).toBeNull();
    expect(oldStream.stoppedTracks).toBe(1);
    await Promise.resolve();
    await Promise.resolve();
    const secondSocket =
      FakeWebSocket.instances[FakeWebSocket.instances.length - 1]!;
    expect(secondSocket).not.toBe(first.socket);
    secondSocket.emit({
      type: 'ready',
      sequence: '1',
      payload: {
        sessionSlug: SESSION_SLUG,
        inputFormat: {
          codec: 'pcm_s16le',
          sampleRateHz: 16000,
          channels: 1,
          frameDurationMs: 100,
        },
        outputFormat: {
          codec: 'pcm_s16le',
          sampleRateHz: 24000,
          channels: 1,
          frameDurationMs: 100,
        },
        stateRevision: '3',
        connectionEpoch: '4',
        resumed: true,
      },
    });
    expect(first.client.currentConnectionEpoch).toBe('4');
    secondSocket.emitBinary(audioFrame(21n));
    expect(first.client.hasActivePlaybackAudio()).toBe(false);
    secondSocket.emit({
      type: 'playback_start',
      sequence: '2',
      payload: { playbackGeneration: '22' },
    });
    secondSocket.emitBinary(audioFrame(22n));
    expect(first.client.hasActivePlaybackAudio()).toBe(true);
    first.client.close();
  });

  test('P13-A06: late frame after idle timer re-arms playback for same generation', async () => {
    vi.useFakeTimers();
    const { client, socket, events } = await connectClient();
    socket.emit({
      type: 'playback_start',
      sequence: '2',
      payload: { playbackGeneration: '7' },
    });
    socket.emitBinary(audioFrame(7n, 1n));
    expect(client.hasActivePlaybackAudio()).toBe(true);
    vi.advanceTimersByTime(700);
    expect(events.playbackIdle ?? []).toHaveLength(1);
    expect(client.currentPlaybackGeneration).toBeNull();

    socket.emitBinary(audioFrame(7n, 2n));
    expect(client.currentPlaybackGeneration).toBe('7');
    expect(client.hasActivePlaybackAudio()).toBe(true);
    client.close();
  });

  test('P13-A08: mic track interruption retries twice then recovers or reports error', async () => {
    vi.useFakeTimers();
    const { client, events } = await connectClient();
    expect(await client.startMicrophone()).toEqual({ ok: true });
    const stream = createdStreams[0];
    expect(stream).toBeDefined();
    let calls = 0;
    Object.defineProperty(globalThis.navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: async () => {
          calls += 1;
          if (calls === 1) {
            throw Object.assign(new Error('device busy'), {
              name: 'NotReadableError',
            });
          }
          return new FakeMediaStream();
        },
      },
    });

    stream.endTrack(0);
    vi.advanceTimersByTime(150);
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(calls).toBe(1);
    expect(events.error ?? []).toHaveLength(0);

    vi.advanceTimersByTime(300);
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(calls).toBe(2);
    expect(createdStreams.length).toBe(2);
    expect(events.error ?? []).toHaveLength(0);
    client.close();
  });

  test('P13-A08: exhausted mic recovery reports bounded error after two attempts', async () => {
    vi.useFakeTimers();
    const { client, events } = await connectClient();
    expect(await client.startMicrophone()).toEqual({ ok: true });
    const stream = createdStreams[0]!;
    let calls = 0;
    Object.defineProperty(globalThis.navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: async () => {
          calls += 1;
          throw Object.assign(new Error('device busy'), {
            name: 'NotReadableError',
          });
        },
      },
    });

    stream.endTrack(0);
    vi.advanceTimersByTime(150);
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(calls).toBe(1);
    expect(events.error ?? []).toHaveLength(0);
    vi.advanceTimersByTime(300);
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(calls).toBe(2);
    expect(createdStreams.length).toBe(1);
    expect(events.error ?? []).toHaveLength(1);
    expect(events.error?.[0]).toMatchObject({
      code: 'MICROPHONE_UNAVAILABLE',
      retryable: true,
    });
    client.close();
  });

  test('P13-A05: stopMicrophone during pending getUserMedia stops resolved tracks', async () => {
    const { client } = await connectClient();
    const deferred = Promise.withResolvers<FakeMediaStream>();
    Object.defineProperty(globalThis.navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: () => deferred.promise,
      },
    });
    const pending = client.startMicrophone();
    client.stopMicrophone();
    const stream = new FakeMediaStream();
    deferred.resolve(stream);
    expect(await pending).toEqual({
      ok: false,
      reason: 'Microphone start was cancelled.',
    });
    expect(stream.stoppedTracks).toBe(1);
    expect(FakeAudioContext.instances.length).toBe(0);
    client.close();
  });

  test('P13-A09: mic-check maps NotReadableError to actionable recovery reason', async () => {
    restoreGlobals = stubGlobals();
    const mediaError = Object.assign(new Error('Device in use'), {
      name: 'NotReadableError',
    });
    Object.defineProperty(globalThis.navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: async () => Promise.reject(mediaError) },
    });
    const result = await requestMicrophoneCheck();
    expect(result.status).toBe('denied');
    expect(result.reason).toContain('Close other applications');
  });

  test('P13-A19: failed socket constructor surfaces onClose without crash', async () => {
    restoreGlobals = stubGlobals();
    FakeWebSocket.failWith = new Error('offline');
    const closes: Array<{ code: number; reason: string }> = [];
    const client = new ConversationRealtimeClient({
      onClose: (ev) => closes.push(ev),
    });
    client.connect(TICKET);
    await Promise.resolve();
    await Promise.resolve();
    expect(client.isOpen).toBe(false);
    expect(closes).toHaveLength(1);
    client.close();
  });
});
