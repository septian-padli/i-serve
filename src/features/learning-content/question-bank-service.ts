import { createHash } from 'node:crypto';
import {
  questionWriteSchema,
  ttsRequestSchema,
  type Asset,
  type Question,
  type QuestionPage,
} from '../../contracts/dto';
import { getTtsGenerator } from '../../infrastructure/ai/tts/mock-tts-generator';
import {
  and,
  eq,
  type DatabaseClient,
} from '../../infrastructure/database/client';
import {
  activityQuestions,
  aiUsageRecords,
  learningAssets,
} from '../../infrastructure/database/schema';
import { getAssetStorage } from '../../infrastructure/storage/mock-asset-storage';
import {
  ensureMutableDraftForBankMutation,
  loadActivityConfigAggregate,
} from './activity-config-service';
import { parseOffsetPagination, zodIssues, type DomainFailure } from './http';
import { resolveOrEnsureSyntheticAiConfig } from './synthetic-ai-config';

function toQuestionDto(row: typeof activityQuestions.$inferSelect): Question {
  return {
    questionKey: row.questionKey,
    questionText: row.questionText,
    referenceAnswer: row.referenceAnswer,
    expectedPoints: (Array.isArray(row.expectedPoints)
      ? row.expectedPoints
      : []) as string[],
    eligible: row.eligible,
    position: row.position,
    audioAssetId: row.audioAssetId,
  };
}

export function toAssetDto(row: typeof learningAssets.$inferSelect): Asset {
  return {
    assetId: row.id,
    kind: row.kind as Asset['kind'],
    contentType: row.contentType,
    byteSize: row.byteSize !== null ? String(row.byteSize) : null,
    sha256: row.sha256,
    state: row.state as Asset['state'],
    reviewedAt: row.reviewedAt ? row.reviewedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function validateQuestionAudioAsset(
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
  if (asset.kind !== 'activity_question_audio') {
    return {
      ok: false,
      failure: {
        status: 422,
        code: 'VALIDATION_FAILED',
        detail: `Asset ${audioAssetId} is not an activity_question_audio asset`,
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

export async function listQuestions(
  db: DatabaseClient['db'],
  unitSlug: string,
  scenarioSlug: string,
  searchParams: URLSearchParams,
): Promise<
  | { ok: true; page: QuestionPage; etag: string }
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
    'activity',
  );
  if (!loaded.ids || !loaded.aggregate) {
    return {
      ok: false,
      failure: {
        status: 404,
        code: 'RESOURCE_NOT_FOUND',
        detail: 'Activity configuration was not found',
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
    .from(activityQuestions)
    .where(eq(activityQuestions.configurationVersionId, targetVersionId));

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
      items: rows.slice(offset, offset + pageSize).map(toQuestionDto),
      pagination: {
        page,
        pageSize,
        total: String(rows.length),
      },
    },
    etag: loaded.aggregate.etag,
  };
}

export async function createQuestion(
  db: DatabaseClient['db'],
  unitSlug: string,
  scenarioSlug: string,
  ifMatchHeader: string | null,
  rawBody: unknown,
): Promise<
  | { ok: true; question: Question; etag: string }
  | { ok: false; failure: DomainFailure }
> {
  const parsed = questionWriteSchema.safeParse(rawBody);
  if (!parsed.success) {
    return {
      ok: false,
      failure: {
        status: 422,
        code: 'VALIDATION_FAILED',
        detail: 'Invalid question payload',
        issues: zodIssues(parsed.error),
      },
    };
  }

  return db.transaction(async (tx) => {
    const draftRes = await ensureMutableDraftForBankMutation(
      tx,
      unitSlug,
      scenarioSlug,
      'activity',
      ifMatchHeader,
    );
    if (!draftRes.ok) return draftRes;

    const audioCheck = await validateQuestionAudioAsset(
      tx,
      parsed.data.audioAssetId,
    );
    if (!audioCheck.ok) return audioCheck;

    const [positionClash] = await tx
      .select({ id: activityQuestions.id })
      .from(activityQuestions)
      .where(
        and(
          eq(activityQuestions.configurationVersionId, draftRes.draftVersionId),
          eq(activityQuestions.position, parsed.data.position),
        ),
      )
      .limit(1);

    if (positionClash) {
      return {
        ok: false,
        failure: {
          status: 409,
          code: 'INVALID_TRANSITION',
          detail: `Question position ${parsed.data.position} already exists in this draft`,
        },
      };
    }

    const questionKey = Bun.randomUUIDv7();
    const [inserted] = await tx
      .insert(activityQuestions)
      .values({
        id: Bun.randomUUIDv7(),
        configurationVersionId: draftRes.draftVersionId,
        questionKey,
        questionText: parsed.data.questionText,
        referenceAnswer: parsed.data.referenceAnswer,
        expectedPoints: parsed.data.expectedPoints,
        eligible: parsed.data.eligible,
        position: parsed.data.position,
        audioAssetId: parsed.data.audioAssetId,
      })
      .returning();

    const refreshed = await loadActivityConfigAggregate(
      tx,
      unitSlug,
      scenarioSlug,
      'activity',
    );
    return {
      ok: true,
      question: toQuestionDto(inserted),
      etag: refreshed.aggregate!.etag,
    };
  });
}

export async function updateQuestion(
  db: DatabaseClient['db'],
  unitSlug: string,
  scenarioSlug: string,
  questionKey: string,
  ifMatchHeader: string | null,
  rawBody: unknown,
): Promise<
  | { ok: true; question: Question; etag: string }
  | { ok: false; failure: DomainFailure }
> {
  const parsed = questionWriteSchema.safeParse(rawBody);
  if (!parsed.success) {
    return {
      ok: false,
      failure: {
        status: 422,
        code: 'VALIDATION_FAILED',
        detail: 'Invalid question payload',
        issues: zodIssues(parsed.error),
      },
    };
  }

  return db.transaction(async (tx) => {
    const draftRes = await ensureMutableDraftForBankMutation(
      tx,
      unitSlug,
      scenarioSlug,
      'activity',
      ifMatchHeader,
    );
    if (!draftRes.ok) return draftRes;

    const [existing] = await tx
      .select()
      .from(activityQuestions)
      .where(
        and(
          eq(activityQuestions.configurationVersionId, draftRes.draftVersionId),
          eq(activityQuestions.questionKey, questionKey),
        ),
      )
      .limit(1);

    if (!existing) {
      return {
        ok: false,
        failure: {
          status: 404,
          code: 'RESOURCE_NOT_FOUND',
          detail: 'Question was not found in active draft',
        },
      };
    }

    const audioCheck = await validateQuestionAudioAsset(
      tx,
      parsed.data.audioAssetId,
    );
    if (!audioCheck.ok) return audioCheck;

    if (parsed.data.position !== existing.position) {
      const [positionClash] = await tx
        .select({ id: activityQuestions.id })
        .from(activityQuestions)
        .where(
          and(
            eq(
              activityQuestions.configurationVersionId,
              draftRes.draftVersionId,
            ),
            eq(activityQuestions.position, parsed.data.position),
          ),
        )
        .limit(1);
      if (positionClash) {
        return {
          ok: false,
          failure: {
            status: 409,
            code: 'INVALID_TRANSITION',
            detail: `Question position ${parsed.data.position} already exists in this draft`,
          },
        };
      }
    }

    const [updated] = await tx
      .update(activityQuestions)
      .set({
        questionText: parsed.data.questionText,
        referenceAnswer: parsed.data.referenceAnswer,
        expectedPoints: parsed.data.expectedPoints,
        eligible: parsed.data.eligible,
        position: parsed.data.position,
        audioAssetId: parsed.data.audioAssetId,
      })
      .where(eq(activityQuestions.id, existing.id))
      .returning();

    const refreshed = await loadActivityConfigAggregate(
      tx,
      unitSlug,
      scenarioSlug,
      'activity',
    );
    return {
      ok: true,
      question: toQuestionDto(updated),
      etag: refreshed.aggregate!.etag,
    };
  });
}

export async function deleteQuestion(
  db: DatabaseClient['db'],
  unitSlug: string,
  scenarioSlug: string,
  questionKey: string,
  ifMatchHeader: string | null,
): Promise<{ ok: true; etag: string } | { ok: false; failure: DomainFailure }> {
  return db.transaction(async (tx) => {
    const draftRes = await ensureMutableDraftForBankMutation(
      tx,
      unitSlug,
      scenarioSlug,
      'activity',
      ifMatchHeader,
    );
    if (!draftRes.ok) return draftRes;

    const [existing] = await tx
      .select({ id: activityQuestions.id })
      .from(activityQuestions)
      .where(
        and(
          eq(activityQuestions.configurationVersionId, draftRes.draftVersionId),
          eq(activityQuestions.questionKey, questionKey),
        ),
      )
      .limit(1);

    if (!existing) {
      return {
        ok: false,
        failure: {
          status: 404,
          code: 'RESOURCE_NOT_FOUND',
          detail: 'Question was not found in active draft',
        },
      };
    }

    await tx
      .delete(activityQuestions)
      .where(eq(activityQuestions.id, existing.id));

    const refreshed = await loadActivityConfigAggregate(
      tx,
      unitSlug,
      scenarioSlug,
      'activity',
    );
    return { ok: true, etag: refreshed.aggregate!.etag };
  });
}

export async function generateQuestionAudio(
  db: DatabaseClient['db'],
  input: {
    unitSlug: string;
    scenarioSlug: string;
    questionKey: string;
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
      'activity',
      input.ifMatchHeader,
    );
    if (!draftRes.ok) return draftRes;

    const [question] = await tx
      .select()
      .from(activityQuestions)
      .where(
        and(
          eq(activityQuestions.configurationVersionId, draftRes.draftVersionId),
          eq(activityQuestions.questionKey, input.questionKey),
        ),
      )
      .limit(1);

    if (!question) {
      return {
        ok: false,
        failure: {
          status: 404,
          code: 'RESOURCE_NOT_FOUND',
          detail: 'Question was not found in active draft',
        },
      };
    }

    const operationKey = `tts:question:${draftRes.configId}:${input.questionKey}:${key}`;
    const intentHash = createHash('sha256')
      .update(
        JSON.stringify({
          scope: 'activity_question_audio',
          configId: draftRes.configId,
          questionKey: input.questionKey,
          text: question.questionText,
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
          'activity',
        );
        return {
          ok: true,
          asset: toAssetDto(existingAsset),
          configEtag: refreshed.aggregate!.etag,
        };
      }
    }

    const aiConfigId = await resolveOrEnsureSyntheticAiConfig(tx, 'activity');
    const synth = await getTtsGenerator().synthesize({
      text: question.questionText,
      kind: 'activity_question_audio',
    });

    const assetId = Bun.randomUUIDv7();
    const objectKey = `tts/questions/${draftRes.configId}/${input.questionKey}/${assetId}.wav`;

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
        kind: 'activity_question_audio',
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
      .update(activityQuestions)
      .set({ audioAssetId: assetId })
      .where(eq(activityQuestions.id, question.id));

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
        textLength: question.questionText.length,
      },
      schemaVersion: 1,
    });

    const refreshed = await loadActivityConfigAggregate(
      tx,
      input.unitSlug,
      input.scenarioSlug,
      'activity',
    );
    return {
      ok: true,
      asset: toAssetDto(assetRow),
      configEtag: refreshed.aggregate!.etag,
    };
  });
}
