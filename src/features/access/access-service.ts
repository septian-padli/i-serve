import { createHash } from 'node:crypto';
import type {
  AccessBanner,
  AccessResult,
  AccessScenario,
  AccessSnapshot,
  AccessUnit,
} from '@/contracts/dto';
import type { Profile } from '@/contracts/dto/profile';
import type { StudentCatalogQuery } from '@/features/learning-content/catalog-query';
import { computeCatalogCollectionRevision } from '@/features/learning-content/catalog-revision';
import { selectPublishedUnitCards } from '@/features/learning-content/student-catalog';
import {
  and,
  eq,
  inArray,
  isNotNull,
  or,
  type DatabaseClient,
} from '@/infrastructure/database/client';
import {
  activityConfigurations,
  assessmentResults,
  banners,
  learningUnits,
  learningUnitVersions,
  practiceSessions,
  scenarioVersions,
  scenarios,
} from '@/infrastructure/database/schema';

const ACTIVITY_ORDER = ['conversation', 'activity', 'vocab_focus'] as const;

function hashRevision(parts: ReadonlyArray<unknown>): string {
  return createHash('sha256')
    .update(JSON.stringify(parts))
    .digest('base64url')
    .slice(0, 32);
}

function availabilityList(
  configs: ReadonlyArray<{
    activityType: string;
    enabled: boolean;
    publishedVersionId: string | null;
  }>,
): Array<[string, boolean]> {
  const byType = new Map(
    configs.map((cfg) => [
      cfg.activityType,
      Boolean(cfg.enabled && cfg.publishedVersionId !== null),
    ]),
  );
  return ACTIVITY_ORDER.map((activityType) => [
    activityType,
    byType.get(activityType) ?? false,
  ]);
}

export interface AccessRequestParams {
  readonly unitSlugs: readonly string[];
  readonly scenarios: readonly {
    readonly unitSlug: string;
    readonly scenarioSlug: string;
  }[];
  readonly bannerIds: readonly string[];
  readonly resultSlugs: readonly string[];
  readonly catalog?: StudentCatalogQuery | null;
}

interface ScenarioRef {
  readonly unitSlug: string;
  readonly scenarioSlug: string;
}

interface ActivityConfigRow {
  activityType: string;
  enabled: boolean;
  publishedVersionId: string | null;
}

interface LoadedScenario {
  scenarioId: string;
  unitId: string;
  slug: string;
  versionNo: number;
  configs: ActivityConfigRow[];
}

interface ContentAccess {
  units: AccessUnit[];
  scenarios: AccessScenario[];
}

function uniqueScenarioRefs(refs: readonly ScenarioRef[]): ScenarioRef[] {
  return [
    ...new Map(
      refs.map((ref) => [`${ref.unitSlug}/${ref.scenarioSlug}`, ref]),
    ).values(),
  ].sort((a, b) =>
    `${a.unitSlug}/${a.scenarioSlug}`.localeCompare(
      `${b.unitSlug}/${b.scenarioSlug}`,
    ),
  );
}

/**
 * Loads every published unit/scenario/configuration row needed by the unit and
 * scenario groups once per request, instead of repeating the shared lookups in
 * each group. Returns availability and opaque revisions identical to the
 * former per-group queries.
 */
async function getContentAccess(
  db: DatabaseClient['db'],
  unitSlugs: readonly string[],
  refs: readonly ScenarioRef[],
): Promise<ContentAccess> {
  if (unitSlugs.length === 0 && refs.length === 0) {
    return { units: [], scenarios: [] };
  }
  const uniqueRefs = uniqueScenarioRefs(refs);
  const scenarioSlugs = [...new Set(uniqueRefs.map((ref) => ref.scenarioSlug))];
  const allUnitSlugs = [
    ...new Set([...unitSlugs, ...uniqueRefs.map((ref) => ref.unitSlug)]),
  ];

  const unitRows = await db
    .select({
      unitId: learningUnits.id,
      slug: learningUnits.slug,
      versionNo: learningUnitVersions.versionNo,
    })
    .from(learningUnits)
    .innerJoin(
      learningUnitVersions,
      eq(learningUnitVersions.id, learningUnits.publishedVersionId),
    )
    .where(
      and(
        inArray(learningUnits.slug, allUnitSlugs),
        isNotNull(learningUnits.publishedVersionId),
      ),
    );
  const unitsBySlug = new Map(unitRows.map((row) => [row.slug, row]));
  const unitsById = new Map(unitRows.map((row) => [row.unitId, row]));
  const requestedUnitIds = [
    ...new Set(
      unitSlugs.flatMap((slug) => {
        const row = unitsBySlug.get(slug);
        return row ? [row.unitId] : [];
      }),
    ),
  ];

  // A unit request needs every scenario of its units; a scenario request needs
  // only the named scenario slugs. Scope the shared query to that union so a
  // scenario-only request never reads a whole unit's scenarios.
  const scenarioScope =
    scenarioSlugs.length === 0
      ? undefined
      : requestedUnitIds.length > 0
        ? or(
            inArray(scenarios.unitId, requestedUnitIds),
            inArray(scenarios.slug, [...scenarioSlugs]),
          )
        : inArray(scenarios.slug, [...scenarioSlugs]);
  const scenarioRows =
    unitRows.length === 0
      ? []
      : await db
          .select({
            scenarioId: scenarios.id,
            unitId: scenarios.unitId,
            slug: scenarios.slug,
            versionNo: scenarioVersions.versionNo,
            activityType: activityConfigurations.activityType,
            enabled: activityConfigurations.enabled,
            publishedVersionId: activityConfigurations.publishedVersionId,
          })
          .from(scenarios)
          .innerJoin(
            scenarioVersions,
            eq(scenarioVersions.id, scenarios.publishedVersionId),
          )
          .leftJoin(
            activityConfigurations,
            eq(activityConfigurations.scenarioId, scenarios.id),
          )
          .where(
            and(
              inArray(
                scenarios.unitId,
                unitRows.map((row) => row.unitId),
              ),
              isNotNull(scenarios.publishedVersionId),
              scenarioScope,
            ),
          );

  const loadedScenarios = new Map<string, LoadedScenario>();
  for (const row of scenarioRows) {
    let scenario = loadedScenarios.get(row.scenarioId);
    if (!scenario) {
      scenario = {
        scenarioId: row.scenarioId,
        unitId: row.unitId,
        slug: row.slug,
        versionNo: row.versionNo,
        configs: [],
      };
      loadedScenarios.set(row.scenarioId, scenario);
    }
    if (row.activityType !== null) {
      scenario.configs.push({
        activityType: row.activityType,
        enabled: row.enabled === true,
        publishedVersionId: row.publishedVersionId,
      });
    }
  }
  const scenariosByUnitId = new Map<string, LoadedScenario[]>();
  const scenariosByRef = new Map<string, LoadedScenario>();
  for (const scenario of loadedScenarios.values()) {
    const list = scenariosByUnitId.get(scenario.unitId) ?? [];
    list.push(scenario);
    scenariosByUnitId.set(scenario.unitId, list);
    const unit = unitsById.get(scenario.unitId);
    if (unit) {
      scenariosByRef.set(`${unit.slug}/${scenario.slug}`, scenario);
    }
  }

  const units = [...unitSlugs].sort().map((slug) => {
    const row = unitsBySlug.get(slug);
    if (!row) return { slug, available: false, revision: null };
    const visibleScenarios = (scenariosByUnitId.get(row.unitId) ?? [])
      .map((scenario) => {
        const activities = availabilityList(scenario.configs);
        return {
          slug: scenario.slug,
          version: scenario.versionNo,
          activities,
          visible: activities.some(([, available]) => available),
        };
      })
      .filter((scenario) => scenario.visible)
      .sort((a, b) => a.slug.localeCompare(b.slug));
    const revision = hashRevision([
      'unit',
      slug,
      row.versionNo,
      visibleScenarios.map((s) => [s.slug, s.version, s.activities]),
    ]);
    return { slug, available: true, revision };
  });

  const scenariosAccess = uniqueRefs.map((ref) => {
    const row = scenariosByRef.get(`${ref.unitSlug}/${ref.scenarioSlug}`);
    const unit = row ? unitsById.get(row.unitId) : undefined;
    if (!row || !unit) {
      return {
        unitSlug: ref.unitSlug,
        slug: ref.scenarioSlug,
        available: false,
        revision: null,
      };
    }
    const activities = availabilityList(row.configs);
    if (!activities.some(([, available]) => available)) {
      return {
        unitSlug: ref.unitSlug,
        slug: ref.scenarioSlug,
        available: false,
        revision: null,
      };
    }
    return {
      unitSlug: ref.unitSlug,
      slug: ref.scenarioSlug,
      available: true,
      revision: hashRevision([
        'scenario',
        ref.unitSlug,
        ref.scenarioSlug,
        unit.versionNo,
        row.versionNo,
        activities,
      ]),
    };
  });

  return { units, scenarios: scenariosAccess };
}

export async function getAccessSnapshot(
  db: DatabaseClient['db'],
  profile: Profile,
  profileId: string,
  params: AccessRequestParams,
): Promise<AccessSnapshot> {
  const catalogQuery = params.catalog ?? null;
  const [content, catalogPage, bannersAccess, results] = await Promise.all([
    getContentAccess(db, params.unitSlugs, params.scenarios),
    catalogQuery
      ? selectPublishedUnitCards(db, catalogQuery)
      : Promise.resolve(null),
    getBannerAccess(db, params.bannerIds),
    getResultAccess(db, profile, profileId, params.resultSlugs),
  ]);
  const catalog =
    catalogQuery && catalogPage
      ? {
          revision: computeCatalogCollectionRevision(
            catalogQuery,
            catalogPage.items,
            catalogPage.total,
          ),
        }
      : null;
  return {
    scope: { profileSlug: profile.slug, role: profile.role },
    units: content.units,
    scenarios: content.scenarios,
    banners: bannersAccess,
    results,
    ...(catalog ? { catalog } : {}),
  };
}

async function getBannerAccess(
  db: DatabaseClient['db'],
  ids: readonly string[],
): Promise<AccessBanner[]> {
  if (ids.length === 0) return [];
  const rows = await db
    .select({ id: banners.id })
    .from(banners)
    .where(and(inArray(banners.id, [...ids]), eq(banners.isActive, true)));
  const active = new Set(rows.map((row) => row.id));
  return [...ids].sort().map((id) => ({ id, available: active.has(id) }));
}

function isFinalizedSummary(
  interactionStatus: string,
  activityType: string,
  assessmentStatus: string | null,
): boolean {
  if (interactionStatus !== 'finished') return false;
  if (assessmentStatus === 'completed') return true;
  return activityType === 'vocab_focus' && assessmentStatus === null;
}

async function getResultAccess(
  db: DatabaseClient['db'],
  profile: Profile,
  profileId: string,
  slugs: readonly string[],
): Promise<AccessResult[]> {
  if (slugs.length === 0) return [];
  const rows = await db
    .select({
      sessionSlug: practiceSessions.slug,
      studentId: practiceSessions.studentId,
      activityType: practiceSessions.activityType,
      interactionStatus: practiceSessions.interactionStatus,
      stateRevision: practiceSessions.stateRevision,
      updatedAt: practiceSessions.updatedAt,
      assessmentStatus: assessmentResults.status,
      finalScore: assessmentResults.finalScore,
      assessmentUpdatedAt: assessmentResults.updatedAt,
    })
    .from(practiceSessions)
    .leftJoin(
      assessmentResults,
      eq(assessmentResults.sessionId, practiceSessions.id),
    )
    .where(inArray(practiceSessions.slug, [...slugs]));
  const bySlug = new Map(rows.map((row) => [row.sessionSlug, row]));
  return [...slugs].sort().map((sessionSlug) => {
    const row = bySlug.get(sessionSlug);
    // Student ownership is enforced here; lecturer access requires active
    // lecturer profile (already enforced by the route guard). Unknown and
    // unauthorized requests return the same opaque denial shape.
    const owned = row
      ? profile.role === 'lecturer' || row.studentId === profileId
      : false;
    if (!row || !owned) {
      return {
        sessionSlug,
        available: false,
        finalized: false,
        revision: null,
      };
    }
    const finalized = isFinalizedSummary(
      row.interactionStatus,
      row.activityType,
      row.assessmentStatus,
    );
    const revision = hashRevision([
      'result',
      sessionSlug,
      row.interactionStatus,
      String(row.stateRevision),
      row.updatedAt.toISOString(),
      row.assessmentStatus,
      row.finalScore,
      row.assessmentUpdatedAt?.toISOString() ?? null,
    ]);
    return { sessionSlug, available: true, finalized, revision };
  });
}
