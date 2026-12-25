import { and, eq, sql, type DatabaseClient } from '../database/client';
import { temporaryEvidenceRefs } from '../database/schema';

type AppDb = DatabaseClient['db'];
type DbTransaction = Parameters<Parameters<AppDb['transaction']>[0]>[0];
type AppDbOrTx = AppDb | DbTransaction;

/** Sliding lifetime of temporary conversation evidence; also the resume window. */
export const SESSION_EVIDENCE_TTL_MS = 15 * 60 * 1000;

/**
 * Whether an interrupted session can no longer be resumed. The idle check is
 * needed because the orphan sweep removes expired refs, leaving none to inspect.
 */
export function isResumeWindowClosed(
  lastActivityAt: Date | string | null,
  refs: { state: string; expiresAt: Date }[],
): boolean {
  const now = Date.now();
  return (
    (lastActivityAt !== null &&
      now - new Date(lastActivityAt).getTime() >= SESSION_EVIDENCE_TTL_MS) ||
    refs.some(
      (ref) => ref.state === 'deleting' || ref.expiresAt.getTime() <= now,
    )
  );
}

/** Keep every live ref of a session on one expiry so none is swept early. */
export async function extendSessionEvidenceRefs(
  db: AppDb,
  sessionId: string,
  expiresAt: Date,
): Promise<void> {
  await db
    .update(temporaryEvidenceRefs)
    .set({ expiresAt })
    .where(
      and(
        eq(temporaryEvidenceRefs.sessionId, sessionId),
        eq(temporaryEvidenceRefs.state, 'available'),
      ),
    );
}

export async function upsertTemporaryEvidenceRef(
  db: AppDbOrTx,
  params: {
    sessionId: string;
    activityAnswerId?: string | null;
    vocabAttemptId?: string | null;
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
      activityAnswerId: params.activityAnswerId ?? null,
      vocabAttemptId: params.vocabAttemptId ?? null,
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
