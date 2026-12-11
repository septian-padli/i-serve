import { existsSync, readFileSync, rmSync } from 'node:fs';
import {
  appendFile,
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type {
  SessionEvidenceSnapshot,
  StudentAudioSegment,
  TemporaryEvidenceStore,
  TimelineEntry,
} from './types';

const SAFE_SESSION_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;

interface FileMetaRecord {
  expiresAt: string;
  resumptionHandle: string | null;
}

interface SegmentMetaRecord {
  segmentNo: number;
  startMs: number;
  endMs: number;
  sampleRateHz: number;
  channels: number;
  byteSize: number;
}

function assertSafeSessionId(sessionId: string): string {
  if (!SAFE_SESSION_ID_RE.test(sessionId)) {
    throw new Error(`Invalid temporary evidence sessionId: ${sessionId}`);
  }
  return sessionId;
}

async function writeFileAtomic(path: string, data: string): Promise<void> {
  const tmpPath = `${path}.${crypto.randomUUID()}.tmp`;
  await writeFile(tmpPath, data, 'utf8');
  await rename(tmpPath, path);
}

/**
 * Shared-filesystem implementation of `TemporaryEvidenceStore` (`SYS-12`
 * single-VPS baseline, ADR-040) allowing `realtime` and `worker` containers
 * to share bounded temporary audio/timeline files over a mounted volume.
 */
export class LocalFileEvidenceStore implements TemporaryEvidenceStore {
  private readonly rootDir: string;

  constructor(rootDir: string) {
    this.rootDir = resolve(rootDir);
  }

  private sessionDir(sessionId: string): string {
    return join(this.rootDir, assertSafeSessionId(sessionId));
  }

  private metaPath(sessionId: string): string {
    return join(this.sessionDir(sessionId), 'meta.json');
  }

  private timelinePath(sessionId: string): string {
    return join(this.sessionDir(sessionId), 'timeline.json');
  }

  private segmentMetaPath(sessionId: string, segmentNo: number): string {
    return join(this.sessionDir(sessionId), `segment-${segmentNo}.json`);
  }

  private segmentPcmPath(sessionId: string, segmentNo: number): string {
    return join(this.sessionDir(sessionId), `segment-${segmentNo}.pcm`);
  }

  private async ensureMeta(
    sessionId: string,
    ttlMs: number,
  ): Promise<FileMetaRecord> {
    const dir = this.sessionDir(sessionId);
    await mkdir(dir, { recursive: true });
    const metaFile = this.metaPath(sessionId);
    const nextExpiresAt = new Date(Date.now() + ttlMs);

    let existing: FileMetaRecord | null = null;
    try {
      const raw = await readFile(metaFile, 'utf8');
      existing = JSON.parse(raw) as FileMetaRecord;
    } catch {
      existing = null;
    }

    if (existing) {
      const existingTime = Date.parse(existing.expiresAt);
      if (
        Number.isFinite(existingTime) &&
        existingTime >= nextExpiresAt.getTime()
      ) {
        return existing;
      }
      const updated: FileMetaRecord = {
        ...existing,
        expiresAt: nextExpiresAt.toISOString(),
      };
      await writeFileAtomic(metaFile, JSON.stringify(updated));
      return updated;
    }

    const created: FileMetaRecord = {
      expiresAt: nextExpiresAt.toISOString(),
      resumptionHandle: null,
    };
    await writeFileAtomic(metaFile, JSON.stringify(created));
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
    if (!Number.isInteger(segmentNo) || segmentNo < 1) {
      throw new Error(`Invalid segmentNo: ${segmentNo}`);
    }
    const sessionMeta = await this.ensureMeta(sessionId, meta.ttlMs);
    const segMetaFile = this.segmentMetaPath(sessionId, segmentNo);
    const segPcmFile = this.segmentPcmPath(sessionId, segmentNo);

    let existingSeg: SegmentMetaRecord | null = null;
    try {
      existingSeg = JSON.parse(
        await readFile(segMetaFile, 'utf8'),
      ) as SegmentMetaRecord;
    } catch {
      existingSeg = null;
    }

    await appendFile(segPcmFile, chunk);

    const updatedSeg: SegmentMetaRecord = existingSeg
      ? {
          ...existingSeg,
          endMs: Math.max(existingSeg.endMs, meta.endMs),
          byteSize: existingSeg.byteSize + chunk.byteLength,
        }
      : {
          segmentNo,
          startMs: meta.startMs,
          endMs: meta.endMs,
          sampleRateHz: meta.sampleRateHz,
          channels: meta.channels,
          byteSize: chunk.byteLength,
        };

    await writeFileAtomic(segMetaFile, JSON.stringify(updatedSeg));

    const dirEntries = await readdir(this.sessionDir(sessionId));
    let totalBytes = 0;
    for (const name of dirEntries) {
      if (name.startsWith('segment-') && name.endsWith('.json')) {
        try {
          const parsed = JSON.parse(
            await readFile(join(this.sessionDir(sessionId), name), 'utf8'),
          ) as SegmentMetaRecord;
          totalBytes += parsed.byteSize;
        } catch {
          // Ignore transient files.
        }
      }
    }

    return {
      locator: `file://evidence/${sessionId}/audio`,
      byteSize: totalBytes,
      expiresAt: new Date(sessionMeta.expiresAt),
    };
  }

  async saveTimeline(
    sessionId: string,
    entries: TimelineEntry[],
    ttlMs: number,
  ): Promise<{ locator: string; byteSize: number; expiresAt: Date }> {
    const sessionMeta = await this.ensureMeta(sessionId, ttlMs);
    const serialized = JSON.stringify(entries);
    await writeFileAtomic(this.timelinePath(sessionId), serialized);
    return {
      locator: `file://evidence/${sessionId}/timeline`,
      byteSize: Buffer.byteLength(serialized, 'utf8'),
      expiresAt: new Date(sessionMeta.expiresAt),
    };
  }

  async saveResumptionHandle(
    sessionId: string,
    handle: string | null,
    ttlMs: number,
  ): Promise<void> {
    const existing = await this.ensureMeta(sessionId, ttlMs);
    const updated: FileMetaRecord = {
      ...existing,
      resumptionHandle: handle,
    };
    await writeFileAtomic(this.metaPath(sessionId), JSON.stringify(updated));
  }

  async getResumptionHandle(sessionId: string): Promise<string | null> {
    try {
      const raw = await readFile(this.metaPath(sessionId), 'utf8');
      const meta = JSON.parse(raw) as FileMetaRecord;
      if (Date.parse(meta.expiresAt) <= Date.now()) {
        await this.deleteSession(sessionId);
        return null;
      }
      return meta.resumptionHandle;
    } catch {
      return null;
    }
  }

  async loadSessionEvidence(
    sessionId: string,
  ): Promise<SessionEvidenceSnapshot | null> {
    let meta: FileMetaRecord;
    try {
      meta = JSON.parse(
        await readFile(this.metaPath(sessionId), 'utf8'),
      ) as FileMetaRecord;
    } catch {
      return null;
    }

    const expiresAt = new Date(meta.expiresAt);
    if (
      !Number.isFinite(expiresAt.getTime()) ||
      expiresAt.getTime() <= Date.now()
    ) {
      await this.deleteSession(sessionId);
      return null;
    }

    let timeline: TimelineEntry[] = [];
    try {
      timeline = JSON.parse(
        await readFile(this.timelinePath(sessionId), 'utf8'),
      ) as TimelineEntry[];
    } catch {
      timeline = [];
    }

    const dir = this.sessionDir(sessionId);
    const names = await readdir(dir);
    const segments: StudentAudioSegment[] = [];

    for (const name of names) {
      const match = /^segment-(\d+)\.json$/.exec(name);
      if (!match) continue;
      const segNo = Number(match[1]);
      const segMeta = JSON.parse(
        await readFile(this.segmentMetaPath(sessionId, segNo), 'utf8'),
      ) as SegmentMetaRecord;
      let pcmBytes = new Uint8Array(0);
      try {
        const buf = await readFile(this.segmentPcmPath(sessionId, segNo));
        pcmBytes = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
      } catch {
        pcmBytes = new Uint8Array(0);
      }
      segments.push({
        segmentNo: segMeta.segmentNo,
        startMs: segMeta.startMs,
        endMs: segMeta.endMs,
        sampleRateHz: segMeta.sampleRateHz,
        channels: segMeta.channels,
        pcmChunks: pcmBytes.byteLength > 0 ? [pcmBytes] : [],
        byteSize: pcmBytes.byteLength,
      });
    }

    segments.sort((a, b) => a.segmentNo - b.segmentNo);

    return {
      sessionId,
      segments,
      timeline,
      expiresAt,
    };
  }

  async deleteSession(sessionId: string): Promise<void> {
    await rm(this.sessionDir(sessionId), { recursive: true, force: true });
  }

  hasSession(sessionId: string): boolean {
    const metaFile = this.metaPath(sessionId);
    if (!existsSync(metaFile)) return false;
    try {
      const meta = JSON.parse(readFileSync(metaFile, 'utf8')) as FileMetaRecord;
      if (Date.parse(meta.expiresAt) <= Date.now()) {
        rmSync(this.sessionDir(sessionId), { recursive: true, force: true });
        return false;
      }
      return true;
    } catch {
      return false;
    }
  }
}

export function getSharedEvidenceStore(): TemporaryEvidenceStore {
  const dir =
    process.env.TEMPORARY_EVIDENCE_DIR?.trim() || '.tmp/iserve-evidence';
  return new LocalFileEvidenceStore(dir);
}
