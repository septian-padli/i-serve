import { createHash } from 'node:crypto';
import type { Asset } from '../../contracts/dto';
import { computeTtsSourceDigest } from '../../infrastructure/ai/tts/mock-tts-generator';
import { getTtsGenerator } from '../../infrastructure/ai/tts';
import { GeminiTtsGenerator } from '../../infrastructure/ai/tts/gemini-tts-generator';
import { MockTtsGenerator } from '../../infrastructure/ai/tts/mock-tts-generator';
import {
  TtsConfigurationError,
  TtsProviderError,
  type TtsAudioKind,
  type TtsSynthesisInput,
  type TtsSynthesisResult,
} from '../../infrastructure/ai/tts/types';
import {
  computeTtsReuseFingerprint,
  type TtsSynthesisIdentity,
} from '../../infrastructure/ai/tts/reuse';
import {
  and,
  asc,
  eq,
  getDedicatedWriterDb,
  isNotNull,
  lte,
  sql,
  type DatabaseClient,
} from '../../infrastructure/database/client';
import {
  activityConfigurationVersions,
  activityConfigurations,
  activityQuestions,
  aiUsageRecords,
  audioOrphanObjects,
  learningAssets,
  learningUnits,
  scenarios,
  vocabReferences,
} from '../../infrastructure/database/schema';
import { getAssetStorage } from '../../infrastructure/storage';
import { getLogger } from '../../infrastructure/observability/logger';
import {
  computeAudioSha256Hex,
  isWavMimeType,
  parsePcmWavBytes,
} from '../activity/audio-validation';
import { toAssetDto } from './asset-dto';
import type { DomainFailure } from './http';
import { resolveOrEnsureSyntheticAiConfig } from './synthetic-ai-config';
import type { ActivityType } from './synthetic-ai-config';

type Tx = Pick<
  DatabaseClient['db'],
  'select' | 'insert' | 'update' | 'delete' | 'execute'
>;

export interface AudioGenerationTracker {
  entries: Array<{ objectKey: string; assetId: string }>;
  attempt?: {
    operationKey: string;
    attemptId: string;
    activityType: ActivityType;
    startedAt: Date;
    provider: 'google' | 'mock-tts';
    model: string | null;
    upstreamAttempted: boolean | null;
    failureCode: string;
    status: 'failed' | 'uncertain';
    retryAfterSeconds?: number;
  };
}

export class AudioGenerationCommitError extends Error {
  readonly failure: DomainFailure;
  constructor(failure: DomainFailure) {
    super(failure.detail);
    this.name = 'AudioGenerationCommitError';
    this.failure = failure;
  }
}
/**
 * Converts a normalized provider failure into a truthful domain failure. No
 * provider message, header or credential is forwarded to the caller.
 */
function ttsProviderFailure(error: TtsProviderError): DomainFailure {
  if (error.kind === 'quota_unavailable' || error.kind === 'rate_limited') {
    const retryAfterSeconds = Math.max(1, error.retryAfterSeconds ?? 30);
    return {
      status: 429,
      code: 'RATE_LIMITED',
      detail:
        'Speech generation quota is temporarily unavailable; retry shortly',
      headers: { 'retry-after': String(retryAfterSeconds) },
    };
  }
  if (error.kind === 'input_too_large') {
    return {
      status: 422,
      code: 'VALIDATION_FAILED',
      detail: 'Speech generation source text exceeds the provider limit',
    };
  }
  const details: Record<string, string> = {
    unauthorized: 'Speech generation provider rejected the configuration',
    invalid_request: 'Speech generation provider rejected the request',
    timeout: 'Speech generation provider timed out',
    provider_unavailable: 'Speech generation provider is unavailable',
    malformed_response: 'Speech generation provider returned unusable audio',
    unsupported_audio:
      'Speech generation provider returned an unsupported format',
  };
  return {
    status: 503,
    code: 'PROVIDER_UNAVAILABLE',
    detail: details[error.kind] ?? 'Speech generation provider is unavailable',
  };
}
function assertTtsProvenance(
  generationMetadata: Record<string, unknown>,
): string {
  const provider =
    typeof generationMetadata.provider === 'string'
      ? generationMetadata.provider.trim()
      : '';
  if (provider === '') {
    throw new AudioGenerationCommitError({
      status: 500,
      code: 'TECHNICAL_FAILURE',
      detail: 'TTS output is missing provider provenance',
    });
  }
  // Matches the ai_usage_records_provider_chk allowlist.
  if (!['google', 'azure', 'mock-tts'].includes(provider)) {
    throw new AudioGenerationCommitError({
      status: 500,
      code: 'TECHNICAL_FAILURE',
      detail: 'TTS output provenance names an unsupported provider',
    });
  }
  const claimsSynthetic = generationMetadata.synthetic === true;
  if ((provider === 'mock-tts') !== claimsSynthetic) {
    throw new AudioGenerationCommitError({
      status: 500,
      code: 'TECHNICAL_FAILURE',
      detail: 'TTS output provenance is inconsistent',
    });
  }
  return provider;
}

export interface GenerateAudioAssetInput {
  activityType: ActivityType;
  kind: TtsAudioKind;
  operationKey: string;
  intent: {
    configId: string;
    itemKey: string;
    text: string;
    voiceKey?: string;
  };
  lecturerProfileId: string;
  /** Associates the new asset with the intended draft item; throws on drift. */
  associate: (tx: Tx, assetId: string) => Promise<void>;
  /**
   * Optional teaching-reference reuse scope. Without a unit and explicit
   * eligibility the pipeline uses operation-key dedupe only (profile 2B).
   */
  reuseScope?: { unitSlug: string; eligible: boolean };
}

export type GenerateAudioAssetResult =
  { ok: true; asset: Asset } | { ok: false; failure: DomainFailure };

/**
 * Operational default grace period before background reconciliation may
 * delete an unreferenced generated object. Generation uses a transaction-scoped
 * per-object advisory lock for immediate protection; the grace period is a
 * second layer that lets short-lived generation activity settle and preserves
 * recovery evidence for at least the configured generation window.
 */
export const DEFAULT_AUDIO_ORPHAN_GRACE_MS = 15 * 60_000;

const LOCK_NAMESPACE = 'tts:object:';

async function tryAcquireObjectLock(
  tx: Tx,
  objectKey: string,
): Promise<boolean> {
  const rows = await tx.execute<{ locked: boolean }>(
    sql`SELECT pg_try_advisory_xact_lock(hashtextextended(${`${LOCK_NAMESPACE}${objectKey}`}, 0)) AS locked`,
  );
  return rows[0]?.locked === true;
}

function normalizedMime(value: string): string {
  return value.split(';', 1)[0].trim().toLowerCase();
}

function isOwnedGeneratedObjectKey(objectKey: string): boolean {
  return (
    objectKey.startsWith('tts/questions/') || objectKey.startsWith('tts/vocab/')
  );
}

/**
 * Registers an orphan-cleanup candidate before uploading bytes. Because this
 * uses a dedicated autocommit writer connection rather than the caller's
 * transaction, a rollback or crash after upload cannot erase the cleanup
 * record without consuming a second connection from the saturated main pool.
 */
export async function registerPendingGeneratedObject(
  db: DatabaseClient['db'],
  entry: { objectKey: string; assetId: string; kind: TtsAudioKind },
): Promise<void> {
  await db
    .insert(audioOrphanObjects)
    .values({
      id: Bun.randomUUIDv7(),
      objectKey: entry.objectKey,
      assetId: entry.assetId,
      kind: entry.kind,
      state: 'pending',
    })
    .onConflictDoNothing({ target: audioOrphanObjects.objectKey });
}

async function markOrphanCleaned(db: Tx, objectKey: string): Promise<void> {
  await db
    .update(audioOrphanObjects)
    .set({
      state: 'cleaned',
      resolvedAt: new Date(),
      lastError: null,
      updatedAt: new Date(),
    })
    .where(eq(audioOrphanObjects.objectKey, objectKey));
}

async function recordCleanupFailure(
  db: Tx,
  objectKey: string,
  error: unknown,
): Promise<void> {
  const detail =
    error instanceof Error ? error.message : 'Unknown cleanup error';
  await db
    .update(audioOrphanObjects)
    .set({
      cleanupAttempts: sql`${audioOrphanObjects.cleanupAttempts} + 1`,
      lastError: detail.slice(0, 500),
      updatedAt: new Date(),
    })
    .where(eq(audioOrphanObjects.objectKey, objectKey));
}

/**
 * Safely cleans one generated object after a failed association/commit.
 * Referenced assets are never deleted; ambiguous ownership leaves the durable
 * pending row for reconciliation.
 */
export async function cleanupPendingGeneratedObject(
  db: DatabaseClient['db'],
  objectKey: string,
  reason: string,
): Promise<{ ok: boolean; detail?: string }> {
  if (!isOwnedGeneratedObjectKey(objectKey)) {
    return { ok: false, detail: 'object key is outside generated namespace' };
  }
  try {
    return await db.transaction(async (tx) => {
      const locked = await tryAcquireObjectLock(tx as Tx, objectKey);
      if (!locked) {
        return {
          ok: false,
          detail: 'object is owned by an active generation operation',
        };
      }
      const [asset] = await tx
        .select({ id: learningAssets.id })
        .from(learningAssets)
        .where(eq(learningAssets.objectKey, objectKey))
        .limit(1);
      if (asset) {
        await markOrphanCleaned(tx as Tx, objectKey);
        return { ok: true };
      }
      try {
        await getAssetStorage().deleteObject(objectKey);
      } catch (error) {
        await tx
          .update(audioOrphanObjects)
          .set({
            cleanupAttempts: sql`${audioOrphanObjects.cleanupAttempts} + 1`,
            lastError: `${reason}: ${
              error instanceof Error ? error.message : 'cleanup failed'
            }`.slice(0, 500),
            updatedAt: new Date(),
          })
          .where(eq(audioOrphanObjects.objectKey, objectKey));
        return {
          ok: false,
          detail: error instanceof Error ? error.message : 'cleanup failed',
        };
      }
      await markOrphanCleaned(tx as Tx, objectKey);
      return { ok: true };
    });
  } catch (error) {
    return {
      ok: false,
      detail: error instanceof Error ? error.message : 'cleanup failed',
    };
  }
}

export async function cleanupTrackedGeneratedObjects(
  db: DatabaseClient['db'],
  tracker: AudioGenerationTracker,
  reason: string,
): Promise<void> {
  for (const entry of tracker.entries) {
    await cleanupPendingGeneratedObject(db, entry.objectKey, reason);
  }
  tracker.entries.length = 0;
}

/** Records only a generation attempt, never the successful idempotency key. */
async function recordFailedGenerationAttempt(
  db: DatabaseClient['db'],
  tracker: AudioGenerationTracker,
): Promise<void> {
  const attempt = tracker.attempt;
  if (!attempt) return;
  try {
    const writer = getDedicatedWriterDb(db);
    await writer.transaction(async (tx) => {
      // A synthetic bundle created by generation may have rolled back. Resolve
      // it only after rollback so the foreign key always refers to committed data.
      const configurationId = await resolveOrEnsureSyntheticAiConfig(
        tx,
        attempt.activityType,
      );
      const endedAt = new Date();
      await tx.insert(aiUsageRecords).values({
        id: Bun.randomUUIDv7(),
        operationKey: `${attempt.operationKey}:attempt:${attempt.attemptId}`,
        aiConfigurationVersionId: configurationId,
        capability: 'tts',
        provider: attempt.provider,
        actualModel: attempt.model,
        status: attempt.status,
        startedAt: attempt.startedAt,
        endedAt: endedAt < attempt.startedAt ? attempt.startedAt : endedAt,
        failureCode: attempt.failureCode,
        usageMetrics: {
          correlationKey: attempt.operationKey,
          upstreamAttempted: attempt.upstreamAttempted,
          ...(attempt.retryAfterSeconds === undefined
            ? {}
            : { retryAfterSeconds: attempt.retryAfterSeconds }),
        },
        schemaVersion: 1,
      });
    });
  } catch {
    // Telemetry is best-effort when its own database is unavailable. Never
    // replace the original application failure with a recording failure.
    getLogger().warn(
      {
        capability: 'tts',
        attemptId: attempt.attemptId,
        failureCode: attempt.failureCode,
      },
      'TTS failure evidence could not be persisted',
    );
  }
}

/**
 * Runs a generation transaction and compensates uploaded-but-uncommitted
 * objects on any thrown error or commit failure. Domain failures are returned
 * only before an upload starts.
 */
export async function runAudioGenerationTransaction<T extends object>(
  db: DatabaseClient['db'],
  fn: (
    tx: Tx,
    tracker: AudioGenerationTracker,
  ) => Promise<T | { ok: false; failure: DomainFailure }>,
): Promise<T | { ok: false; failure: DomainFailure }> {
  const tracker: AudioGenerationTracker = { entries: [] };
  try {
    const result = await db.transaction(async (tx) => fn(tx as Tx, tracker));
    if ('ok' in result && result.ok) {
      tracker.entries.length = 0;
    } else {
      await recordFailedGenerationAttempt(db, tracker);
    }
    return result;
  } catch (error) {
    await cleanupTrackedGeneratedObjects(
      db,
      tracker,
      'generated_audio_transaction_failed',
    );
    if (tracker.attempt) {
      if (!(error instanceof AudioGenerationCommitError)) {
        tracker.attempt.failureCode = 'TECHNICAL_FAILURE';
        tracker.attempt.status =
          tracker.attempt.upstreamAttempted === true ||
          tracker.attempt.upstreamAttempted === null
            ? 'uncertain'
            : 'failed';
      }
      await recordFailedGenerationAttempt(db, tracker);
    }
    if (error instanceof AudioGenerationCommitError) {
      return { ok: false, failure: error.failure };
    }
    throw error;
  }
}

/**
 * Bounded reconciliation for generated TTS object namespaces. It never scans a
 * whole bucket; it only inspects pending rows in the durable ledger, verifies
 * the database reference state, and deletes unreferenced objects idempotently.
 */
export async function reconcileGeneratedAudioOrphans(
  db: DatabaseClient['db'],
  options: { limit?: number; graceMs?: number; now?: Date } = {},
): Promise<{
  inspected: number;
  cleaned: number;
  referenced: number;
  skippedActive: number;
  skippedGrace: number;
  failed: number;
}> {
  const limit = Math.max(1, Math.min(options.limit ?? 100, 500));
  const graceMs = Math.max(0, options.graceMs ?? DEFAULT_AUDIO_ORPHAN_GRACE_MS);
  const now = options.now ?? new Date();
  const eligibleBefore = new Date(now.getTime() - graceMs);
  // Oldest and least-attempted first: permanently failing rows cannot starve
  // fresh pending objects because each batch is bounded and ordered by attempts.
  const rows = await db
    .select()
    .from(audioOrphanObjects)
    .where(
      and(
        eq(audioOrphanObjects.state, 'pending'),
        lte(audioOrphanObjects.createdAt, eligibleBefore),
      ),
    )
    .orderBy(
      asc(audioOrphanObjects.cleanupAttempts),
      asc(audioOrphanObjects.createdAt),
    )
    .limit(limit);

  let cleaned = 0;
  let referenced = 0;
  let skippedActive = 0;
  const skippedGrace = 0;
  let failed = 0;
  for (const row of rows) {
    if (!isOwnedGeneratedObjectKey(row.objectKey)) {
      failed += 1;
      await recordCleanupFailure(
        db,
        row.objectKey,
        new Error('outer namespace'),
      );
      continue;
    }
    let outcome:
      | { kind: 'cleaned' }
      | { kind: 'referenced' }
      | { kind: 'active' }
      | { kind: 'failed'; error: unknown };
    try {
      outcome = await db.transaction(async (tx) => {
        const locked = await tryAcquireObjectLock(tx as Tx, row.objectKey);
        if (!locked) return { kind: 'active' as const };
        // Revalidate after acquiring cleanup ownership: a generation may have
        // committed its asset, or another worker may have finished cleanup,
        // between selection and lock acquisition.
        const [current] = await tx
          .select({
            id: audioOrphanObjects.id,
            state: audioOrphanObjects.state,
          })
          .from(audioOrphanObjects)
          .where(eq(audioOrphanObjects.id, row.id))
          .limit(1);
        if (!current || current.state !== 'pending') {
          return { kind: 'referenced' as const };
        }
        const [asset] = await tx
          .select({ id: learningAssets.id })
          .from(learningAssets)
          .where(eq(learningAssets.objectKey, row.objectKey))
          .limit(1);
        if (asset) {
          await markOrphanCleaned(tx as Tx, row.objectKey);
          return { kind: 'referenced' as const };
        }
        await getAssetStorage().deleteObject(row.objectKey);
        await markOrphanCleaned(tx as Tx, row.objectKey);
        return { kind: 'cleaned' as const };
      });
    } catch (error) {
      outcome = { kind: 'failed', error };
    }
    if (outcome.kind === 'cleaned') {
      cleaned += 1;
    } else if (outcome.kind === 'referenced') {
      referenced += 1;
    } else if (outcome.kind === 'active') {
      skippedActive += 1;
    } else {
      failed += 1;
      await db
        .update(audioOrphanObjects)
        .set({
          cleanupAttempts: sql`${audioOrphanObjects.cleanupAttempts} + 1`,
          lastError: (outcome.error instanceof Error
            ? outcome.error.message
            : 'reconcile failed'
          ).slice(0, 500),
          updatedAt: new Date(),
        })
        .where(eq(audioOrphanObjects.id, row.id));
    }
  }
  return {
    inspected: rows.length,
    cleaned,
    referenced,
    skippedActive,
    skippedGrace,
    failed,
  };
}

/**
 * Shared generation pipeline for Question Bank and Vocab Focus audio.
 *
 * - Reuses the existing TtsGeneratorPort (mock or Gemini TTS).
 * - Validates generated bytes strictly (PCM WAV, measured duration, digest).
 * - Uses source+settings digest for synthesis identity and content SHA-256 for
 *   actual stored media identity.
 * - Serializes duplicate idempotency operations and persists provenance.
 * - Registers a durable orphan candidate before upload; the caller cleans it
 *   on any transaction failure.
 */
async function findReusableApprovedAudioAsset(
  tx: Tx,
  input: {
    reuseFingerprint: string;
    unitSlug: string;
    contentType: string;
  },
): Promise<typeof learningAssets.$inferSelect | null> {
  const [unit] = await tx
    .select({ id: learningUnits.id })
    .from(learningUnits)
    .where(eq(learningUnits.slug, input.unitSlug))
    .limit(1);
  if (!unit) return null;
  const reusableConditions = and(
    eq(learningAssets.state, 'ready'),
    eq(learningAssets.contentType, input.contentType),
    isNotNull(learningAssets.reviewedAt),
    sql`${learningAssets.generationMetadata}->>'reuseFingerprint' = ${input.reuseFingerprint}`,
    sql`${learningAssets.generationMetadata}->>'scopeUnitSlug' = ${input.unitSlug}`,
  );
  const [questionCandidate] = await tx
    .select({ id: learningAssets.id })
    .from(activityQuestions)
    .innerJoin(
      learningAssets,
      eq(learningAssets.id, activityQuestions.audioAssetId),
    )
    .innerJoin(
      activityConfigurationVersions,
      eq(
        activityConfigurationVersions.id,
        activityQuestions.configurationVersionId,
      ),
    )
    .innerJoin(
      activityConfigurations,
      eq(
        activityConfigurations.id,
        activityConfigurationVersions.configurationId,
      ),
    )
    .innerJoin(
      scenarios,
      eq(scenarios.id, activityConfigurations.scenarioId),
    )
    .where(and(eq(scenarios.unitId, unit.id), reusableConditions))
    .limit(1);
  if (questionCandidate) {
    const [asset] = await tx
      .select()
      .from(learningAssets)
      .where(eq(learningAssets.id, questionCandidate.id))
      .limit(1);
    if (asset) return asset;
  }
  const [vocabCandidate] = await tx
    .select({ id: learningAssets.id })
    .from(vocabReferences)
    .innerJoin(
      learningAssets,
      eq(learningAssets.id, vocabReferences.audioAssetId),
    )
    .innerJoin(
      activityConfigurationVersions,
      eq(
        activityConfigurationVersions.id,
        vocabReferences.configurationVersionId,
      ),
    )
    .innerJoin(
      activityConfigurations,
      eq(
        activityConfigurations.id,
        activityConfigurationVersions.configurationId,
      ),
    )
    .innerJoin(
      scenarios,
      eq(scenarios.id, activityConfigurations.scenarioId),
    )
    .where(and(eq(scenarios.unitId, unit.id), reusableConditions))
    .limit(1);
  if (!vocabCandidate) return null;
  const [vocabAsset] = await tx
    .select()
    .from(learningAssets)
    .where(eq(learningAssets.id, vocabCandidate.id))
    .limit(1);
  return vocabAsset ?? null;
}

export async function generateAudioAssetInTransaction(
  tx: Tx,
  db: DatabaseClient['db'],
  tracker: AudioGenerationTracker,
  input: GenerateAudioAssetInput,
): Promise<GenerateAudioAssetResult> {
  if (!input.intent.text.trim()) {
    return {
      ok: false,
      failure: {
        status: 422,
        code: 'VALIDATION_FAILED',
        detail: 'Synthesis source text must not be empty',
      },
    };
  }
  const sourceDigest = computeTtsSourceDigest({
    text: input.intent.text,
    kind: input.kind,
    voiceKey: input.intent.voiceKey,
  });
  const intentHash = createHash('sha256')
    .update(
      JSON.stringify({
        scope: input.kind,
        configId: input.intent.configId,
        itemKey: input.intent.itemKey,
        text: input.intent.text,
        voiceKey: input.intent.voiceKey ?? null,
        sourceDigest,
      }),
    )
    .digest('hex');

  await tx.execute(
    sql`SELECT pg_advisory_xact_lock(hashtext('tts'), hashtext(${input.operationKey}))`,
  );
  const [priorUsage] = await tx
    .select()
    .from(aiUsageRecords)
    .where(eq(aiUsageRecords.operationKey, input.operationKey))
    .limit(1);
  if (priorUsage) {
    const priorIntent = (
      priorUsage.usageMetrics as Record<string, unknown> | null
    )?.intentHash;
    if (priorIntent !== intentHash || !priorUsage.assetId) {
      return {
        ok: false,
        failure: {
          status: 409,
          code: 'IDEMPOTENCY_CONFLICT',
          detail:
            'Idempotency-Key has already been used for a different TTS intent',
        },
      };
    }
    const [existingAsset] = await tx
      .select()
      .from(learningAssets)
      .where(eq(learningAssets.id, priorUsage.assetId))
      .limit(1);
    if (existingAsset) {
      return { ok: true, asset: toAssetDto(existingAsset) };
    }
    return {
      ok: false,
      failure: {
        status: 409,
        code: 'IDEMPOTENCY_CONFLICT',
        detail: 'Prior generation record points to a missing asset',
      },
    };
  }

  const aiConfigId = await resolveOrEnsureSyntheticAiConfig(
    tx,
    input.activityType,
  );
  const synthesisInput: TtsSynthesisInput = {
    text: input.intent.text,
    kind: input.kind,
    voiceKey: input.intent.voiceKey,
  };
  const attempt: NonNullable<AudioGenerationTracker['attempt']> = {
    operationKey: input.operationKey,
    attemptId: Bun.randomUUIDv7(),
    activityType: input.activityType,
    startedAt: new Date(),
    provider: 'google',
    model: null,
    upstreamAttempted: false,
    failureCode: 'TECHNICAL_FAILURE',
    status: 'failed',
  };
  tracker.attempt = attempt;
  let synth: TtsSynthesisResult;
  let reuseFingerprint: string | null = null;
  let synthesisIdentity: TtsSynthesisIdentity | null = null;
  try {
    const generator = getTtsGenerator();
    if (generator instanceof GeminiTtsGenerator) {
      attempt.provider = 'google';
      attempt.model = generator.model;
    } else if (generator instanceof MockTtsGenerator) {
      attempt.provider = 'mock-tts';
      attempt.model = 'mock-tts-v1';
    }
    synthesisIdentity = generator.identity?.(synthesisInput) ?? null;
    if (
      input.reuseScope &&
      input.reuseScope.unitSlug.length > 0 &&
      synthesisIdentity !== null
    ) {
      reuseFingerprint = computeTtsReuseFingerprint({
        text: synthesisInput.text,
        scopeUnitSlug: input.reuseScope.unitSlug,
        identity: synthesisIdentity,
      });
      if (input.reuseScope.eligible) {
        await tx.execute(
          sql`SELECT pg_advisory_xact_lock(hashtext('tts:reuse'), hashtext(${reuseFingerprint}))`,
        );
        const reusable = await findReusableApprovedAudioAsset(tx, {
          reuseFingerprint,
          unitSlug: input.reuseScope.unitSlug,
          contentType: synthesisIdentity.format,
        });
        if (reusable) {
          await input.associate(tx, reusable.id);
          tracker.attempt = undefined;
          return { ok: true, asset: toAssetDto(reusable) };
        }
      }
    }
    synth = await generator.synthesize(synthesisInput);
  } catch (error) {
    if (error instanceof TtsConfigurationError) {
      attempt.failureCode = 'configuration_error';
      throw new AudioGenerationCommitError({
        status: 503,
        code: 'PROVIDER_UNAVAILABLE',
        detail: 'Speech generation is not configured',
      });
    }
    if (error instanceof TtsProviderError) {
      attempt.failureCode = error.kind;
      attempt.upstreamAttempted = error.upstreamAttempted;
      attempt.status =
        error.kind === 'timeout' ||
        (error.kind === 'provider_unavailable' &&
          error.providerStatus === undefined &&
          error.upstreamAttempted === true)
          ? 'uncertain'
          : 'failed';
      attempt.retryAfterSeconds = error.retryAfterSeconds;
      throw new AudioGenerationCommitError(ttsProviderFailure(error));
    }
    throw error;
  }
  attempt.failureCode = 'invalid_provenance';
  const provider = assertTtsProvenance(synth.generationMetadata);
  attempt.provider = provider === 'mock-tts' ? 'mock-tts' : 'google';
  attempt.model =
    typeof synth.generationMetadata.model === 'string'
      ? synth.generationMetadata.model
      : null;
  attempt.upstreamAttempted = attempt.provider === 'google';
  attempt.failureCode = 'invalid_audio';
  const bytes = synth.audioBytes;
  const mime = normalizedMime(synth.contentType);
  if (!mime.startsWith('audio/') || !isWavMimeType(mime)) {
    throw new AudioGenerationCommitError({
      status: 422,
      code: 'VALIDATION_FAILED',
      detail: `TTS output must be PCM WAV audio, received ${synth.contentType}`,
    });
  }
  const parsed = parsePcmWavBytes(bytes);
  if (!parsed.ok) {
    throw new AudioGenerationCommitError({
      status: 422,
      code: 'VALIDATION_FAILED',
      detail: `TTS output failed PCM WAV validation: ${parsed.reason}`,
    });
  }
  const contentSha256 = computeAudioSha256Hex(bytes);
  if (synth.sha256 && synth.sha256 !== contentSha256) {
    throw new AudioGenerationCommitError({
      status: 422,
      code: 'VALIDATION_FAILED',
      detail: 'TTS output digest does not match reported sha256',
    });
  }
  if (synth.sourceDigest !== sourceDigest) {
    throw new AudioGenerationCommitError({
      status: 422,
      code: 'VALIDATION_FAILED',
      detail: 'TTS source digest does not match canonical input digest',
    });
  }

  attempt.failureCode = 'storage_failure';
  const assetId = Bun.randomUUIDv7();
  const objectKey =
    input.kind === 'activity_question_audio'
      ? `tts/questions/${input.intent.configId}/${input.intent.itemKey}/${assetId}.wav`
      : `tts/vocab/${input.intent.configId}/${input.intent.itemKey}/${assetId}.wav`;
  // Establish protection inside the generation transaction BEFORE the pending
  // orphan row can become visible to reconcile workers. The lock is released
  // automatically on commit or rollback, so ambiguous commit outcomes cannot
  // leave an object deletable while the transaction is still unresolved.
  const locked = await tryAcquireObjectLock(tx, objectKey);
  if (!locked) {
    throw new AudioGenerationCommitError({
      status: 500,
      code: 'TECHNICAL_FAILURE',
      detail: 'Could not acquire generated audio coordination lock',
    });
  }
  await registerPendingGeneratedObject(getDedicatedWriterDb(db), {
    objectKey,
    assetId,
    kind: input.kind,
  });
  tracker.entries.push({ objectKey, assetId });

  let stored: { byteSize: number; sha256: string };
  try {
    stored = await getAssetStorage().putGeneratedObject({
      objectKey,
      bytes,
      contentType: synth.contentType,
    });
  } catch {
    throw new AudioGenerationCommitError({
      status: 500,
      code: 'TECHNICAL_FAILURE',
      detail: 'Generated audio upload failed',
    });
  }
  if (stored.byteSize !== bytes.byteLength || stored.sha256 !== contentSha256) {
    throw new AudioGenerationCommitError({
      status: 500,
      code: 'TECHNICAL_FAILURE',
      detail: 'Stored generated audio verification failed',
    });
  }

  const model =
    typeof synth.generationMetadata.model === 'string'
      ? synth.generationMetadata.model
      : null;
  const generationMetadata: Record<string, unknown> = {
    ...synth.generationMetadata,
    provider,
    model,
    locale:
      typeof synth.generationMetadata.locale === 'string'
        ? synth.generationMetadata.locale
        : 'en-US',
    kind: input.kind,
    sourceDigest,
    contentSha256,
    byteSize: stored.byteSize,
    contentType: synth.contentType,
    objectKey,
    configId: input.intent.configId,
    itemKey: input.intent.itemKey,
    verifiedState: 'verified',
    ...(reuseFingerprint && synthesisIdentity && input.reuseScope
      ? {
          reuseFingerprint,
          scopeUnitSlug: input.reuseScope.unitSlug,
          synthesisIdentity,
        }
      : {}),
  };
  attempt.failureCode = 'association_failure';
  const now = new Date();
  const [assetRow] = await tx
    .insert(learningAssets)
    .values({
      id: assetId,
      objectKey,
      kind: input.kind,
      contentType: synth.contentType,
      byteSize: stored.byteSize,
      sha256: contentSha256,
      state: 'ready',
      verifiedAt: now,
      sourceDigest,
      aiConfigurationVersionId: aiConfigId,
      generationMetadata,
      createdBy: input.lecturerProfileId,
    })
    .returning();

  await input.associate(tx, assetId);

  await tx.insert(aiUsageRecords).values({
    id: Bun.randomUUIDv7(),
    assetId,
    aiConfigurationVersionId: aiConfigId,
    operationKey: input.operationKey,
    capability: 'tts',
    provider,
    actualModel: model,
    status: 'succeeded',
    startedAt: now,
    endedAt: now,
    usageMetrics: {
      intentHash,
      sourceDigest,
      contentSha256,
      synthetic: synth.generationMetadata.synthetic === true,
      textLength: input.intent.text.length,
    },
    schemaVersion: 1,
  });
  await tx
    .delete(audioOrphanObjects)
    .where(eq(audioOrphanObjects.objectKey, objectKey));

  return { ok: true, asset: toAssetDto(assetRow) };
}
