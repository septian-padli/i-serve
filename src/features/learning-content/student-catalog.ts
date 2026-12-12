import type {
  ActivityAvailability,
  Material,
  Objective,
  PublicContext,
  PublicUnitPage,
  ScenarioPublic,
  ScenarioPublicSummary,
  UnitPublic,
  UnitPublicSummary,
} from '../../contracts/dto';
import {
  and,
  asc,
  desc,
  eq,
  inArray,
  isNotNull,
  type DatabaseClient,
} from '../../infrastructure/database/client';
import {
  activityConfigurations,
  learningUnits,
  learningUnitVersions,
  scenarios,
  scenarioVersions,
} from '../../infrastructure/database/schema';
import { parseOffsetPagination, type DomainFailure } from './http';

const ACTIVITY_ORDER: ReadonlyArray<ActivityAvailability['activityType']> = [
  'conversation',
  'activity',
  'vocab_focus',
];

function extractPublicContext(rawContext: unknown): PublicContext {
  if (!rawContext || typeof rawContext !== 'object') return {};
  const obj = rawContext as Record<string, unknown>;
  const source =
    obj.publicContext && typeof obj.publicContext === 'object'
      ? (obj.publicContext as Record<string, unknown>)
      : obj;

  const result: PublicContext = {};
  if (typeof source.setting === 'string' && source.setting.length > 0) {
    result.setting = source.setting;
  }
  if (typeof source.studentRole === 'string' && source.studentRole.length > 0) {
    result.studentRole = source.studentRole;
  }
  if (typeof source.brief === 'string' && source.brief.length > 0) {
    result.brief = source.brief;
  }
  return result;
}

function buildActivitiesList(
  configs: ReadonlyArray<{
    activityType: string;
    enabled: boolean;
    publishedVersionId: string | null;
  }>,
): ActivityAvailability[] {
  const byType = new Map(
    configs.map((c) => [
      c.activityType,
      Boolean(c.enabled && c.publishedVersionId !== null),
    ]),
  );
  return ACTIVITY_ORDER.map((activityType) => ({
    activityType,
    available: byType.get(activityType) ?? false,
  }));
}

export async function listPublishedUnits(
  db: DatabaseClient['db'],
  searchParams: URLSearchParams,
): Promise<
  { ok: true; page: PublicUnitPage } | { ok: false; failure: DomainFailure }
> {
  const paginationResult = parseOffsetPagination(searchParams);
  if (!paginationResult.ok) return paginationResult;
  const { page, pageSize, offset } = paginationResult.pagination;

  const sort = searchParams.get('sort') ?? 'title';
  if (!['title', 'slug'].includes(sort)) {
    return {
      ok: false,
      failure: {
        status: 400,
        code: 'VALIDATION_FAILED',
        detail: 'sort must be one of: title, slug',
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
  const search = searchParams.get('search')?.trim().toLowerCase() ?? '';

  // Load published units with their published version
  const publishedUnits = await db
    .select({
      unitId: learningUnits.id,
      slug: learningUnits.slug,
      title: learningUnitVersions.title,
      summary: learningUnitVersions.summary,
    })
    .from(learningUnits)
    .innerJoin(
      learningUnitVersions,
      eq(learningUnitVersions.id, learningUnits.publishedVersionId),
    )
    .where(isNotNull(learningUnits.publishedVersionId))
    .orderBy(
      sort === 'slug'
        ? direction === 'desc'
          ? desc(learningUnits.slug)
          : asc(learningUnits.slug)
        : direction === 'desc'
          ? desc(learningUnitVersions.title)
          : asc(learningUnitVersions.title),
    );

  if (publishedUnits.length === 0) {
    return {
      ok: true,
      page: {
        items: [],
        pagination: { page, pageSize, total: '0' },
      },
    };
  }

  // Only include units that have at least one published scenario with at least one enabled published activity
  const unitIds = publishedUnits.map((u) => u.unitId);
  const availableRows = await db
    .select({ unitId: scenarios.unitId })
    .from(scenarios)
    .innerJoin(
      activityConfigurations,
      eq(activityConfigurations.scenarioId, scenarios.id),
    )
    .where(
      and(
        inArray(scenarios.unitId, unitIds),
        isNotNull(scenarios.publishedVersionId),
        eq(activityConfigurations.enabled, true),
        isNotNull(activityConfigurations.publishedVersionId),
      ),
    );

  const availableUnitIds = new Set(availableRows.map((r) => r.unitId));

  const filtered: UnitPublicSummary[] = publishedUnits
    .filter((u) => availableUnitIds.has(u.unitId))
    .filter((u) => {
      if (!search) return true;
      return (
        u.title.toLowerCase().includes(search) ||
        u.slug.toLowerCase().includes(search) ||
        (u.summary ?? '').toLowerCase().includes(search)
      );
    })
    .map((u) => ({
      slug: u.slug,
      title: u.title,
      summary: u.summary,
    }));

  const paged = filtered.slice(offset, offset + pageSize);
  return {
    ok: true,
    page: {
      items: paged,
      pagination: {
        page,
        pageSize,
        total: String(filtered.length),
      },
    },
  };
}

export async function getPublishedUnit(
  db: DatabaseClient['db'],
  unitSlug: string,
): Promise<
  { ok: true; unit: UnitPublic } | { ok: false; failure: DomainFailure }
> {
  const [unitRow] = await db
    .select({
      unitId: learningUnits.id,
      slug: learningUnits.slug,
      title: learningUnitVersions.title,
      summary: learningUnitVersions.summary,
      objectives: learningUnitVersions.objectives,
      materials: learningUnitVersions.materials,
      version: learningUnitVersions.versionNo,
    })
    .from(learningUnits)
    .innerJoin(
      learningUnitVersions,
      eq(learningUnitVersions.id, learningUnits.publishedVersionId),
    )
    .where(
      and(
        eq(learningUnits.slug, unitSlug),
        isNotNull(learningUnits.publishedVersionId),
      ),
    )
    .limit(1);

  if (!unitRow) {
    return {
      ok: false,
      failure: {
        status: 404,
        code: 'RESOURCE_NOT_FOUND',
        detail: 'Published learning unit was not found',
      },
    };
  }

  const publishedScenarios = await db
    .select({
      scenarioId: scenarios.id,
      slug: scenarios.slug,
      title: scenarioVersions.title,
      summary: scenarioVersions.summary,
    })
    .from(scenarios)
    .innerJoin(
      scenarioVersions,
      eq(scenarioVersions.id, scenarios.publishedVersionId),
    )
    .where(
      and(
        eq(scenarios.unitId, unitRow.unitId),
        isNotNull(scenarios.publishedVersionId),
      ),
    )
    .orderBy(asc(scenarioVersions.title), asc(scenarios.slug));

  const scenarioIds = publishedScenarios.map((s) => s.scenarioId);
  const configs =
    scenarioIds.length > 0
      ? await db
          .select({
            scenarioId: activityConfigurations.scenarioId,
            activityType: activityConfigurations.activityType,
            enabled: activityConfigurations.enabled,
            publishedVersionId: activityConfigurations.publishedVersionId,
          })
          .from(activityConfigurations)
          .where(inArray(activityConfigurations.scenarioId, scenarioIds))
      : [];

  const configsByScenario = new Map<string, typeof configs>();
  for (const cfg of configs) {
    const list = configsByScenario.get(cfg.scenarioId) ?? [];
    list.push(cfg);
    configsByScenario.set(cfg.scenarioId, list);
  }

  const scenarioSummaries: ScenarioPublicSummary[] = publishedScenarios
    .map((s) => ({
      slug: s.slug,
      title: s.title,
      summary: s.summary,
      activities: buildActivitiesList(
        configsByScenario.get(s.scenarioId) ?? [],
      ),
    }))
    .filter((s) => s.activities.some((a) => a.available));

  return {
    ok: true,
    unit: {
      slug: unitRow.slug,
      title: unitRow.title,
      summary: unitRow.summary,
      objectives: (unitRow.objectives ?? []) as Objective[],
      materials: unitRow.materials as Material,
      version: unitRow.version,
      scenarios: scenarioSummaries,
    },
  };
}

export async function getPublishedScenario(
  db: DatabaseClient['db'],
  unitSlug: string,
  scenarioSlug: string,
): Promise<
  { ok: true; scenario: ScenarioPublic } | { ok: false; failure: DomainFailure }
> {
  const [row] = await db
    .select({
      scenarioId: scenarios.id,
      slug: scenarios.slug,
      unitSlug: learningUnits.slug,
      title: scenarioVersions.title,
      summary: scenarioVersions.summary,
      objectives: scenarioVersions.objectives,
      context: scenarioVersions.context,
      materials: scenarioVersions.materials,
      version: scenarioVersions.versionNo,
    })
    .from(scenarios)
    .innerJoin(learningUnits, eq(learningUnits.id, scenarios.unitId))
    .innerJoin(
      scenarioVersions,
      eq(scenarioVersions.id, scenarios.publishedVersionId),
    )
    .where(
      and(
        eq(learningUnits.slug, unitSlug),
        eq(scenarios.slug, scenarioSlug),
        isNotNull(learningUnits.publishedVersionId),
        isNotNull(scenarios.publishedVersionId),
      ),
    )
    .limit(1);

  if (!row) {
    return {
      ok: false,
      failure: {
        status: 404,
        code: 'RESOURCE_NOT_FOUND',
        detail: 'Published scenario was not found',
      },
    };
  }

  const configs = await db
    .select({
      activityType: activityConfigurations.activityType,
      enabled: activityConfigurations.enabled,
      publishedVersionId: activityConfigurations.publishedVersionId,
    })
    .from(activityConfigurations)
    .where(eq(activityConfigurations.scenarioId, row.scenarioId));

  const activities = buildActivitiesList(configs);
  if (!activities.some((a) => a.available)) {
    return {
      ok: false,
      failure: {
        status: 404,
        code: 'RESOURCE_NOT_FOUND',
        detail: 'Scenario has no available activities',
      },
    };
  }

  return {
    ok: true,
    scenario: {
      slug: row.slug,
      unitSlug: row.unitSlug,
      title: row.title,
      summary: row.summary,
      objectives: (row.objectives ?? []) as Objective[],
      context: extractPublicContext(row.context),
      materials: (row.materials as Material | null) ?? null,
      version: row.version,
      activities,
    },
  };
}
