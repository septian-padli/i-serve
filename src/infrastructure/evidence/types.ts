export interface TimelineEntry {
  turnNo: number;
  speaker: 'student' | 'guest';
  text: string;
  startedAtMs: number;
  endedAtMs: number;
  playbackGeneration?: string;
  interrupted?: boolean;
  deliveredUpToAudioSeq?: string;
  evidenceGap?: boolean;
}

export interface StudentAudioSegment {
  segmentNo: number;
  startMs: number;
  endMs: number;
  sampleRateHz: number;
  channels: number;
  pcmChunks: Uint8Array[];
  byteSize: number;
}

export interface SessionEvidenceSnapshot {
  sessionId: string;
  segments: StudentAudioSegment[];
  timeline: TimelineEntry[];
  expiresAt: Date;
}

/**
 * Port for bounded, short-lived Student-only audio and transient timeline
 * evidence (`SYS-12` OPEN). Raw bytes must never enter PostgreSQL rows, logs,
 * backups, or durable job payloads.
 */
export interface TemporaryEvidenceStore {
  appendStudentAudio(
    sessionId: string,
    segmentNo: number,
    chunk: Uint8Array,
    meta: {
      startMs: number;
      endMs: number;
      sampleRateHz: number;
      channels: number;
      ttlMs: number;
    },
  ): Promise<{ locator: string; byteSize: number; expiresAt: Date }>;

  saveTimeline(
    sessionId: string,
    entries: TimelineEntry[],
    ttlMs: number,
  ): Promise<{ locator: string; byteSize: number; expiresAt: Date }>;

  saveResumptionHandle(
    sessionId: string,
    handle: string | null,
    ttlMs: number,
  ): Promise<void>;

  getResumptionHandle(sessionId: string): Promise<string | null>;

  loadSessionEvidence(
    sessionId: string,
  ): Promise<SessionEvidenceSnapshot | null>;

  deleteSession(sessionId: string): Promise<void>;

  hasSession(sessionId: string): boolean;
}
