import type { Page } from '@playwright/test';

export interface ControlledMicrophoneTrace {
  getUserMediaCalls: number;
  streamTrackCount: number;
  sentBinaryFrames: number;
  sentNonSilentFrames: number;
  receivedBinaryFrames: number;
  playbackStarts: number;
  playbackStops: number;
  terminalEvents: number;
  objectiveProgressEvents: number;
  playbackAckSent: number;
  audioSourceStarts: number;
  audioSourceEnded: number;
  lastPlaybackGeneration: string | null;
  lastPlaybackStartAt: number | null;
  lastReceivedAudioSequence: string | null;
  lastReceivedAudioAt: number | null;
  lastAudioEndedAt: number | null;
  lastAck: {
    generation: string;
    lastPlayedAudioSequence: string;
    at: number;
  } | null;
  terminalAt: number | null;
}

interface ControlledMicrophoneApi {
  requestSpeechBurst(): void;
  trace(): ControlledMicrophoneTrace;
}

declare global {
  interface Window {
    __qaControlledMic?: ControlledMicrophoneApi;
  }
}

/**
 * Installs a deterministic synthetic microphone. The browser receives a real
 * MediaStream from an AudioContext so the application capture path
 * (getUserMedia -> MediaStreamAudioSourceNode -> ScriptProcessor -> PCM frames
 * -> WebSocket) is exercised without a physical device or external service.
 *
 * The stream is exact digital silence until the test requests a 150ms speech
 * burst. A constant 150ms signal overlaps at least two 100ms PCM frames; the
 * E2E mock VAD resets its partial frame counter on subsequent digital silence,
 * so one requested burst produces exactly one synthetic student turn.
 */
export async function installControlledMicrophone(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const trace: ControlledMicrophoneTrace = {
      getUserMediaCalls: 0,
      streamTrackCount: 0,
      sentBinaryFrames: 0,
      sentNonSilentFrames: 0,
      receivedBinaryFrames: 0,
      playbackStarts: 0,
      playbackStops: 0,
      terminalEvents: 0,
      objectiveProgressEvents: 0,
      playbackAckSent: 0,
      audioSourceStarts: 0,
      audioSourceEnded: 0,
      lastPlaybackGeneration: null,
      lastPlaybackStartAt: null,
      lastReceivedAudioSequence: null,
      lastReceivedAudioAt: null,
      lastAudioEndedAt: null,
      lastAck: null,
      terminalAt: null,
    };
    let generator: { ctx: AudioContext; gain: GainNode } | null = null;
    const queueSpeechBurst = () => {
      if (!generator) return;
      const now = generator.ctx.currentTime;
      const gain = generator.gain.gain;
      gain.cancelScheduledValues(now);
      gain.setValueAtTime(1, now);
      gain.setValueAtTime(0, now + 0.15);
    };

    if (navigator.mediaDevices) {
      navigator.mediaDevices.getUserMedia = async () => {
        trace.getUserMediaCalls += 1;
        const ctx = new AudioContext({ sampleRate: 48_000 });
        const source = ctx.createConstantSource();
        source.offset.value = 0.35;
        const gain = ctx.createGain();
        gain.gain.value = 0;
        const destination = ctx.createMediaStreamDestination();
        source.connect(gain);
        gain.connect(destination);
        source.start();
        await ctx.resume().catch(() => {});
        generator = { ctx, gain };
        trace.streamTrackCount = destination.stream.getTracks().length;
        return destination.stream;
      };
    }

    const NativeWebSocket = window.WebSocket;
    class ControlledTraceWebSocket extends NativeWebSocket {
      constructor(url: string | URL, protocols?: string | string[]) {
        super(url, protocols);
        this.addEventListener('message', (event) => {
          if (typeof event.data === 'string') {
            try {
              const parsed = JSON.parse(event.data) as {
                type?: unknown;
                payload?: Record<string, unknown>;
              };
              if (typeof parsed.type !== 'string') return;
              if (parsed.type === 'playback_start') {
                trace.playbackStarts += 1;
                trace.lastPlaybackStartAt = Date.now();
                const generation = parsed.payload?.playbackGeneration;
                if (typeof generation === 'string') {
                  trace.lastPlaybackGeneration = generation;
                }
              } else if (parsed.type === 'playback_stop') {
                trace.playbackStops += 1;
              } else if (parsed.type === 'terminal') {
                trace.terminalEvents += 1;
                trace.terminalAt = Date.now();
              } else if (parsed.type === 'objective_progress') {
                trace.objectiveProgressEvents += 1;
              }
            } catch {
              // Ignore non-JSON text frames.
            }
          } else if (event.data instanceof ArrayBuffer) {
            trace.receivedBinaryFrames += 1;
            if (event.data.byteLength > 25) {
              const view = new DataView(event.data);
              trace.lastReceivedAudioSequence = view
                .getBigUint64(1, false)
                .toString();
              trace.lastReceivedAudioAt = Date.now();
            }
          }
        });
      }

      override send(
        data: string | ArrayBufferLike | Blob | ArrayBufferView,
      ): void {
        if (typeof data === 'string') {
          try {
            const parsed = JSON.parse(data) as {
              type?: unknown;
              payload?: Record<string, unknown>;
            };
            if (parsed.type === 'playback_ack') {
              const generation = parsed.payload?.playbackGeneration;
              const sequence = parsed.payload?.lastPlayedAudioSequence;
              if (
                typeof generation === 'string' &&
                typeof sequence === 'string'
              ) {
                trace.playbackAckSent += 1;
                trace.lastAck = {
                  generation,
                  lastPlayedAudioSequence: sequence,
                  at: Date.now(),
                };
              }
            }
          } catch {
            // Ignore non-JSON text frames.
          }
        } else {
          const bytes =
            data instanceof ArrayBuffer
              ? new Uint8Array(data)
              : ArrayBuffer.isView(data)
                ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
                : null;
          if (bytes && bytes.byteLength > 25) {
            trace.sentBinaryFrames += 1;
            let nonSilent = false;
            for (let index = 25; index < bytes.byteLength; index += 1) {
              if (bytes[index] !== 0) {
                nonSilent = true;
                break;
              }
            }
            if (nonSilent) trace.sentNonSilentFrames += 1;
          }
        }
        super.send(data);
      }
    }
    window.WebSocket = ControlledTraceWebSocket;

    if (typeof AudioBufferSourceNode !== 'undefined') {
      const nativeStart = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (
        this: AudioBufferSourceNode,
        when?: number,
        offset?: number,
        duration?: number,
      ) {
        trace.audioSourceStarts += 1;
        this.addEventListener('ended', () => {
          trace.audioSourceEnded += 1;
          trace.lastAudioEndedAt = Date.now();
        });
        nativeStart.call(this, when, offset, duration);
      };
    }

    window.__qaControlledMic = {
      requestSpeechBurst() {
        queueSpeechBurst();
      },
      trace() {
        return {
          ...trace,
          lastAck: trace.lastAck ? { ...trace.lastAck } : null,
        };
      },
    };
  });
}

export async function requestControlledSpeechBurst(page: Page): Promise<void> {
  await page.evaluate(() => {
    const api = window.__qaControlledMic;
    if (!api) throw new Error('controlled microphone fixture is not installed');
    api.requestSpeechBurst();
  });
}

export async function readControlledMicrophoneTrace(
  page: Page,
): Promise<ControlledMicrophoneTrace> {
  const trace = await page.evaluate(
    () => window.__qaControlledMic?.trace() ?? null,
  );
  if (!trace) {
    throw new Error('controlled microphone fixture is not installed');
  }
  return trace;
}
