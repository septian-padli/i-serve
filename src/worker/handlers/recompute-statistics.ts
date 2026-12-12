import type { DatabaseClient } from '../../infrastructure/database/client';
import { getLogger } from '../../infrastructure/observability/logger';
import { recomputeStatisticsForSession } from '../../features/statistics/statistics-service';

type AppDb = DatabaseClient['db'];

export async function processRecomputeStatisticsJob(
  db: AppDb,
  payload: { sessionId: string },
): Promise<{ recomputed: boolean }> {
  const logger = getLogger().child({
    component: 'recompute-statistics-worker',
    sessionId: payload.sessionId,
  });

  const recomputed = await recomputeStatisticsForSession(db, payload.sessionId);
  logger.info({ recomputed }, 'Persisted statistics recomputation finished');
  return { recomputed };
}
