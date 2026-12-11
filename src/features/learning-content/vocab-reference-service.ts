import { createHash } from 'node:crypto';
import {
  ttsRequestSchema,
  vocabReferenceWriteSchema,
  type Asset,
  type VocabReference,
  type VocabReferencePage,
} from '../../contracts/dto';
import { getTtsGenerator } from '../../infrastructure/ai/tts/mock-tts-generator';
import {
  and,
  eq,
  type DatabaseClient,
} from '../../infrastructure/database/client';
import {
  aiUsageRecords,
  learningAssets,
  vocabReferences,
} from '../../infrastructure/database/schema';
import { getAssetStorage } from '../../infrastructure/storage/mock-asset-storage';
import {
  ensureMutableDraftForBankMutation,
  loadActivityConfigAggregate,
} from './activity-config-service';
import { parseOffsetPagination, zodIssues, type DomainFailure } from './http';
import { toAssetDto } from './question-bank-service';
import { resolveOrEnsureSyntheticAiConfig } from './synthetic-ai-config';

function toVocabReferenceDto(
  row: typeof vocabReferences.$inferSelect,
): VocabReference {
  return {
    referenceKey: row.referenceKey,
    referenceText: row.referenceText,
    textKind: row.textKind as VocabReference['textKind'],
    eligible: row.eligible,
    position: row.position,
    audioAssetId: row.audioAssetId,
  };
}

async function validateVocabAudioAsset(
  db: Pick<DatabaseClient['db'], 'select'>,
  audioAssetId: string | null,
): Promise<{ ok: true } | { ok: false; failure: DomainFailure }> {
  if (!audioAssetId) return { ok: true };
  const [asset] = await db
    .select({
      id: learningAssets.id,
      kind: learningAssets.kind,
      state: learningAssets.state,
    })
    .from(learningAssets)
    .where(eq(learningAssets.id, audioAssetId))
    .limit(1);

  if (!asset) {
    return {
      ok: false,
      failure: {
        status: 422,
        code: 'VALIDATION_FAILED',
        detail: `Referenced audioAssetId ${audioAssetId} does not exist`,
      },
    };
  }
  if (asset.kind !== 'vocab_example_audio') {
    return {
      ok: false,
      failure: {
        status: 422,
        code: 'VALIDATION_FAILED',
        detail: `Asset ${audioAssetId} is not a vocab_example_audio asset`,
      },
    };
  }
  if (asset.state === 'failed' || asset.state === 'deleting') {
    return {
      ok: false,
      failure: {
        status: 422,
        code: 'VALIDATION_FAILED',
        detail: `Asset ${audioAssetId} is in ${asset.state} state`,
      },
    };
  }
  return { ok: true };
}

export async function listVocabReferences(
  db: DatabaseClient['db'],
  unitSlug: string,
  scenarioSlug: string,
  searchParams: URLSearchParams,
): Promise<
  | { ok: true; page: VocabReferencePage; etag: string }
  | { ok: false; failure: DomainFailure }
> {
  const paginationRes = parseOffsetPagination(searchParams);
  if (!paginationRes.ok) return paginationRes;
  const { page, pageSize, offset } = paginationRes.pagination;

  const sort = searchParams.get('sort') ?? 'position';
  if (!['position', 'createdAt'].includes(sort)) {
    return {
      ok: false,
      failure: {
        status: 400,
        code: 'VALIDATION_FAILED',
        detail: 'sort must be position or createdAt',
      },
    };
  }
  const direction = searchParams.get('direction') ?? 'asc';
  if (!['asc', 'desc'].includes(direction)) {
    return {
      ok: false,
      failure: {
        status: 400,
        code: 'VALIDATION_FAILED',
        detail: 'direction must be asc or desc',
      },
    };
  }

  const loaded = await loadActivityConfigAggregate(
    db,
    unitSlug,
    scenarioSlug,
    'vocab_focus',
  );
  if (!loaded.ids || !loaded.aggregate) {
    return {
      ok: false,
      failure: {
        status: 404,
        code: 'RESOURCE_NOT_FOUND',
        detail: 'Vocab Focus configuration was not found',
      },
    };
  }

  const targetVersionId =
    loaded.aggregate.draft?.id ?? loaded.aggregate.published?.id;
  if (!targetVersionId) {
    return {
      ok: true,
      page: { items: [], pagination: { page, pageSize, total: '0' } },
      etag: loaded.aggregate.etag,
    };
  }

  const rows = await db
    .select()
    .from(vocabReferences)
    .where(eq(vocabReferences.configurationVersionId, targetVersionId));

  rows.sort((a, b) => {
    const dir = direction === 'asc' ? 1 : -1;
    if (sort === 'createdAt') {
      return (a.createdAt.getTime() - b.createdAt.getTime()) * dir;
    }
    return (a.position - b.position) * dir;
  });

  return {
    ok: true,
    page: {
      items: rows.slice(offset, offset + pageSize).map(toVocabReferenceDto),
      pagination: {
        page,
        pageSize,
        total: String(rows.length),
      },
    },
    etag: loaded.aggregate.etag,
  };
}

export async function createVocabReference(
  db: DatabaseClient['db'],
  unitSlug: string,
  scenarioSlug: string,
  ifMatchHeader: string | null,
  rawBody: unknown,
): Promise<
  | { ok: true; reference: VocabReference; etag: string }
  | { ok: false; failure: DomainFailure }
> {
  const parsed = vocabReferenceWriteSchema.safeParse(rawBody);
  if (!parsed.success) {
    return {
      ok: false,
      failure: {
        status: 422,
        code: 'VALIDATION_FAILED',
        detail: 'Invalid vocab reference payload',
        issues: zodIssues(parsed.error),
      },
    };
  }

  return db.transaction(async (tx) => {
    const draftRes = await ensureMutableDraftForBankMutation(
      tx,
      unitSlug,
      scenarioSlug,
      'vocab_focus',
      ifMatchHeader,
    );
    if (!draftRes.ok) return draftRes;

    const audioCheck = await validateVocabAudioAsset(
      tx,
      parsed.data.audioAssetId,
    );
    if (!audioCheck.ok) return audioCheck;

    const [positionClash] = await tx
      .select({ id: vocabReferences.id })
      .from(vocabReferences)
      .where(
        and(
          eq(vocabReferences.configurationVersionId, draftRes.draftVersionId),
          eq(vocabReferences.position, parsed.data.position),
        ),
      )
      .limit(1);

    if (positionClash) {
      return {
        ok: false,
        failure: {
          status: 409,
          code: 'INVALID_TRANSITION',
          detail: `Reference position ${parsed.data.position} already exists in this draft`,
        },
      };
    }

    const referenceKey = Bun.randomUUIDv7();
    const [inserted] = await tx
      .insert(vocabReferences)
      .values({
        id: Bun.randomUUIDv7(),
        configurationVersionId: draftRes.draftVersionId,
        referenceKey,
        referenceText: parsed.data.referenceText,
        textKind: parsed.data.textKind,
        eligible: parsed.data.eligible,
        position: parsed.data.position,
        audioAssetId: parsed.data.audioAssetId,
      })
      .returning();

    const refreshed = await loadActivityConfigAggregate(
      tx,
      unitSlug,
      scenarioSlug,
      'vocab_focus',
    );
    return {
      ok: true,
      reference: toVocabReferenceDto(inserted),
      etag: refreshed.aggregate!.etag,
    };
  });
}

export async function updateVocabReference(
  db: DatabaseClient['db'],
  unitSlug: string,
  scenarioSlug: string,
  referenceKey: string,
  ifMatchHeader: string | null,
  rawBody: unknown,
): Promise<
  | { ok: true; reference: VocabReference; etag: string }
  | { ok: false; failure: DomainFailure }
> {
  const parsed = vocabReferenceWriteSchema.safeParse(rawBody);
  if (!parsed.success) {
    return {
      ok: false,
      failure: {
        status: 422,
        code: 'VALIDATION_FAILED',
        detail: 'Invalid vocab reference payload',
        issues: zodIssues(parsed.error),
      },
    };
  }

  return db.transaction(async (tx) => {
    const draftRes = await ensureMutableDraftForBankMutation(
      tx,
      unitSlug,
      scenarioSlug,
      'vocab_focus',
      ifMatchHeader,
    );
    if (!draftRes.ok) return draftRes;

    const [existing] = await tx
      .select()
      .from(vocabReferences)
      .where(
        and(
          eq(vocabReferences.configurationVersionId, draftRes.draftVersionId),
          eq(vocabReferences.referenceKey, referenceKey),
        ),
      )
      .limit(1);

    if (!existing) {
      return {
        ok: false,
        failure: {
          status: 404,
          code: 'RESOURCE_NOT_FOUND',
          detail: 'Vocab reference was not found in active draft',
        },
      };
    }

    const audioCheck = await validateVocabAudioAsset(
      tx,
      parsed.data.audioAssetId,
    );
    if (!audioCheck.ok) return audioCheck;

    if (parsed.data.position !== existing.position) {
      const [positionClash] = await tx
        .select({ id: vocabReferences.id })
        .from(vocabReferences)
        .where(
          and(
            eq(vocabReferences.configurationVersionId, draftRes.draftVersionId),
            eq(vocabReferences.position, parsed.data.position),
          ),
        )
        .limit(1);
      if (positionClash) {
        return {
          ok: false,
          failure: {
            status: 409,
            code: 'INVALID_TRANSITION',
            detail: `Reference position ${parsed.data.position} already exists in this draft`,
          },
        };
      }
    }

    const [updated] = await tx
      .update(vocabReferences)
      .set({
        referenceText: parsed.data.referenceText,
        textKind: parsed.data.textKind,
        eligible: parsed.data.eligible,
        position: parsed.data.position,
        audioAssetId: parsed.data.audioAssetId,
      })
      .where(eq(vocabReferences.id, existing.id))
      .returning();

    const refreshed = await loadActivityConfigAggregate(
      tx,
      unitSlug,
      scenarioSlug,
      'vocab_focus',
    );
    return {
      ok: true,
      reference: toVocabReferenceDto(updated),
      etag: refreshed.aggregate!.etag,
    };
  });
}

export async function deleteVocabReference(
  db: DatabaseClient['db'],
  unitSlug: string,
  scenarioSlug: string,
  referenceKey: string,
  ifMatchHeader: string | null,
): Promise<{ ok: true; etag: string } | { ok: false; failure: DomainFailure }> {
  return db.transaction(async (tx) => {
    const draftRes = await ensureMutableDraftForBankMutation(
      tx,
      unitSlug,
      scenarioSlug,
      'vocab_focus',
      ifMatchHeader,
    );
    if (!draftRes.ok) return draftRes;

    const [existing] = await tx
      .select({ id: vocabReferences.id })
      .from(vocabReferences)
      .where(
        and(
          eq(vocabReferences.configurationVersionId, draftRes.draftVersionId),
          eq(vocabReferences.referenceKey, referenceKey),
        ),
      )
      .limit(1);

    if (!existing) {
      return {
        ok: false,
        failure: {
          status: 404,
          code: 'RESOURCE_NOT_FOUND',
          detail: 'Vocab reference was not found in active draft',
        },
      };
    }

    await tx.delete(vocabReferences).where(eq(vocabReferences.id, existing.id));

    const refreshed = await loadActivityConfigAggregate(
      tx,
      unitSlug,
      scenarioSlug,
      'vocab_focus',
    );
    return { ok: true, etag: refreshed.aggregate!.etag };
  });
}

export async function generateVocabReferenceAudio(
  db: DatabaseClient['db'],
  input: {
    unitSlug: string;
    scenarioSlug: string;
    referenceKey: string;
    lecturerProfileId: string;
    idempotencyKey: string | null;
    ifMatchHeader: string | null;
    rawBody: unknown;
  },
): Promise<
  | { ok: true; asset: Asset; configEtag: string }
  | { ok: false; failure: DomainFailure }
> {
  const key = input.idempotencyKey?.trim() ?? '';
  if (key.length < 16 || key.length > 200) {
    return {
      ok: false,
      failure: {
        status: 400,
        code: 'VALIDATION_FAILED',
        detail: 'Idempotency-Key header (16-200 characters) is required',
      },
    };
  }

  const bodyParsed = ttsRequestSchema.safeParse(input.rawBody);
  if (!bodyParsed.success) {
    return {
      ok: false,
      failure: {
        status: 422,
        code: 'VALIDATION_FAILED',
        detail: 'Invalid TTS request payload',
        issues: zodIssues(bodyParsed.error),
      },
    };
  }

  return db.transaction(async (tx) => {
    const draftRes = await ensureMutableDraftForBankMutation(
      tx,
      input.unitSlug,
      input.scenarioSlug,
      'vocab_focus',
      input.ifMatchHeader,
    );
    if (!draftRes.ok) return draftRes;

    const [reference] = await tx
      .select()
      .from(vocabReferences)
      .where(
        and(
          eq(vocabReferences.configurationVersionId, draftRes.draftVersionId),
          eq(vocabReferences.referenceKey, input.referenceKey),
        ),
      )
      .limit(1);

    if (!reference) {
      return {
        ok: false,
        failure: {
          status: 404,
          code: 'RESOURCE_NOT_FOUND',
          detail: 'Vocab reference was not found in active draft',
        },
      };
    }

    const operationKey = `tts:vocab:${draftRes.configId}:${input.referenceKey}:${key}`;
    const intentHash = createHash('sha256')
      .update(
        JSON.stringify({
          scope: 'vocab_example_audio',
          configId: draftRes.configId,
          referenceKey: input.referenceKey,
          text: reference.referenceText,
        }),
      )
      .digest('hex');

    const [priorUsage] = await tx
      .select()
      .from(aiUsageRecords)
      .where(eq(aiUsageRecords.operationKey, operationKey))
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
        const refreshed = await loadActivityConfigAggregate(
          tx,
          input.unitSlug,
          input.scenarioSlug,
          'vocab_focus',
        );
        return {
          ok: true,
          asset: toAssetDto(existingAsset),
          configEtag: refreshed.aggregate!.etag,
        };
      }
    }

    const aiConfigId = await resolveOrEnsureSyntheticAiConfig(
      tx,
      'vocab_focus',
    );
    const synth = await getTtsGenerator().synthesize({
      text: reference.referenceText,
      kind: 'vocab_example_audio',
    });

    const assetId = Bun.randomUUIDv7();
    const objectKey = `tts/vocab/${draftRes.configId}/${input.referenceKey}/${assetId}.wav`;

    const stored = await getAssetStorage().putGeneratedObject({
      objectKey,
      bytes: synth.audioBytes,
      contentType: synth.contentType,
    });

    const now = new Date();
    const [assetRow] = await tx
      .insert(learningAssets)
      .values({
        id: assetId,
        objectKey,
        kind: 'vocab_example_audio',
        contentType: synth.contentType,
        byteSize: stored.byteSize,
        sha256: stored.sha256,
        state: 'ready',
        verifiedAt: now,
        sourceDigest: synth.sourceDigest,
        aiConfigurationVersionId: aiConfigId,
        generationMetadata: synth.generationMetadata,
        createdBy: input.lecturerProfileId,
      })
      .returning();

    await tx
      .update(vocabReferences)
      .set({ audioAssetId: assetId })
      .where(eq(vocabReferences.id, reference.id));

    await tx.insert(aiUsageRecords).values({
      id: Bun.randomUUIDv7(),
      assetId,
      aiConfigurationVersionId: aiConfigId,
      operationKey,
      capability: 'tts',
      provider: 'google',
      actualModel: 'mock-tts-v1',
      status: 'succeeded',
      startedAt: now,
      endedAt: now,
      usageMetrics: {
        intentHash,
        synthetic: true,
        textLength: reference.referenceText.length,
      },
      schemaVersion: 1,
    });

    const refreshed = await loadActivityConfigAggregate(
      tx,
      input.unitSlug,
      input.scenarioSlug,
      'vocab_focus',
    );
    return {
      ok: true,
      asset: toAssetDto(assetRow),
      configEtag: refreshed.aggregate!.etag,
    };
  });
}
