import { createHash } from 'node:crypto';
import type { Asset } from '../../contracts/dto';
import {
  computeTtsSourceDigest,
  getTtsGenerator,
} from '../../infrastructure/ai/tts/mock-tts-generator';
import type {
  TtsAudioKind,
  TtsSynthesisInput,
} from '../../infrastructure/ai/tts/types';
import {
  eq,
  sql,
  type DatabaseClient,
} from '../../infrastructure/database/client';
import {
  aiUsageRecords,
  audioOrphanObjects,
  learningAssets,
} from '../../infrastructure/database/schema';
import { getAssetStorage } from '../../infrastructure/storage';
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
}

export class AudioGenerationCommitError extends Error {
  readonly failure: DomainFailure;

  constructor(failure: DomainFailure) {
    super(failure.detail);
    this.name = 'AudioGenerationCommitError';
    this.failure = failure;
  }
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
}

export type GenerateAudioAssetResult =
  { ok: true; asset: Asset } | { ok: false; failure: DomainFailure };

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
 * uses the pool connection rather than the caller's transaction, a rollback or
 * crash after upload cannot erase the cleanup record.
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

async function markOrphanCleaned(
  db: DatabaseClient['db'],
  objectKey: string,
): Promise<void> {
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
  db: DatabaseClient['db'],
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
    const [asset] = await db
      .select({ id: learningAssets.id })
      .from(learningAssets)
      .where(eq(learningAssets.objectKey, objectKey))
      .limit(1);
    if (asset) {
      await markOrphanCleaned(db, objectKey);
      return { ok: true };
    }
    try {
      await getAssetStorage().deleteObject(objectKey);
    } catch (error) {
      await db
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
    await markOrphanCleaned(db, objectKey);
    return { ok: true };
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
    }
    return result;
  } catch (error) {
    await cleanupTrackedGeneratedObjects(
      db,
      tracker,
      'generated_audio_transaction_failed',
    );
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
  options: { limit?: number } = {},
): Promise<{
  inspected: number;
  cleaned: number;
  referenced: number;
  failed: number;
}> {
  const rows = await db
    .select()
    .from(audioOrphanObjects)
    .where(eq(audioOrphanObjects.state, 'pending'))
    .limit(Math.max(1, Math.min(options.limit ?? 100, 500)));

  let cleaned = 0;
  let referenced = 0;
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
    try {
      const [asset] = await db
        .select({ id: learningAssets.id })
        .from(learningAssets)
        .where(eq(learningAssets.objectKey, row.objectKey))
        .limit(1);
      if (asset) {
        await markOrphanCleaned(db, row.objectKey);
        referenced += 1;
        continue;
      }
      await getAssetStorage().deleteObject(row.objectKey);
      await markOrphanCleaned(db, row.objectKey);
      cleaned += 1;
    } catch (error) {
      failed += 1;
      await db
        .update(audioOrphanObjects)
        .set({
          cleanupAttempts: sql`${audioOrphanObjects.cleanupAttempts} + 1`,
          lastError: (error instanceof Error
            ? error.message
            : 'reconcile failed'
          ).slice(0, 500),
          updatedAt: new Date(),
        })
        .where(eq(audioOrphanObjects.id, row.id));
    }
  }
  return { inspected: rows.length, cleaned, referenced, failed };
}

/**
 * Shared generation pipeline for Question Bank and Vocab Focus audio.
 *
 * - Reuses the existing TtsGeneratorPort (mock until B01).
 * - Validates generated bytes strictly (PCM WAV, measured duration, digest).
 * - Uses source+settings digest for synthesis identity and content SHA-256 for
 *   actual stored media identity.
 * - Serializes duplicate idempotency operations and persists provenance.
 * - Registers a durable orphan candidate before upload; the caller cleans it
 *   on any transaction failure.
 */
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
  const synth = await getTtsGenerator().synthesize(synthesisInput);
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

  const assetId = Bun.randomUUIDv7();
  const objectKey =
    input.kind === 'activity_question_audio'
      ? `tts/questions/${input.intent.configId}/${input.intent.itemKey}/${assetId}.wav`
      : `tts/vocab/${input.intent.configId}/${input.intent.itemKey}/${assetId}.wav`;
  await registerPendingGeneratedObject(db, {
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
  } catch (error) {
    throw new AudioGenerationCommitError({
      status: 500,
      code: 'TECHNICAL_FAILURE',
      detail:
        error instanceof Error
          ? `Generated audio upload failed: ${error.message}`
          : 'Generated audio upload failed',
    });
  }
  if (stored.byteSize !== bytes.byteLength || stored.sha256 !== contentSha256) {
    throw new AudioGenerationCommitError({
      status: 500,
      code: 'TECHNICAL_FAILURE',
      detail: 'Stored generated audio verification failed',
    });
  }

  const provider =
    typeof synth.generationMetadata.provider === 'string'
      ? synth.generationMetadata.provider
      : 'mock-tts';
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
  };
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
