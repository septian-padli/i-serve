import { createHash } from 'node:crypto';
import { and, desc, eq, isNotNull } from '../../infrastructure/database/client';
import {
  aiConfigurationVersions,
  rubricCriteria,
  rubricVersions,
} from '../../infrastructure/database/schema';
import type { DatabaseClient } from '../../infrastructure/database/client';

type DbExecutor = Pick<DatabaseClient['db'], 'select' | 'insert' | 'update'>;
export type ActivityType = 'conversation' | 'activity' | 'vocab_focus';

const DEFAULT_SYNTHETIC_CRITERIA = [
  {
    key: 'coherence',
    label: 'Overall Oral Production and Coherence',
    weight: '15',
  },
  { key: 'fluency', label: 'Fluency and Spontaneity', weight: '20' },
  {
    key: 'pronunciation',
    label: 'Pronunciation and Intelligibility',
    weight: '15',
  },
  { key: 'grammar', label: 'Grammatical Range and Accuracy', weight: '15' },
  {
    key: 'vocabulary',
    label: 'Vocabulary Range and Appropriateness',
    weight: '15',
  },
  {
    key: 'interaction',
    label: 'Interactional and Pragmatic Competence',
    weight: '20',
  },
] as const;

const SYNTHETIC_RUBRIC_KEYS: Record<ActivityType, string> = {
  conversation: 'synthetic-default-conversation-rubric',
  activity: 'synthetic-default-activity-rubric',
  vocab_focus: 'synthetic-default-vocab-focus-rubric',
};

const SYNTHETIC_AI_KEYS: Record<ActivityType, string> = {
  conversation: 'synthetic-default-conversation-bundle',
  activity: 'synthetic-default-activity-bundle',
  vocab_focus: 'synthetic-default-vocab-focus-bundle',
};

/**
 * Resolves the latest sealed `ai_configuration_version` for `activityType`,
 * or idempotently seeds a labeled synthetic sealed bundle (+ sealed synthetic
 * rubric version) for dev/staging before `O-11` provider pins are ratified.
 */
export async function resolveOrEnsureSyntheticAiConfig(
  tx: DbExecutor,
  activityType: ActivityType,
  options: { createdAt?: Date } = {},
): Promise<string> {
  const syntheticKey = SYNTHETIC_AI_KEYS[activityType];

  const [existingKey] = await tx
    .select({ id: aiConfigurationVersions.id })
    .from(aiConfigurationVersions)
    .where(
      and(
        eq(aiConfigurationVersions.activityType, activityType),
        eq(aiConfigurationVersions.configurationKey, syntheticKey),
        isNotNull(aiConfigurationVersions.sealedAt),
      ),
    )
    .orderBy(desc(aiConfigurationVersions.versionNo))
    .limit(1);

  if (existingKey) {
    return existingKey.id;
  }

  const [anySealed] = await tx
    .select({ id: aiConfigurationVersions.id })
    .from(aiConfigurationVersions)
    .where(
      and(
        eq(aiConfigurationVersions.activityType, activityType),
        isNotNull(aiConfigurationVersions.sealedAt),
      ),
    )
    .orderBy(desc(aiConfigurationVersions.versionNo))
    .limit(1);

  if (anySealed) {
    return anySealed.id;
  }

  const now = options.createdAt ?? new Date();
  const rubricKey = SYNTHETIC_RUBRIC_KEYS[activityType];
  const [existingRubric] = await tx
    .select({ id: rubricVersions.id })
    .from(rubricVersions)
    .where(
      and(
        eq(rubricVersions.activityType, activityType),
        eq(rubricVersions.rubricKey, rubricKey),
        isNotNull(rubricVersions.sealedAt),
      ),
    )
    .orderBy(desc(rubricVersions.versionNo))
    .limit(1);

  let rubricId = existingRubric?.id;
  if (!rubricId) {
    const newRubricId = Bun.randomUUIDv7();
    await tx
      .insert(rubricVersions)
      .values({
        id: newRubricId,
        activityType,
        rubricKey,
        versionNo: 1,
        label: `[SYNTHETIC] Default ${activityType} rubric fixture`,
        sourceReference: 'synthetic-default-m02',
        scoreMin: activityType === 'vocab_focus' ? null : '0',
        scoreMax: activityType === 'vocab_focus' ? null : '100',
        formulaKey: activityType === 'vocab_focus' ? null : 'cefr-weighted-v1',
        schemaVersion: 1,
        createdAt: now,
        sealedAt: null,
      })
      .onConflictDoNothing();

    const [resolvedRubric] = await tx
      .select({
        id: rubricVersions.id,
        sealedAt: rubricVersions.sealedAt,
      })
      .from(rubricVersions)
      .where(
        and(
          eq(rubricVersions.activityType, activityType),
          eq(rubricVersions.rubricKey, rubricKey),
          eq(rubricVersions.versionNo, 1),
        ),
      )
      .limit(1);
    if (!resolvedRubric) {
      throw new Error(`Failed to resolve synthetic rubric for ${activityType}`);
    }
    if (!resolvedRubric.sealedAt) {
      await tx
        .insert(rubricCriteria)
        .values(
          DEFAULT_SYNTHETIC_CRITERIA.map((criterion, idx) => ({
            id: Bun.randomUUIDv7(),
            rubricVersionId: resolvedRubric.id,
            criterionKey: criterion.key,
            label: criterion.label,
            position: idx + 1,
            required: true,
            ratingMin: '1',
            ratingMax: '6',
            ratingStep: '1',
            weight: criterion.weight,
            schemaVersion: 1,
          })),
        )
        .onConflictDoNothing();

      await tx
        .update(rubricVersions)
        .set({ sealedAt: now })
        .where(eq(rubricVersions.id, resolvedRubric.id));
    }
    rubricId = resolvedRubric.id;
  }

  const capabilities = {
    schemaVersion: 1,
    synthetic: true,
    note: 'Synthetic default bundle before O-11 provider ratification.',
  };
  const configDigest = createHash('sha256')
    .update(`synthetic:${activityType}:v1:${rubricId}`)
    .digest('hex');

  await tx
    .insert(aiConfigurationVersions)
    .values({
      id: Bun.randomUUIDv7(),
      activityType,
      configurationKey: syntheticKey,
      versionNo: 1,
      rubricVersionId: rubricId,
      capabilities,
      configDigest,
      schemaVersion: 1,
      sourceRevision: 'synthetic-m02-default',
      createdAt: now,
      sealedAt: now,
    })
    .onConflictDoNothing();

  const [created] = await tx
    .select({ id: aiConfigurationVersions.id })
    .from(aiConfigurationVersions)
    .where(
      and(
        eq(aiConfigurationVersions.activityType, activityType),
        eq(aiConfigurationVersions.configurationKey, syntheticKey),
        eq(aiConfigurationVersions.versionNo, 1),
      ),
    )
    .limit(1);

  if (!created) {
    throw new Error(
      `Failed to resolve synthetic AI configuration for ${activityType}`,
    );
  }
  return created.id;
}
