import {
  ttsRequestSchema,
  vocabReferenceWriteSchema,
  type Asset,
  type VocabReference,
  type VocabReferencePage,
} from '../../contracts/dto';
import { computeTtsSourceDigest } from '../../infrastructure/ai/tts/mock-tts-generator';
import { isReusableAudioForItem } from './audio-reuse-validation';
import {
  and,
  eq,
  type DatabaseClient,
} from '../../infrastructure/database/client';
import {
  learningAssets,
  vocabReferences,
} from '../../infrastructure/database/schema';
import {
  ensureMutableDraftForBankMutation,
  loadActivityConfigAggregate,
} from './activity-config-service';
import {
  AudioGenerationCommitError,
  generateAudioAssetInTransaction,
  runAudioGenerationTransaction,
} from './audio-generation-pipeline';
import { parseOffsetPagination, zodIssues, type DomainFailure } from './http';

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
  referenceText: string,
  unitSlug: string,
): Promise<{ ok: true } | { ok: false; failure: DomainFailure }> {
  if (!audioAssetId) return { ok: true };
  const [asset] = await db
    .select({
      id: learningAssets.id,
      kind: learningAssets.kind,
      state: learningAssets.state,
      sourceDigest: learningAssets.sourceDigest,
      generationMetadata: learningAssets.generationMetadata,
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
  const sharedOk = isReusableAudioForItem({
    metadata: asset.generationMetadata,
    unitSlug,
    text: referenceText,
  });
  if (!sharedOk && asset.kind !== 'vocab_example_audio') {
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
  const expected = computeTtsSourceDigest({
    text: referenceText,
    kind: 'vocab_example_audio',
  });
  if (asset.sourceDigest !== expected && !sharedOk) {
    return {
      ok: false,
      failure: {
        status: 422,
        code: 'VALIDATION_FAILED',
        detail: `Asset ${audioAssetId} was generated for different reference text`,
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
        detail: 'Language Boost configuration was not found',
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
      parsed.data.referenceText,
      unitSlug,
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

    const sourceChanged =
      parsed.data.referenceText !== existing.referenceText ||
      parsed.data.textKind !== existing.textKind;
    const requestedAudioAssetId = parsed.data.audioAssetId;
    const nextAudioAssetId =
      sourceChanged && requestedAudioAssetId === existing.audioAssetId
        ? null
        : requestedAudioAssetId;
    const audioCheck = await validateVocabAudioAsset(
      tx,
      nextAudioAssetId,
      parsed.data.referenceText,
      unitSlug,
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
        audioAssetId: nextAudioAssetId,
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

  return runAudioGenerationTransaction(db, async (tx, tracker) => {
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
        ok: false as const,
        failure: {
          status: 404,
          code: 'RESOURCE_NOT_FOUND',
          detail: 'Vocab reference was not found in active draft',
        } satisfies DomainFailure,
      };
    }

    const operationKey = `tts:vocab:${draftRes.configId}:${input.referenceKey}:${key}`;
    const synthRes = await generateAudioAssetInTransaction(tx, db, tracker, {
      activityType: 'vocab_focus',
      kind: 'vocab_example_audio',
      operationKey,
      intent: {
        configId: draftRes.configId,
        itemKey: input.referenceKey,
        text: reference.referenceText,
      },
      lecturerProfileId: input.lecturerProfileId,
      reuseScope: {
        unitSlug: input.unitSlug,
        // Regenerating an existing item must replace it, never reuse it.
        eligible: reference.audioAssetId === null,
      },
      associate: async (assocTx, assetId) => {
        const updated = await assocTx
          .update(vocabReferences)
          .set({ audioAssetId: assetId })
          .where(eq(vocabReferences.id, reference.id))
          .returning({ id: vocabReferences.id });
        if (updated.length === 0) {
          throw new AudioGenerationCommitError({
            status: 409,
            code: 'STALE_VERSION',
            detail:
              'Vocab reference changed during audio generation; refresh and retry',
          });
        }
      },
    });
    if (!synthRes.ok) return synthRes;

    const refreshed = await loadActivityConfigAggregate(
      tx,
      input.unitSlug,
      input.scenarioSlug,
      'vocab_focus',
    );
    return {
      ok: true as const,
      asset: synthRes.asset,
      configEtag: refreshed.aggregate!.etag,
    };
  });
}
