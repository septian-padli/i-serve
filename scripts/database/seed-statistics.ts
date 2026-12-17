import { like } from 'drizzle-orm';
import { recomputeStatisticsForSession } from '../../src/features/statistics/statistics-service';
import type { DatabaseClient } from '../../src/infrastructure/database/client';
import { practiceSessions } from '../../src/infrastructure/database/schema';

const FIXTURE_CREATION_KEY = 'local-full-seed:v1:%';

/** Recomputes persisted aggregates synchronously from the local fixture sessions. */
export async function seedStatistics(
  db: DatabaseClient['db'],
): Promise<number> {
  const rows = await db
    .select({ id: practiceSessions.id })
    .from(practiceSessions)
    .where(like(practiceSessions.creationKey, FIXTURE_CREATION_KEY));
  if (rows.length === 0) {
    throw new Error(
      'Seed deterministic practice history before recomputing statistics',
    );
  }

  let recomputed = 0;
  for (const { id } of rows) {
    if (await recomputeStatisticsForSession(db, id)) recomputed += 1;
  }
  return recomputed;
}
