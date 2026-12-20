import {
  QUESTION_MAX_POINTS,
  questionAudioSummarySchema,
  questionBatchWriteSchema,
  questionWriteSchema,
  ttsRequestSchema,
  type Asset,
  type Question,
  type QuestionAudioBatchItem,
  type QuestionAudioSummary,
  type QuestionPage,
  type QuestionType,
} from '../../contracts/dto';
import { computeTtsSourceDigest } from '../../infrastructure/ai/tts/mock-tts-generator';
import { isReusableAudioForItem } from './audio-reuse-validation';
import {
  and,
  asc,
  eq,
  isNull,
  type DatabaseClient,
} from '../../infrastructure/database/client';
import {
  activityConfigurationVersions,
  activityConfigurations,
  activityQuestions,
  learningAssets,
  learningUnits,
  scenarios,
  spokenActivityConfigurations,
} from '../../infrastructure/database/schema';
import {
  ensureMutableDraftForBankMutation,
  loadActivityConfigAggregate,
  type DbExecutor,
} from './activity-config-service';
import {
  AudioGenerationCommitError,
  generateAudioAssetInTransaction,
  runAudioGenerationTransaction,
} from './audio-generation-pipeline';
import { getAsset, reviewAsset } from './asset-service';
import { verifyIfMatch } from './etag';
import { parseOffsetPagination, zodIssues, type DomainFailure } from './http';

class BankMutationFailure extends Error {
  readonly failure: DomainFailure;

  constructor(failure: DomainFailure) {
    super(failure.detail);
    this.name = 'BankMutationFailure';
    this.failure = failure;
  }
}

/**
 * Records the deliberate academic classification of a bank exactly once. A
 * categorized bank never falls back to the legacy gate: deleting, clearing or
 * unclassifying questions leaves the durable mode `categorized`.
 */
async function markBankCategorized(
  db: DbExecutor,
  configurationVersionId: string,
): Promise<void> {
  await db
    .update(spokenActivityConfigurations)
    .set({ questionBankMode: 'categorized' })
    .where(
      and(
        eq(
          spokenActivityConfigurations.configurationVersionId,
          configurationVersionId,
        ),
        eq(spokenActivityConfigurations.questionBankMode, 'legacy'),
      ),
    );
}
/** Maximum points are derived from the category so the two can never disagree. */
function deriveMaxPoints(questionType: string | null): 1 | 2 | null {
  if (!questionType) return null;
  return QUESTION_MAX_POINTS[questionType as QuestionType] ?? null;
}

function toQuestionDto(row: typeof activityQuestions.$inferSelect): Question {
  return {
    questionKey: row.questionKey,
    questionText: row.questionText,
    questionType: (row.questionType as QuestionType | null) ?? null,
    sourceKey: row.sourceKey,
    maxPoints: deriveMaxPoints(row.questionType),
    referenceAnswer: row.referenceAnswer,
    expectedPoints: (Array.isArray(row.expectedPoints)
      ? row.expectedPoints
      : []) as string[],
    eligible: row.eligible,
    position: row.position,
    audioAssetId: row.audioAssetId,
  };
}

/**
 * Source identifiers are unique inside one configuration version. The check is
 * scoped to the version the mutation targets, so a forged cross-scenario key
 * can never collide with (or reveal) another bank.
 */
async function findSourceKeyHolder(
  tx: DbExecutor,
  configurationVersionId: string,
  sourceKey: string,
  exceptQuestionId: string | null,
): Promise<string | null> {
  const [row] = await tx
    .select({ id: activityQuestions.id })
    .from(activityQuestions)
    .where(
      and(
        eq(activityQuestions.configurationVersionId, configurationVersionId),
        eq(activityQuestions.sourceKey, sourceKey),
      ),
    )
    .limit(1);
  if (!row || row.id === exceptQuestionId) return null;
  return row.id;
}

async function validateQuestionAudioAsset(
  db: Pick<DatabaseClient['db'], 'select'>,
  audioAssetId: string | null,
  questionText: string,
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
    text: questionText,
  });
  if (!sharedOk && asset.kind !== 'activity_question_audio') {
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
  const expected = computeTtsSourceDigest({
    text: questionText,
    kind: 'activity_question_audio',
  });
  if (asset.sourceDigest !== expected && !sharedOk) {
    return {
      ok: false,
      failure: {
        status: 422,
        code: 'VALIDATION_FAILED',
        detail: `Asset ${audioAssetId} was generated for different question text`,
      },
    };
  }
  return { ok: true };
}

/**
 * Reuses an existing audio association only while it still matches the exact
 * question text. Changed text or a stale/broken asset clears the reference.
 */
async function resolveAudioAssociationForText(
  db: Pick<DatabaseClient['db'], 'select'>,
  audioAssetId: string | null,
  questionText: string,
  unitSlug: string,
): Promise<string | null> {
  if (!audioAssetId) return null;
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
  if (!asset) return null;
  if (asset.state === 'failed' || asset.state === 'deleting') return null;
  const sharedOk = isReusableAudioForItem({
    metadata: asset.generationMetadata,
    unitSlug,
    text: questionText,
  });
  if (!sharedOk && asset.kind !== 'activity_question_audio') return null;
  if (asset.sourceDigest === null && !sharedOk) return null;
  const expected = computeTtsSourceDigest({
    text: questionText,
    kind: 'activity_question_audio',
  });
  return asset.sourceDigest === expected || sharedOk ? audioAssetId : null;
}

async function computeQuestionAudioSummary(
  db: Pick<DatabaseClient['db'], 'select'>,
  versionId: string,
): Promise<QuestionAudioSummary> {
  const rows = await db
    .select({
      audioAssetId: activityQuestions.audioAssetId,
      questionText: activityQuestions.questionText,
      assetKind: learningAssets.kind,
      assetState: learningAssets.state,
      assetReviewedAt: learningAssets.reviewedAt,
      assetMetadata: learningAssets.generationMetadata,
      unitSlug: learningUnits.slug,
    })
    .from(activityQuestions)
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
    .innerJoin(learningUnits, eq(learningUnits.id, scenarios.unitId))
    .leftJoin(
      learningAssets,
      eq(learningAssets.id, activityQuestions.audioAssetId),
    )
    .where(eq(activityQuestions.configurationVersionId, versionId));

  const summary: QuestionAudioSummary = {
    total: rows.length,
    notGenerated: 0,
    awaitingApproval: 0,
    approved: 0,
    unprocessed: 0,
  };
  for (const row of rows) {
    if (!row.audioAssetId) {
      summary.notGenerated += 1;
      continue;
    }
    const sharedOk = isReusableAudioForItem({
      metadata: row.assetMetadata,
      unitSlug: row.unitSlug,
      text: row.questionText,
    });
    if (
      row.assetState !== 'ready' ||
      (row.assetKind !== 'activity_question_audio' && !sharedOk)
    ) {
      summary.unprocessed += 1;
      continue;
    }
    if (row.assetReviewedAt) {
      summary.approved += 1;
    } else {
      summary.awaitingApproval += 1;
    }
  }
  return questionAudioSummarySchema.parse(summary);
}

export async function getQuestionAudioSummary(
  db: DatabaseClient['db'],
  unitSlug: string,
  scenarioSlug: string,
): Promise<
  | { ok: true; summary: QuestionAudioSummary; etag: string }
  | { ok: false; failure: DomainFailure }
> {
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
  const versionId =
    loaded.aggregate.draft?.id ?? loaded.aggregate.published?.id ?? null;
  const summary = versionId
    ? await computeQuestionAudioSummary(db, versionId)
    : {
        total: 0,
        notGenerated: 0,
        awaitingApproval: 0,
        approved: 0,
        unprocessed: 0,
      };
  return { ok: true, summary, etag: loaded.aggregate.etag };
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
  if (parsed.data.questionType === null) {
    return {
      ok: false,
      failure: {
        status: 422,
        code: 'VALIDATION_FAILED',
        detail: 'New academic questions require an explicit question category',
        issues: [
          {
            code: 'CATEGORY_REQUIRED',
            path: 'questionType',
            message: 'Select a supported question category',
          },
        ],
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
      parsed.data.questionText,
      unitSlug,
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

    if (parsed.data.sourceKey) {
      const holder = await findSourceKeyHolder(
        tx,
        draftRes.draftVersionId,
        parsed.data.sourceKey,
        null,
      );
      if (holder) {
        return {
          ok: false,
          failure: {
            status: 409,
            code: 'INVALID_TRANSITION',
            detail: `Source key ${parsed.data.sourceKey} already belongs to another question in this draft`,
          },
        };
      }
    }

    const questionKey = Bun.randomUUIDv7();
    const [inserted] = await tx
      .insert(activityQuestions)
      .values({
        id: Bun.randomUUIDv7(),
        configurationVersionId: draftRes.draftVersionId,
        questionKey,
        questionText: parsed.data.questionText,
        questionType: parsed.data.questionType,
        sourceKey: parsed.data.sourceKey,
        referenceAnswer: parsed.data.referenceAnswer,
        expectedPoints: parsed.data.expectedPoints,
        eligible: parsed.data.eligible,
        position: parsed.data.position,
        audioAssetId: parsed.data.audioAssetId,
      })
      .returning();

    await markBankCategorized(tx, draftRes.draftVersionId);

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

    if (parsed.data.sourceKey) {
      const holder = await findSourceKeyHolder(
        tx,
        draftRes.draftVersionId,
        parsed.data.sourceKey,
        existing.id,
      );
      if (holder) {
        return {
          ok: false,
          failure: {
            status: 409,
            code: 'INVALID_TRANSITION',
            detail: `Source key ${parsed.data.sourceKey} already belongs to another question in this draft`,
          },
        };
      }
    }

    const nextAudioAssetId = await resolveAudioAssociationForText(
      tx,
      existing.audioAssetId,
      parsed.data.questionText,
      unitSlug,
    );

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
        questionType: parsed.data.questionType,
        sourceKey: parsed.data.sourceKey,
        referenceAnswer: parsed.data.referenceAnswer,
        expectedPoints: parsed.data.expectedPoints,
        eligible: parsed.data.eligible,
        position: parsed.data.position,
        audioAssetId: nextAudioAssetId,
      })
      .where(eq(activityQuestions.id, existing.id))
      .returning();

    if (parsed.data.questionType !== null) {
      await markBankCategorized(tx, draftRes.draftVersionId);
    }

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

export async function batchUpdateQuestions(
  db: DatabaseClient['db'],
  unitSlug: string,
  scenarioSlug: string,
  ifMatchHeader: string | null,
  rawBody: unknown,
): Promise<
  | { ok: true; items: Question[]; etag: string }
  | { ok: false; failure: DomainFailure }
> {
  const parsed = questionBatchWriteSchema.safeParse(rawBody);
  if (!parsed.success) {
    return {
      ok: false,
      failure: {
        status: 422,
        code: 'VALIDATION_FAILED',
        detail: 'Invalid question batch payload',
        issues: zodIssues(parsed.error),
      },
    };
  }

  const keys = parsed.data.updates.map((update) => update.questionKey);
  if (new Set(keys).size !== keys.length) {
    return {
      ok: false,
      failure: {
        status: 422,
        code: 'VALIDATION_FAILED',
        detail: 'Question batch contains duplicate questionKey entries',
      },
    };
  }

  try {
    return await db.transaction(async (tx) => {
      const draftRes = await ensureMutableDraftForBankMutation(
        tx,
        unitSlug,
        scenarioSlug,
        'activity',
        ifMatchHeader,
      );
      if (!draftRes.ok) return draftRes;

      const rows = await tx
        .select()
        .from(activityQuestions)
        .where(
          eq(activityQuestions.configurationVersionId, draftRes.draftVersionId),
        );
      const byKey = new Map(rows.map((row) => [row.questionKey, row]));

      for (const update of parsed.data.updates) {
        if (!byKey.has(update.questionKey)) {
          throw new BankMutationFailure({
            status: 422,
            code: 'VALIDATION_FAILED',
            detail: `Question ${update.questionKey} does not belong to the active draft`,
          });
        }
      }

      const pendingByKey = new Map(
        parsed.data.updates.map((update) => [update.questionKey, update]),
      );
      const finalPositions = new Map<number, string>();
      const finalSourceKeys = new Map<string, string>();
      for (const row of rows) {
        const position =
          pendingByKey.get(row.questionKey)?.position ?? row.position;
        const clash = finalPositions.get(position);
        if (clash) {
          throw new BankMutationFailure({
            status: 409,
            code: 'INVALID_TRANSITION',
            detail: `Question position ${position} would be assigned to both ${clash} and ${row.questionKey}`,
          });
        }
        finalPositions.set(position, row.questionKey);

        const pending = pendingByKey.get(row.questionKey);
        const sourceKey = pending ? pending.sourceKey : row.sourceKey;
        if (sourceKey) {
          const holder = finalSourceKeys.get(sourceKey);
          if (holder) {
            throw new BankMutationFailure({
              status: 409,
              code: 'INVALID_TRANSITION',
              detail: `Source key ${sourceKey} would be assigned to both ${holder} and ${row.questionKey}`,
            });
          }
          finalSourceKeys.set(sourceKey, row.questionKey);
        }
      }

      // Source keys are a non-deferrable unique index: an intra-batch swap
      // would collide half-way through. Release every touched key first, then
      // write the final values inside the same transaction.
      for (const update of parsed.data.updates) {
        const current = byKey.get(update.questionKey)!;
        await tx
          .update(activityQuestions)
          .set({ sourceKey: null })
          .where(eq(activityQuestions.id, current.id));
      }

      const items: Question[] = [];
      for (const update of parsed.data.updates) {
        const current = byKey.get(update.questionKey)!;
        const nextAudioAssetId = await resolveAudioAssociationForText(
          tx,
          current.audioAssetId,
          update.questionText,
          unitSlug,
        );
        const [updated] = await tx
          .update(activityQuestions)
          .set({
            questionText: update.questionText,
            questionType: update.questionType,
            sourceKey: update.sourceKey,
            referenceAnswer: update.referenceAnswer,
            expectedPoints: update.expectedPoints,
            eligible: update.eligible,
            position: update.position,
            audioAssetId: nextAudioAssetId,
          })
          .where(eq(activityQuestions.id, current.id))
          .returning();
        items.push(toQuestionDto(updated));
      }

      if (parsed.data.updates.some((update) => update.questionType !== null)) {
        await markBankCategorized(tx, draftRes.draftVersionId);
      }

      const refreshed = await loadActivityConfigAggregate(
        tx,
        unitSlug,
        scenarioSlug,
        'activity',
      );
      return { ok: true, items, etag: refreshed.aggregate!.etag };
    });
  } catch (error) {
    if (error instanceof BankMutationFailure) {
      return { ok: false, failure: error.failure };
    }
    throw error;
  }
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

async function synthesizeQuestionAsset(
  tx: DbExecutor,
  db: DatabaseClient['db'],
  tracker: Parameters<typeof generateAudioAssetInTransaction>[2],
  input: {
    configId: string;
    question: typeof activityQuestions.$inferSelect;
    lecturerProfileId: string;
    idempotencyKey: string;
    unitSlug: string;
    allowReuse: boolean;
  },
): Promise<{ ok: true; asset: Asset } | { ok: false; failure: DomainFailure }> {
  const { question } = input;
  const operationKey = `tts:question:${input.configId}:${question.questionKey}:${input.idempotencyKey}`;
  return generateAudioAssetInTransaction(tx, db, tracker, {
    activityType: 'activity',
    kind: 'activity_question_audio',
    operationKey,
    intent: {
      configId: input.configId,
      itemKey: question.questionKey,
      text: question.questionText,
    },
    lecturerProfileId: input.lecturerProfileId,
    reuseScope: {
      unitSlug: input.unitSlug,
      eligible: input.allowReuse,
    },
    associate: async (assocTx, assetId) => {
      const updated = await assocTx
        .update(activityQuestions)
        .set({ audioAssetId: assetId })
        .where(eq(activityQuestions.id, question.id))
        .returning({ id: activityQuestions.id });
      if (updated.length === 0) {
        throw new AudioGenerationCommitError({
          status: 409,
          code: 'STALE_VERSION',
          detail: 'Question changed during audio generation; refresh and retry',
        });
      }
    },
  });
}

function parseIdempotencyKey(
  raw: string | null,
): { ok: true; key: string } | { ok: false; failure: DomainFailure } {
  const key = raw?.trim() ?? '';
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
  return { ok: true, key };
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
  const keyRes = parseIdempotencyKey(input.idempotencyKey);
  if (!keyRes.ok) return keyRes;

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

    const synthRes = await synthesizeQuestionAsset(tx, db, tracker, {
      configId: draftRes.configId,
      question,
      lecturerProfileId: input.lecturerProfileId,
      idempotencyKey: keyRes.key,
      unitSlug: input.unitSlug,
      // Manual regenerate replaces an existing association; never reuse it.
      allowReuse: question.audioAssetId === null,
    });
    if (!synthRes.ok) return synthRes;
    const refreshed = await loadActivityConfigAggregate(
      tx,
      input.unitSlug,
      input.scenarioSlug,
      'activity',
    );
    return {
      ok: true,
      asset: synthRes.asset,
      configEtag: refreshed.aggregate!.etag,
    };
  });
}

export async function generateMissingQuestionAudio(
  db: DatabaseClient['db'],
  input: {
    unitSlug: string;
    scenarioSlug: string;
    lecturerProfileId: string;
    idempotencyKey: string | null;
    ifMatchHeader: string | null;
    rawBody: unknown;
  },
): Promise<
  | { ok: true; results: QuestionAudioBatchItem[]; configEtag: string }
  | { ok: false; failure: DomainFailure }
> {
  const keyRes = parseIdempotencyKey(input.idempotencyKey);
  if (!keyRes.ok) return keyRes;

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

  const initial = await db.transaction(async (tx) => {
    const draftRes = await ensureMutableDraftForBankMutation(
      tx,
      input.unitSlug,
      input.scenarioSlug,
      'activity',
      input.ifMatchHeader,
    );
    if (!draftRes.ok) return draftRes;

    const missingRows = await tx
      .select({ questionKey: activityQuestions.questionKey })
      .from(activityQuestions)
      .where(
        and(
          eq(activityQuestions.configurationVersionId, draftRes.draftVersionId),
          isNull(activityQuestions.audioAssetId),
        ),
      )
      .orderBy(asc(activityQuestions.position));

    const refreshed = await loadActivityConfigAggregate(
      tx,
      input.unitSlug,
      input.scenarioSlug,
      'activity',
    );
    return {
      ok: true as const,
      questionKeys: missingRows.map((row) => row.questionKey),
      configId: draftRes.configId,
      configEtag: refreshed.aggregate!.etag,
    };
  });
  if (!initial.ok) return initial;

  const results: QuestionAudioBatchItem[] = [];
  let configEtag = initial.configEtag;
  let lockedOut = false;

  for (const questionKey of initial.questionKeys) {
    if (lockedOut) {
      results.push({
        questionKey,
        status: 'failed',
        assetId: null,
        detail: 'Configuration changed during generation; refresh and retry.',
      });
      continue;
    }

    const step = await runAudioGenerationTransaction(
      db,
      async (tx, tracker) => {
        const draftRes = await ensureMutableDraftForBankMutation(
          tx,
          input.unitSlug,
          input.scenarioSlug,
          'activity',
          configEtag,
        );
        if (!draftRes.ok) return draftRes;

        const [question] = await tx
          .select()
          .from(activityQuestions)
          .where(
            and(
              eq(
                activityQuestions.configurationVersionId,
                draftRes.draftVersionId,
              ),
              eq(activityQuestions.questionKey, questionKey),
            ),
          )
          .limit(1);

        if (!question) {
          return {
            ok: false as const,
            failure: {
              status: 404,
              code: 'RESOURCE_NOT_FOUND',
              detail: 'Question was not found in active draft',
            } satisfies DomainFailure,
          };
        }

        if (question.audioAssetId) {
          const refreshed = await loadActivityConfigAggregate(
            tx,
            input.unitSlug,
            input.scenarioSlug,
            'activity',
          );
          return {
            ok: true as const,
            skipped: true,
            assetId: question.audioAssetId,
            configEtag: refreshed.aggregate!.etag,
          };
        }

        const synthRes = await synthesizeQuestionAsset(tx, db, tracker, {
          configId: initial.configId,
          question,
          lecturerProfileId: input.lecturerProfileId,
          idempotencyKey: keyRes.key,
          unitSlug: input.unitSlug,
          allowReuse: true,
        });
        if (!synthRes.ok) return synthRes;

        const refreshed = await loadActivityConfigAggregate(
          tx,
          input.unitSlug,
          input.scenarioSlug,
          'activity',
        );
        return {
          ok: true as const,
          skipped: false,
          assetId: synthRes.asset.assetId,
          configEtag: refreshed.aggregate!.etag,
        };
      },
    );

    if (step.ok) {
      configEtag = step.configEtag;
      results.push({
        questionKey,
        status: step.skipped ? 'skipped' : 'generated',
        assetId: step.assetId,
        detail: step.skipped ? 'Existing audio association preserved.' : null,
      });
      continue;
    }

    results.push({
      questionKey,
      status: 'failed',
      assetId: null,
      detail: step.failure.detail,
    });
    if (step.failure.status === 412 || step.failure.status === 428) {
      lockedOut = true;
    }
  }

  const summaryRes = await getQuestionAudioSummary(
    db,
    input.unitSlug,
    input.scenarioSlug,
  );
  return {
    ok: true,
    results,
    configEtag: summaryRes.ok ? summaryRes.etag : configEtag,
  };
}

export async function approveQuestionBankAudio(
  db: DatabaseClient['db'],
  input: {
    unitSlug: string;
    scenarioSlug: string;
    lecturerProfileId: string;
    ifMatchHeader: string | null;
    rawBody: unknown;
  },
): Promise<
  | { ok: true; results: QuestionAudioBatchItem[]; configEtag: string }
  | { ok: false; failure: DomainFailure }
> {
  const bodyParsed = ttsRequestSchema.safeParse(input.rawBody);
  if (!bodyParsed.success) {
    return {
      ok: false,
      failure: {
        status: 422,
        code: 'VALIDATION_FAILED',
        detail: 'Invalid approval request payload',
        issues: zodIssues(bodyParsed.error),
      },
    };
  }

  const loaded = await loadActivityConfigAggregate(
    db,
    input.unitSlug,
    input.scenarioSlug,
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
  const matchCheck = verifyIfMatch(input.ifMatchHeader, loaded.aggregate.etag);
  if (!matchCheck.ok) return matchCheck;

  const versionId =
    loaded.aggregate.draft?.id ?? loaded.aggregate.published?.id ?? null;
  const candidates = new Map<string, string>();
  if (versionId) {
    const rows = await db
      .select({
        questionKey: activityQuestions.questionKey,
        questionText: activityQuestions.questionText,
        assetId: learningAssets.id,
        assetKind: learningAssets.kind,
        assetState: learningAssets.state,
        reviewedAt: learningAssets.reviewedAt,
        sourceDigest: learningAssets.sourceDigest,
        aiConfigurationVersionId: learningAssets.aiConfigurationVersionId,
      })
      .from(activityQuestions)
      .innerJoin(
        learningAssets,
        eq(learningAssets.id, activityQuestions.audioAssetId),
      )
      .where(eq(activityQuestions.configurationVersionId, versionId));
    for (const row of rows) {
      if (
        row.assetKind === 'activity_question_audio' &&
        row.assetState === 'ready' &&
        row.reviewedAt === null &&
        row.sourceDigest !== null &&
        row.aiConfigurationVersionId !== null
      ) {
        const expectedDigest = computeTtsSourceDigest({
          text: row.questionText,
          kind: 'activity_question_audio',
        });
        if (row.sourceDigest === expectedDigest) {
          candidates.set(row.assetId, row.questionKey);
        }
      }
    }
  }

  const results: QuestionAudioBatchItem[] = [];
  for (const [assetId, questionKey] of candidates) {
    const assetRes = await getAsset(db, assetId);
    if (!assetRes.ok) {
      results.push({
        questionKey,
        status: 'failed',
        assetId,
        detail: assetRes.failure.detail,
      });
      continue;
    }
    if (assetRes.asset.reviewedAt !== null) {
      results.push({
        questionKey,
        status: 'skipped',
        assetId,
        detail: 'Audio already approved.',
      });
      continue;
    }
    const reviewRes = await reviewAsset(
      db,
      assetId,
      input.lecturerProfileId,
      assetRes.etag,
    );
    results.push(
      reviewRes.ok
        ? { questionKey, status: 'approved', assetId, detail: null }
        : {
            questionKey,
            status: 'failed',
            assetId,
            detail: reviewRes.failure.detail,
          },
    );
  }

  const refreshed = await loadActivityConfigAggregate(
    db,
    input.unitSlug,
    input.scenarioSlug,
    'activity',
  );
  return {
    ok: true,
    results,
    configEtag: refreshed.aggregate!.etag,
  };
}
