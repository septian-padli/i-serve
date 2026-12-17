import { afterAll, describe, expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import { createSessionSlug } from '../../src/features/conversation/session-etag';
import { createDatabaseClient } from '../../src/infrastructure/database/client';
import {
  assessmentResults,
  assessmentDimensionResults,
  practiceSessions,
  studentStatistics,
} from '../../src/infrastructure/database/schema';
import { assertFullLocalSeedEnvironment } from '../../scripts/database/seed-full-guard';
import { assertLocalComposeTargets } from '../../scripts/database/local-compose-guard';
import { verifySeedAssessments } from '../../scripts/database/verify-seed-assessments';
import { verifySeedStatistics } from '../../scripts/database/verify-seed-statistics';

const enabled = process.env.SEED_INTEGRITY_QA === '1';
const client = enabled
  ? (() => {
      assertFullLocalSeedEnvironment();
      assertLocalComposeTargets();
      if (process.env.COMPOSE_PROJECT_NAME !== 'iserve-seed-qa')
        throw new Error(
          'Integrity corruption tests require the isolated iserve-seed-qa Compose project',
        );
      return createDatabaseClient(process.env.DATABASE_URL!);
    })()
  : null;

afterAll(async () => {
  await client?.close();
});

const rollback = new Error('Expected integrity-test rollback');

describe.skipIf(!enabled)('isolated full-seed integrity corruption', () => {
  test('rejects a corrupted completed Conversation score without rewriting it', async () => {
    const db = client!.db;
    const [session] = await db
      .select()
      .from(practiceSessions)
      .where(
        eq(practiceSessions.creationKey, 'local-full-seed:v1:conversation:001'),
      );
    expect(session).toBeDefined();
    expect(await verifySeedAssessments(db, [session!.id])).toEqual([]);
    await expect(
      db.transaction(async (tx) => {
        const [original] = await tx
          .select()
          .from(assessmentResults)
          .where(eq(assessmentResults.sessionId, session!.id));
        const dimensions = await tx
          .select()
          .from(assessmentDimensionResults)
          .where(eq(assessmentDimensionResults.resultId, original!.id));
        const sessionId = Bun.randomUUIDv7();
        const resultId = Bun.randomUUIDv7();
        await tx.insert(practiceSessions).values({
          ...session!,
          id: sessionId,
          slug: createSessionSlug(),
          creationKey: `integrity-corruption:${sessionId}`,
        });
        await tx.insert(assessmentResults).values({
          ...original!,
          id: resultId,
          sessionId,
          finalScore: '99.123',
        });
        await tx.insert(assessmentDimensionResults).values(
          dimensions.map((dimension) => ({
            ...dimension,
            id: Bun.randomUUIDv7(),
            resultId,
          })),
        );
        const errors = await verifySeedAssessments(tx, [sessionId]);
        expect(
          errors.some((error) =>
            error.includes('Deterministic Conversation score mismatch'),
          ),
        ).toBe(true);
        const [stored] = await tx
          .select()
          .from(assessmentResults)
          .where(eq(assessmentResults.sessionId, sessionId));
        expect(Number(stored!.finalScore)).toBe(99.123);
        throw rollback;
      }),
    ).rejects.toBe(rollback);
    expect(await verifySeedAssessments(db, [session!.id])).toEqual([]);
  });

  test('rejects corrupted aggregate counts and remains read-only', async () => {
    const db = client!.db;
    const [session] = await db
      .select()
      .from(practiceSessions)
      .where(
        eq(practiceSessions.creationKey, 'local-full-seed:v1:conversation:001'),
      );
    expect(session).toBeDefined();
    expect((await verifySeedStatistics(db, [session!.id])).errors).toEqual([]);
    await expect(
      db.transaction(async (tx) => {
        await tx
          .update(studentStatistics)
          .set({ sourceSessionCount: 999 })
          .where(eq(studentStatistics.studentId, session!.studentId));
        const report = await verifySeedStatistics(tx, [session!.id]);
        expect(
          report.errors.some((error) =>
            error.includes('Corrupted student_statistics.sourceSessionCount'),
          ),
        ).toBe(true);
        const [stored] = await tx
          .select()
          .from(studentStatistics)
          .where(eq(studentStatistics.studentId, session!.studentId));
        expect(stored!.sourceSessionCount).toBe(999);
        throw rollback;
      }),
    ).rejects.toBe(rollback);
    expect((await verifySeedStatistics(db, [session!.id])).errors).toEqual([]);
  });
});
