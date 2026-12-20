import {
  scenarioCreateSchema,
  scenarioPatchSchema,
  type Fact,
  type Material,
  type Objective,
  type PublicContext,
  type Readiness,
  type ScenarioContent,
  type ScenarioContext,
  type ScenarioManagement,
  type ScenarioManagementPage,
  type ScenarioVersion,
  type ScenarioVersionPage,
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
  activityConfigurations,
  learningUnits,
  scenarios,
  scenarioVersions,
} from '../../infrastructure/database/schema';
import { computeEntityEtag, verifyIfMatch } from './etag';
import { parseOffsetPagination, zodIssues, type DomainFailure } from './http';
import { evaluateScenarioReadiness } from './readiness';
import { copyAssetLinksForFork, syncDraftAssetLinks } from './rich-text';

type DbExecutor = Pick<
  DatabaseClient['db'],
  'select' | 'insert' | 'update' | 'delete' | 'execute'
>;

class DomainTransactionAbort extends Error {
  constructor(public readonly failure: DomainFailure) {
    super(failure.detail);
  }
}

function normalizeMaterial(raw: unknown): Material | null {
  if (raw === null || raw === undefined) return null;
  if (
    typeof raw === 'object' &&
    (raw as Record<string, unknown>).type === 'doc' &&
    Array.isArray((raw as Record<string, unknown>).content)
  ) {
    return raw as Material;
  }
  return { type: 'doc', content: [] };
}

function normalizeScenarioContext(raw: unknown): ScenarioContext {
  if (!raw || typeof raw !== 'object') {
    return { publicContext: {}, facts: [], notes: null };
  }
  const obj = raw as Record<string, unknown>;
  if (
    obj.publicContext &&
    typeof obj.publicContext === 'object' &&
    Array.isArray(obj.facts)
  ) {
    return {
      publicContext: obj.publicContext as PublicContext,
      facts: obj.facts as Fact[],
      notes: typeof obj.notes === 'string' ? obj.notes : null,
    };
  }

  // Normalize legacy seed shape ({ schemaVersion, roles, facts }) safely
  const roles =
    obj.roles && typeof obj.roles === 'object'
      ? (obj.roles as Record<string, unknown>)
      : {};
  const publicContext: PublicContext = {};
  if (typeof roles.student === 'string' && roles.student.length > 0) {
    publicContext.studentRole = roles.student;
  }
  const facts: Fact[] =
    obj.facts && typeof obj.facts === 'object' && !Array.isArray(obj.facts)
      ? Object.entries(obj.facts as Record<string, unknown>).map(
          ([key, value]) => ({
            key,
            description: key,
            value:
              typeof value === 'string' ||
              typeof value === 'number' ||
              typeof value === 'boolean' ||
              Array.isArray(value)
                ? (value as Fact['value'])
                : String(value),
          }),
        )
      : [];

  return {
    publicContext,
    facts,
    notes: null,
  };
}

function toScenarioVersionDto(
  row: typeof scenarioVersions.$inferSelect,
): ScenarioVersion {
  const content: ScenarioContent = {
    title: row.title,
    summary: row.summary,
    objectives: (Array.isArray(row.objectives)
      ? row.objectives
      : []) as Objective[],
    context: normalizeScenarioContext(row.context),
    materials: normalizeMaterial(row.materials),
  };
  return {
    version: row.versionNo,
    sealedAt: row.sealedAt ? row.sealedAt.toISOString() : null,
    content,
    updatedAt: row.updatedAt.toISOString(),
  };
}

function computeScenarioEtag(
  scenario: typeof scenarios.$inferSelect,
  published: typeof scenarioVersions.$inferSelect | null,
  draft: typeof scenarioVersions.$inferSelect | null,
): string {
  return computeEntityEtag('scenario:v1', [
    scenario.id,
    scenario.unitId,
    scenario.slug,
    scenario.publishedVersionId,
    scenario.slugLockedAt?.toISOString(),
    scenario.updatedAt.toISOString(),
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
    return `scenario-${Bun.randomUUIDv7().slice(0, 8)}`;
  }
  return base;
}

async function generateUniqueScenarioSlug(
  tx: DbExecutor,
  unitId: string,
  title: string,
): Promise<string> {
  const base = slugifyTitle(title);
  const [existing] = await tx
    .select({ id: scenarios.id })
    .from(scenarios)
    .where(and(eq(scenarios.unitId, unitId), eq(scenarios.slug, base)))
    .limit(1);

  if (!existing) return base;
  return `${base.slice(0, 54)}-${Bun.randomUUIDv7().slice(0, 8)}`;
}

async function loadScenarioAggregate(
  db: DbExecutor,
  unitSlug: string,
  scenarioSlug: string,
): Promise<{
  unitId: string;
  unitSlug: string;
  scenario: typeof scenarios.$inferSelect;
  published: typeof scenarioVersions.$inferSelect | null;
  draft: typeof scenarioVersions.$inferSelect | null;
  dto: ScenarioManagement;
  etag: string;
} | null> {
  const [unit] = await db
    .select({ id: learningUnits.id, slug: learningUnits.slug })
    .from(learningUnits)
    .where(eq(learningUnits.slug, unitSlug))
    .limit(1);

  if (!unit) return null;

  const [scenario] = await db
    .select()
    .from(scenarios)
    .where(and(eq(scenarios.unitId, unit.id), eq(scenarios.slug, scenarioSlug)))
    .limit(1);

  if (!scenario) return null;

  const [publishedRow] = scenario.publishedVersionId
    ? await db
        .select()
        .from(scenarioVersions)
        .where(eq(scenarioVersions.id, scenario.publishedVersionId))
        .limit(1)
    : [];

  const [draftRow] = await db
    .select()
    .from(scenarioVersions)
    .where(
      and(
        eq(scenarioVersions.scenarioId, scenario.id),
        isNull(scenarioVersions.sealedAt),
      ),
    )
    .limit(1);

  const published = publishedRow ?? null;
  const draft = draftRow ?? null;
  const latestUpdatedMs = Math.max(
    scenario.updatedAt.getTime(),
    published?.updatedAt.getTime() ?? 0,
    draft?.updatedAt.getTime() ?? 0,
  );

  const dto: ScenarioManagement = {
    slug: scenario.slug,
    unitSlug: unit.slug,
    status: scenario.publishedVersionId ? 'published' : 'draft',
    slugLocked: scenario.slugLockedAt !== null,
    published: published ? toScenarioVersionDto(published) : null,
    draft: draft ? toScenarioVersionDto(draft) : null,
    updatedAt: new Date(latestUpdatedMs).toISOString(),
  };

  return {
    unitId: unit.id,
    unitSlug: unit.slug,
    scenario,
    published,
    draft,
    dto,
    etag: computeScenarioEtag(scenario, published, draft),
  };
}

export async function listManagedScenarios(
  db: DatabaseClient['db'],
  unitSlug: string,
  searchParams: URLSearchParams,
): Promise<
  | { ok: true; page: ScenarioManagementPage }
  | { ok: false; failure: DomainFailure }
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

  const [unit] = await db
    .select({ id: learningUnits.id, slug: learningUnits.slug })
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

  const rows = await db
    .select()
    .from(scenarios)
    .where(eq(scenarios.unitId, unit.id));

  const allVersions =
    rows.length > 0
      ? await db
          .select()
          .from(scenarioVersions)
          .where(
            inArray(
              scenarioVersions.scenarioId,
              rows.map((row) => row.id),
            ),
          )
          .orderBy(desc(scenarioVersions.versionNo))
      : [];
  const versionsByScenario = new Map<
    string,
    Array<typeof scenarioVersions.$inferSelect>
  >();
  for (const version of allVersions) {
    const list = versionsByScenario.get(version.scenarioId) ?? [];
    list.push(version);
    versionsByScenario.set(version.scenarioId, list);
  }
  const items: ScenarioManagement[] = [];
  for (const s of rows) {
    const versions = versionsByScenario.get(s.id) ?? [];
    const published =
      versions.find((v) => v.id === s.publishedVersionId) ?? null;
    const draft = versions.find((v) => v.sealedAt === null) ?? null;
    const latestUpdatedMs = Math.max(
      s.updatedAt.getTime(),
      published?.updatedAt.getTime() ?? 0,
      draft?.updatedAt.getTime() ?? 0,
    );

    items.push({
      slug: s.slug,
      unitSlug: unit.slug,
      status: s.publishedVersionId ? 'published' : 'draft',
      slugLocked: s.slugLockedAt !== null,
      published: published ? toScenarioVersionDto(published) : null,
      draft: draft ? toScenarioVersionDto(draft) : null,
      updatedAt: new Date(latestUpdatedMs).toISOString(),
    });
  }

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
    if (sort === 'slug') return a.slug.localeCompare(b.slug) * dir;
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

  return {
    ok: true,
    page: {
      items: filtered.slice(offset, offset + pageSize),
      pagination: {
        page,
        pageSize,
        total: String(filtered.length),
      },
    },
  };
}

export async function createScenario(
  db: DatabaseClient['db'],
  unitSlug: string,
  rawBody: unknown,
): Promise<
  | { ok: true; scenario: ScenarioManagement; etag: string }
  | { ok: false; failure: DomainFailure }
> {
  const parsed = scenarioCreateSchema.safeParse(rawBody);
  if (!parsed.success) {
    return {
      ok: false,
      failure: {
        status: 422,
        code: 'VALIDATION_FAILED',
        detail: 'Invalid scenario payload',
        issues: zodIssues(parsed.error),
      },
    };
  }

  return db
    .transaction(async (tx) => {
      const [unit] = await tx
        .select({ id: learningUnits.id, slug: learningUnits.slug })
        .from(learningUnits)
        .where(eq(learningUnits.slug, unitSlug))
        .limit(1);

      if (!unit) {
        return {
          ok: false as const,
          failure: {
            status: 404 as const,
            code: 'RESOURCE_NOT_FOUND' as const,
            detail: 'Parent learning unit was not found',
          },
        };
      }

      const data = parsed.data;
      const slug =
        data.slug ??
        (await generateUniqueScenarioSlug(tx, unit.id, data.title));

      const [conflict] = await tx
        .select({ id: scenarios.id })
        .from(scenarios)
        .where(and(eq(scenarios.unitId, unit.id), eq(scenarios.slug, slug)))
        .limit(1);

      if (conflict) {
        return {
          ok: false as const,
          failure: {
            status: 409 as const,
            code: 'SLUG_CONFLICT' as const,
            detail: `Scenario slug "${slug}" already exists in unit "${unitSlug}"`,
          },
        };
      }

      const scenarioId = Bun.randomUUIDv7();
      const versionId = Bun.randomUUIDv7();

      await tx.insert(scenarios).values({
        id: scenarioId,
        unitId: unit.id,
        slug,
      });

      await tx.insert(scenarioVersions).values({
        id: versionId,
        scenarioId,
        versionNo: 1,
        title: data.title,
        summary: data.summary,
        objectives: data.objectives,
        context: data.context,
        materials: data.materials,
        schemaVersion: 1,
      });

      const linkSync = await syncDraftAssetLinks(
        tx,
        { kind: 'scenario', versionId },
        data.materials,
      );
      if (!linkSync.ok) {
        throw new DomainTransactionAbort(linkSync.failure);
      }

      const aggregate = await loadScenarioAggregate(tx, unit.slug, slug);
      return {
        ok: true as const,
        scenario: aggregate!.dto,
        etag: aggregate!.etag,
      };
    })
    .catch((err) => {
      if (err instanceof DomainTransactionAbort) {
        return { ok: false as const, failure: err.failure };
      }
      throw err;
    });
}

export async function getManagedScenario(
  db: DatabaseClient['db'],
  unitSlug: string,
  scenarioSlug: string,
): Promise<
  | { ok: true; scenario: ScenarioManagement; etag: string }
  | { ok: false; failure: DomainFailure }
> {
  const aggregate = await loadScenarioAggregate(db, unitSlug, scenarioSlug);
  if (!aggregate) {
    return {
      ok: false,
      failure: {
        status: 404,
        code: 'RESOURCE_NOT_FOUND',
        detail: 'Scenario was not found',
      },
    };
  }
  return { ok: true, scenario: aggregate.dto, etag: aggregate.etag };
}

export async function editScenarioDraft(
  db: DatabaseClient['db'],
  unitSlug: string,
  scenarioSlug: string,
  ifMatchHeader: string | null,
  rawBody: unknown,
): Promise<
  | { ok: true; scenario: ScenarioManagement; etag: string }
  | { ok: false; failure: DomainFailure }
> {
  const parsed = scenarioPatchSchema.safeParse(rawBody);
  if (!parsed.success) {
    return {
      ok: false,
      failure: {
        status: 422,
        code: 'VALIDATION_FAILED',
        detail: 'Invalid scenario patch payload',
        issues: zodIssues(parsed.error),
      },
    };
  }

  return db
    .transaction(async (tx) => {
      await tx.execute(
        sql`SELECT s.id
              FROM app.scenarios s
              JOIN app.learning_units u ON u.id = s.unit_id
             WHERE u.slug = ${unitSlug} AND s.slug = ${scenarioSlug}
             FOR UPDATE`,
      );

      const aggregate = await loadScenarioAggregate(tx, unitSlug, scenarioSlug);
      if (!aggregate) {
        return {
          ok: false as const,
          failure: {
            status: 404 as const,
            code: 'RESOURCE_NOT_FOUND' as const,
            detail: 'Scenario was not found',
          },
        };
      }

      const matchCheck = verifyIfMatch(ifMatchHeader, aggregate.etag);
      if (!matchCheck.ok) return matchCheck;

      const patch = parsed.data;
      let currentSlug = aggregate.scenario.slug;

      if (patch.slug && patch.slug !== aggregate.scenario.slug) {
        if (aggregate.scenario.slugLockedAt !== null) {
          return {
            ok: false as const,
            failure: {
              status: 409 as const,
              code: 'INVALID_TRANSITION' as const,
              detail: 'Scenario slug is locked after first publication',
            },
          };
        }
        const [slugTaken] = await tx
          .select({ id: scenarios.id })
          .from(scenarios)
          .where(
            and(
              eq(scenarios.unitId, aggregate.unitId),
              eq(scenarios.slug, patch.slug),
            ),
          )
          .limit(1);
        if (slugTaken) {
          return {
            ok: false as const,
            failure: {
              status: 409 as const,
              code: 'SLUG_CONFLICT' as const,
              detail: `Scenario slug "${patch.slug}" is already in use in this unit`,
            },
          };
        }
        await tx
          .update(scenarios)
          .set({ slug: patch.slug })
          .where(eq(scenarios.id, aggregate.scenario.id));
        currentSlug = patch.slug;
      }

      if (!aggregate.draft) {
        const [latest] = await tx
          .select()
          .from(scenarioVersions)
          .where(eq(scenarioVersions.scenarioId, aggregate.scenario.id))
          .orderBy(desc(scenarioVersions.versionNo))
          .limit(1);

        if (!latest) {
          return {
            ok: false as const,
            failure: {
              status: 409 as const,
              code: 'INVALID_TRANSITION' as const,
              detail: 'Scenario has no base version to fork draft from',
            },
          };
        }

        const newVersionId = Bun.randomUUIDv7();
        const nextMaterials =
          patch.materials !== undefined
            ? patch.materials
            : normalizeMaterial(latest.materials);

        await tx.insert(scenarioVersions).values({
          id: newVersionId,
          scenarioId: aggregate.scenario.id,
          versionNo: latest.versionNo + 1,
          title: patch.title ?? latest.title,
          summary: patch.summary !== undefined ? patch.summary : latest.summary,
          objectives: patch.objectives ?? latest.objectives,
          context: patch.context ?? normalizeScenarioContext(latest.context),
          materials: nextMaterials,
          schemaVersion: 1,
        });

        if (patch.materials !== undefined) {
          const syncRes = await syncDraftAssetLinks(
            tx,
            { kind: 'scenario', versionId: newVersionId },
            patch.materials,
          );
          if (!syncRes.ok) throw new DomainTransactionAbort(syncRes.failure);
        } else {
          await copyAssetLinksForFork(tx, {
            kind: 'scenario',
            fromVersionId: latest.id,
            toVersionId: newVersionId,
          });
        }
      } else {
        const nextMaterials =
          patch.materials !== undefined
            ? patch.materials
            : normalizeMaterial(aggregate.draft.materials);

        await tx
          .update(scenarioVersions)
          .set({
            title: patch.title ?? aggregate.draft.title,
            summary:
              patch.summary !== undefined
                ? patch.summary
                : aggregate.draft.summary,
            objectives: patch.objectives ?? aggregate.draft.objectives,
            context:
              patch.context ??
              normalizeScenarioContext(aggregate.draft.context),
            materials: nextMaterials,
          })
          .where(eq(scenarioVersions.id, aggregate.draft.id));

        if (patch.materials !== undefined) {
          const syncRes = await syncDraftAssetLinks(
            tx,
            { kind: 'scenario', versionId: aggregate.draft.id },
            patch.materials,
          );
          if (!syncRes.ok) throw new DomainTransactionAbort(syncRes.failure);
        }
      }

      const updated = await loadScenarioAggregate(tx, unitSlug, currentSlug);
      return {
        ok: true as const,
        scenario: updated!.dto,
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

export async function deleteScenario(
  db: DatabaseClient['db'],
  unitSlug: string,
  scenarioSlug: string,
  ifMatchHeader: string | null,
): Promise<{ ok: true } | { ok: false; failure: DomainFailure }> {
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT s.id
            FROM app.scenarios s
            JOIN app.learning_units u ON u.id = s.unit_id
           WHERE u.slug = ${unitSlug} AND s.slug = ${scenarioSlug}
           FOR UPDATE`,
    );

    const aggregate = await loadScenarioAggregate(tx, unitSlug, scenarioSlug);
    if (!aggregate) {
      return {
        ok: false,
        failure: {
          status: 404,
          code: 'RESOURCE_NOT_FOUND',
          detail: 'Scenario was not found',
        },
      };
    }

    const matchCheck = verifyIfMatch(ifMatchHeader, aggregate.etag);
    if (!matchCheck.ok) return matchCheck;

    if (
      aggregate.scenario.slugLockedAt !== null ||
      aggregate.scenario.publishedVersionId !== null
    ) {
      return {
        ok: false,
        failure: {
          status: 409,
          code: 'CONTENT_REFERENCED',
          detail:
            'Published or previously published scenario cannot be deleted; unpublish instead',
        },
      };
    }

    const [childConfig] = await tx
      .select({ id: activityConfigurations.id })
      .from(activityConfigurations)
      .where(eq(activityConfigurations.scenarioId, aggregate.scenario.id))
      .limit(1);

    if (childConfig) {
      return {
        ok: false,
        failure: {
          status: 409,
          code: 'CONTENT_REFERENCED',
          detail:
            'Delete activity configurations in this scenario before deleting the scenario',
        },
      };
    }

    await tx.delete(scenarios).where(eq(scenarios.id, aggregate.scenario.id));

    return { ok: true };
  });
}

export async function listScenarioVersions(
  db: DatabaseClient['db'],
  unitSlug: string,
  scenarioSlug: string,
  searchParams: URLSearchParams,
): Promise<
  | { ok: true; page: ScenarioVersionPage }
  | { ok: false; failure: DomainFailure }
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

  const aggregate = await loadScenarioAggregate(db, unitSlug, scenarioSlug);
  if (!aggregate) {
    return {
      ok: false,
      failure: {
        status: 404,
        code: 'RESOURCE_NOT_FOUND',
        detail: 'Scenario was not found',
      },
    };
  }

  const versions = await db
    .select()
    .from(scenarioVersions)
    .where(eq(scenarioVersions.scenarioId, aggregate.scenario.id));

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
      items: versions
        .slice(offset, offset + pageSize)
        .map(toScenarioVersionDto),
      pagination: {
        page,
        pageSize,
        total: String(versions.length),
      },
    },
  };
}

export async function getScenarioVersion(
  db: DatabaseClient['db'],
  unitSlug: string,
  scenarioSlug: string,
  versionNo: number,
): Promise<
  { ok: true; version: ScenarioVersion } | { ok: false; failure: DomainFailure }
> {
  const aggregate = await loadScenarioAggregate(db, unitSlug, scenarioSlug);
  if (!aggregate) {
    return {
      ok: false,
      failure: {
        status: 404,
        code: 'RESOURCE_NOT_FOUND',
        detail: 'Scenario was not found',
      },
    };
  }

  const [row] = await db
    .select()
    .from(scenarioVersions)
    .where(
      and(
        eq(scenarioVersions.scenarioId, aggregate.scenario.id),
        eq(scenarioVersions.versionNo, versionNo),
      ),
    )
    .limit(1);

  if (!row) {
    return {
      ok: false,
      failure: {
        status: 404,
        code: 'RESOURCE_NOT_FOUND',
        detail: 'Scenario version was not found',
      },
    };
  }

  return { ok: true, version: toScenarioVersionDto(row) };
}

export async function checkScenarioReadiness(
  db: DatabaseClient['db'],
  unitSlug: string,
  scenarioSlug: string,
): Promise<
  { ok: true; readiness: Readiness } | { ok: false; failure: DomainFailure }
> {
  const aggregate = await loadScenarioAggregate(db, unitSlug, scenarioSlug);
  if (!aggregate) {
    return {
      ok: false,
      failure: {
        status: 404,
        code: 'RESOURCE_NOT_FOUND',
        detail: 'Scenario was not found',
      },
    };
  }

  const readiness = await evaluateScenarioReadiness(db, aggregate.scenario.id);
  return { ok: true, readiness: readiness! };
}

export async function publishScenario(
  db: DatabaseClient['db'],
  unitSlug: string,
  scenarioSlug: string,
  ifMatchHeader: string | null,
): Promise<
  | { ok: true; scenario: ScenarioManagement; etag: string }
  | { ok: false; failure: DomainFailure }
> {
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT s.id
            FROM app.scenarios s
            JOIN app.learning_units u ON u.id = s.unit_id
           WHERE u.slug = ${unitSlug} AND s.slug = ${scenarioSlug}
           FOR UPDATE`,
    );

    const aggregate = await loadScenarioAggregate(tx, unitSlug, scenarioSlug);
    if (!aggregate) {
      return {
        ok: false,
        failure: {
          status: 404,
          code: 'RESOURCE_NOT_FOUND',
          detail: 'Scenario was not found',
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
          detail: 'No unsealed scenario draft available to publish',
        },
      };
    }

    const readiness = await evaluateScenarioReadiness(
      tx,
      aggregate.scenario.id,
    );
    if (!readiness || !readiness.ready) {
      return {
        ok: false,
        failure: {
          status: 409,
          code: 'READINESS_FAILED',
          detail: 'Scenario draft is not ready for publication',
          issues: readiness?.issues ?? [],
        },
      };
    }

    const now = new Date();
    await tx
      .update(scenarioVersions)
      .set({ sealedAt: now })
      .where(eq(scenarioVersions.id, aggregate.draft.id));

    await tx
      .update(scenarios)
      .set({ publishedVersionId: aggregate.draft.id })
      .where(eq(scenarios.id, aggregate.scenario.id));

    const updated = await loadScenarioAggregate(tx, unitSlug, scenarioSlug);
    return { ok: true, scenario: updated!.dto, etag: updated!.etag };
  });
}

export async function unpublishScenario(
  db: DatabaseClient['db'],
  unitSlug: string,
  scenarioSlug: string,
  ifMatchHeader: string | null,
): Promise<
  | { ok: true; scenario: ScenarioManagement; etag: string }
  | { ok: false; failure: DomainFailure }
> {
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT s.id
            FROM app.scenarios s
            JOIN app.learning_units u ON u.id = s.unit_id
           WHERE u.slug = ${unitSlug} AND s.slug = ${scenarioSlug}
           FOR UPDATE`,
    );

    const aggregate = await loadScenarioAggregate(tx, unitSlug, scenarioSlug);
    if (!aggregate) {
      return {
        ok: false,
        failure: {
          status: 404,
          code: 'RESOURCE_NOT_FOUND',
          detail: 'Scenario was not found',
        },
      };
    }

    const matchCheck = verifyIfMatch(ifMatchHeader, aggregate.etag);
    if (!matchCheck.ok) return matchCheck;

    if (
      aggregate.scenario.publishedVersionId === null ||
      !aggregate.published
    ) {
      return {
        ok: false,
        failure: {
          status: 409,
          code: 'INVALID_TRANSITION',
          detail: 'Scenario is not currently published',
        },
      };
    }

    if (!aggregate.draft) {
      const [latest] = await tx
        .select({ versionNo: scenarioVersions.versionNo })
        .from(scenarioVersions)
        .where(eq(scenarioVersions.scenarioId, aggregate.scenario.id))
        .orderBy(desc(scenarioVersions.versionNo))
        .limit(1);

      const draftVersionId = Bun.randomUUIDv7();
      await tx.insert(scenarioVersions).values({
        id: draftVersionId,
        scenarioId: aggregate.scenario.id,
        versionNo: (latest?.versionNo ?? aggregate.published.versionNo) + 1,
        title: aggregate.published.title,
        summary: aggregate.published.summary,
        objectives: aggregate.published.objectives,
        context: aggregate.published.context,
        materials: aggregate.published.materials,
        schemaVersion: aggregate.published.schemaVersion,
      });
      await copyAssetLinksForFork(tx, {
        kind: 'scenario',
        fromVersionId: aggregate.published.id,
        toVersionId: draftVersionId,
      });
    }

    await tx
      .update(scenarios)
      .set({ publishedVersionId: null })
      .where(eq(scenarios.id, aggregate.scenario.id));

    const updated = await loadScenarioAggregate(tx, unitSlug, scenarioSlug);
    return { ok: true, scenario: updated!.dto, etag: updated!.etag };
  });
}

export async function discardScenarioDraft(
  db: DatabaseClient['db'],
  unitSlug: string,
  scenarioSlug: string,
  ifMatchHeader: string | null,
): Promise<{ ok: true } | { ok: false; failure: DomainFailure }> {
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT s.id
            FROM app.scenarios s
            JOIN app.learning_units u ON u.id = s.unit_id
           WHERE u.slug = ${unitSlug} AND s.slug = ${scenarioSlug}
           FOR UPDATE`,
    );

    const aggregate = await loadScenarioAggregate(tx, unitSlug, scenarioSlug);
    if (!aggregate) {
      return {
        ok: false,
        failure: {
          status: 404,
          code: 'RESOURCE_NOT_FOUND',
          detail: 'Scenario was not found',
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
          detail: 'No unsealed scenario draft exists to discard',
        },
      };
    }

    const [sealedVersion] = await tx
      .select({ id: scenarioVersions.id })
      .from(scenarioVersions)
      .where(
        and(
          eq(scenarioVersions.scenarioId, aggregate.scenario.id),
          isNotNull(scenarioVersions.sealedAt),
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
            'Cannot discard the only draft of an unpublished scenario; delete the scenario instead',
        },
      };
    }

    await tx
      .delete(scenarioVersions)
      .where(eq(scenarioVersions.id, aggregate.draft.id));

    return { ok: true };
  });
}
