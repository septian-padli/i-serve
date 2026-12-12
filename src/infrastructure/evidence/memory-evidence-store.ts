import type {
  SessionEvidenceSnapshot,
  StudentAudioSegment,
  TemporaryEvidenceStore,
  TimelineEntry,
} from './types';

interface MemorySessionBucket {
  segments: Map<number, StudentAudioSegment>;
  timeline: TimelineEntry[];
  resumptionHandle: string | null;
  expiresAt: Date;
}

/**
 * Single-process in-memory implementation for automated tests and Phase 2-3
 * local development before `SYS-12` persistent temporary storage is ratified.
 */
export class MemoryEvidenceStore implements TemporaryEvidenceStore {
  private readonly buckets = new Map<string, MemorySessionBucket>();

  private ensureBucket(sessionId: string, ttlMs: number): MemorySessionBucket {
    const expiresAt = new Date(Date.now() + ttlMs);
    const existing = this.buckets.get(sessionId);
    if (existing) {
      if (expiresAt.getTime() > existing.expiresAt.getTime()) {
        existing.expiresAt = expiresAt;
      }
      return existing;
    }
    const created: MemorySessionBucket = {
      segments: new Map(),
      timeline: [],
      resumptionHandle: null,
      expiresAt,
    };
    this.buckets.set(sessionId, created);
    return created;
  }

  async appendStudentAudio(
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
  ): Promise<{ locator: string; byteSize: number; expiresAt: Date }> {
    const bucket = this.ensureBucket(sessionId, meta.ttlMs);
    const copy = new Uint8Array(chunk);
    const existing = bucket.segments.get(segmentNo);
    if (!existing) {
      bucket.segments.set(segmentNo, {
        segmentNo,
        startMs: meta.startMs,
        endMs: meta.endMs,
        sampleRateHz: meta.sampleRateHz,
        channels: meta.channels,
        pcmChunks: [copy],
        byteSize: copy.byteLength,
      });
    } else {
      existing.pcmChunks.push(copy);
      existing.byteSize += copy.byteLength;
      if (meta.endMs > existing.endMs) {
        existing.endMs = meta.endMs;
      }
    }

    const totalBytes = [...bucket.segments.values()].reduce(
      (sum, seg) => sum + seg.byteSize,
      0,
    );
    return {
      locator: `mem://evidence/${sessionId}/audio`,
      byteSize: totalBytes,
      expiresAt: bucket.expiresAt,
    };
  }

  async saveTimeline(
    sessionId: string,
    entries: TimelineEntry[],
    ttlMs: number,
  ): Promise<{ locator: string; byteSize: number; expiresAt: Date }> {
    const bucket = this.ensureBucket(sessionId, ttlMs);
    bucket.timeline = entries.map((entry) => ({ ...entry }));
    const serialized = JSON.stringify(bucket.timeline);
    return {
      locator: `mem://evidence/${sessionId}/timeline`,
      byteSize: Buffer.byteLength(serialized, 'utf8'),
      expiresAt: bucket.expiresAt,
    };
  }

  async saveResumptionHandle(
    sessionId: string,
    handle: string | null,
    ttlMs: number,
  ): Promise<void> {
    const bucket = this.ensureBucket(sessionId, ttlMs);
    bucket.resumptionHandle = handle;
  }

  async getResumptionHandle(sessionId: string): Promise<string | null> {
    const bucket = this.buckets.get(sessionId);
    if (!bucket) return null;
    if (bucket.expiresAt.getTime() <= Date.now()) {
      this.buckets.delete(sessionId);
      return null;
    }
    return bucket.resumptionHandle;
  }

  async loadSessionEvidence(
    sessionId: string,
  ): Promise<SessionEvidenceSnapshot | null> {
    const bucket = this.buckets.get(sessionId);
    if (!bucket) return null;
    if (bucket.expiresAt.getTime() <= Date.now()) {
      this.buckets.delete(sessionId);
      return null;
    }
    return {
      sessionId,
      segments: [...bucket.segments.values()]
        .sort((a, b) => a.segmentNo - b.segmentNo)
        .map((seg) => ({
          ...seg,
          pcmChunks: seg.pcmChunks.map((chunk) => new Uint8Array(chunk)),
        })),
      timeline: bucket.timeline.map((entry) => ({ ...entry })),
      expiresAt: bucket.expiresAt,
    };
  }

  async deleteSession(sessionId: string): Promise<void> {
    this.buckets.delete(sessionId);
  }

  hasSession(sessionId: string): boolean {
    const bucket = this.buckets.get(sessionId);
    if (!bucket) return false;
    if (bucket.expiresAt.getTime() <= Date.now()) {
      this.buckets.delete(sessionId);
      return false;
    }
    return true;
  }
}

const globalForEvidence = globalThis as typeof globalThis & {
  __iserveMemoryEvidenceStore?: MemoryEvidenceStore;
};

export function getMemoryEvidenceStore(): MemoryEvidenceStore {
  globalForEvidence.__iserveMemoryEvidenceStore ??= new MemoryEvidenceStore();
  return globalForEvidence.__iserveMemoryEvidenceStore;
}
