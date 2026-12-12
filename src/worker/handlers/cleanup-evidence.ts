import {
  eq,
  inArray,
  lte,
  or,
  sql,
  temporaryEvidenceRefs,
  type DatabaseClient,
} from '../../infrastructure/database/client';
import {
  markSessionEvidenceDeleting,
  removeSessionEvidenceRefs,
} from '../../infrastructure/evidence/evidence-refs';
import type { TemporaryEvidenceStore } from '../../infrastructure/evidence/types';
import { getLogger } from '../../infrastructure/observability/logger';

type AppDb = DatabaseClient['db'];

export async function purgeSessionEvidence(
  db: AppDb,
  evidenceStore: TemporaryEvidenceStore,
  sessionId: string,
): Promise<boolean> {
  const logger = getLogger().child({
    component: 'evidence-cleanup',
    sessionId,
  });

  try {
    await markSessionEvidenceDeleting(db, sessionId);
    await evidenceStore.deleteSession(sessionId);
    await removeSessionEvidenceRefs(db, sessionId);
    logger.info({ outcome: 'purged' }, 'Session temporary evidence purged');
    return true;
  } catch (err) {
    const code =
      err && typeof err === 'object' && 'code' in err
        ? String((err as { code?: unknown }).code)
        : 'CLEANUP_ERROR';
    logger.warn({ code }, 'Temporary evidence cleanup failed');
    await db
      .update(temporaryEvidenceRefs)
      .set({
        cleanupAttempts: sql`${temporaryEvidenceRefs.cleanupAttempts} + 1`,
        lastCleanupAt: sql`now()`,
      })
      .where(eq(temporaryEvidenceRefs.sessionId, sessionId))
      .catch(() => undefined);
    return false;
  }
}

export async function processCleanupEvidenceJob(
  db: AppDb,
  evidenceStore: TemporaryEvidenceStore,
  payload: { sessionId: string },
): Promise<{ purged: boolean }> {
  const purged = await purgeSessionEvidence(
    db,
    evidenceStore,
    payload.sessionId,
  );
  return { purged };
}

export async function sweepOrphanedEvidence(
  db: AppDb,
  evidenceStore: TemporaryEvidenceStore,
): Promise<{ sweptCount: number; failedCount: number }> {
  const now = new Date();
  const candidates = await db
    .selectDistinct({ sessionId: temporaryEvidenceRefs.sessionId })
    .from(temporaryEvidenceRefs)
    .where(
      or(
        lte(temporaryEvidenceRefs.expiresAt, now),
        inArray(temporaryEvidenceRefs.state, ['deleting']),
      ),
    );

  let sweptCount = 0;
  let failedCount = 0;
  for (const row of candidates) {
    const ok = await purgeSessionEvidence(db, evidenceStore, row.sessionId);
    if (ok) {
      sweptCount += 1;
    } else {
      failedCount += 1;
    }
  }

  return { sweptCount, failedCount };
}
