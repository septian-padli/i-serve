import type { TimelineEntry } from '../infrastructure/evidence/types';

/**
 * Builds timeline turns from live transcription fragments.
 *
 * Gemini Live streams transcriptions in pieces and does not flag the last one,
 * so a turn is opened by its first fragment and closed by the guest turn that
 * answers it. Fragments are in the timeline as soon as they arrive, so a
 * session that ends mid-turn keeps them.
 */
export class LiveTranscript {
  private studentTurn: TimelineEntry | null = null;
  private pendingGuestText = '';
  private guestSeparator = '';
  private audioSegmentTaken = false;

  /**
   * Adds student speech. `guestIndex` is the guest turn still being generated,
   * if any: speech that started the exchange belongs before it.
   * Returns true when this fragment opened a new student turn.
   */
  addStudent(
    timeline: TimelineEntry[],
    text: string,
    final: boolean,
    at: { startedAtMs: number; nowMs: number; guestIndex: number | null },
  ): boolean {
    let opened = false;
    if (!this.studentTurn) {
      if (!text.trim()) return false;
      opened = true;
      this.audioSegmentTaken = false;
      this.studentTurn = {
        turnNo: 0,
        speaker: 'student',
        text: '',
        startedAtMs: at.startedAtMs,
        endedAtMs: at.nowMs,
      };
      timeline.splice(at.guestIndex ?? timeline.length, 0, this.studentTurn);
      timeline.forEach((entry, index) => (entry.turnNo = index + 1));
    }
    this.studentTurn.text = (this.studentTurn.text + text).trimStart();
    this.studentTurn.endedAtMs = at.nowMs;
    if (final) this.studentTurn = null;
    return opened;
  }

  /**
   * True once per student turn: the moment its audio segment must be closed so
   * the next utterance is assessed separately.
   */
  takeAudioSegment(): boolean {
    if (this.audioSegmentTaken) return false;
    this.audioSegmentTaken = true;
    return true;
  }

  get studentTurnOpen(): boolean {
    return this.studentTurn !== null;
  }

  closeStudentTurn(): void {
    this.studentTurn = null;
  }

  /**
   * Adds guest speech. Text that arrives before its turn starts is held for
   * that turn; text that trails a finished turn stays with it.
   */
  addGuest(
    entry: TimelineEntry | null,
    text: string,
    final: boolean,
    generating: boolean,
  ): void {
    if (entry && (generating || !this.studentTurn)) {
      entry.text = `${entry.text}${this.guestSeparator}${text}`.trimStart();
    } else {
      this.pendingGuestText += `${this.guestSeparator}${text}`;
    }
    this.guestSeparator = final ? ' ' : '';
  }

  /** Hands the held guest text to the turn that is starting. */
  startGuestTurn(): string {
    const text = this.pendingGuestText.trimStart();
    this.pendingGuestText = '';
    this.guestSeparator = '';
    return text;
  }
}
