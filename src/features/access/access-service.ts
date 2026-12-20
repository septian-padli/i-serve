import { createHash } from 'node:crypto';
import type {
  AccessBanner,
  AccessResult,
  AccessScenario,
  AccessSnapshot,
  AccessUnit,
} from '@/contracts/dto';
import type { Profile } from '@/contracts/dto/profile';
import {
  and,
  eq,
  inArray,
  isNotNull,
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
}

export async function getAccessSnapshot(
  db: DatabaseClient['db'],
  profile: Profile,
  profileId: string,
  params: AccessRequestParams,
): Promise<AccessSnapshot> {
  const units = await getUnitAccess(db, params.unitSlugs);
  const scenariosAccess = await getScenarioAccess(db, params.scenarios);
  const bannersAccess = await getBannerAccess(db, params.bannerIds);
  const results = await getResultAccess(db, profile, profileId, params.resultSlugs);
  return {
    scope: { profileSlug: profile.slug, role: profile.role },
    units,
    scenarios: scenariosAccess,
    banners: bannersAccess,
    results,
  };
}

async function getUnitAccess(
  db: DatabaseClient['db'],
  slugs: readonly string[],
): Promise<AccessUnit[]> {
  if (slugs.length === 0) return [];
  const rows = await db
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
        inArray(learningUnits.slug, [...slugs]),
        isNotNull(learningUnits.publishedVersionId),
      ),
    );
  const bySlug = new Map(rows.map((row) => [row.slug, row]));
  const unitIds = rows.map((row) => row.unitId);
  const scenarioRows =
    unitIds.length > 0
      ? await db
          .select({
            scenarioId: scenarios.id,
            unitId: scenarios.unitId,
            slug: scenarios.slug,
            versionNo: scenarioVersions.versionNo,
          })
          .from(scenarios)
          .innerJoin(
            scenarioVersions,
            eq(scenarioVersions.id, scenarios.publishedVersionId),
          )
          .where(
            and(
              inArray(scenarios.unitId, unitIds),
              isNotNull(scenarios.publishedVersionId),
            ),
          )
      : [];
  const scenarioIds = scenarioRows.map((row) => row.scenarioId);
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
  const scenariosByUnit = new Map<string, typeof scenarioRows>();
  for (const row of scenarioRows) {
    const list = scenariosByUnit.get(row.unitId) ?? [];
    list.push(row);
    scenariosByUnit.set(row.unitId, list);
  }
  return [...slugs].sort().map((slug) => {
    const row = bySlug.get(slug);
    if (!row) return { slug, available: false, revision: null };
    const visibleScenarios = (scenariosByUnit.get(row.unitId) ?? [])
      .map((scenario) => {
        const activities = availabilityList(
          configsByScenario.get(scenario.scenarioId) ?? [],
        );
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
}

async function getScenarioAccess(
  db: DatabaseClient['db'],
  refs: readonly {
    readonly unitSlug: string;
    readonly scenarioSlug: string;
  }[],
): Promise<AccessScenario[]> {
  if (refs.length === 0) return [];
  const uniqueRefs = [
    ...new Map(
      refs.map((ref) => [`${ref.unitSlug}/${ref.scenarioSlug}`, ref]),
    ).values(),
  ].sort((a, b) =>
    `${a.unitSlug}/${a.scenarioSlug}`.localeCompare(
      `${b.unitSlug}/${b.scenarioSlug}`,
    ),
  );
  const unitSlugs = [...new Set(uniqueRefs.map((r) => r.unitSlug))];
  const scenarioSlugs = [...new Set(uniqueRefs.map((r) => r.scenarioSlug))];
  const rows = await db
    .select({
      scenarioId: scenarios.id,
      scenarioSlug: scenarios.slug,
      unitSlug: learningUnits.slug,
      unitVersionNo: learningUnitVersions.versionNo,
      scenarioVersionNo: scenarioVersions.versionNo,
    })
    .from(scenarios)
    .innerJoin(learningUnits, eq(scenarios.unitId, learningUnits.id))
    .innerJoin(
      learningUnitVersions,
      eq(learningUnitVersions.id, learningUnits.publishedVersionId),
    )
    .innerJoin(
      scenarioVersions,
      eq(scenarioVersions.id, scenarios.publishedVersionId),
    )
    .where(
      and(
        inArray(learningUnits.slug, unitSlugs),
        inArray(scenarios.slug, scenarioSlugs),
        isNotNull(learningUnits.publishedVersionId),
        isNotNull(scenarios.publishedVersionId),
      ),
    );
  const byRef = new Map(
    rows.map((row) => [`${row.unitSlug}/${row.scenarioSlug}`, row]),
  );
  const scenarioIds = rows.map((row) => row.scenarioId);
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
  return uniqueRefs.map((ref) => {
    const row = byRef.get(`${ref.unitSlug}/${ref.scenarioSlug}`);
    if (!row) {
      return {
        unitSlug: ref.unitSlug,
        slug: ref.scenarioSlug,
        available: false,
        revision: null,
      };
    }
    const activities = availabilityList(
      configsByScenario.get(row.scenarioId) ?? [],
    );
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
        row.unitVersionNo,
        row.scenarioVersionNo,
        activities,
      ]),
    };
  });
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
  return [...ids]
    .sort()
    .map((id) => ({ id, available: active.has(id) }));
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
