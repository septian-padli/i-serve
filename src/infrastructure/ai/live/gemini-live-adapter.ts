import WebSocket, { type RawData } from 'ws';
import {
  END_CONVERSATION_TOOL_DECLARATION,
  END_CONVERSATION_TOOL_NAME,
  OBJECTIVE_SIGNAL_TOOL_DECLARATION,
  OBJECTIVE_SIGNAL_TOOL_NAME,
  SIMULATION_EVENT_TOOL_DECLARATION,
  SIMULATION_EVENT_TOOL_NAME,
  parseEndConversationArgs,
  parseObjectiveSignalArgs,
  parseSimulationEventArgs,
} from './objective-tool';
import type {
  LiveAdapter,
  LiveSessionCallbacks,
  LiveSessionConfig,
  LiveSessionHandle,
} from './types';

export const GEMINI_LIVE_WS_URL =
  'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent';
export const GEMINI_LIVE_DEFAULT_SETUP_TIMEOUT_MS = 15_000;
export const GEMINI_LIVE_DEFAULT_VOICE = 'Aoede';

export interface GeminiLiveAdapterConfig {
  apiKey: string;
  model: string;
  voice?: string;
  wsUrl?: string;
  setupTimeoutMs?: number;
}

export interface GeminiLiveSocket {
  readonly readyState: number;
  readonly OPEN: number;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  on(event: 'open', listener: () => void): unknown;
  on(event: 'message', listener: (data: RawData) => void): unknown;
  on(event: 'error', listener: (err: Error) => void): unknown;
  on(event: 'close', listener: (code: number, reason: Buffer) => void): unknown;
}

export interface GeminiLiveAdapterDependencies {
  createSocket?: (
    url: string,
    headers: Record<string, string>,
  ) => GeminiLiveSocket;
}

export function buildGeminiLiveSetupMessage(
  config: LiveSessionConfig,
  model: string,
  voice: string,
): Record<string, unknown> {
  const qualifiedModel = model.startsWith('models/')
    ? model
    : `models/${model}`;
  return {
    setup: {
      model: qualifiedModel,
      generationConfig: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: {
              voiceName: voice,
            },
          },
        },
      },
      systemInstruction: {
        parts: [{ text: config.systemInstruction }],
      },
      inputAudioTranscription: {},
      outputAudioTranscription: {},
      tools: [
        {
          functionDeclarations: [
            OBJECTIVE_SIGNAL_TOOL_DECLARATION,
            SIMULATION_EVENT_TOOL_DECLARATION,
            END_CONVERSATION_TOOL_DECLARATION,
          ],
        },
      ],
      sessionResumption: config.resumptionHandle
        ? { handle: config.resumptionHandle }
        : {},
    },
  };
}

export function parseGoAwayDurationMs(timeLeft: unknown): number | undefined {
  if (typeof timeLeft === 'number' && Number.isFinite(timeLeft)) {
    return Math.max(0, Math.round(timeLeft));
  }
  if (typeof timeLeft !== 'string') return undefined;
  const trimmed = timeLeft.trim();
  const msMatch = /^(\d+(?:\.\d+)?)ms$/i.exec(trimmed);
  if (msMatch?.[1]) {
    const val = Number(msMatch[1]);
    return Number.isFinite(val) ? Math.max(0, Math.round(val)) : undefined;
  }
  const sMatch = /^(\d+(?:\.\d+)?)s$/i.exec(trimmed);
  if (sMatch?.[1]) {
    const val = Number(sMatch[1]);
    return Number.isFinite(val)
      ? Math.max(0, Math.round(val * 1000))
      : undefined;
  }
  return undefined;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, unknown>;
}

function decodeRawData(data: RawData): string {
  if (typeof data === 'string') return data;
  if (Buffer.isBuffer(data)) return data.toString('utf8');
  if (Array.isArray(data)) return Buffer.concat(data).toString('utf8');
  return Buffer.from(data).toString('utf8');
}

export class GeminiLiveAdapter implements LiveAdapter {
  private readonly config: GeminiLiveAdapterConfig;
  private readonly createSocket: (
    url: string,
    headers: Record<string, string>,
  ) => GeminiLiveSocket;

  constructor(
    config: GeminiLiveAdapterConfig,
    dependencies: GeminiLiveAdapterDependencies = {},
  ) {
    this.config = config;
    this.createSocket =
      dependencies.createSocket ??
      ((url, headers) => new WebSocket(url, { headers }));
  }

  connect(
    config: LiveSessionConfig,
    callbacks: LiveSessionCallbacks,
  ): Promise<LiveSessionHandle> {
    const wsUrl = this.config.wsUrl ?? GEMINI_LIVE_WS_URL;
    const voice = this.config.voice ?? GEMINI_LIVE_DEFAULT_VOICE;
    const setupTimeoutMs =
      this.config.setupTimeoutMs ?? GEMINI_LIVE_DEFAULT_SETUP_TIMEOUT_MS;

    const socket = this.createSocket(wsUrl, {
      'x-goog-api-key': this.config.apiKey,
    });

    return new Promise<LiveSessionHandle>((resolve, reject) => {
      let setupDone = false;
      let closed = false;
      let turnActive = false;
      let transportFailureNotified = false;
      const invokeCallback = (invoke: () => void | Promise<void>): void => {
        try {
          const pending = invoke();
          if (pending && typeof pending.then === 'function') {
            void pending.catch(() => {});
          }
        } catch {
          // Provider callbacks must not break socket parsing.
        }
      };
      const toolCallResponses = new Map<
        string,
        { id?: string; name: string; response: Record<string, unknown> }
      >();
      const cancelledToolCallIds = new Set<string>();
      let providerMessageSequence = 0;

      const finishTurnIfActive = () => {
        if (turnActive) {
          turnActive = false;
          callbacks.onTurnComplete();
        }
      };

      const cleanupSetupTimer = () => {
        if (setupTimer !== null) {
          clearTimeout(setupTimer);
          setupTimer = null;
        }
      };

      let setupTimer: ReturnType<typeof setTimeout> | null = setTimeout(() => {
        if (setupDone || closed) return;
        closed = true;
        try {
          socket.close(1000, 'Setup timeout');
        } catch {
          // Ignore close errors on unestablished sockets.
        }
        reject(new Error('LIVE_PROVIDER_SETUP_TIMEOUT'));
      }, setupTimeoutMs);

      const handle: LiveSessionHandle = {
        sendAudio: async (pcmInput: Uint8Array) => {
          if (closed || !setupDone || socket.readyState !== socket.OPEN) {
            return;
          }
          socket.send(
            JSON.stringify({
              realtimeInput: {
                audio: {
                  mimeType: `audio/pcm;rate=${config.inputFormat.sampleRateHz}`,
                  data: Buffer.from(pcmInput).toString('base64'),
                },
              },
            }),
          );
        },

        triggerAiGreeting: async () => {
          if (closed || !setupDone || socket.readyState !== socket.OPEN) {
            return;
          }
          socket.send(
            JSON.stringify({
              clientContent: {
                turns: [
                  {
                    role: 'user',
                    parts: [
                      {
                        text: 'Begin the hospitality role-play now by greeting the student in character as the Virtual Guest.',
                      },
                    ],
                  },
                ],
                turnComplete: true,
              },
            }),
          );
        },

        cancelCurrentResponse: async () => {
          turnActive = false;
          if (closed || !setupDone || socket.readyState !== socket.OPEN) {
            return;
          }
          socket.send(
            JSON.stringify({
              realtimeInput: {
                activityStart: {},
              },
            }),
          );
        },

        close: async () => {
          if (closed) return;
          closed = true;
          turnActive = false;
          cleanupSetupTimer();
          try {
            socket.close(1000, 'Session closed');
          } catch {
            // Ignore already-closed sockets.
          }
        },
      };

      socket.on('open', () => {
        if (closed) return;
        socket.send(
          JSON.stringify(
            buildGeminiLiveSetupMessage(config, this.config.model, voice),
          ),
        );
      });

      socket.on('message', (raw) => {
        if (closed || transportFailureNotified) return;
        let parsed: unknown;
        try {
          parsed = JSON.parse(decodeRawData(raw));
        } catch {
          return;
        }
        const root = asRecord(parsed);
        if (!root) return;

        if (!setupDone && 'setupComplete' in root) {
          setupDone = true;
          cleanupSetupTimer();
          resolve(handle);
          return;
        }

        if (!setupDone) return;

        const toolCallCancellation = asRecord(root.toolCallCancellation);
        if (toolCallCancellation && Array.isArray(toolCallCancellation.ids)) {
          for (const id of toolCallCancellation.ids) {
            if (typeof id === 'string' && id.length > 0) {
              cancelledToolCallIds.add(id);
            }
          }
        }

        const toolCall = asRecord(root.toolCall);
        if (toolCall && Array.isArray(toolCall.functionCalls)) {
          type ToolCallResponse = {
            id?: string;
            name: string;
            response: Record<string, unknown>;
          };
          const rawCalls = toolCall.functionCalls.filter((rawCall) => {
            const call = asRecord(rawCall);
            return Boolean(call && typeof call.name === 'string' && call.name);
          });
          const simulationCalls = rawCalls.filter(
            (rawCall) => asRecord(rawCall)?.name === SIMULATION_EVENT_TOOL_NAME,
          );
          const otherCalls = rawCalls.filter(
            (rawCall) => asRecord(rawCall)?.name !== SIMULATION_EVENT_TOOL_NAME,
          );
          const providerMessageId = (providerMessageSequence += 1);
          const meta = { providerMessageId };
          const callIndex = new Map<unknown, number>();
          rawCalls.forEach((rawCall, index) => callIndex.set(rawCall, index));
          const responseByIndex = new Map<number, ToolCallResponse>();
          // Objective calls are observed before simulation operations in the
          // same provider message, so objective evidence cannot cite an event
          // accepted from the same message.
          for (const rawCall of [...otherCalls, ...simulationCalls]) {
            const call = asRecord(rawCall);
            if (!call || typeof call.name !== 'string' || !call.name) continue;
            const index = callIndex.get(rawCall);
            if (index === undefined) continue;
            const callId =
              typeof call.id === 'string' && call.id.length > 0
                ? call.id
                : undefined;
            if (callId && cancelledToolCallIds.has(callId)) continue;
            if (callId && toolCallResponses.has(callId)) {
              responseByIndex.set(index, toolCallResponses.get(callId)!);
              continue;
            }
            let response: ToolCallResponse;
            let accepted = false;
            if (call.name === OBJECTIVE_SIGNAL_TOOL_NAME) {
              const signal = parseObjectiveSignalArgs(call.args);
              if (signal) {
                accepted = true;
                invokeCallback(() => callbacks.onObjectiveSignal(signal, meta));
              }
            } else if (call.name === SIMULATION_EVENT_TOOL_NAME) {
              const event = parseSimulationEventArgs(call.args);
              if (event) {
                accepted = true;
                invokeCallback(() =>
                  callbacks.onSimulationEvent?.(event, meta),
                );
              }
            } else if (call.name === END_CONVERSATION_TOOL_NAME) {
              const endSignal = parseEndConversationArgs(call.args);
              if (endSignal) {
                accepted = true;
                invokeCallback(() =>
                  callbacks.onEndConversation?.(endSignal, meta),
                );
              }
            }
            if (accepted) {
              response = {
                ...(callId ? { id: callId } : {}),
                name: call.name,
                response: { result: 'acknowledged' },
              };
            } else {
              const knownTool =
                call.name === OBJECTIVE_SIGNAL_TOOL_NAME ||
                call.name === SIMULATION_EVENT_TOOL_NAME ||
                call.name === END_CONVERSATION_TOOL_NAME;
              response = {
                ...(callId ? { id: callId } : {}),
                name: call.name,
                response: {
                  result: 'rejected',
                  reason: knownTool
                    ? 'invalid_arguments'
                    : 'unsupported_function',
                },
              };
            }
            if (callId) toolCallResponses.set(callId, response);
            responseByIndex.set(index, response);
          }
          const orderedResponses = rawCalls
            .map((_, index) => responseByIndex.get(index))
            .filter(
              (response): response is ToolCallResponse =>
                response !== undefined,
            );
          if (
            orderedResponses.length > 0 &&
            socket.readyState === socket.OPEN &&
            !closed
          ) {
            socket.send(
              JSON.stringify({
                toolResponse: { functionResponses: orderedResponses },
              }),
            );
          }
        }

        const serverContent = asRecord(root.serverContent);
        if (serverContent) {
          if (serverContent.interrupted === true) {
            turnActive = false;
            callbacks.onInterrupted();
          }

          const inputTx = asRecord(serverContent.inputTranscription);
          if (
            inputTx &&
            typeof inputTx.text === 'string' &&
            inputTx.text.length > 0
          ) {
            callbacks.onInputTranscript(
              inputTx.text,
              Boolean(inputTx.finished),
            );
          }

          const outputTx = asRecord(serverContent.outputTranscription);
          if (
            outputTx &&
            typeof outputTx.text === 'string' &&
            outputTx.text.length > 0
          ) {
            callbacks.onOutputTranscript(
              outputTx.text,
              Boolean(outputTx.finished),
            );
          }

          const modelTurn = asRecord(serverContent.modelTurn);
          const parts =
            modelTurn && Array.isArray(modelTurn.parts) ? modelTurn.parts : [];
          for (const part of parts) {
            const partRec = asRecord(part);
            const inlineData = partRec ? asRecord(partRec.inlineData) : null;
            if (!inlineData) continue;
            const mimeType =
              typeof inlineData.mimeType === 'string'
                ? inlineData.mimeType
                : '';
            const data =
              typeof inlineData.data === 'string' ? inlineData.data : '';
            if (mimeType.startsWith('audio/pcm') && data.length > 0) {
              if (!turnActive) {
                turnActive = true;
                callbacks.onTurnStart();
              }
              const pcmBytes = new Uint8Array(Buffer.from(data, 'base64'));
              if (pcmBytes.byteLength > 0) {
                callbacks.onAudioChunk(pcmBytes);
              }
            }
          }

          if (serverContent.turnComplete === true) {
            finishTurnIfActive();
          }
        }

        const resumptionUpdate = asRecord(root.sessionResumptionUpdate);
        if (
          resumptionUpdate &&
          typeof resumptionUpdate.newHandle === 'string' &&
          resumptionUpdate.newHandle.length > 0
        ) {
          callbacks.onResumptionUpdate({
            newHandle: resumptionUpdate.newHandle,
            resumable: Boolean(resumptionUpdate.resumable),
          });
        }

        const goAway = asRecord(root.goAway);
        if (goAway) {
          callbacks.onGoAway(parseGoAwayDurationMs(goAway.timeLeft));
        }
      });

      socket.on('error', () => {
        if (closed) return;
        if (!setupDone) {
          closed = true;
          cleanupSetupTimer();
          reject(new Error('LIVE_PROVIDER_UNAVAILABLE'));
          return;
        }
        if (transportFailureNotified) return;
        transportFailureNotified = true;
        callbacks.onError({
          code: 'PROVIDER_UNAVAILABLE',
          message: 'Gemini Live transport error',
          retryable: true,
        });
      });

      socket.on('close', (code) => {
        if (closed) return;
        closed = true;
        cleanupSetupTimer();
        if (!setupDone) {
          reject(new Error('LIVE_PROVIDER_UNAVAILABLE'));
          return;
        }
        if (transportFailureNotified) return;
        transportFailureNotified = true;
        callbacks.onError({
          code: 'PROVIDER_UNAVAILABLE',
          message: `Gemini Live closed (${code})`,
          retryable: code !== 1008 && code !== 4001,
        });
      });
    });
  }
}
