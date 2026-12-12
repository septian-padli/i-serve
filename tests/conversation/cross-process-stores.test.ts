import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SQL } from 'bun';
import { assertIsolatedTestDatabase } from '../../scripts/database/guard';
import { runMigrations } from '../../scripts/database/migrate';
import { createDatabaseClient } from '../../src/infrastructure/database/client';
import { LocalFileEvidenceStore } from '../../src/infrastructure/evidence/local-file-evidence-store';
import {
  PostgresTicketStore,
  hashConnectionTicket,
} from '../../src/features/conversation/ticket-service';
import { createConversationSession } from '../../src/features/conversation/session-lifecycle';
import { createProfile } from '../database/helpers';
import { createPublishedConversationFixture } from './helpers/sealed-fixture';

const originalDevUrl = process.env.DATABASE_URL;
const testUrl = process.env.TEST_DATABASE_URL;

if (!testUrl) throw new Error('TEST_DATABASE_URL is required');
if (!originalDevUrl) throw new Error('DATABASE_URL is required');
assertIsolatedTestDatabase(testUrl, originalDevUrl);

let sql: SQL;
let dbClient: ReturnType<typeof createDatabaseClient>;
let tempRoot: string;

beforeAll(async () => {
  sql = new SQL(testUrl, { max: 2 });
  await sql`DROP SCHEMA IF EXISTS app CASCADE`;
  await sql`DROP SCHEMA IF EXISTS drizzle CASCADE`;
  await sql`DROP SCHEMA IF EXISTS pgboss CASCADE`;
  await runMigrations(testUrl);
  dbClient = createDatabaseClient(testUrl);
  tempRoot = await mkdtemp(join(tmpdir(), 'iserve-evidence-test-'));
});

afterAll(async () => {
  await dbClient.close();
  await sql.close();
  await rm(tempRoot, { recursive: true, force: true });
});

describe('LocalFileEvidenceStore (SYS-12)', () => {
  test('persists, reloads, expires, deletes evidence, and blocks path traversal', async () => {
    const store = new LocalFileEvidenceStore(tempRoot);
    const sessionId = crypto.randomUUID();

    await store.appendStudentAudio(sessionId, 1, new Uint8Array([1, 2, 3, 4]), {
      startMs: 0,
      endMs: 100,
      sampleRateHz: 16000,
      channels: 1,
      ttlMs: 30_000,
    });
    await store.appendStudentAudio(sessionId, 1, new Uint8Array([5, 6]), {
      startMs: 0,
      endMs: 200,
      sampleRateHz: 16000,
      channels: 1,
      ttlMs: 30_000,
    });
    await store.saveTimeline(
      sessionId,
      [
        {
          turnNo: 1,
          speaker: 'student',
          text: 'Good evening',
          startedAtMs: 0,
          endedAtMs: 200,
        },
      ],
      30_000,
    );
    await store.saveResumptionHandle(sessionId, 'handle-123', 30_000);

    expect(store.hasSession(sessionId)).toBe(true);
    expect(await store.getResumptionHandle(sessionId)).toBe('handle-123');

    const snapshot = await store.loadSessionEvidence(sessionId);
    expect(snapshot).not.toBeNull();
    expect(snapshot!.segments).toHaveLength(1);
    expect(snapshot!.segments[0].byteSize).toBe(6);
    expect([...snapshot!.segments[0].pcmChunks[0]]).toEqual([1, 2, 3, 4, 5, 6]);
    expect(snapshot!.timeline).toHaveLength(1);

    await store.deleteSession(sessionId);
    expect(store.hasSession(sessionId)).toBe(false);
    expect(await store.loadSessionEvidence(sessionId)).toBeNull();

    // Expired evidence auto-purges on read
    const expiredId = crypto.randomUUID();
    await store.saveTimeline(expiredId, [], -1000);
    expect(store.hasSession(expiredId)).toBe(false);
    expect(await store.loadSessionEvidence(expiredId)).toBeNull();

    // Path traversal rejection
    await expect(store.saveTimeline('../escape', [], 30_000)).rejects.toThrow();
  });
});

describe('PostgresTicketStore (ADR-039)', () => {
  test('enforces atomic single-use consumption across concurrent callers and supports revocation', async () => {
    const store = new PostgresTicketStore(dbClient.db);
    const student = await createProfile(sql, 'student');
    const fixture = await createPublishedConversationFixture(sql, {
      synthetic: true,
    });
    const created = await createConversationSession(dbClient.db, {
      studentId: student.profileId,
      creationKey: `key-${crypto.randomUUID()}`,
      rawBody: {
        unitSlug: fixture.unitSlug,
        scenarioSlug: fixture.scenarioSlug,
        activityType: 'conversation',
      },
    });
    expect(created.ok).toBe(true);
    if (!created.ok) throw new Error('Failed to create conversation session');

    const sessionSlug = created.session.summary.status.sessionSlug;
    const [session] = await sql`
      SELECT id FROM app.practice_sessions WHERE slug = ${sessionSlug} LIMIT 1
    `;

    const rawToken = 'ticket-' + crypto.randomUUID() + '-secret';
    await store.issue({
      tokenHash: hashConnectionTicket(rawToken),
      sessionId: session.id,
      sessionSlug,
      studentId: student.profileId,
      authSessionId: 'auth-sess-1',
      origin: 'http://localhost:3000',
      expiresAt: new Date(Date.now() + 60_000),
    });

    // Wrong origin must not consume the ticket
    expect(
      await store.consume({
        token: rawToken,
        sessionSlug,
        authSessionId: 'auth-sess-1',
        origin: 'http://evil.example',
      }),
    ).toBeNull();

    // Concurrent consume race: exactly one wins
    const [first, second] = await Promise.all([
      store.consume({
        token: rawToken,
        sessionSlug,
        authSessionId: 'auth-sess-1',
        origin: 'http://localhost:3000',
      }),
      store.consume({
        token: rawToken,
        sessionSlug,
        authSessionId: 'auth-sess-1',
        origin: 'http://localhost:3000',
      }),
    ]);

    expect([first, second].filter(Boolean)).toHaveLength(1);

    // Revocation invalidates unused tickets
    const rawToken2 = 'ticket-' + crypto.randomUUID() + '-secret2';
    await store.issue({
      tokenHash: hashConnectionTicket(rawToken2),
      sessionId: session.id,
      sessionSlug,
      studentId: student.profileId,
      authSessionId: 'auth-sess-1',
      origin: 'http://localhost:3000',
      expiresAt: new Date(Date.now() + 60_000),
    });
    await store.revokeBySession(session.id);

    expect(
      await store.consume({
        token: rawToken2,
        sessionSlug,
        authSessionId: 'auth-sess-1',
        origin: 'http://localhost:3000',
      }),
    ).toBeNull();
  });
});
