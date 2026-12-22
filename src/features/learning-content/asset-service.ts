import { createHmac, timingSafeEqual } from 'node:crypto';
import {
  assetKindSchema,
  assetStateSchema,
  assetUploadRequestSchema,
  type Asset,
  type AssetAccess,
  type AssetPage,
  type AssetUpload,
} from '../../contracts/dto';
import {
  and,
  eq,
  isNotNull,
  or,
  sql,
  type DatabaseClient,
} from '../../infrastructure/database/client';
import {
  activityQuestions,
  banners,
  learningAssetLinks,
  learningAssets,
  learningUnits,
  scenarios,
  vocabReferences,
} from '../../infrastructure/database/schema';
import { getAssetStorage } from '../../infrastructure/storage';
import { computeTtsSourceDigest } from '../../infrastructure/ai/tts/mock-tts-generator';
import { computeEntityEtag, verifyIfMatch } from './etag';
import { parseOffsetPagination, zodIssues, type DomainFailure } from './http';
import { toAssetDto } from './asset-dto';

function computeAssetEtag(row: typeof learningAssets.$inferSelect): string {
  return computeEntityEtag('asset:v1', [
    row.id,
    row.state,
    row.sha256,
    row.reviewedAt?.toISOString(),
    row.updatedAt.toISOString(),
  ]);
}

export async function listAssets(
  db: DatabaseClient['db'],
  searchParams: URLSearchParams,
): Promise<
  { ok: true; page: AssetPage } | { ok: false; failure: DomainFailure }
> {
  const paginationRes = parseOffsetPagination(searchParams);
  if (!paginationRes.ok) return paginationRes;
  const { page, pageSize, offset } = paginationRes.pagination;

  const sort = searchParams.get('sort') ?? 'createdAt';
  if (!['createdAt', 'updatedAt'].includes(sort)) {
    return {
      ok: false,
      failure: {
        status: 400,
        code: 'VALIDATION_FAILED',
        detail: 'sort must be createdAt or updatedAt',
      },
    };
  }
  const direction = searchParams.get('direction') ?? 'desc';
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

  const kindFilter = searchParams.get('kind');
  if (kindFilter !== null && !assetKindSchema.safeParse(kindFilter).success) {
    return {
      ok: false,
      failure: {
        status: 400,
        code: 'VALIDATION_FAILED',
        detail: 'Invalid kind query filter',
      },
    };
  }
  const stateFilter = searchParams.get('state');
  if (
    stateFilter !== null &&
    !assetStateSchema.safeParse(stateFilter).success
  ) {
    return {
      ok: false,
      failure: {
        status: 400,
        code: 'VALIDATION_FAILED',
        detail: 'Invalid state query filter',
      },
    };
  }

  const rows = await db.select().from(learningAssets);
  const filtered = rows.filter((row) => {
    if (kindFilter && row.kind !== kindFilter) return false;
    if (stateFilter && row.state !== stateFilter) return false;
    return true;
  });

  filtered.sort((a, b) => {
    const dir = direction === 'asc' ? 1 : -1;
    const aMs =
      sort === 'updatedAt' ? a.updatedAt.getTime() : a.createdAt.getTime();
    const bMs =
      sort === 'updatedAt' ? b.updatedAt.getTime() : b.createdAt.getTime();
    return (aMs - bMs) * dir;
  });

  return {
    ok: true,
    page: {
      items: filtered.slice(offset, offset + pageSize).map(toAssetDto),
      pagination: {
        page,
        pageSize,
        total: String(filtered.length),
      },
    },
  };
}

export async function createAssetUpload(
  db: DatabaseClient['db'],
  lecturerProfileId: string,
  rawBody: unknown,
): Promise<
  | { ok: true; upload: AssetUpload; etag: string }
  | { ok: false; failure: DomainFailure }
> {
  const parsed = assetUploadRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return {
      ok: false,
      failure: {
        status: 422,
        code: 'VALIDATION_FAILED',
        detail: 'Invalid asset upload reservation payload',
        issues: zodIssues(parsed.error),
      },
    };
  }

  const byteSize = Number(parsed.data.byteSize);
  if (!Number.isSafeInteger(byteSize) || byteSize <= 0) {
    return {
      ok: false,
      failure: {
        status: 422,
        code: 'VALIDATION_FAILED',
        detail: 'byteSize must be a positive safe integer',
      },
    };
  }

  const assetId = Bun.randomUUIDv7();
  const objectKey = `materials/${parsed.data.kind}/${assetId}`;

  const [inserted] = await db
    .insert(learningAssets)
    .values({
      id: assetId,
      objectKey,
      kind: parsed.data.kind,
      contentType: parsed.data.contentType,
      byteSize,
      sha256: parsed.data.sha256,
      state: 'pending',
      createdBy: lecturerProfileId,
    })
    .returning();

  const reserved = await getAssetStorage().reserveUpload({
    assetId,
    objectKey,
    contentType: parsed.data.contentType,
    byteSize,
    sha256: parsed.data.sha256,
  });

  return {
    ok: true,
    upload: {
      asset: toAssetDto(inserted),
      uploadUrl: reserved.uploadUrl,
      expiresAt: reserved.expiresAt.toISOString(),
      method: reserved.method,
      requiredHeaders: reserved.requiredHeaders,
    },
    etag: computeAssetEtag(inserted),
  };
}

export async function completeAssetUpload(
  db: DatabaseClient['db'],
  assetId: string,
  idempotencyKey: string | null,
): Promise<
  | { ok: true; asset: Asset; etag: string }
  | { ok: false; failure: DomainFailure }
> {
  const key = idempotencyKey?.trim() ?? '';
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

  return db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT id FROM app.learning_assets WHERE id = ${assetId} FOR UPDATE`,
    );

    const [row] = await tx
      .select()
      .from(learningAssets)
      .where(eq(learningAssets.id, assetId))
      .limit(1);

    if (!row) {
      return {
        ok: false,
        failure: {
          status: 404,
          code: 'RESOURCE_NOT_FOUND',
          detail: 'Asset was not found',
        },
      };
    }

    if (row.state === 'ready') {
      return {
        ok: true,
        asset: toAssetDto(row),
        etag: computeAssetEtag(row),
      };
    }

    if (row.state !== 'pending') {
      return {
        ok: false,
        failure: {
          status: 409,
          code: 'INVALID_TRANSITION',
          detail: `Cannot complete asset in "${row.state}" state`,
        },
      };
    }

    const verification = await getAssetStorage().verifyObject(row.objectKey);
    if (!verification.exists) {
      return {
        ok: false,
        failure: {
          status: 409,
          code: 'ASSET_NOT_READY',
          detail: 'Uploaded asset bytes were not found in storage',
        },
      };
    }

    if (
      verification.byteSize !== row.byteSize ||
      verification.sha256 !== row.sha256 ||
      (verification.contentType !== null &&
        verification.contentType !== row.contentType)
    ) {
      return {
        ok: false,
        failure: {
          status: 422,
          code: 'VALIDATION_FAILED',
          detail:
            'Uploaded object metadata does not match reserved digest/size',
        },
      };
    }

    const [updated] = await tx
      .update(learningAssets)
      .set({
        state: 'ready',
        verifiedAt: new Date(),
      })
      .where(eq(learningAssets.id, row.id))
      .returning();

    return {
      ok: true,
      asset: toAssetDto(updated),
      etag: computeAssetEtag(updated),
    };
  });
}

export async function getAsset(
  db: DatabaseClient['db'],
  assetId: string,
): Promise<
  | { ok: true; asset: Asset; etag: string }
  | { ok: false; failure: DomainFailure }
> {
  const [row] = await db
    .select()
    .from(learningAssets)
    .where(eq(learningAssets.id, assetId))
    .limit(1);

  if (!row) {
    return {
      ok: false,
      failure: {
        status: 404,
        code: 'RESOURCE_NOT_FOUND',
        detail: 'Asset was not found',
      },
    };
  }

  return {
    ok: true,
    asset: toAssetDto(row),
    etag: computeAssetEtag(row),
  };
}

export async function reviewAsset(
  db: DatabaseClient['db'],
  assetId: string,
  lecturerProfileId: string,
  ifMatchHeader: string | null,
): Promise<
  | { ok: true; asset: Asset; etag: string }
  | { ok: false; failure: DomainFailure }
> {
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT id FROM app.learning_assets WHERE id = ${assetId} FOR UPDATE`,
    );

    const [row] = await tx
      .select()
      .from(learningAssets)
      .where(eq(learningAssets.id, assetId))
      .limit(1);

    if (!row) {
      return {
        ok: false,
        failure: {
          status: 404,
          code: 'RESOURCE_NOT_FOUND',
          detail: 'Asset was not found',
        },
      };
    }

    const matchCheck = verifyIfMatch(ifMatchHeader, computeAssetEtag(row));
    if (!matchCheck.ok) return matchCheck;

    if (row.state !== 'ready') {
      return {
        ok: false,
        failure: {
          status: 409,
          code: 'ASSET_NOT_READY',
          detail: 'Only ready assets can be reviewed',
        },
      };
    }

    if (
      !['activity_question_audio', 'vocab_example_audio'].includes(row.kind) ||
      row.sourceDigest === null ||
      row.aiConfigurationVersionId === null
    ) {
      return {
        ok: false,
        failure: {
          status: 409,
          code: 'INVALID_TRANSITION',
          detail:
            'Only verified generated audio assets can be approved via review',
        },
      };
    }
    const sourceMatches =
      row.kind === 'activity_question_audio'
        ? (
            await tx
              .select({ questionText: activityQuestions.questionText })
              .from(activityQuestions)
              .where(eq(activityQuestions.audioAssetId, row.id))
          ).some(
            (question) =>
              computeTtsSourceDigest({
                text: question.questionText,
                kind: 'activity_question_audio',
              }) === row.sourceDigest,
          )
        : (
            await tx
              .select({
                referenceText: vocabReferences.referenceText,
              })
              .from(vocabReferences)
              .where(eq(vocabReferences.audioAssetId, row.id))
          ).some(
            (reference) =>
              computeTtsSourceDigest({
                text: reference.referenceText,
                kind: 'vocab_example_audio',
              }) === row.sourceDigest,
          );
    if (!sourceMatches) {
      return {
        ok: false,
        failure: {
          status: 409,
          code: 'INVALID_TRANSITION',
          detail:
            'Audio asset is not associated with a matching current source text',
        },
      };
    }

    const [updated] = await tx
      .update(learningAssets)
      .set({
        reviewedAt: row.reviewedAt ?? new Date(),
        reviewedBy: row.reviewedBy ?? lecturerProfileId,
      })
      .where(eq(learningAssets.id, row.id))
      .returning();

    return {
      ok: true,
      asset: toAssetDto(updated),
      etag: computeAssetEtag(updated),
    };
  });
}

export async function isAssetAuthorizedForCaller(
  db: DatabaseClient['db'],
  assetRow: typeof learningAssets.$inferSelect,
  role: 'student' | 'lecturer',
): Promise<boolean> {
  if (role === 'lecturer') {
    return assetRow.state === 'ready';
  }

  if (
    assetRow.state !== 'ready' ||
    !['image', 'other_material'].includes(assetRow.kind)
  ) {
    return false;
  }

  const [publishedUnitLink] = await db
    .select({ id: learningAssetLinks.id })
    .from(learningAssetLinks)
    .innerJoin(
      learningUnits,
      eq(learningUnits.publishedVersionId, learningAssetLinks.unitVersionId),
    )
    .where(
      and(
        eq(learningAssetLinks.assetId, assetRow.id),
        isNotNull(learningUnits.publishedVersionId),
      ),
    )
    .limit(1);

  if (publishedUnitLink) return true;

  const [publishedScenarioLink] = await db
    .select({ id: learningAssetLinks.id })
    .from(learningAssetLinks)
    .innerJoin(
      scenarios,
      eq(scenarios.publishedVersionId, learningAssetLinks.scenarioVersionId),
    )
    .innerJoin(learningUnits, eq(learningUnits.id, scenarios.unitId))
    .where(
      and(
        eq(learningAssetLinks.assetId, assetRow.id),
        isNotNull(scenarios.publishedVersionId),
        isNotNull(learningUnits.publishedVersionId),
      ),
    )
    .limit(1);

  if (publishedScenarioLink) return true;

  const [activeBannerLink] = await db
    .select({ id: banners.id })
    .from(banners)
    .where(
      and(eq(banners.imageAssetId, assetRow.id), eq(banners.isActive, true)),
    )
    .limit(1);

  return Boolean(activeBannerLink);
}

export async function accessAsset(
  db: DatabaseClient['db'],
  assetId: string,
  role: 'student' | 'lecturer',
): Promise<
  { ok: true; access: AssetAccess } | { ok: false; failure: DomainFailure }
> {
  const [row] = await db
    .select()
    .from(learningAssets)
    .where(eq(learningAssets.id, assetId))
    .limit(1);

  if (!row) {
    return {
      ok: false,
      failure: {
        status: 404,
        code: 'RESOURCE_NOT_FOUND',
        detail: 'Asset was not found',
      },
    };
  }

  if (row.state !== 'ready') {
    return {
      ok: false,
      failure: {
        status: 409,
        code: 'ASSET_NOT_READY',
        detail: 'Asset is not ready for access',
      },
    };
  }

  const allowed = await isAssetAuthorizedForCaller(db, row, role);
  if (!allowed) {
    return {
      ok: false,
      failure: {
        status: 403,
        code: 'PERMISSION_DENIED',
        detail: 'Asset is not accessible in your role or publication scope',
      },
    };
  }

  const access = await getAssetStorage().createAccessUrl({
    assetId: row.id,
    objectKey: row.objectKey,
    contentType: row.contentType,
  });

  return {
    ok: true,
    access: {
      url: access.url,
      expiresAt: access.expiresAt.toISOString(),
      contentType: access.contentType,
    },
  };
}

export async function deleteAsset(
  db: DatabaseClient['db'],
  assetId: string,
  ifMatchHeader: string | null,
): Promise<{ ok: true; asset: Asset } | { ok: false; failure: DomainFailure }> {
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT id FROM app.learning_assets WHERE id = ${assetId} FOR UPDATE`,
    );

    const [row] = await tx
      .select()
      .from(learningAssets)
      .where(eq(learningAssets.id, assetId))
      .limit(1);

    if (!row) {
      return {
        ok: false,
        failure: {
          status: 404,
          code: 'RESOURCE_NOT_FOUND',
          detail: 'Asset was not found',
        },
      };
    }

    const matchCheck = verifyIfMatch(ifMatchHeader, computeAssetEtag(row));
    if (!matchCheck.ok) return matchCheck;

    const [materialLink] = await tx
      .select({ id: learningAssetLinks.id })
      .from(learningAssetLinks)
      .where(eq(learningAssetLinks.assetId, row.id))
      .limit(1);
    const [questionLink] = await tx
      .select({ id: activityQuestions.id })
      .from(activityQuestions)
      .where(eq(activityQuestions.audioAssetId, row.id))
      .limit(1);
    const [vocabLink] = await tx
      .select({ id: vocabReferences.id })
      .from(vocabReferences)
      .where(eq(vocabReferences.audioAssetId, row.id))
      .limit(1);
    const [bannerLink] = await tx
      .select({ id: banners.id })
      .from(banners)
      .where(eq(banners.imageAssetId, row.id))
      .limit(1);

    if (materialLink || questionLink || vocabLink || bannerLink) {
      return {
        ok: false,
        failure: {
          status: 409,
          code: 'CONTENT_REFERENCED',
          detail: 'Asset is still referenced by content versions or questions',
        },
      };
    }

    const [deletingRow] = await tx
      .update(learningAssets)
      .set({ state: 'deleting' })
      .where(eq(learningAssets.id, row.id))
      .returning();

    await getAssetStorage().deleteObject(row.objectKey);
    await tx.delete(learningAssets).where(eq(learningAssets.id, row.id));

    return {
      ok: true,
      asset: toAssetDto(deletingRow),
    };
  });
}

export async function storeMockAssetUploadBytes(
  db: DatabaseClient['db'],
  assetId: string,
  contentType: string,
  bytes: Uint8Array,
): Promise<{ ok: true } | { ok: false; failure: DomainFailure }> {
  const [row] = await db
    .select()
    .from(learningAssets)
    .where(eq(learningAssets.id, assetId))
    .limit(1);

  if (!row) {
    return {
      ok: false,
      failure: {
        status: 404,
        code: 'RESOURCE_NOT_FOUND',
        detail: 'Asset was not found',
      },
    };
  }
  if (row.state !== 'pending') {
    return {
      ok: false,
      failure: {
        status: 409,
        code: 'INVALID_TRANSITION',
        detail: `Asset upload slot is in "${row.state}" state`,
      },
    };
  }

  await getAssetStorage().storeUploadedBytes({
    objectKey: row.objectKey,
    bytes,
    contentType: contentType || row.contentType,
  });

  return { ok: true };
}

export function signScopedAudioAccessToken(params: {
  assetId: string;
  studentId: string;
  expiresMs: number;
  policyScope?: string;
}): string {
  const secret =
    process.env.BETTER_AUTH_SECRET || 'local-dev-audio-access-secret-key';
  const payload = params.policyScope
    ? `audio:v2:${params.assetId}:${params.studentId}:${params.expiresMs}:${params.policyScope}`
    : `audio:v1:${params.assetId}:${params.studentId}:${params.expiresMs}`;
  return createHmac('sha256', secret).update(payload).digest('base64url');
}
function verifyScopedAudioAccessToken(params: {
  assetId: string;
  studentId: string;
  expiresMs: number;
  sig: string;
  policyScope?: string | null;
}): boolean {
  if (!Number.isFinite(params.expiresMs) || params.expiresMs <= Date.now()) {
    return false;
  }
  const policyScope = params.policyScope ?? undefined;
  if (policyScope !== undefined && policyScope.length === 0) return false;
  const expected = signScopedAudioAccessToken({
    assetId: params.assetId,
    studentId: params.studentId,
    expiresMs: params.expiresMs,
    ...(policyScope ? { policyScope } : {}),
  });
  const a = Buffer.from(expected);
  const b = Buffer.from(params.sig);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function loadMockAssetContent(
  db: DatabaseClient['db'],
  assetId: string,
  role: 'student' | 'lecturer',
  scopedAccess?: {
    studentId: string;
    expires: string | null;
    sig: string | null;
    policyScope?: string | null;
  },
): Promise<
  | { ok: true; bytes: Uint8Array; contentType: string }
  | { ok: false; failure: DomainFailure }
> {
  const [row] = await db
    .select()
    .from(learningAssets)
    .where(
      and(
        eq(learningAssets.id, assetId),
        or(eq(learningAssets.state, 'ready')),
      ),
    )
    .limit(1);

  if (!row) {
    return {
      ok: false,
      failure: {
        status: 404,
        code: 'RESOURCE_NOT_FOUND',
        detail: 'Asset was not found or not ready',
      },
    };
  }

  let allowed = await isAssetAuthorizedForCaller(db, row, role);
  if (
    !allowed &&
    role === 'student' &&
    (row.kind === 'activity_question_audio' ||
      row.kind === 'vocab_example_audio') &&
    scopedAccess?.expires &&
    scopedAccess?.sig
  ) {
    allowed = verifyScopedAudioAccessToken({
      assetId: row.id,
      studentId: scopedAccess.studentId,
      expiresMs: Number(scopedAccess.expires),
      sig: scopedAccess.sig,
      policyScope: scopedAccess.policyScope,
    });
  }
  if (!allowed) {
    return {
      ok: false,
      failure: {
        status: 403,
        code: 'PERMISSION_DENIED',
        detail: 'Asset is not accessible in your role',
      },
    };
  }

  const stored = await getAssetStorage().getStoredObject(row.objectKey);
  if (!stored) {
    return {
      ok: false,
      failure: {
        status: 404,
        code: 'RESOURCE_NOT_FOUND',
        detail: 'Asset object bytes not found in local mock store',
      },
    };
  }

  return {
    ok: true,
    bytes: stored.bytes,
    contentType: stored.contentType,
  };
}
