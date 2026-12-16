import { createHash } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import type { DatabaseClient } from '../../src/infrastructure/database/client';
import {
  aiConfigurationVersions,
  aiUsageRecords,
} from '../../src/infrastructure/database/schema';
import { assertFullLocalSeedEnvironment } from './seed-full-guard';
import { assertLocalComposeTargets } from './local-compose-guard';

type Db = DatabaseClient['db'];
const TYPES = ['conversation', 'activity', 'vocab_focus'] as const;
const STATES = ['succeeded', 'failed', 'uncertain'] as const;
const ANCHOR = new Date('2026-12-16T12:00:00.000Z');

function deterministicUuidV7(key: string): string {
  const bytes = createHash('sha256').update(key).digest().subarray(0, 16);
  bytes[6] = (bytes[6]! & 0x0f) | 0x70;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Adds explicitly local mock telemetry examples; no provider requests or costs are claimed. */
export async function seedSyntheticOperations(
  db: Db,
): Promise<{ created: number; existing: number }> {
  let created = 0;
  let existing = 0;
  for (const activityType of TYPES) {
    const [configuration] = await db
      .select({ id: aiConfigurationVersions.id })
      .from(aiConfigurationVersions)
      .where(
        and(
          eq(aiConfigurationVersions.activityType, activityType),
          eq(
            aiConfigurationVersions.configurationKey,
            `synthetic-default-${activityType}-bundle`,
          ),
        ),
      )
      .limit(1);
    if (!configuration) {
      throw new Error(`Synthetic AI configuration missing for ${activityType}`);
    }
    for (const [index, status] of STATES.entries()) {
      const operationKey = `local-full-seed:v1:operation:${activityType}:${status}`;
      const [prior] = await db
        .select({ id: aiUsageRecords.id })
        .from(aiUsageRecords)
        .where(eq(aiUsageRecords.operationKey, operationKey))
        .limit(1);
      if (prior) {
        existing += 1;
        continue;
      }
      const startedAt = new Date(ANCHOR.getTime() - (30 - index) * 86_400_000);
      const endedAt = new Date(startedAt.getTime() + 850);
      await db.insert(aiUsageRecords).values({
        id: deterministicUuidV7(operationKey),
        aiConfigurationVersionId: configuration.id,
        operationKey,
        capability: 'tts',
        provider: 'mock-tts',
        actualModel: 'mock-tts-v1',
        status,
        startedAt,
        endedAt,
        usageMetrics: {
          syntheticFixture: true,
          externalRequest: false,
          fixtureKind: 'local-operational-example',
        },
        failureCode:
          status === 'failed'
            ? 'synthetic_fixture_failure'
            : status === 'uncertain'
              ? 'synthetic_fixture_uncertain'
              : null,
        schemaVersion: 1,
        createdAt: startedAt,
        updatedAt: endedAt,
      });
      created += 1;
    }
  }
  return { created, existing };
}

if (import.meta.main) {
  assertFullLocalSeedEnvironment();
  assertLocalComposeTargets();
  const { createDatabaseClient } =
    await import('../../src/infrastructure/database/client');
  const client = createDatabaseClient(process.env.DATABASE_URL!);
  try {
    const result = await seedSyntheticOperations(client.db);
    console.log(
      `Operational fixtures: ${result.created} created, ${result.existing} existing.`,
    );
  } finally {
    await client.close();
  }
}
