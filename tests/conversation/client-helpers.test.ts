import { afterEach, describe, expect, test } from 'bun:test';
import {
  queryMicrophonePermission,
  requestMicrophoneCheck,
} from '../../src/features/conversation/mic-check';
import {
  ConversationRealtimeClient,
  computeAnalyserVolume,
  encodeBrowserAudioFrame,
} from '../../src/features/conversation/realtime-client';
import {
  consumeConversationLaunchConfig,
  peekConversationLaunchConfig,
  setConversationLaunchConfig,
} from '../../src/features/conversation/replay-handoff';

const originalNavigatorDescriptor = Object.getOwnPropertyDescriptor(
  globalThis,
  'navigator',
);
const originalWindowDescriptor = Object.getOwnPropertyDescriptor(
  globalThis,
  'window',
);
const originalAudioContextDescriptor = Object.getOwnPropertyDescriptor(
  globalThis,
  'AudioContext',
);
const originalWebSocketDescriptor = Object.getOwnPropertyDescriptor(
  globalThis,
  'WebSocket',
);

function restoreGlobal(
  key: 'navigator' | 'window' | 'AudioContext' | 'WebSocket',
  descriptor: PropertyDescriptor | undefined,
): void {
  if (descriptor) {
    Object.defineProperty(globalThis, key, descriptor);
  } else {
    delete (globalThis as Record<string, unknown>)[key];
  }
}

function setGlobal(key: string, value: unknown): void {
  Object.defineProperty(globalThis, key, {
    value,
    configurable: true,
    writable: true,
  });
}

afterEach(() => {
  restoreGlobal('navigator', originalNavigatorDescriptor);
  restoreGlobal('window', originalWindowDescriptor);
  restoreGlobal('AudioContext', originalAudioContextDescriptor);
  restoreGlobal('WebSocket', originalWebSocketDescriptor);
});

describe('ConversationRealtimeClient volume metering', () => {
  test('getInputVolume and getOutputVolume return 0 initially and when muted', async () => {
    const client = new ConversationRealtimeClient({});
    expect(client.getInputVolume()).toBe(0);
    expect(client.getOutputVolume()).toBe(0);

    client.setMicMuted(true);
    expect(client.getInputVolume()).toBe(0);
    client.setMicMuted(false);

    const stopCalls: number[] = [];
    const mockAnalyser = {
      fftSize: 0,
      smoothingTimeConstant: 0,
      frequencyBinCount: 4,
      connect: () => {},
      disconnect: () => {},
      getByteTimeDomainData: (buf: Uint8Array) => {
        buf.set([128, 255, 128, 1]);
      },
    };

    class MockAudioContext {
      sampleRate = 16_000;
      state = 'running';
      currentTime = 0;
      destination = {};
      resume = async () => {};
      close = async () => {};
      createAnalyser = () => mockAnalyser;
      createMediaStreamSource = () => ({
        connect: () => {},
        disconnect: () => {},
      });
      createScriptProcessor = () => ({
        onaudioprocess: null,
        connect: () => {},
        disconnect: () => {},
      });
      createBuffer = () => ({
        duration: 0.1,
        copyToChannel: () => {},
      });
      createBufferSource = () => ({
        buffer: null,
        onended: null as (() => void) | null,
        connect: () => {},
        start: () => {},
        stop: () => {},
      });
    }

    setGlobal('AudioContext', MockAudioContext);
    setGlobal('window', { AudioContext: MockAudioContext });
    setGlobal('navigator', {
      mediaDevices: {
        getUserMedia: async () => ({
          getTracks: () => [{ stop: () => stopCalls.push(1) }],
        }),
      },
    });

    const micResult = await client.startMicrophone();
    expect(micResult).toEqual({ ok: true });
    expect(client.getInputVolume()).toBeGreaterThan(0);
    expect(client.getInputVolume()).toBeLessThanOrEqual(1);

    client.setMicMuted(true);
    expect(client.getInputVolume()).toBe(0);

    client.setMicMuted(false);
    expect(client.getInputVolume()).toBeGreaterThan(0);

    client.stopMicrophone();
    expect(client.getInputVolume()).toBe(0);
    expect(stopCalls.length).toBe(1);
  });

  test('getOutputVolume reflects active playback generation and clears on close', () => {
    const mockPlaybackAnalyser = {
      fftSize: 0,
      smoothingTimeConstant: 0,
      frequencyBinCount: 4,
      connect: () => {},
      disconnect: () => {},
      getByteTimeDomainData: (buf: Uint8Array) => {
        buf.set([192, 64, 192, 64]);
      },
    };

    class MockPlaybackAudioContext {
      sampleRate = 24_000;
      state = 'running';
      currentTime = 0;
      destination = {};
      resume = async () => {};
      close = async () => {};
      createAnalyser = () => mockPlaybackAnalyser;
      createBuffer = () => ({
        duration: 0.1,
        copyToChannel: () => {},
      });
      createBufferSource = () => ({
        buffer: null,
        onended: null as (() => void) | null,
        connect: () => {},
        start: () => {},
        stop: () => {},
      });
    }

    let createdSocket: MockWebSocket | null = null;
    class MockWebSocket {
      static OPEN = 1;
      static CONNECTING = 0;
      readyState = MockWebSocket.OPEN;
      binaryType = 'arraybuffer';
      onopen: (() => void) | null = null;
      onmessage: ((event: { data: unknown }) => void) | null = null;
      onerror: (() => void) | null = null;
      onclose: ((ev: { code: number; reason: string }) => void) | null = null;
      send = () => {};
      close = () => {};
      constructor() {
        MockWebSocket.instances.push(this);
      }
      static instances: MockWebSocket[] = [];
    }

    setGlobal('AudioContext', MockPlaybackAudioContext);
    setGlobal('window', { AudioContext: MockPlaybackAudioContext });
    setGlobal('WebSocket', MockWebSocket);

    const client = new ConversationRealtimeClient({});
    client.connect({
      url: 'wss://example.test/ws',
      ticket: 'test-ticket',
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      protocolVersion: '1.0',
    });

    createdSocket = MockWebSocket.instances[0] ?? null;

    expect(createdSocket).not.toBeNull();
    createdSocket!.onmessage?.({
      data: JSON.stringify({
        type: 'playback_start',
        sequence: '1',
        payload: { playbackGeneration: '1' },
      }),
    });

    // No playback audio played yet, so playbackAnalyser hasn't been created.
    expect(client.getOutputVolume()).toBe(0);

    const pcmPayload = new Uint8Array([0, 16, 0, 16]);
    const binaryFrame = encodeBrowserAudioFrame({
      audioSequence: 1n,
      playbackGeneration: 1n,
      captureOffsetMs: 10n,
      payload: pcmPayload,
    });
    createdSocket!.onmessage?.({ data: binaryFrame.buffer });

    expect(client.getOutputVolume()).toBeGreaterThan(0);
    expect(client.getOutputVolume()).toBeLessThanOrEqual(1);

    client.close();
    expect(client.getOutputVolume()).toBe(0);
  });

  test('an unanswered heartbeat reports the connection as closed', () => {
    let tick = () => {};
    const realSetInterval = globalThis.setInterval;
    class SilentWebSocket {
      static OPEN = 1;
      static last: SilentWebSocket;
      readyState = 1;
      binaryType = 'arraybuffer';
      onopen: (() => void) | null = null;
      send = () => {};
      close = () => {};
      constructor() {
        SilentWebSocket.last = this;
      }
    }
    setGlobal('WebSocket', SilentWebSocket);
    const closes: number[] = [];
    const client = new ConversationRealtimeClient({
      onClose: (ev) => closes.push(ev.code),
    });
    try {
      globalThis.setInterval = ((handler: () => void) => {
        tick = handler;
        return 0;
      }) as unknown as typeof setInterval;
      client.connect({
        url: 'wss://example.test/ws',
        ticket: 'test-ticket',
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
        protocolVersion: '1.0',
      });
      SilentWebSocket.last.onopen?.();
    } finally {
      globalThis.setInterval = realSetInterval;
    }

    tick();
    expect(closes).toEqual([]);
    tick();
    expect(closes).toEqual([4000]);
    expect(client.isOpen).toBe(false);
  });

  test('computeAnalyserVolume handles null, silence, and clamped amplitude', () => {
    expect(computeAnalyserVolume(null, null)).toBe(0);
    const buf = new Uint8Array(4);
    const silentAnalyser = {
      getByteTimeDomainData: (arr: Uint8Array) => {
        arr.fill(128);
      },
    } as unknown as AnalyserNode;
    expect(computeAnalyserVolume(silentAnalyser, buf)).toBe(0);

    const loudAnalyser = {
      getByteTimeDomainData: (arr: Uint8Array) => {
        arr.fill(0);
      },
    } as unknown as AnalyserNode;
    expect(computeAnalyserVolume(loudAnalyser, buf)).toBe(1);
  });
});

describe('mic-check helpers', () => {
  test('queryMicrophonePermission returns unsupported in non-browser environment', async () => {
    delete (globalThis as Record<string, unknown>).navigator;
    delete (globalThis as Record<string, unknown>).window;
    delete (globalThis as Record<string, unknown>).AudioContext;

    const result = await queryMicrophonePermission();
    expect(result.status).toBe('unsupported');
  });

  test('queryMicrophonePermission maps navigator.permissions.query states', async () => {
    setGlobal('AudioContext', function MockAudioContext() {});
    setGlobal('window', { AudioContext: globalThis.AudioContext });

    setGlobal('navigator', {
      mediaDevices: { getUserMedia: async () => ({ getTracks: () => [] }) },
      permissions: {
        query: async () => ({ state: 'granted' }),
      },
    });
    expect(await queryMicrophonePermission()).toEqual({ status: 'ready' });

    setGlobal('navigator', {
      mediaDevices: { getUserMedia: async () => ({ getTracks: () => [] }) },
      permissions: {
        query: async () => ({ state: 'denied' }),
      },
    });
    expect((await queryMicrophonePermission()).status).toBe('denied');

    setGlobal('navigator', {
      mediaDevices: { getUserMedia: async () => ({ getTracks: () => [] }) },
      permissions: {
        query: async () => ({ state: 'prompt' }),
      },
    });
    expect(await queryMicrophonePermission()).toEqual({ status: 'prompt' });

    setGlobal('navigator', {
      mediaDevices: { getUserMedia: async () => ({ getTracks: () => [] }) },
      permissions: {
        query: async () => {
          throw new TypeError('microphone permission not supported');
        },
      },
    });
    expect(await queryMicrophonePermission()).toEqual({ status: 'prompt' });
  });

  test('requestMicrophoneCheck stops tracks in finally and maps permission errors', async () => {
    setGlobal('AudioContext', function MockAudioContext() {});
    setGlobal('window', { AudioContext: globalThis.AudioContext });

    let stopped = 0;
    setGlobal('navigator', {
      mediaDevices: {
        getUserMedia: async () => ({
          getTracks: () => [{ stop: () => (stopped += 1) }],
        }),
      },
    });
    expect(await requestMicrophoneCheck()).toEqual({ status: 'ready' });
    expect(stopped).toBe(1);

    setGlobal('navigator', {
      mediaDevices: {
        getUserMedia: async () => {
          const err = new Error('Permission denied');
          err.name = 'NotAllowedError';
          throw err;
        },
      },
    });
    expect(await requestMicrophoneCheck()).toEqual({
      status: 'denied',
      reason:
        'Permission denied Enable microphone permission in browser settings, then retry.',
    });

    setGlobal('navigator', {
      mediaDevices: {
        getUserMedia: async () => {
          const err = new Error('Requested device not found');
          err.name = 'NotFoundError';
          throw err;
        },
      },
    });
    expect(await requestMicrophoneCheck()).toEqual({
      status: 'unsupported',
      reason: 'Requested device not found Connect an input device, then retry.',
    });
  });
});

describe('replay-handoff store', () => {
  test('set, peek, and consume round-trip and clear behavior', () => {
    const unitSlug = 'front-office-check-in';
    const scenarioSlug = 'vip-arrival';

    expect(peekConversationLaunchConfig(unitSlug, scenarioSlug)).toBeNull();
    expect(consumeConversationLaunchConfig(unitSlug, scenarioSlug)).toBeNull();

    const config = {
      mode: 'replay' as const,
      initiator: 'ai' as const,
      replayFile: null,
    };

    setConversationLaunchConfig(unitSlug, scenarioSlug, config);

    expect(peekConversationLaunchConfig(unitSlug, scenarioSlug)).toEqual(
      config,
    );
    expect(
      peekConversationLaunchConfig(unitSlug, 'different-scenario'),
    ).toBeNull();

    expect(consumeConversationLaunchConfig(unitSlug, scenarioSlug)).toEqual(
      config,
    );
    expect(peekConversationLaunchConfig(unitSlug, scenarioSlug)).toBeNull();
    expect(consumeConversationLaunchConfig(unitSlug, scenarioSlug)).toBeNull();
  });
});
