import {
  unitCreateSchema,
  unitPatchSchema,
  type Material,
  type Objective,
  type Readiness,
  type UnitContent,
  type UnitManagement,
  type UnitManagementPage,
  type UnitVersion,
  type UnitVersionPage,
} from '../../contracts/dto';
import {
  and,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  sql,
  type DatabaseClient,
} from '../../infrastructure/database/client';
import {
  learningUnits,
  learningUnitVersions,
  scenarios,
  unitStatistics,
} from '../../infrastructure/database/schema';
import { computeEntityEtag, verifyIfMatch } from './etag';
import { parseOffsetPagination, zodIssues, type DomainFailure } from './http';
import { evaluateUnitReadiness } from './readiness';
import { copyAssetLinksForFork, syncDraftAssetLinks } from './rich-text';

type DbExecutor = Pick<
  DatabaseClient['db'],
  'select' | 'insert' | 'update' | 'delete' | 'execute'
>;

function normalizeMaterial(raw: unknown): Material {
  if (
    raw &&
    typeof raw === 'object' &&
    (raw as Record<string, unknown>).type === 'doc' &&
    Array.isArray((raw as Record<string, unknown>).content)
  ) {
    return raw as Material;
  }
  return { type: 'doc', content: [] };
}

function toUnitVersionDto(
  row: typeof learningUnitVersions.$inferSelect,
): UnitVersion {
  const content: UnitContent = {
    title: row.title,
    summary: row.summary,
    objectives: (Array.isArray(row.objectives)
      ? row.objectives
      : []) as Objective[],
    materials: normalizeMaterial(row.materials),
  };
  return {
    version: row.versionNo,
    sealedAt: row.sealedAt ? row.sealedAt.toISOString() : null,
    content,
    updatedAt: row.updatedAt.toISOString(),
  };
}

function computeUnitEtag(
  unit: typeof learningUnits.$inferSelect,
  published: typeof learningUnitVersions.$inferSelect | null,
  draft: typeof learningUnitVersions.$inferSelect | null,
): string {
  return computeEntityEtag('unit:v1', [
    unit.id,
    unit.slug,
    unit.publishedVersionId,
    unit.slugLockedAt?.toISOString(),
    unit.updatedAt.toISOString(),
    published?.id,
    published?.updatedAt.toISOString(),
    draft?.id,
    draft?.versionNo,
    draft?.updatedAt.toISOString(),
  ]);
}

function slugifyTitle(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  if (!base || base === 'create') {
    return `unit-${Bun.randomUUIDv7().slice(0, 8)}`;
  }
  return base;
}

async function generateUniqueUnitSlug(
  tx: DbExecutor,
  title: string,
): Promise<string> {
  const base = slugifyTitle(title);
  const [existing] = await tx
    .select({ id: learningUnits.id })
    .from(learningUnits)
    .where(eq(learningUnits.slug, base))
    .limit(1);

  if (!existing) return base;
  return `${base.slice(0, 54)}-${Bun.randomUUIDv7().slice(0, 8)}`;
}

async function loadUnitAggregate(
  db: DbExecutor,
  unitSlug: string,
): Promise<{
  unit: typeof learningUnits.$inferSelect;
  published: typeof learningUnitVersions.$inferSelect | null;
  draft: typeof learningUnitVersions.$inferSelect | null;
  dto: UnitManagement;
  etag: string;
} | null> {
  const [unit] = await db
    .select()
    .from(learningUnits)
    .where(eq(learningUnits.slug, unitSlug))
    .limit(1);

  if (!unit) return null;

  const [publishedRow] = unit.publishedVersionId
    ? await db
        .select()
        .from(learningUnitVersions)
        .where(eq(learningUnitVersions.id, unit.publishedVersionId))
        .limit(1)
    : [];

  const [draftRow] = await db
    .select()
    .from(learningUnitVersions)
    .where(
      and(
        eq(learningUnitVersions.unitId, unit.id),
        isNull(learningUnitVersions.sealedAt),
      ),
    )
    .limit(1);

  const published = publishedRow ?? null;
  const draft = draftRow ?? null;

  const latestUpdatedMs = Math.max(
    unit.updatedAt.getTime(),
    published?.updatedAt.getTime() ?? 0,
    draft?.updatedAt.getTime() ?? 0,
  );

  const dto: UnitManagement = {
    slug: unit.slug,
    status: unit.publishedVersionId ? 'published' : 'draft',
    slugLocked: unit.slugLockedAt !== null,
    published: published ? toUnitVersionDto(published) : null,
    draft: draft ? toUnitVersionDto(draft) : null,
    updatedAt: new Date(latestUpdatedMs).toISOString(),
  };

  return {
    unit,
    published,
    draft,
    dto,
    etag: computeUnitEtag(unit, published, draft),
  };
}

export async function listManagedUnits(
  db: DatabaseClient['db'],
  searchParams: URLSearchParams,
): Promise<
  { ok: true; page: UnitManagementPage } | { ok: false; failure: DomainFailure }
> {
  const paginationRes = parseOffsetPagination(searchParams);
  if (!paginationRes.ok) return paginationRes;
  const { page, pageSize, offset } = paginationRes.pagination;

  const sort = searchParams.get('sort') ?? 'updatedAt';
  if (!['title', 'slug', 'updatedAt'].includes(sort)) {
    return {
      ok: false,
      failure: {
        status: 400,
        code: 'VALIDATION_FAILED',
        detail: 'sort must be one of: title, slug, updatedAt',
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
  const statusFilter = searchParams.get('status');
  if (statusFilter !== null && !['draft', 'published'].includes(statusFilter)) {
    return {
      ok: false,
      failure: {
        status: 400,
        code: 'VALIDATION_FAILED',
        detail: 'status must be draft or published',
      },
    };
  }
  const search = searchParams.get('search')?.trim().toLowerCase() ?? '';
  const include = searchParams.get('include');
  if (include !== null && include !== 'summary') {
    return {
      ok: false,
      failure: {
        status: 400,
        code: 'VALIDATION_FAILED',
        detail: 'include must be summary when provided',
      },
    };
  }
  const includeSummary = include === 'summary';

  const allUnits = await db.select().from(learningUnits);
  const allVersions = await db
    .select()
    .from(learningUnitVersions)
    .orderBy(desc(learningUnitVersions.versionNo));

  const versionsByUnit = new Map<
    string,
    Array<typeof learningUnitVersions.$inferSelect>
  >();
  for (const v of allVersions) {
    const list = versionsByUnit.get(v.unitId) ?? [];
    list.push(v);
    versionsByUnit.set(v.unitId, list);
  }

  const items: UnitManagement[] = allUnits.map((unit) => {
    const versions = versionsByUnit.get(unit.id) ?? [];
    const published =
      versions.find((v) => v.id === unit.publishedVersionId) ?? null;
    const draft = versions.find((v) => v.sealedAt === null) ?? null;
    const latestUpdatedMs = Math.max(
      unit.updatedAt.getTime(),
      published?.updatedAt.getTime() ?? 0,
      draft?.updatedAt.getTime() ?? 0,
    );
    return {
      slug: unit.slug,
      status: unit.publishedVersionId ? 'published' : 'draft',
      slugLocked: unit.slugLockedAt !== null,
      published: published ? toUnitVersionDto(published) : null,
      draft: draft ? toUnitVersionDto(draft) : null,
      updatedAt: new Date(latestUpdatedMs).toISOString(),
    };
  });

  const filtered = items.filter((item) => {
    if (statusFilter && item.status !== statusFilter) return false;
    if (!search) return true;
    const active = item.draft ?? item.published;
    const title = active?.content.title ?? '';
    const summary = active?.content.summary ?? '';
    return (
      item.slug.toLowerCase().includes(search) ||
      title.toLowerCase().includes(search) ||
      summary.toLowerCase().includes(search)
    );
  });

  filtered.sort((a, b) => {
    const dir = direction === 'asc' ? 1 : -1;
    if (sort === 'slug') {
      return a.slug.localeCompare(b.slug) * dir;
    }
    if (sort === 'title') {
      const aTitle = (a.draft ?? a.published)?.content.title ?? a.slug;
      const bTitle = (b.draft ?? b.published)?.content.title ?? b.slug;
      return aTitle.localeCompare(bTitle) * dir;
    }
    return (
      (Date.parse(a.updatedAt) - Date.parse(b.updatedAt)) * dir ||
      a.slug.localeCompare(b.slug)
    );
  });

  const pageItems = filtered.slice(offset, offset + pageSize);
  if (includeSummary && pageItems.length > 0) {
    const slugs = pageItems.map((item) => item.slug);
    const unitRows = await db
      .select({ id: learningUnits.id, slug: learningUnits.slug })
      .from(learningUnits)
      .where(inArray(learningUnits.slug, slugs));
    const unitIds = unitRows.map((row) => row.id);
    const idBySlug = new Map(unitRows.map((row) => [row.slug, row.id]));
    const [scenarioRows, statisticRows] = await Promise.all([
      db
        .select({
          unitId: scenarios.unitId,
          total: sql<number>`count(*)::int`,
        })
        .from(scenarios)
        .where(inArray(scenarios.unitId, unitIds))
        .groupBy(scenarios.unitId),
      db
        .select({
          unitId: unitStatistics.unitId,
          sourceSessionCount: unitStatistics.sourceSessionCount,
        })
        .from(unitStatistics)
        .where(inArray(unitStatistics.unitId, unitIds)),
    ]);
    const scenarioCountByUnit = new Map(
      scenarioRows.map((row) => [row.unitId, Number(row.total)]),
    );
    const sessionsByUnit = new Map(
      statisticRows.map((row) => [row.unitId, Number(row.sourceSessionCount)]),
    );
    for (const item of pageItems) {
      const unitId = idBySlug.get(item.slug);
      item.scenarioCount = unitId ? (scenarioCountByUnit.get(unitId) ?? 0) : 0;
      item.sourceSessionCount = unitId
        ? (sessionsByUnit.get(unitId) ?? null)
        : null;
    }
  }
  return {
    ok: true,
    page: {
      items: pageItems,
      pagination: {
        page,
        pageSize,
        total: String(filtered.length),
      },
    },
  };
}

export async function createUnit(
  db: DatabaseClient['db'],
  rawBody: unknown,
): Promise<
  | { ok: true; unit: UnitManagement; etag: string }
  | { ok: false; failure: DomainFailure }
> {
  const parsed = unitCreateSchema.safeParse(rawBody);
  if (!parsed.success) {
    return {
      ok: false,
      failure: {
        status: 422,
        code: 'VALIDATION_FAILED',
        detail: 'Invalid unit payload',
        issues: zodIssues(parsed.error),
      },
    };
  }

  return db
    .transaction(async (tx) => {
      const data = parsed.data;
      const slug = data.slug ?? (await generateUniqueUnitSlug(tx, data.title));

      const [conflict] = await tx
        .select({ id: learningUnits.id })
        .from(learningUnits)
        .where(eq(learningUnits.slug, slug))
        .limit(1);

      if (conflict) {
        return {
          ok: false as const,
          failure: {
            status: 409 as const,
            code: 'SLUG_CONFLICT' as const,
            detail: `Unit slug "${slug}" already exists`,
          },
        };
      }

      const unitId = Bun.randomUUIDv7();
      const versionId = Bun.randomUUIDv7();

      await tx.insert(learningUnits).values({
        id: unitId,
        slug,
      });

      await tx.insert(learningUnitVersions).values({
        id: versionId,
        unitId,
        versionNo: 1,
        title: data.title,
        summary: data.summary,
        objectives: data.objectives,
        materials: data.materials,
        schemaVersion: 1,
      });

      const linkSync = await syncDraftAssetLinks(
        tx,
        { kind: 'unit', versionId },
        data.materials,
      );
      if (!linkSync.ok) {
        throw new DomainTransactionAbort(linkSync.failure);
      }

      const aggregate = await loadUnitAggregate(tx, slug);
      if (!aggregate) {
        return {
          ok: false as const,
          failure: {
            status: 500 as const,
            code: 'INTERNAL_ERROR' as const,
            detail: 'Failed to reload created unit',
          },
        };
      }
      return {
        ok: true as const,
        unit: aggregate.dto,
        etag: aggregate.etag,
      };
    })
    .catch((err) => {
      if (err instanceof DomainTransactionAbort) {
        return { ok: false as const, failure: err.failure };
      }
      throw err;
    });
}

class DomainTransactionAbort extends Error {
  constructor(public readonly failure: DomainFailure) {
    super(failure.detail);
  }
}

export async function getManagedUnit(
  db: DatabaseClient['db'],
  unitSlug: string,
): Promise<
  | { ok: true; unit: UnitManagement; etag: string }
  | { ok: false; failure: DomainFailure }
> {
  const aggregate = await loadUnitAggregate(db, unitSlug);
  if (!aggregate) {
    return {
      ok: false,
      failure: {
        status: 404,
        code: 'RESOURCE_NOT_FOUND',
        detail: 'Learning unit was not found',
      },
    };
  }
  return { ok: true, unit: aggregate.dto, etag: aggregate.etag };
}

export async function editUnitDraft(
  db: DatabaseClient['db'],
  unitSlug: string,
  ifMatchHeader: string | null,
  rawBody: unknown,
): Promise<
  | { ok: true; unit: UnitManagement; etag: string }
  | { ok: false; failure: DomainFailure }
> {
  const parsed = unitPatchSchema.safeParse(rawBody);
  if (!parsed.success) {
    return {
      ok: false,
      failure: {
        status: 422,
        code: 'VALIDATION_FAILED',
        detail: 'Invalid unit patch payload',
        issues: zodIssues(parsed.error),
      },
    };
  }

  return db
    .transaction(async (tx) => {
      await tx.execute(
        sql`SELECT id FROM app.learning_units WHERE slug = ${unitSlug} FOR UPDATE`,
      );
      const aggregate = await loadUnitAggregate(tx, unitSlug);
      if (!aggregate) {
        return {
          ok: false as const,
          failure: {
            status: 404 as const,
            code: 'RESOURCE_NOT_FOUND' as const,
            detail: 'Learning unit was not found',
          },
        };
      }

      const matchCheck = verifyIfMatch(ifMatchHeader, aggregate.etag);
      if (!matchCheck.ok) return matchCheck;

      const patch = parsed.data;
      let currentSlug = aggregate.unit.slug;

      if (patch.slug && patch.slug !== aggregate.unit.slug) {
        if (aggregate.unit.slugLockedAt !== null) {
          return {
            ok: false as const,
            failure: {
              status: 409 as const,
              code: 'INVALID_TRANSITION' as const,
              detail: 'Unit slug is locked after first publication',
            },
          };
        }
        const [slugTaken] = await tx
          .select({ id: learningUnits.id })
          .from(learningUnits)
          .where(eq(learningUnits.slug, patch.slug))
          .limit(1);
        if (slugTaken) {
          return {
            ok: false as const,
            failure: {
              status: 409 as const,
              code: 'SLUG_CONFLICT' as const,
              detail: `Unit slug "${patch.slug}" is already in use`,
            },
          };
        }
        await tx
          .update(learningUnits)
          .set({ slug: patch.slug })
          .where(eq(learningUnits.id, aggregate.unit.id));
        currentSlug = patch.slug;
      }

      let targetDraft = aggregate.draft;
      if (!targetDraft) {
        const [latest] = await tx
          .select()
          .from(learningUnitVersions)
          .where(eq(learningUnitVersions.unitId, aggregate.unit.id))
          .orderBy(desc(learningUnitVersions.versionNo))
          .limit(1);

        if (!latest) {
          return {
            ok: false as const,
            failure: {
              status: 409 as const,
              code: 'INVALID_TRANSITION' as const,
              detail: 'Unit has no base version to fork draft from',
            },
          };
        }

        const newVersionId = Bun.randomUUIDv7();
        const [inserted] = await tx
          .insert(learningUnitVersions)
          .values({
            id: newVersionId,
            unitId: aggregate.unit.id,
            versionNo: latest.versionNo + 1,
            title: patch.title ?? latest.title,
            summary:
              patch.summary !== undefined ? patch.summary : latest.summary,
            objectives: patch.objectives ?? latest.objectives,
            materials: patch.materials ?? latest.materials,
            schemaVersion: 1,
          })
          .returning();

        if (patch.materials !== undefined) {
          const syncRes = await syncDraftAssetLinks(
            tx,
            { kind: 'unit', versionId: newVersionId },
            patch.materials,
          );
          if (!syncRes.ok) throw new DomainTransactionAbort(syncRes.failure);
        } else {
          await copyAssetLinksForFork(tx, {
            kind: 'unit',
            fromVersionId: latest.id,
            toVersionId: newVersionId,
          });
        }
        targetDraft = inserted;
      } else {
        const nextMaterials =
          patch.materials ?? normalizeMaterial(targetDraft.materials);
        await tx
          .update(learningUnitVersions)
          .set({
            title: patch.title ?? targetDraft.title,
            summary:
              patch.summary !== undefined ? patch.summary : targetDraft.summary,
            objectives: patch.objectives ?? targetDraft.objectives,
            materials: nextMaterials,
          })
          .where(eq(learningUnitVersions.id, targetDraft.id));

        if (patch.materials !== undefined) {
          const syncRes = await syncDraftAssetLinks(
            tx,
            { kind: 'unit', versionId: targetDraft.id },
            patch.materials,
          );
          if (!syncRes.ok) throw new DomainTransactionAbort(syncRes.failure);
        }
      }

      const updated = await loadUnitAggregate(tx, currentSlug);
      return {
        ok: true as const,
        unit: updated!.dto,
        etag: updated!.etag,
      };
    })
    .catch((err) => {
      if (err instanceof DomainTransactionAbort) {
        return { ok: false as const, failure: err.failure };
      }
      throw err;
    });
}

export async function deleteUnit(
  db: DatabaseClient['db'],
  unitSlug: string,
  ifMatchHeader: string | null,
): Promise<{ ok: true } | { ok: false; failure: DomainFailure }> {
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT id FROM app.learning_units WHERE slug = ${unitSlug} FOR UPDATE`,
    );
    const aggregate = await loadUnitAggregate(tx, unitSlug);
    if (!aggregate) {
      return {
        ok: false,
        failure: {
          status: 404,
          code: 'RESOURCE_NOT_FOUND',
          detail: 'Learning unit was not found',
        },
      };
    }

    const matchCheck = verifyIfMatch(ifMatchHeader, aggregate.etag);
    if (!matchCheck.ok) return matchCheck;

    if (
      aggregate.unit.slugLockedAt !== null ||
      aggregate.unit.publishedVersionId !== null
    ) {
      return {
        ok: false,
        failure: {
          status: 409,
          code: 'CONTENT_REFERENCED',
          detail:
            'Published or previously published unit cannot be deleted; unpublish instead',
        },
      };
    }

    const [childScenario] = await tx
      .select({ id: scenarios.id })
      .from(scenarios)
      .where(eq(scenarios.unitId, aggregate.unit.id))
      .limit(1);

    if (childScenario) {
      return {
        ok: false,
        failure: {
          status: 409,
          code: 'CONTENT_REFERENCED',
          detail: 'Delete all scenarios in this unit before deleting the unit',
        },
      };
    }

    await tx
      .delete(learningUnits)
      .where(eq(learningUnits.id, aggregate.unit.id));

    return { ok: true };
  });
}

export async function listUnitVersions(
  db: DatabaseClient['db'],
  unitSlug: string,
  searchParams: URLSearchParams,
): Promise<
  { ok: true; page: UnitVersionPage } | { ok: false; failure: DomainFailure }
> {
  const paginationRes = parseOffsetPagination(searchParams);
  if (!paginationRes.ok) return paginationRes;
  const { page, pageSize, offset } = paginationRes.pagination;

  const sort = searchParams.get('sort') ?? 'version';
  if (!['version', 'updatedAt'].includes(sort)) {
    return {
      ok: false,
      failure: {
        status: 400,
        code: 'VALIDATION_FAILED',
        detail: 'sort must be version or updatedAt',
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

  const [unit] = await db
    .select({ id: learningUnits.id })
    .from(learningUnits)
    .where(eq(learningUnits.slug, unitSlug))
    .limit(1);

  if (!unit) {
    return {
      ok: false,
      failure: {
        status: 404,
        code: 'RESOURCE_NOT_FOUND',
        detail: 'Learning unit was not found',
      },
    };
  }

  const versions = await db
    .select()
    .from(learningUnitVersions)
    .where(eq(learningUnitVersions.unitId, unit.id));

  versions.sort((a, b) => {
    const dir = direction === 'asc' ? 1 : -1;
    if (sort === 'updatedAt') {
      return (a.updatedAt.getTime() - b.updatedAt.getTime()) * dir;
    }
    return (a.versionNo - b.versionNo) * dir;
  });

  return {
    ok: true,
    page: {
      items: versions.slice(offset, offset + pageSize).map(toUnitVersionDto),
      pagination: {
        page,
        pageSize,
        total: String(versions.length),
      },
    },
  };
}

export async function getUnitVersion(
  db: DatabaseClient['db'],
  unitSlug: string,
  versionNo: number,
): Promise<
  { ok: true; version: UnitVersion } | { ok: false; failure: DomainFailure }
> {
  const [unit] = await db
    .select({ id: learningUnits.id })
    .from(learningUnits)
    .where(eq(learningUnits.slug, unitSlug))
    .limit(1);

  if (!unit) {
    return {
      ok: false,
      failure: {
        status: 404,
        code: 'RESOURCE_NOT_FOUND',
        detail: 'Learning unit was not found',
      },
    };
  }

  const [row] = await db
    .select()
    .from(learningUnitVersions)
    .where(
      and(
        eq(learningUnitVersions.unitId, unit.id),
        eq(learningUnitVersions.versionNo, versionNo),
      ),
    )
    .limit(1);

  if (!row) {
    return {
      ok: false,
      failure: {
        status: 404,
        code: 'RESOURCE_NOT_FOUND',
        detail: 'Unit version was not found',
      },
    };
  }

  return { ok: true, version: toUnitVersionDto(row) };
}

export async function checkUnitReadiness(
  db: DatabaseClient['db'],
  unitSlug: string,
): Promise<
  { ok: true; readiness: Readiness } | { ok: false; failure: DomainFailure }
> {
  const [unit] = await db
    .select({ id: learningUnits.id })
    .from(learningUnits)
    .where(eq(learningUnits.slug, unitSlug))
    .limit(1);

  if (!unit) {
    return {
      ok: false,
      failure: {
        status: 404,
        code: 'RESOURCE_NOT_FOUND',
        detail: 'Learning unit was not found',
      },
    };
  }

  const readiness = await evaluateUnitReadiness(db, unit.id);
  return { ok: true, readiness: readiness! };
}

export async function publishUnit(
  db: DatabaseClient['db'],
  unitSlug: string,
  ifMatchHeader: string | null,
): Promise<
  | { ok: true; unit: UnitManagement; etag: string }
  | { ok: false; failure: DomainFailure }
> {
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT id FROM app.learning_units WHERE slug = ${unitSlug} FOR UPDATE`,
    );
    const aggregate = await loadUnitAggregate(tx, unitSlug);
    if (!aggregate) {
      return {
        ok: false,
        failure: {
          status: 404,
          code: 'RESOURCE_NOT_FOUND',
          detail: 'Learning unit was not found',
        },
      };
    }

    const matchCheck = verifyIfMatch(ifMatchHeader, aggregate.etag);
    if (!matchCheck.ok) return matchCheck;

    if (!aggregate.draft) {
      return {
        ok: false,
        failure: {
          status: 409,
          code: 'INVALID_TRANSITION',
          detail: 'No unsealed unit draft available to publish',
        },
      };
    }

    const readiness = await evaluateUnitReadiness(tx, aggregate.unit.id);
    if (!readiness || !readiness.ready) {
      return {
        ok: false,
        failure: {
          status: 409,
          code: 'READINESS_FAILED',
          detail: 'Unit draft is not ready for publication',
          issues: readiness?.issues ?? [],
        },
      };
    }

    const now = new Date();
    await tx
      .update(learningUnitVersions)
      .set({ sealedAt: now })
      .where(eq(learningUnitVersions.id, aggregate.draft.id));

    await tx
      .update(learningUnits)
      .set({ publishedVersionId: aggregate.draft.id })
      .where(eq(learningUnits.id, aggregate.unit.id));

    const updated = await loadUnitAggregate(tx, unitSlug);
    return { ok: true, unit: updated!.dto, etag: updated!.etag };
  });
}

export async function unpublishUnit(
  db: DatabaseClient['db'],
  unitSlug: string,
  ifMatchHeader: string | null,
): Promise<
  | { ok: true; unit: UnitManagement; etag: string }
  | { ok: false; failure: DomainFailure }
> {
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT id FROM app.learning_units WHERE slug = ${unitSlug} FOR UPDATE`,
    );
    const aggregate = await loadUnitAggregate(tx, unitSlug);
    if (!aggregate) {
      return {
        ok: false,
        failure: {
          status: 404,
          code: 'RESOURCE_NOT_FOUND',
          detail: 'Learning unit was not found',
        },
      };
    }

    const matchCheck = verifyIfMatch(ifMatchHeader, aggregate.etag);
    if (!matchCheck.ok) return matchCheck;

    if (aggregate.unit.publishedVersionId === null || !aggregate.published) {
      return {
        ok: false,
        failure: {
          status: 409,
          code: 'INVALID_TRANSITION',
          detail: 'Unit is not currently published',
        },
      };
    }

    if (!aggregate.draft) {
      const [latest] = await tx
        .select({ versionNo: learningUnitVersions.versionNo })
        .from(learningUnitVersions)
        .where(eq(learningUnitVersions.unitId, aggregate.unit.id))
        .orderBy(desc(learningUnitVersions.versionNo))
        .limit(1);

      const draftVersionId = Bun.randomUUIDv7();
      await tx.insert(learningUnitVersions).values({
        id: draftVersionId,
        unitId: aggregate.unit.id,
        versionNo: (latest?.versionNo ?? aggregate.published.versionNo) + 1,
        title: aggregate.published.title,
        summary: aggregate.published.summary,
        objectives: aggregate.published.objectives,
        materials: aggregate.published.materials,
        schemaVersion: aggregate.published.schemaVersion,
      });
      await copyAssetLinksForFork(tx, {
        kind: 'unit',
        fromVersionId: aggregate.published.id,
        toVersionId: draftVersionId,
      });
    }

    await tx
      .update(learningUnits)
      .set({ publishedVersionId: null })
      .where(eq(learningUnits.id, aggregate.unit.id));

    const updated = await loadUnitAggregate(tx, unitSlug);
    return { ok: true, unit: updated!.dto, etag: updated!.etag };
  });
}

export async function discardUnitDraft(
  db: DatabaseClient['db'],
  unitSlug: string,
  ifMatchHeader: string | null,
): Promise<{ ok: true } | { ok: false; failure: DomainFailure }> {
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT id FROM app.learning_units WHERE slug = ${unitSlug} FOR UPDATE`,
    );
    const aggregate = await loadUnitAggregate(tx, unitSlug);
    if (!aggregate) {
      return {
        ok: false,
        failure: {
          status: 404,
          code: 'RESOURCE_NOT_FOUND',
          detail: 'Learning unit was not found',
        },
      };
    }

    const matchCheck = verifyIfMatch(ifMatchHeader, aggregate.etag);
    if (!matchCheck.ok) return matchCheck;

    if (!aggregate.draft) {
      return {
        ok: false,
        failure: {
          status: 409,
          code: 'INVALID_TRANSITION',
          detail: 'No unsealed unit draft exists to discard',
        },
      };
    }

    const [sealedVersion] = await tx
      .select({ id: learningUnitVersions.id })
      .from(learningUnitVersions)
      .where(
        and(
          eq(learningUnitVersions.unitId, aggregate.unit.id),
          isNotNull(learningUnitVersions.sealedAt),
        ),
      )
      .limit(1);

    if (!sealedVersion) {
      return {
        ok: false,
        failure: {
          status: 409,
          code: 'INVALID_TRANSITION',
          detail:
            'Cannot discard the only draft of an unpublished unit; delete the unit instead',
        },
      };
    }

    await tx
      .delete(learningUnitVersions)
      .where(eq(learningUnitVersions.id, aggregate.draft.id));

    return { ok: true };
  });
}
