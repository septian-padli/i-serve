/**
 * Tracks Virtual Guest playback generations, monotonic outbound audio sequences,
 * barge-in cancellation, and client `playback_ack` telemetry for one connection.
 */
export class BargeInController {
  private currentGeneration = 0n;
  private outboundAudioSequence = 0n;
  private playing = false;
  private readonly ackedByGeneration = new Map<string, bigint>();

  get activeGeneration(): bigint {
    return this.currentGeneration;
  }

  get isPlaying(): boolean {
    return this.playing;
  }

  startGeneration(): string {
    this.currentGeneration += 1n;
    this.playing = true;
    return this.currentGeneration.toString();
  }

  isGenerationActive(generation: bigint): boolean {
    return this.playing && this.currentGeneration === generation;
  }

  nextOutputAudioSequence(): bigint {
    this.outboundAudioSequence += 1n;
    return this.outboundAudioSequence;
  }

  completeGeneration(generation: bigint): void {
    if (this.currentGeneration === generation) {
      this.playing = false;
    }
  }

  interruptTarget(targetGeneration: bigint): {
    applied: boolean;
    generation: string;
  } {
    if (!this.playing || targetGeneration !== this.currentGeneration) {
      return { applied: false, generation: targetGeneration.toString() };
    }
    this.playing = false;
    return { applied: true, generation: targetGeneration.toString() };
  }

  interruptActive(): string | null {
    if (!this.playing || this.currentGeneration === 0n) {
      return null;
    }
    this.playing = false;
    return this.currentGeneration.toString();
  }

  recordPlaybackAck(generation: bigint, lastPlayedAudioSequence: bigint): void {
    const key = generation.toString();
    const prev = this.ackedByGeneration.get(key) ?? 0n;
    if (lastPlayedAudioSequence > prev) {
      this.ackedByGeneration.set(key, lastPlayedAudioSequence);
    }
  }

  getLastAckedSequence(generation: string): string | undefined {
    return this.ackedByGeneration.get(generation)?.toString();
  }
}
