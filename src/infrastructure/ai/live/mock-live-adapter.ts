import type {
  LiveAdapter,
  LiveSessionCallbacks,
  LiveSessionConfig,
  LiveSessionHandle,
} from './types';

export interface MockLiveScriptOptions {
  /** Number of 24kHz PCM chunks emitted per Virtual Guest turn. */
  chunksPerResponse?: number;
  /** Byte size of each synthetic output PCM chunk. */
  chunkBytes?: number;
  /** Delay in ms between consecutive output chunks (tests barge-in mid-stream). */
  chunkDelayMs?: number;
  /** Number of Student input audio frames before triggering a reply turn. */
  framesPerStudentTurn?: number;
  /** Optional objective key to signal as 'met' on Student turn N. */
  meetObjectiveOnTurn?: { turn: number; objectiveKey: string };
  /** Emit simulated GoAway notice on Student turn N. */
  goAwayOnTurn?: number;
  /** Emit simulated provider error on Student turn N. */
  errorOnTurn?: {
    turn: number;
    retryable: boolean;
    message?: string;
  };
  /** Simulate provider-initiated VAD barge-in interrupt when input arrives mid-playback. */
  autoVadInterrupt?: boolean;
}

function makeSyntheticPcmChunk(size: number, seedByte: number): Uint8Array {
  const buf = new Uint8Array(size);
  buf.fill(seedByte);
  return buf;
}

/**
 * Deterministic in-memory mock of Gemini Live for Phase 2 gateway testing
 * without external API calls or costs (`TEST_STRATEGY.md` TS-04).
 */
export class MockLiveAdapter implements LiveAdapter {
  public readonly connections: LiveSessionConfig[] = [];
  public readonly receivedAudioChunks: Array<{
    sessionId: string;
    bytes: Uint8Array;
  }> = [];
  public greetingTriggeredCount = 0;
  public cancelCount = 0;
  public closedCount = 0;

  constructor(private readonly options: MockLiveScriptOptions = {}) {}

  async connect(
    config: LiveSessionConfig,
    callbacks: LiveSessionCallbacks,
  ): Promise<LiveSessionHandle> {
    this.connections.push(config);

    const chunksPerResponse = this.options.chunksPerResponse ?? 3;
    const chunkBytes = this.options.chunkBytes ?? 960;
    const chunkDelayMs = this.options.chunkDelayMs ?? 15;
    const framesPerTurn = this.options.framesPerStudentTurn ?? 2;

    let closed = false;
    let activeTurnCancelled = false;
    let activeTurnPlaying = false;
    let bufferedFrames = 0;
    let studentTurnCount = 0;
    let emitChain = Promise.resolve();

    const emitGuestTurn = (text: string) => {
      emitChain = emitChain.then(async () => {
        if (closed) return;
        activeTurnCancelled = false;
        activeTurnPlaying = true;
        callbacks.onTurnStart();

        for (let i = 0; i < chunksPerResponse; i += 1) {
          if (closed || activeTurnCancelled) {
            activeTurnPlaying = false;
            return;
          }
          callbacks.onAudioChunk(
            makeSyntheticPcmChunk(chunkBytes, (i + 1) & 0xff),
          );
          if (chunkDelayMs > 0 && i < chunksPerResponse - 1) {
            await Bun.sleep(chunkDelayMs);
          }
        }

        if (closed || activeTurnCancelled) {
          activeTurnPlaying = false;
          return;
        }
        activeTurnPlaying = false;
        callbacks.onOutputTranscript(text, true);
        callbacks.onTurnComplete();
        callbacks.onResumptionUpdate({
          newHandle: `mock-handle-${config.sessionSlug}-t${studentTurnCount}`,
          resumable: true,
        });
      });
    };

    return {
      triggerAiGreeting: async () => {
        if (closed) return;
        this.greetingTriggeredCount += 1;
        emitGuestTurn(
          '[SYNTHETIC GUEST] Good evening, welcome to our restaurant.',
        );
      },

      sendAudio: async (pcmInput: Uint8Array) => {
        if (closed) return;
        this.receivedAudioChunks.push({
          sessionId: config.sessionId,
          bytes: new Uint8Array(pcmInput),
        });

        if (this.options.autoVadInterrupt && activeTurnPlaying) {
          activeTurnCancelled = true;
          activeTurnPlaying = false;
          callbacks.onInterrupted();
        }

        bufferedFrames += 1;
        if (bufferedFrames >= framesPerTurn) {
          bufferedFrames = 0;
          studentTurnCount += 1;

          callbacks.onInputTranscript(
            `[SYNTHETIC STUDENT TURN ${studentTurnCount}] Good evening, I have a reservation.`,
            true,
          );

          if (
            this.options.errorOnTurn &&
            studentTurnCount === this.options.errorOnTurn.turn
          ) {
            callbacks.onError({
              code: 'PROVIDER_UNAVAILABLE',
              message:
                this.options.errorOnTurn.message ?? 'Simulated provider error',
              retryable: this.options.errorOnTurn.retryable,
            });
            return;
          }

          if (this.options.goAwayOnTurn === studentTurnCount) {
            callbacks.onGoAway(5000);
          }

          if (
            this.options.meetObjectiveOnTurn &&
            studentTurnCount === this.options.meetObjectiveOnTurn.turn
          ) {
            callbacks.onObjectiveSignal({
              objectiveKey: this.options.meetObjectiveOnTurn.objectiveKey,
              status: 'met',
            });
          }

          emitGuestTurn(
            `[SYNTHETIC GUEST REPLY ${studentTurnCount}] Certainly, let me check your table.`,
          );
        }
      },

      cancelCurrentResponse: async () => {
        this.cancelCount += 1;
        activeTurnCancelled = true;
        activeTurnPlaying = false;
      },

      close: async () => {
        if (closed) return;
        closed = true;
        activeTurnCancelled = true;
        activeTurnPlaying = false;
        this.closedCount += 1;
      },
    };
  }
}
