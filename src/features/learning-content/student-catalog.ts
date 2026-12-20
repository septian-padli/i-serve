import { sql, type SQL } from 'drizzle-orm';
import type {
  ActivityAvailability,
  Material,
  Objective,
  PublicContext,
  PublicUnitPage,
  ScenarioPublic,
  ScenarioPublicSummary,
  UnitCard,
  UnitCardPage,
  UnitPublic,
  UnitPublicSummary,
} from '../../contracts/dto';
import {
  and,
  asc,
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
import {
  normalizeCatalogSearch,
  type StudentCatalogQuery,
} from './catalog-query';
import { computeCatalogCollectionRevision } from './catalog-revision';
import { parseOffsetPagination, type DomainFailure } from './http';

const ACTIVITY_ORDER: ReadonlyArray<ActivityAvailability['activityType']> = [
  'conversation',
  'activity',
  'vocab_focus',
];

const MAX_CARD_OBJECTIVES = 2;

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

export type CatalogView = 'default' | 'card';

export function parseCatalogView(
  searchParams: URLSearchParams,
): { ok: true; view: CatalogView } | { ok: false; failure: DomainFailure } {
  const raw = searchParams.get('view');
  if (raw === null || raw === 'card') {
    return { ok: true, view: raw === 'card' ? 'card' : 'default' };
  }
  return {
    ok: false,
    failure: {
      status: 400,
      code: 'VALIDATION_FAILED',
      detail: 'view must be one of: card',
    },
  };
}

type CatalogQueryOutcome =
  | { ok: true; query: StudentCatalogQuery }
  | { ok: false; failure: DomainFailure };

function parseCatalogQuery(searchParams: URLSearchParams): CatalogQueryOutcome {
  const paginationResult = parseOffsetPagination(searchParams);
  if (!paginationResult.ok) return paginationResult;
  const { page, pageSize } = paginationResult.pagination;

  const sort = searchParams.get('sort') ?? 'title';
  if (sort !== 'title' && sort !== 'slug') {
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
  if (direction !== 'asc' && direction !== 'desc') {
    return {
      ok: false,
      failure: {
        status: 400,
        code: 'VALIDATION_FAILED',
        detail: 'direction must be asc or desc',
      },
    };
  }

  return {
    ok: true,
    query: {
      page,
      pageSize,
      sort,
      direction,
      search: normalizeCatalogSearch(searchParams.get('search') ?? ''),
    },
  };
}

/**
 * Bound OFFSET value. Pages beyond the safe integer range cannot match any
 * row, so clamp instead of binding Infinity while keeping the total exact.
 */
function catalogOffset(query: StudentCatalogQuery): number {
  const offset = (query.page - 1) * query.pageSize;
  return Number.isSafeInteger(offset) ? offset : Number.MAX_SAFE_INTEGER;
}

/**
 * Literal substring search over the same fields as the former in-memory
 * filter. `strpos` treats `%`, `_` and backslashes literally and matches an
 * empty needle everywhere, preserving `String#includes` semantics with a
 * bound parameter (never interpolated SQL).
 */
function catalogSearchCondition(search: string): SQL {
  if (search.length === 0) return sql``;
  return sql`AND (
      strpos(lower(v.title), ${search}) > 0
      OR strpos(lower(u.slug), ${search}) > 0
      OR strpos(lower(coalesce(v.summary, '')), ${search}) > 0
    )`;
}

function catalogOrderBy(query: StudentCatalogQuery): SQL {
  const primary = query.sort === 'slug' ? sql`slug` : sql`title`;
  const secondary = query.sort === 'slug' ? sql`title` : sql`slug`;
  const direction = query.direction === 'desc' ? sql` DESC` : sql` ASC`;
  // unit_id is unique, so equal visible fields still have a deterministic order.
  return sql`${primary}${direction}, ${secondary} ASC, unit_id ASC`;
}

function catalogOuterOrderBy(query: StudentCatalogQuery): SQL {
  const primary = query.sort === 'slug' ? sql`p.slug` : sql`p.title`;
  const secondary = query.sort === 'slug' ? sql`p.title` : sql`p.slug`;
  const direction = query.direction === 'desc' ? sql` DESC` : sql` ASC`;
  return sql`${primary}${direction} NULLS LAST, ${secondary} ASC NULLS LAST, p.unit_id ASC NULLS LAST`;
}

/**
 * One CTE computes the eligible/search-filtered set once, its exact total and
 * the requested page. Callers join `total` to `paged`, so an empty or
 * out-of-range page still returns the correct total in a single statement.
 */
function catalogFilteredCte(query: StudentCatalogQuery): SQL {
  return sql`filtered AS (
      SELECT
        u.id AS unit_id,
        u.slug,
        v.title,
        v.summary,
        v.objectives,
        v.version_no
      FROM app.learning_units u
      JOIN app.learning_unit_versions v ON v.id = u.published_version_id
      WHERE u.published_version_id IS NOT NULL
        AND EXISTS (
          SELECT 1
          FROM app.scenarios s
          JOIN app.activity_configurations ac ON ac.scenario_id = s.id
          WHERE s.unit_id = u.id
            AND s.published_version_id IS NOT NULL
            AND ac.enabled = TRUE
            AND ac.published_version_id IS NOT NULL
        )
        ${catalogSearchCondition(query.search)}
    ),
    total AS (SELECT count(*)::text AS total FROM filtered),
    paged AS (
      SELECT * FROM filtered
      ORDER BY ${catalogOrderBy(query)}
      OFFSET ${catalogOffset(query)} LIMIT ${query.pageSize}
    )`;
}

type CatalogSummaryRow = {
  total: string;
  slug: string | null;
  title: string | null;
  summary: string | null;
};

type CatalogCardRow = CatalogSummaryRow & {
  version_no: number | null;
  scenario_count: number | null;
  available_activities: string[] | null;
  objectives: unknown;
  objective_count: number | null;
};

export function buildPublishedUnitSummaryQuery(
  query: StudentCatalogQuery,
): SQL {
  return sql`
    WITH ${catalogFilteredCte(query)}
    SELECT t.total, p.slug, p.title, p.summary
    FROM total t
    LEFT JOIN paged p ON TRUE
    ORDER BY ${catalogOuterOrderBy(query)}
  `;
}

async function selectPublishedUnitSummaries(
  db: DatabaseClient['db'],
  query: StudentCatalogQuery,
): Promise<{ items: UnitPublicSummary[]; total: number }> {
  const rows = await db.execute<CatalogSummaryRow>(
    buildPublishedUnitSummaryQuery(query),
  );

  const items: UnitPublicSummary[] = [];
  for (const row of rows) {
    if (row.slug === null || row.title === null) continue;
    items.push({ slug: row.slug, title: row.title, summary: row.summary });
  }
  return { items, total: Number(rows[0]?.total ?? '0') };
}

function parseObjectivePreview(raw: unknown): Objective[] {
  if (!Array.isArray(raw)) return [];
  const objectives: Objective[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const record = entry as Record<string, unknown>;
    if (typeof record.key !== 'string' || typeof record.text !== 'string') {
      continue;
    }
    objectives.push({ key: record.key, text: record.text });
    if (objectives.length === MAX_CARD_OBJECTIVES) break;
  }
  return objectives;
}

function orderAvailableActivities(
  types: readonly string[],
): ActivityAvailability['activityType'][] {
  const present = new Set(types);
  return ACTIVITY_ORDER.filter((activityType) => present.has(activityType));
}

/**
 * Page-scoped card projection. Eligibility, search, sort, offset/limit and the
 * total run in one statement; the metadata subqueries are correlated to the
 * already-limited page rows, so statement count and work do not grow per card.
 */
export function buildPublishedUnitCardQuery(
  query: StudentCatalogQuery,
): SQL {
  return sql`
    WITH ${catalogFilteredCte(query)}
    SELECT
      t.total,
      p.slug,
      p.title,
      p.summary,
      p.version_no,
      (
        SELECT count(*)::int
        FROM app.scenarios s
        WHERE s.unit_id = p.unit_id
          AND s.published_version_id IS NOT NULL
          AND EXISTS (
            SELECT 1
            FROM app.activity_configurations ac
            WHERE ac.scenario_id = s.id
              AND ac.enabled = TRUE
              AND ac.published_version_id IS NOT NULL
          )
      ) AS scenario_count,
      (
        SELECT coalesce(array_agg(DISTINCT ac.activity_type), '{}'::text[])
        FROM app.scenarios s
        JOIN app.activity_configurations ac ON ac.scenario_id = s.id
        WHERE s.unit_id = p.unit_id
          AND s.published_version_id IS NOT NULL
          AND ac.enabled = TRUE
          AND ac.published_version_id IS NOT NULL
      ) AS available_activities,
      (
        SELECT coalesce(jsonb_agg(entry.elem ORDER BY entry.ord), '[]'::jsonb)
        FROM jsonb_array_elements(p.objectives) WITH ORDINALITY
          AS entry(elem, ord)
        WHERE entry.ord <= ${MAX_CARD_OBJECTIVES}
      ) AS objectives,
      jsonb_array_length(p.objectives) AS objective_count
    FROM total t
    LEFT JOIN paged p ON TRUE
    ORDER BY ${catalogOuterOrderBy(query)}
  `;
}

export async function selectPublishedUnitCards(
  db: DatabaseClient['db'],
  query: StudentCatalogQuery,
): Promise<{ items: UnitCard[]; total: number }> {
  const rows = await db.execute<CatalogCardRow>(
    buildPublishedUnitCardQuery(query),
  );

  const items: UnitCard[] = [];
  for (const row of rows) {
    if (row.slug === null || row.title === null || row.version_no === null) {
      continue;
    }
    items.push({
      slug: row.slug,
      title: row.title,
      summary: row.summary,
      objectives: parseObjectivePreview(row.objectives),
      objectiveCount: row.objective_count ?? 0,
      scenarioCount: row.scenario_count ?? 0,
      availableActivities: orderAvailableActivities(
        row.available_activities ?? [],
      ),
      version: row.version_no,
    });
  }
  return { items, total: Number(rows[0]?.total ?? '0') };
}

export async function listPublishedUnits(
  db: DatabaseClient['db'],
  searchParams: URLSearchParams,
): Promise<
  { ok: true; page: PublicUnitPage } | { ok: false; failure: DomainFailure }
> {
  const parsed = parseCatalogQuery(searchParams);
  if (!parsed.ok) return parsed;
  const { items, total } = await selectPublishedUnitSummaries(db, parsed.query);
  return {
    ok: true,
    page: {
      items,
      pagination: {
        page: parsed.query.page,
        pageSize: parsed.query.pageSize,
        total: String(total),
      },
    },
  };
}

export async function listPublishedUnitCards(
  db: DatabaseClient['db'],
  searchParams: URLSearchParams,
): Promise<
  { ok: true; page: UnitCardPage } | { ok: false; failure: DomainFailure }
> {
  const parsed = parseCatalogQuery(searchParams);
  if (!parsed.ok) return parsed;
  const { items, total } = await selectPublishedUnitCards(db, parsed.query);
  return {
    ok: true,
    page: {
      items,
      pagination: {
        page: parsed.query.page,
        pageSize: parsed.query.pageSize,
        total: String(total),
      },
      revision: computeCatalogCollectionRevision(parsed.query, items, total),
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
