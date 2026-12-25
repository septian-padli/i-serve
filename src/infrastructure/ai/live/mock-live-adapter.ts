import { readFileSync } from 'node:fs';
import type {
  ObjectiveEvidenceRef,
  ObjectiveSignalStatus,
  SimulationEventReport,
} from './objective-tool';
import { containsNonSilentPcm } from './pcm';
import type {
  LiveAdapter,
  LiveSessionCallbacks,
  LiveSessionConfig,
  LiveSessionHandle,
} from './types';

export interface MockObjectiveSignalSpec {
  turn: number;
  objectiveKey: string;
  status?: ObjectiveSignalStatus;
  evidence?: ObjectiveEvidenceRef[];
}

export interface MockLiveScriptOptions {
  /** Optional path to a 24kHz 16-bit mono PCM WAV file to stream instead of synthetic bytes. */
  audioWavPath?: string;
  /** Number of 24kHz PCM chunks emitted per Virtual Guest turn. */
  chunksPerResponse?: number;
  /** Byte size of each synthetic output PCM chunk. */
  chunkBytes?: number;
  /** Delay in ms between consecutive output chunks (tests barge-in mid-stream). */
  chunkDelayMs?: number;
  /** Number of Student input audio frames before triggering a reply turn. */
  framesPerStudentTurn?: number;
  /**
   * Mock VAD endpointing: exact digital silence resets partially accumulated
   * input frames, so one continuous speech burst produces one student turn.
   */
  resetTurnCounterOnSilence?: boolean;
  /** Optional objective key to signal as 'met' on Student turn N. */
  meetObjectiveOnTurn?: {
    turn: number;
    objectiveKey: string;
    status?: ObjectiveSignalStatus;
    evidence?: ObjectiveEvidenceRef[];
  };
  /** Additional candidate objective signals emitted on Student turn N. */
  objectiveSignalsOnTurn?: MockObjectiveSignalSpec[];
  /** Candidate simulation events recorded on Student turn N. */
  simulationEventsOnTurn?: Array<{ turn: number } & SimulationEventReport>;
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

const EXPECTED_WAV_FORMAT = 1;
const EXPECTED_WAV_CHANNELS = 1;
const EXPECTED_WAV_SAMPLE_RATE = 24_000;
const EXPECTED_WAV_BITS_PER_SAMPLE = 16;

function loadWavPcmChunks(
  audioWavPath: string,
  chunkBytes: number,
): Uint8Array[] | null {
  let buf: Buffer;
  try {
    buf = readFileSync(audioWavPath);
  } catch {
    return null;
  }

  if (
    buf.byteLength < 12 ||
    buf.toString('ascii', 0, 4) !== 'RIFF' ||
    buf.toString('ascii', 8, 12) !== 'WAVE'
  ) {
    return null;
  }

  let hasValidFmt = false;
  let dataSlice: Buffer | null = null;
  let offset = 12;

  while (offset + 8 <= buf.byteLength) {
    const chunkId = buf.toString('ascii', offset, offset + 4);
    const chunkSize = buf.readUInt32LE(offset + 4);
    const dataStart = offset + 8;
    const dataEnd = dataStart + chunkSize;
    if (dataEnd > buf.byteLength) {
      return null;
    }

    if (chunkId === 'fmt ') {
      if (chunkSize < 16) return null;
      const audioFormat = buf.readUInt16LE(dataStart);
      const channels = buf.readUInt16LE(dataStart + 2);
      const sampleRate = buf.readUInt32LE(dataStart + 4);
      const bitsPerSample = buf.readUInt16LE(dataStart + 14);
      if (
        audioFormat !== EXPECTED_WAV_FORMAT ||
        channels !== EXPECTED_WAV_CHANNELS ||
        sampleRate !== EXPECTED_WAV_SAMPLE_RATE ||
        bitsPerSample !== EXPECTED_WAV_BITS_PER_SAMPLE
      ) {
        return null;
      }
      hasValidFmt = true;
    } else if (chunkId === 'data') {
      dataSlice = buf.subarray(dataStart, dataEnd);
    }

    // RIFF subchunks are word-aligned (padded to even byte boundaries).
    offset = dataEnd + (chunkSize % 2);
  }

  if (!hasValidFmt || !dataSlice) {
    return null;
  }

  const usableBytes = dataSlice.byteLength - (dataSlice.byteLength % 2);
  if (usableBytes < 2) {
    return null;
  }

  const alignedChunkBytes = Math.max(2, chunkBytes - (chunkBytes % 2));
  const chunks: Uint8Array[] = [];
  for (let pos = 0; pos < usableBytes; pos += alignedChunkBytes) {
    const end = Math.min(pos + alignedChunkBytes, usableBytes);
    chunks.push(new Uint8Array(dataSlice.subarray(pos, end)));
  }

  return chunks.length > 0 ? chunks : null;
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

    const wavChunks = this.options.audioWavPath
      ? loadWavPcmChunks(
          this.options.audioWavPath,
          this.options.chunkBytes ?? 4800,
        )
      : null;
    const chunksPerResponse =
      this.options.chunksPerResponse ?? (wavChunks ? wavChunks.length : 3);
    const chunkBytes = this.options.chunkBytes ?? (wavChunks ? 4800 : 960);
    const chunkDelayMs = this.options.chunkDelayMs ?? (wavChunks ? 85 : 15);
    const framesPerTurn = this.options.framesPerStudentTurn ?? 2;

    let closed = false;
    let activeTurnCancelled = false;
    let activeTurnPlaying = false;
    let bufferedFrames = 0;
    let studentTurnCount = 0;
    let providerMessageSequence = 0;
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
            wavChunks
              ? wavChunks[i % wavChunks.length]!
              : makeSyntheticPcmChunk(chunkBytes, (i + 1) & 0xff),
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

        // Deterministic mock VAD: exact digital silence is not speech and does
        // not advance synthetic student turns; captured frames are still recorded.
        if (containsNonSilentPcm(pcmInput)) {
          bufferedFrames += 1;
        } else if (this.options.resetTurnCounterOnSilence) {
          bufferedFrames = 0;
        }
        if (bufferedFrames >= framesPerTurn) {
          bufferedFrames = 0;
          studentTurnCount += 1;
          const providerMessageId = (providerMessageSequence += 1);
          const meta = { providerMessageId };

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

          for (const event of this.options.simulationEventsOnTurn ?? []) {
            if (event.turn === studentTurnCount) {
              callbacks.onSimulationEvent?.(
                {
                  eventKey: event.eventKey,
                  outcomeKey: event.outcomeKey,
                },
                meta,
              );
            }
          }
          const signals: MockObjectiveSignalSpec[] = [];
          if (
            this.options.meetObjectiveOnTurn &&
            studentTurnCount === this.options.meetObjectiveOnTurn.turn
          ) {
            signals.push({
              turn: studentTurnCount,
              objectiveKey: this.options.meetObjectiveOnTurn.objectiveKey,
              status: this.options.meetObjectiveOnTurn.status ?? 'met',
              evidence: this.options.meetObjectiveOnTurn.evidence,
            });
          }
          for (const spec of this.options.objectiveSignalsOnTurn ?? []) {
            if (spec.turn === studentTurnCount) signals.push(spec);
          }
          for (const spec of signals) {
            callbacks.onObjectiveSignal(
              {
                objectiveKey: spec.objectiveKey,
                status: spec.status ?? 'met',
                ...(spec.evidence !== undefined
                  ? { evidence: spec.evidence }
                  : {}),
              },
              meta,
            );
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
