import { and, eq } from 'drizzle-orm';
import type { DatabaseClient } from '../../infrastructure/database/client';
import {
  activityConfigurationVersions,
  aiConfigurationVersions,
  learningUnitVersions,
  learningUnits,
  rubricVersions,
  scenarios,
  scenarioVersions,
  syntheticProvenance,
} from '../../infrastructure/database/schema';
import type { ActivityType } from '../learning-content/synthetic-ai-config';

type DbExecutor = Pick<
  DatabaseClient['db'],
  'select' | 'insert' | 'update' | 'execute'
>;

export interface SyntheticVersionTuple {
  activityType: ActivityType;
  unitVersionId: string;
  scenarioVersionId: string;
  configurationVersionId: string;
  aiConfigurationVersionId: string;
  rubricVersionId: string;
}

/** Trusted server-owned provenance state for a sealed version tuple. */
export type SyntheticProvenanceState =
  | { status: 'authorized'; synthetic: true; rowId: string }
  | { status: 'unknown'; synthetic: false }
  | { status: 'contradictory'; synthetic: false };

export interface RegisterSyntheticProvenanceInput extends SyntheticVersionTuple {
  /** Trusted caller identity recorded for audit; never client-supplied. */
  registeredBy: string;
}

/**
 * Registers synthetic provenance for an exact sealed version tuple. Server-only:
 * no HTTP route imports or exposes this function. Idempotent for identical
 * inputs; a conflicting row for the same tuple is rejected.
 */
export async function registerSyntheticProvenance(
  db: DbExecutor,
  input: RegisterSyntheticProvenanceInput,
): Promise<{ id: string; created: boolean }> {
  const sealed = await loadSealedTuple(db, input);
  if (!sealed.ok) {
    throw new Error(sealed.reason);
  }
  if (!input.registeredBy.trim()) {
    throw new Error('registeredBy must be a non-empty trusted caller identity');
  }

  const [existing] = await db
    .select({
      id: syntheticProvenance.id,
      activityType: syntheticProvenance.activityType,
      unitVersionId: syntheticProvenance.unitVersionId,
      scenarioVersionId: syntheticProvenance.scenarioVersionId,
      configurationVersionId: syntheticProvenance.configurationVersionId,
      aiConfigurationVersionId: syntheticProvenance.aiConfigurationVersionId,
      rubricVersionId: syntheticProvenance.rubricVersionId,
    })
    .from(syntheticProvenance)
    .where(
      and(
        eq(syntheticProvenance.activityType, input.activityType),
        eq(syntheticProvenance.unitVersionId, input.unitVersionId),
        eq(syntheticProvenance.scenarioVersionId, input.scenarioVersionId),
        eq(
          syntheticProvenance.configurationVersionId,
          input.configurationVersionId,
        ),
        eq(
          syntheticProvenance.aiConfigurationVersionId,
          input.aiConfigurationVersionId,
        ),
        eq(syntheticProvenance.rubricVersionId, input.rubricVersionId),
      ),
    )
    .limit(1);
  if (existing) return { id: existing.id, created: false };

  const [inserted] = await db
    .insert(syntheticProvenance)
    .values({
      id: Bun.randomUUIDv7(),
      activityType: input.activityType,
      unitVersionId: input.unitVersionId,
      scenarioVersionId: input.scenarioVersionId,
      configurationVersionId: input.configurationVersionId,
      aiConfigurationVersionId: input.aiConfigurationVersionId,
      rubricVersionId: input.rubricVersionId,
      bundleDigest: sealed.bundleDigest,
      registrationSource: 'trusted_fixture_registration',
      registeredBy: input.registeredBy,
      registeredAt: new Date(),
    })
    .returning({ id: syntheticProvenance.id });
  return { id: inserted.id, created: true };
}

async function loadSealedTuple(
  db: DbExecutor,
  input: SyntheticVersionTuple,
): Promise<
  { ok: true; bundleDigest: string | null } | { ok: false; reason: string }
> {
  const [unit] = await db
    .select({
      id: learningUnitVersions.id,
      sealedAt: learningUnitVersions.sealedAt,
    })
    .from(learningUnitVersions)
    .where(eq(learningUnitVersions.id, input.unitVersionId))
    .limit(1);
  if (!unit?.sealedAt)
    return { ok: false, reason: 'Unit version is not sealed' };

  const [scenario] = await db
    .select({
      id: scenarioVersions.id,
      sealedAt: scenarioVersions.sealedAt,
      scenarioId: scenarioVersions.scenarioId,
    })
    .from(scenarioVersions)
    .where(eq(scenarioVersions.id, input.scenarioVersionId))
    .limit(1);
  if (!scenario?.sealedAt) {
    return { ok: false, reason: 'Scenario version is not sealed' };
  }
  const [scenarioParent] = await db
    .select({ unitId: scenarios.unitId })
    .from(scenarios)
    .where(eq(scenarios.id, scenario.scenarioId))
    .limit(1);
  const [unitParent] = await db
    .select({ unitId: learningUnits.id })
    .from(learningUnits)
    .where(eq(learningUnits.publishedVersionId, unit.id))
    .limit(1);
  if (
    !scenarioParent ||
    !unitParent ||
    scenarioParent.unitId !== unitParent.unitId
  ) {
    return {
      ok: false,
      reason: 'Scenario version does not belong to unit version',
    };
  }

  const [config] = await db
    .select({
      id: activityConfigurationVersions.id,
      sealedAt: activityConfigurationVersions.sealedAt,
      activityType: activityConfigurationVersions.activityType,
      aiConfigurationVersionId:
        activityConfigurationVersions.aiConfigurationVersionId,
    })
    .from(activityConfigurationVersions)
    .where(eq(activityConfigurationVersions.id, input.configurationVersionId))
    .limit(1);
  if (!config?.sealedAt) {
    return {
      ok: false,
      reason: 'Activity configuration version is not sealed',
    };
  }
  if (config.activityType !== input.activityType) {
    return {
      ok: false,
      reason: 'Activity type mismatch on configuration version',
    };
  }
  if (config.aiConfigurationVersionId !== input.aiConfigurationVersionId) {
    return {
      ok: false,
      reason: 'AI configuration version does not match pinned configuration',
    };
  }

  const [aiConfig] = await db
    .select({
      id: aiConfigurationVersions.id,
      sealedAt: aiConfigurationVersions.sealedAt,
      activityType: aiConfigurationVersions.activityType,
      rubricVersionId: aiConfigurationVersions.rubricVersionId,
      configDigest: aiConfigurationVersions.configDigest,
    })
    .from(aiConfigurationVersions)
    .where(eq(aiConfigurationVersions.id, input.aiConfigurationVersionId))
    .limit(1);
  if (!aiConfig?.sealedAt) {
    return { ok: false, reason: 'AI configuration version is not sealed' };
  }
  if (
    aiConfig.activityType !== input.activityType ||
    aiConfig.rubricVersionId !== input.rubricVersionId
  ) {
    return {
      ok: false,
      reason: 'AI configuration bundle does not match rubric',
    };
  }

  const [rubric] = await db
    .select({ id: rubricVersions.id, sealedAt: rubricVersions.sealedAt })
    .from(rubricVersions)
    .where(eq(rubricVersions.id, input.rubricVersionId))
    .limit(1);
  if (!rubric?.sealedAt)
    return { ok: false, reason: 'Rubric version is not sealed' };

  return { ok: true, bundleDigest: aiConfig.configDigest };
}

/**
 * Resolves server-owned provenance for an exact sealed version tuple. No
 * mutable display label, rubric source prefix, AI key prefix, capabilities
 * JSON, or client flag participates in this decision.
 */
export async function resolveSyntheticProvenance(
  db: Pick<DatabaseClient['db'], 'select'>,
  tuple: SyntheticVersionTuple,
): Promise<SyntheticProvenanceState> {
  const [sealed] = await db
    .select({ sealedAt: learningUnitVersions.sealedAt })
    .from(learningUnitVersions)
    .where(eq(learningUnitVersions.id, tuple.unitVersionId))
    .limit(1);
  if (!sealed?.sealedAt) return { status: 'unknown', synthetic: false };

  const [existing] = await db
    .select({ id: syntheticProvenance.id })
    .from(syntheticProvenance)
    .where(eq(syntheticProvenance.unitVersionId, tuple.unitVersionId))
    .limit(1);

  const [match] = await db
    .select({ id: syntheticProvenance.id })
    .from(syntheticProvenance)
    .where(
      and(
        eq(syntheticProvenance.unitVersionId, tuple.unitVersionId),
        eq(syntheticProvenance.scenarioVersionId, tuple.scenarioVersionId),
        eq(
          syntheticProvenance.configurationVersionId,
          tuple.configurationVersionId,
        ),
        eq(
          syntheticProvenance.aiConfigurationVersionId,
          tuple.aiConfigurationVersionId,
        ),
        eq(syntheticProvenance.rubricVersionId, tuple.rubricVersionId),
        eq(syntheticProvenance.activityType, tuple.activityType),
      ),
    )
    .limit(1);

  if (!match) {
    // A different provenance tuple for the same sealed unit version makes this
    // binding contradictory; never fall back to real-provider routing.
    if (existing) return { status: 'contradictory', synthetic: false };
    return { status: 'unknown', synthetic: false };
  }
  return { status: 'authorized', synthetic: true, rowId: match.id };
}

/**
 * Extends trusted provenance from a previously authorized sealed tuple to the
 * exact republished version. Requires that the previous published version had
 * authorized provenance, and that the new version pins the identical AI bundle
 * and rubric. Mutable titles, keys, and source labels never authorize this.
 * The published version tuple is immutable once sealed.
 */
export async function carrySyntheticProvenanceOnPublish(
  db: DbExecutor,
  input: {
    previous: SyntheticVersionTuple;
    next: SyntheticVersionTuple;
  },
): Promise<boolean> {
  const previous = await resolveSyntheticProvenance(db, input.previous);
  if (previous.status !== 'authorized') return false;
  if (
    input.previous.unitVersionId !== input.next.unitVersionId ||
    input.previous.scenarioVersionId !== input.next.scenarioVersionId ||
    input.previous.aiConfigurationVersionId !==
      input.next.aiConfigurationVersionId ||
    input.previous.rubricVersionId !== input.next.rubricVersionId ||
    input.previous.activityType !== input.next.activityType ||
    input.previous.configurationVersionId === input.next.configurationVersionId
  ) {
    return false;
  }
  const sealed = await loadSealedTuple(db, input.next);
  if (!sealed.ok) return false;

  const [inserted] = await db
    .insert(syntheticProvenance)
    .values({
      id: Bun.randomUUIDv7(),
      activityType: input.next.activityType,
      unitVersionId: input.next.unitVersionId,
      scenarioVersionId: input.next.scenarioVersionId,
      configurationVersionId: input.next.configurationVersionId,
      aiConfigurationVersionId: input.next.aiConfigurationVersionId,
      rubricVersionId: input.next.rubricVersionId,
      bundleDigest: sealed.bundleDigest,
      registrationSource: 'trusted_fixture_registration',
      registeredBy: `server:publish-carry:${previous.rowId}`,
      registeredAt: new Date(),
    })
    .onConflictDoNothing()
    .returning({ id: syntheticProvenance.id });
  return Boolean(inserted);
}
