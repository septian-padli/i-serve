import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { Writable } from 'node:stream';
import { SQL } from 'bun';
import { assertIsolatedTestDatabase } from '../../scripts/database/guard';
import { runMigrations } from '../../scripts/database/migrate';
import {
  createDatabaseClient,
  type DatabaseClient,
} from '../../src/infrastructure/database/client';
import { MemoryEvidenceStore } from '../../src/infrastructure/evidence/memory-evidence-store';
import { upsertTemporaryEvidenceRef } from '../../src/infrastructure/evidence/evidence-refs';
import {
  createLogger,
  REDACT_PATHS,
} from '../../src/infrastructure/observability/logger';
import { createPublishedConversationFixture } from '../conversation/helpers/sealed-fixture';
import { createConversationSession, createProfile } from '../database/helpers';
import {
  processCleanupEvidenceJob,
  purgeSessionEvidence,
  sweepOrphanedEvidence,
} from '../../src/worker/handlers/cleanup-evidence';

const originalDevUrl = process.env.DATABASE_URL;
const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl) throw new Error('TEST_DATABASE_URL is required');
if (!originalDevUrl) throw new Error('DATABASE_URL is required');
assertIsolatedTestDatabase(testUrl, originalDevUrl);
process.env.DATABASE_URL = testUrl;

let sql: SQL;
let client: DatabaseClient;

// Synthetic TTL fixture; no retention duration is asserted or invented.
const SYNTHETIC_TTL_MS = 60_000;

beforeAll(async () => {
  sql = new SQL(testUrl, { max: 2 });
  await sql`DROP SCHEMA IF EXISTS app CASCADE`;
  await sql`DROP SCHEMA IF EXISTS drizzle CASCADE`;
  await sql`DROP SCHEMA IF EXISTS pgboss CASCADE`;
  await runMigrations(testUrl);
  client = createDatabaseClient(testUrl, { max: 2 });
});

afterAll(async () => {
  await client.close();
  await sql.close();
  process.env.DATABASE_URL = originalDevUrl;
});

async function createPracticeSession(): Promise<string> {
  const fixture = await createPublishedConversationFixture(sql, {
    synthetic: true,
    initiator: 'student',
  });
  const student = await createProfile(sql, 'student');
  return createConversationSession(sql, {
    studentId: student.profileId,
    unitVersionId: fixture.unitVersionId,
    scenarioVersionId: fixture.scenarioVersionId,
    activityConfigurationVersionId: fixture.configurationVersionId,
    aiConfigurationVersionId: fixture.aiConfigurationVersionId,
  });
}

async function seedEvidence(
  store: MemoryEvidenceStore,
  sessionId: string,
  expiresAt: Date,
) {
  const audio = await store.appendStudentAudio(
    sessionId,
    1,
    new Uint8Array([1, 2, 3, 4]),
    {
      startMs: 0,
      endMs: 10,
      sampleRateHz: 16_000,
      channels: 1,
      ttlMs: SYNTHETIC_TTL_MS,
    },
  );
  const timeline = await store.saveTimeline(
    sessionId,
    [
      {
        turnNo: 1,
        speaker: 'student',
        text: 'Synthetic protected transcript fixture',
        startedAtMs: 0,
        endedAtMs: 10,
      },
    ],
    SYNTHETIC_TTL_MS,
  );
  await upsertTemporaryEvidenceRef(client.db, {
    sessionId,
    kind: 'student_audio',
    locator: audio.locator,
    byteSize: audio.byteSize,
    contentType: 'audio/pcm',
    expiresAt,
  });
  await upsertTemporaryEvidenceRef(client.db, {
    sessionId,
    kind: 'conversation_timeline',
    locator: timeline.locator,
    byteSize: timeline.byteSize,
    contentType: 'application/json',
    expiresAt,
  });
}
function freshStore(): MemoryEvidenceStore {
  return new MemoryEvidenceStore();
}

describe('temporary evidence cleanup and minimization', () => {
  test('purge removes session bytes, ref rows and resumption handle; job delegates', async () => {
    const sessionId = await createPracticeSession();
    const store = freshStore();
    await seedEvidence(
      store,
      sessionId,
      new Date(Date.now() + SYNTHETIC_TTL_MS),
    );
    await store.saveResumptionHandle(
      sessionId,
      'synthetic-handle',
      SYNTHETIC_TTL_MS,
    );
    expect(await store.loadSessionEvidence(sessionId)).not.toBeNull();
    expect(await store.getResumptionHandle(sessionId)).toBe('synthetic-handle');

    const purged = await purgeSessionEvidence(client.db, store, sessionId);
    expect(purged).toBe(true);
    expect(await store.loadSessionEvidence(sessionId)).toBeNull();
    expect(await store.getResumptionHandle(sessionId)).toBeNull();
    const remaining = await sql`
      SELECT id FROM app.temporary_evidence_refs WHERE session_id = ${sessionId}
    `;
    expect(remaining).toHaveLength(0);

    const second = await createPracticeSession();
    const secondStore = freshStore();
    await seedEvidence(
      secondStore,
      second,
      new Date(Date.now() + SYNTHETIC_TTL_MS),
    );
    expect(
      await processCleanupEvidenceJob(client.db, secondStore, {
        sessionId: second,
      }),
    ).toEqual({ purged: true });
    expect(await secondStore.loadSessionEvidence(second)).toBeNull();
  });

  test('sweep only purges expired or deleting refs and leaves active session evidence intact', async () => {
    const store = new MemoryEvidenceStore();
    const activeId = await createPracticeSession();
    await seedEvidence(
      store,
      activeId,
      new Date(Date.now() + SYNTHETIC_TTL_MS),
    );
    const expiredId = await createPracticeSession();
    await seedEvidence(
      store,
      expiredId,
      new Date(Date.now() + SYNTHETIC_TTL_MS),
    );
    await sql`
      UPDATE app.temporary_evidence_refs
         SET expires_at = now(), created_at = now() - interval '1 minute'
       WHERE session_id = ${expiredId}
    `;
    const deletingId = await createPracticeSession();
    await seedEvidence(
      store,
      deletingId,
      new Date(Date.now() + SYNTHETIC_TTL_MS),
    );
    await sql`
      UPDATE app.temporary_evidence_refs
         SET state = 'deleting'
       WHERE session_id = ${deletingId}
    `;
    const result = await sweepOrphanedEvidence(client.db, store);
    expect(result).toEqual({ sweptCount: 2, failedCount: 0 });
    expect(await store.loadSessionEvidence(activeId)).not.toBeNull();
    expect(await store.loadSessionEvidence(expiredId)).toBeNull();
    expect(await store.loadSessionEvidence(deletingId)).toBeNull();
    const activeRefs = await sql`
      SELECT id FROM app.temporary_evidence_refs WHERE session_id = ${activeId}
    `;
    expect(activeRefs).toHaveLength(2);
  });

  test('failed store deletion is retried without removing DB refs', async () => {
    const sessionId = await createPracticeSession();
    const store = freshStore();
    await seedEvidence(
      store,
      sessionId,
      new Date(Date.now() + SYNTHETIC_TTL_MS),
    );
    const originalDelete = store.deleteSession.bind(store);
    store.deleteSession = async () => {
      throw new Error('synthetic deletion failure');
    };
    try {
      expect(await purgeSessionEvidence(client.db, store, sessionId)).toBe(
        false,
      );
      const refs = await sql`
        SELECT state, cleanup_attempts FROM app.temporary_evidence_refs
         WHERE session_id = ${sessionId}
      `;
      expect(refs).toHaveLength(2);
      expect(refs.map((row: { state: string }) => row.state)).toEqual([
        'deleting',
        'deleting',
      ]);
      expect(
        refs.every(
          (row: { cleanup_attempts: number }) => row.cleanup_attempts >= 2,
        ),
      ).toBe(true);
    } finally {
      store.deleteSession = originalDelete;
      await purgeSessionEvidence(client.db, store, sessionId);
    }
    expect(await store.loadSessionEvidence(sessionId)).toBeNull();
  });

  test('structured logs redact raw audio, transcripts and credentials', () => {
    expect(REDACT_PATHS).toContain('audio');
    expect(REDACT_PATHS).toContain('transcript');
    let logged = '';
    const sink = new Writable({
      write(chunk, _encoding, cb) {
        logged += chunk.toString();
        cb();
      },
    });
    const logger = createLogger({
      destination: sink,
      name: 'privacy-minimization-test',
      level: 'info',
    });
    logger.info(
      {
        sessionId: crypto.randomUUID(),
        transcript: 'SYNTHETIC_TRANSCRIPT_SECRET',
        audio: 'SYNTHETIC_RAW_AUDIO_SECRET',
        apiKey: 'SYNTHETIC_API_KEY_SECRET',
        authorization: 'Bearer SYNTHETIC_BEARER_SECRET',
      },
      'Cleanup log',
    );
    expect(logged).toContain('[REDACTED]');
    expect(logged).not.toContain('SYNTHETIC_TRANSCRIPT_SECRET');
    expect(logged).not.toContain('SYNTHETIC_RAW_AUDIO_SECRET');
    expect(logged).not.toContain('SYNTHETIC_API_KEY_SECRET');
    expect(logged).not.toContain('SYNTHETIC_BEARER_SECRET');
    expect(logged).not.toContain('purged');
  });
});
