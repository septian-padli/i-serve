import { EventEmitter } from 'node:events';
import { describe, expect, test } from 'bun:test';
import {
  buildGeminiLiveSetupMessage,
  GeminiLiveAdapter,
  parseGoAwayDurationMs,
  type GeminiLiveSocket,
} from '../../../../src/infrastructure/ai/live/gemini-live-adapter';
import type {
  LiveSessionCallbacks,
  LiveSessionConfig,
} from '../../../../src/infrastructure/ai/live/types';

class FakeLiveSocket extends EventEmitter implements GeminiLiveSocket {
  readonly OPEN = 1;
  readyState = 0;
  readonly sentMessages: string[] = [];
  closedWith: { code?: number; reason?: string } | null = null;

  send(data: string): void {
    this.sentMessages.push(data);
  }

  close(code?: number, reason?: string): void {
    this.readyState = 3;
    this.closedWith = { code, reason };
    this.emit('close', code ?? 1000, Buffer.from(reason ?? ''));
  }

  simulateOpen(): void {
    this.readyState = 1;
    this.emit('open');
  }

  simulateMessage(payload: unknown): void {
    this.emit('message', JSON.stringify(payload));
  }
}

function makeConfig(
  overrides: Partial<LiveSessionConfig> = {},
): LiveSessionConfig {
  return {
    sessionId: '01950000-0000-7000-8000-000000000101',
    sessionSlug: 'ses-live-test',
    systemInstruction: 'You are a restaurant guest ordering dinner.',
    initiator: 'ai',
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
    ...overrides,
  };
}

function makeCallbacks() {
  const events: Array<{ type: string; value?: unknown }> = [];
  const callbacks: LiveSessionCallbacks = {
    onTurnStart: () => events.push({ type: 'turnStart' }),
    onAudioChunk: (pcm) =>
      events.push({ type: 'audioChunk', value: Array.from(pcm) }),
    onTurnComplete: () => events.push({ type: 'turnComplete' }),
    onInterrupted: () => events.push({ type: 'interrupted' }),
    onInputTranscript: (text, final) =>
      events.push({ type: 'inputTx', value: { text, final } }),
    onOutputTranscript: (text, final) =>
      events.push({ type: 'outputTx', value: { text, final } }),
    onSimulationEvent: (event) => {
      events.push({ type: 'simulationEvent', value: event });
    },
    onObjectiveSignal: (signal) => {
      events.push({ type: 'objective', value: signal });
    },
    onResumptionUpdate: (update) =>
      events.push({ type: 'resumption', value: update }),
    onGoAway: (ms) => events.push({ type: 'goAway', value: ms }),
    onError: (err) => events.push({ type: 'error', value: err }),
  };
  return { events, callbacks };
}

describe('parseGoAwayDurationMs', () => {
  test('parses seconds, milliseconds, and numbers', () => {
    expect(parseGoAwayDurationMs('5s')).toBe(5000);
    expect(parseGoAwayDurationMs('2.5s')).toBe(2500);
    expect(parseGoAwayDurationMs('750ms')).toBe(750);
    expect(parseGoAwayDurationMs(1200)).toBe(1200);
    expect(parseGoAwayDurationMs('invalid')).toBeUndefined();
  });
});

describe('buildGeminiLiveSetupMessage', () => {
  test('builds AUDIO setup payload with transcription and optional resumption handle', () => {
    const setup = buildGeminiLiveSetupMessage(
      makeConfig({ resumptionHandle: 'handle-abc' }),
      'gemini-2.5-flash-native-audio-preview',
      'Aoede',
    ) as {
      setup: {
        model: string;
        generationConfig: { responseModalities: string[] };
        sessionResumption: { handle?: string };
        tools: Array<{
          functionDeclarations: Array<{ name: string }>;
        }>;
      };
    };
    expect(setup.setup.model).toBe(
      'models/gemini-2.5-flash-native-audio-preview',
    );
    expect(setup.setup.generationConfig.responseModalities).toEqual(['AUDIO']);
    expect(setup.setup.sessionResumption.handle).toBe('handle-abc');
    expect(
      setup.setup.tools[0]?.functionDeclarations.map((item) => item.name),
    ).toEqual([
      'report_objective_status',
      'record_simulation_event',
      'end_conversation',
    ]);
  });
});

describe('GeminiLiveAdapter', () => {
  test('authenticates with x-goog-api-key header, completes setup, and streams audio/transcripts', async () => {
    let capturedUrl = '';
    let capturedHeaders: Record<string, string> = {};
    const fakeSocket = new FakeLiveSocket();

    const adapter = new GeminiLiveAdapter(
      { apiKey: 'secret-live-key', model: 'gemini-live-model' },
      {
        createSocket: (url, headers) => {
          capturedUrl = url;
          capturedHeaders = headers;
          queueMicrotask(() => {
            fakeSocket.simulateOpen();
            fakeSocket.simulateMessage({ setupComplete: {} });
          });
          return fakeSocket;
        },
      },
    );

    const { events, callbacks } = makeCallbacks();
    const handle = await adapter.connect(makeConfig(), callbacks);

    expect(capturedUrl).not.toContain('secret-live-key');
    expect(capturedHeaders['x-goog-api-key']).toBe('secret-live-key');
    expect(fakeSocket.sentMessages).toHaveLength(1);
    const setupSent = JSON.parse(fakeSocket.sentMessages[0]!);
    expect(setupSent.setup.model).toBe('models/gemini-live-model');

    await handle.triggerAiGreeting();
    await handle.sendAudio(new Uint8Array([1, 2, 3, 4]));
    await handle.cancelCurrentResponse();

    expect(
      JSON.parse(fakeSocket.sentMessages[1]!).clientContent.turnComplete,
    ).toBe(true);
    expect(
      JSON.parse(fakeSocket.sentMessages[2]!).realtimeInput.audio.mimeType,
    ).toBe('audio/pcm;rate=16000');
    expect(
      JSON.parse(fakeSocket.sentMessages[3]!).realtimeInput.activityStart,
    ).toEqual({});

    fakeSocket.simulateMessage({
      serverContent: {
        inputTranscription: { text: 'Hello guest', finished: true },
        outputTranscription: { text: 'Good evening!', finished: true },
        modelTurn: {
          parts: [
            {
              inlineData: {
                mimeType: 'audio/pcm;rate=24000',
                data: Buffer.from([10, 20, 30]).toString('base64'),
              },
            },
            {
              inlineData: {
                mimeType: 'audio/pcm;rate=24000',
                data: Buffer.from([40, 50]).toString('base64'),
              },
            },
          ],
        },
        turnComplete: true,
      },
    });
    fakeSocket.simulateMessage({
      sessionResumptionUpdate: { newHandle: 'res-123', resumable: true },
    });
    fakeSocket.simulateMessage({ goAway: { timeLeft: '5s' } });
    fakeSocket.simulateMessage({ serverContent: { interrupted: true } });

    expect(events).toEqual([
      { type: 'inputTx', value: { text: 'Hello guest', final: true } },
      { type: 'outputTx', value: { text: 'Good evening!', final: true } },
      { type: 'turnStart' },
      { type: 'audioChunk', value: [10, 20, 30] },
      { type: 'audioChunk', value: [40, 50] },
      { type: 'turnComplete' },
      { type: 'resumption', value: { newHandle: 'res-123', resumable: true } },
      { type: 'goAway', value: 5000 },
      { type: 'interrupted' },
    ]);

    await handle.close();
    expect(fakeSocket.closedWith?.code).toBe(1000);
  });

  test('handles valid, malformed, unknown, duplicate and cancelled tool calls without exposing credentials', async () => {
    const fakeSocket = new FakeLiveSocket();
    const adapter = new GeminiLiveAdapter(
      { apiKey: 'secret-live-key', model: 'gemini-live-model' },
      {
        createSocket: () => {
          queueMicrotask(() => {
            fakeSocket.simulateOpen();
            fakeSocket.simulateMessage({ setupComplete: {} });
          });
          return fakeSocket;
        },
      },
    );
    const { events, callbacks } = makeCallbacks();
    const handle = await adapter.connect(makeConfig(), callbacks);

    fakeSocket.simulateMessage({
      toolCall: {
        functionCalls: [
          {
            id: 'call-1',
            name: 'report_objective_status',
            args: { objectiveKey: 'greet', status: 'met' },
          },
          {
            id: 'call-0',
            name: 'record_simulation_event',
            args: { eventKey: 'kitchen', outcomeKey: 'confirmed' },
          },
          {
            id: 'call-2',
            name: 'report_objective_status',
            args: {
              objectiveKey: 'confirm',
              status: 'met',
              evidence: [{ eventKey: 'kitchen', outcomeKey: 'confirmed' }],
            },
          },
          {
            id: 'call-3',
            name: 'report_objective_status',
            args: { objectiveKey: 'greet', status: 'met', extra: true },
          },
          {
            id: 'call-4',
            name: 'unknown_tool',
            args: { objectiveKey: 'greet', status: 'met' },
          },
          {
            id: 'call-5',
            name: 'report_objective_status',
            args: { objectiveKey: 'greet', status: 'not-a-status' },
          },
        ],
      },
    });

    expect(events).toEqual([
      {
        type: 'objective',
        value: { objectiveKey: 'greet', status: 'met' },
      },
      {
        type: 'objective',
        value: {
          objectiveKey: 'confirm',
          status: 'met',
          evidence: [{ eventKey: 'kitchen', outcomeKey: 'confirmed' }],
        },
      },
      {
        type: 'simulationEvent',
        value: { eventKey: 'kitchen', outcomeKey: 'confirmed' },
      },
    ]);
    const toolResponse = JSON.parse(fakeSocket.sentMessages[1]!) as {
      toolResponse: {
        functionResponses: Array<{
          id?: string;
          name: string;
          response: Record<string, unknown>;
        }>;
      };
    };
    expect(toolResponse.toolResponse.functionResponses).toHaveLength(6);
    expect(toolResponse.toolResponse.functionResponses[1]).toEqual({
      id: 'call-0',
      name: 'record_simulation_event',
      response: { result: 'acknowledged' },
    });
    expect(toolResponse.toolResponse.functionResponses[0]).toEqual({
      id: 'call-1',
      name: 'report_objective_status',
      response: { result: 'acknowledged' },
    });
    expect(toolResponse.toolResponse.functionResponses[3]).toEqual({
      id: 'call-3',
      name: 'report_objective_status',
      response: { result: 'rejected', reason: 'invalid_arguments' },
    });
    expect(toolResponse.toolResponse.functionResponses[4]).toEqual({
      id: 'call-4',
      name: 'unknown_tool',
      response: { result: 'rejected', reason: 'unsupported_function' },
    });

    // Repeated delivery of the same tool call id is acknowledged again but not re-emitted.
    fakeSocket.simulateMessage({
      toolCall: {
        functionCalls: [
          {
            id: 'call-1',
            name: 'report_objective_status',
            args: { objectiveKey: 'greet', status: 'met' },
          },
        ],
      },
    });
    expect(events.filter((event) => event.type === 'objective')).toHaveLength(
      2,
    );
    const repeated = JSON.parse(fakeSocket.sentMessages[2]!) as {
      toolResponse: {
        functionResponses: Array<{
          response: Record<string, unknown>;
        }>;
      };
    };
    expect(repeated.toolResponse.functionResponses[0]?.response).toEqual({
      result: 'acknowledged',
    });

    // Cancelled tool call ids must never emit signals or responses.
    const messagesBeforeCancel = fakeSocket.sentMessages.length;
    fakeSocket.simulateMessage({
      toolCallCancellation: { ids: ['call-cancelled'] },
    });
    fakeSocket.simulateMessage({
      toolCall: {
        functionCalls: [
          {
            id: 'call-cancelled',
            name: 'report_objective_status',
            args: { objectiveKey: 'greet', status: 'met' },
          },
        ],
      },
    });
    expect(events.filter((event) => event.type === 'objective')).toHaveLength(
      2,
    );
    expect(fakeSocket.sentMessages).toHaveLength(messagesBeforeCancel);

    // Malformed provider messages are ignored without mutating state.
    fakeSocket.simulateMessage({ toolCall: { functionCalls: 'invalid' } });
    fakeSocket.simulateMessage({ toolCall: [1, 2, 3] });
    expect(events.filter((event) => event.type === 'objective')).toHaveLength(
      2,
    );
    expect(fakeSocket.sentMessages.join('\n')).not.toContain('secret-live-key');
    await handle.close();
  });

  test('rejects on setup timeout and reports unexpected post-setup close via onError', async () => {
    const timeoutSocket = new FakeLiveSocket();
    const timeoutAdapter = new GeminiLiveAdapter(
      {
        apiKey: 'secret-live-key',
        model: 'gemini-live-model',
        setupTimeoutMs: 25,
      },
      {
        createSocket: () => {
          queueMicrotask(() => timeoutSocket.simulateOpen());
          return timeoutSocket;
        },
      },
    );

    const { callbacks: cb1 } = makeCallbacks();
    await expect(timeoutAdapter.connect(makeConfig(), cb1)).rejects.toThrow(
      'LIVE_PROVIDER_SETUP_TIMEOUT',
    );
    expect(timeoutSocket.closedWith?.code).toBe(1000);

    const dropSocket = new FakeLiveSocket();
    const dropAdapter = new GeminiLiveAdapter(
      { apiKey: 'secret-live-key', model: 'gemini-live-model' },
      {
        createSocket: () => {
          queueMicrotask(() => {
            dropSocket.simulateOpen();
            dropSocket.simulateMessage({ setupComplete: {} });
          });
          return dropSocket;
        },
      },
    );

    const { events, callbacks: cb2 } = makeCallbacks();
    await dropAdapter.connect(makeConfig(), cb2);
    dropSocket.emit('close', 1011, Buffer.from('internal error'));
    expect(events).toEqual([
      {
        type: 'error',
        value: {
          code: 'PROVIDER_UNAVAILABLE',
          message: 'Gemini Live closed (1011)',
          retryable: true,
        },
      },
    ]);
    expect(JSON.stringify(events)).not.toContain('secret-live-key');
  });

  test('notifies once for post-setup normal close and for error followed by close', async () => {
    const normalSocket = new FakeLiveSocket();
    const normalAdapter = new GeminiLiveAdapter(
      { apiKey: 'secret-live-key', model: 'gemini-live-model' },
      {
        createSocket: () => {
          queueMicrotask(() => {
            normalSocket.simulateOpen();
            normalSocket.simulateMessage({ setupComplete: {} });
          });
          return normalSocket;
        },
      },
    );
    const { events: normalEvents, callbacks: normalCallbacks } =
      makeCallbacks();
    const normalHandle = await normalAdapter.connect(
      makeConfig(),
      normalCallbacks,
    );
    normalSocket.emit('close', 1000, Buffer.from('normal provider close'));
    expect(normalEvents).toEqual([
      {
        type: 'error',
        value: {
          code: 'PROVIDER_UNAVAILABLE',
          message: 'Gemini Live closed (1000)',
          retryable: true,
        },
      },
    ]);
    await normalHandle.close();

    const errorSocket = new FakeLiveSocket();
    const errorAdapter = new GeminiLiveAdapter(
      { apiKey: 'secret-live-key', model: 'gemini-live-model' },
      {
        createSocket: () => {
          queueMicrotask(() => {
            errorSocket.simulateOpen();
            errorSocket.simulateMessage({ setupComplete: {} });
          });
          return errorSocket;
        },
      },
    );
    const { events: errorEvents, callbacks: errorCallbacks } = makeCallbacks();
    const errorHandle = await errorAdapter.connect(
      makeConfig(),
      errorCallbacks,
    );
    errorSocket.emit('error', new Error('transport failure'));
    errorSocket.emit('close', 1006, Buffer.from('abnormal'));
    expect(errorEvents).toEqual([
      {
        type: 'error',
        value: {
          code: 'PROVIDER_UNAVAILABLE',
          message: 'Gemini Live transport error',
          retryable: true,
        },
      },
    ]);
    await errorHandle.close();
  });
});
