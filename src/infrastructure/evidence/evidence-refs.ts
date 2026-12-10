import { eq, sql, type DatabaseClient } from '../database/client';
import { temporaryEvidenceRefs } from '../database/schema';

type AppDb = DatabaseClient['db'];

export async function upsertTemporaryEvidenceRef(
  db: AppDb,
  params: {
    sessionId: string;
    kind:
      | 'student_audio'
      | 'transient_transcript'
      | 'conversation_timeline'
      | 'runtime_state';
    locator: string;
    byteSize: number;
    contentType: string;
    expiresAt: Date;
  },
): Promise<void> {
  await db
    .insert(temporaryEvidenceRefs)
    .values({
      sessionId: params.sessionId,
      kind: params.kind,
      locator: params.locator,
      state: 'available',
      expiresAt: params.expiresAt,
      byteSize: params.byteSize,
      contentType: params.contentType,
    })
    .onConflictDoUpdate({
      target: temporaryEvidenceRefs.locator,
      set: {
        state: 'available',
        expiresAt: params.expiresAt,
        byteSize: params.byteSize,
        contentType: params.contentType,
      },
    });
}

export async function markSessionEvidenceDeleting(
  db: AppDb,
  sessionId: string,
): Promise<void> {
  await db
    .update(temporaryEvidenceRefs)
    .set({
      state: 'deleting',
      cleanupAttempts: sql`${temporaryEvidenceRefs.cleanupAttempts} + 1`,
      lastCleanupAt: sql`now()`,
    })
    .where(eq(temporaryEvidenceRefs.sessionId, sessionId));
}

export async function removeSessionEvidenceRefs(
  db: AppDb,
  sessionId: string,
): Promise<void> {
  await db
    .delete(temporaryEvidenceRefs)
    .where(eq(temporaryEvidenceRefs.sessionId, sessionId));
}
