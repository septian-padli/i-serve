import { resolveOrEnsureSyntheticAiConfig } from '../../src/features/learning-content/synthetic-ai-config';
import { createDatabaseClient } from '../../src/infrastructure/database/client';
import { aiConfigurationVersions } from '../../src/infrastructure/database/schema';
import { and, eq } from 'drizzle-orm';
import { assertFullLocalSeedEnvironment } from './seed-full-guard';
import { assertLocalComposeTargets } from './local-compose-guard';

const ACTIVITY_TYPES = ['conversation', 'activity', 'vocab_focus'] as const;

/** Ensures the three existing synthetic rubric/configuration bundles. */
export async function seedSyntheticConfigurations(
  db: Parameters<typeof resolveOrEnsureSyntheticAiConfig>[0],
  options: { createdAt?: Date } = {},
): Promise<{ configurations: number }> {
  for (const activityType of ACTIVITY_TYPES) {
    const id = await resolveOrEnsureSyntheticAiConfig(
      db,
      activityType,
      options,
    );
    const [row] = await db
      .select({ capabilities: aiConfigurationVersions.capabilities })
      .from(aiConfigurationVersions)
      .where(
        and(
          eq(aiConfigurationVersions.id, id),
          eq(aiConfigurationVersions.activityType, activityType),
        ),
      )
      .limit(1);
    if (
      (row?.capabilities as Record<string, unknown> | undefined)?.synthetic !==
      true
    ) {
      throw new Error(
        `Refusing non-synthetic AI configuration for ${activityType}`,
      );
    }
  }
  return { configurations: ACTIVITY_TYPES.length };
}

if (import.meta.main) {
  assertFullLocalSeedEnvironment(process.env, { requireStorage: false });
  assertLocalComposeTargets({ requireStorage: false });
  const databaseUrl = process.env.DATABASE_URL!;
  const client = createDatabaseClient(databaseUrl);
  try {
    const report = await seedSyntheticConfigurations(client.db);
    console.log(`Synthetic configurations ready: ${report.configurations}.`);
  } finally {
    await client.close();
  }
}
