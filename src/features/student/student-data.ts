import type {
  ActivityType,
  HistoryPage,
  PublicUnitPage,
  SessionSummary,
  StatisticsView,
  StudentDashboard as StudentDashboardDto,
  UnitPublic,
} from '@/contracts/dto';
import { localeHref } from '@/features/application/locale';
import { m03Client } from '@/features/conversation/api-client';
import {
  activityIdentityKey,
  compareSessionRecency,
  isQualifyingCompletedInteraction,
  sessionIdentityKey,
  summarizeSessionOutcomes,
} from '@/features/dashboard/semantics';
import type {
  StudentActivitySummary,
  StudentAttemptSummary,
  StudentDashboardData,
  StudentLearningUnitView,
  StudentProgressSummary,
} from '@/features/dashboard/types';
import { m02Client } from '@/features/learning-content/api-client';
import { m06Client } from '@/features/results/api-client';

const ACTIVITY_ORDER: readonly ActivityType[] = [
  'conversation',
  'activity',
  'vocab_focus',
];

export interface StudentAvailableActivity {
  key: string;
  unitSlug: string;
  unitTitle: string;
  scenarioSlug: string;
  scenarioTitle: string;
  activityType: ActivityType;
}

/**
 * Flattens currently published and available logical activities. UnitPublic
 * input is already limited to published units/scenarios by the public catalog.
 */
export function collectAvailableActivities(
  units: readonly UnitPublic[],
): StudentAvailableActivity[] {
  const byKey = new Map<string, StudentAvailableActivity>();
  for (const unit of units) {
    for (const scenario of unit.scenarios) {
      for (const activity of scenario.activities) {
        if (!activity.available) continue;
        const key = activityIdentityKey(
          unit.slug,
          scenario.slug,
          activity.activityType,
        );
        if (byKey.has(key)) continue;
        byKey.set(key, {
          key,
          unitSlug: unit.slug,
          unitTitle: unit.title,
          scenarioSlug: scenario.slug,
          scenarioTitle: scenario.title,
          activityType: activity.activityType,
        });
      }
    }
  }
  return [...byKey.values()];
}

export function unavailableStudentProgress(): StudentProgressSummary {
  return {
    status: 'unavailable',
    completedActivities: null,
    totalActivities: null,
    percent: null,
    byUnit: {},
  };
}

function progressPercent(completed: number, total: number): number {
  if (total <= 0) return 0;
  return Math.min(100, Math.round((completed / total) * 100));
}

export function computeStudentLearningProgress(
  units: readonly UnitPublic[],
  sessions: readonly SessionSummary[],
): StudentProgressSummary {
  const available = collectAvailableActivities(units);
  const availableByKey = new Map(available.map((item) => [item.key, item]));
  const completedKeys = new Set<string>();

  for (const session of sessions) {
    if (!isQualifyingCompletedInteraction(session.status)) continue;
    const key = sessionIdentityKey(session);
    if (!availableByKey.has(key)) continue;
    completedKeys.add(key);
  }

  const byUnitEntries: Record<
    string,
    {
      status: 'ready' | 'empty' | 'unavailable';
      completedActivities: number | null;
      totalActivities: number | null;
      percent: number | null;
    }
  > = {};
  for (const unit of units) {
    const unitAvailable = available.filter(
      (item) => item.unitSlug === unit.slug,
    );
    const unitCompleted = unitAvailable.filter((item) =>
      completedKeys.has(item.key),
    ).length;
    const total = unitAvailable.length;
    byUnitEntries[unit.slug] =
      total === 0
        ? {
            status: 'empty',
            completedActivities: 0,
            totalActivities: 0,
            percent: null,
          }
        : {
            status: 'ready',
            completedActivities: Math.min(unitCompleted, total),
            totalActivities: total,
            percent: progressPercent(unitCompleted, total),
          };
  }

  const totalActivities = available.length;
  if (totalActivities === 0) {
    return {
      status: 'empty',
      completedActivities: 0,
      totalActivities: 0,
      percent: null,
      byUnit: byUnitEntries,
    };
  }

  const completedActivities = Math.min(completedKeys.size, totalActivities);
  return {
    status: 'ready',
    completedActivities,
    totalActivities,
    percent: progressPercent(completedActivities, totalActivities),
    byUnit: byUnitEntries,
  };
}

export function buildStudentLearningUnits(
  units: readonly UnitPublic[],
  locale: 'en' | 'id',
): StudentLearningUnitView[] {
  return units.map((unit) => {
    const enabled = new Set<ActivityType>();
    for (const scenario of unit.scenarios) {
      for (const activity of scenario.activities) {
        if (activity.available) enabled.add(activity.activityType);
      }
    }
    return {
      unitSlug: unit.slug,
      unitTitle: unit.title,
      unitSummary: unit.summary,
      scenarioCount: unit.scenarios.length,
      objectivesCount: unit.objectives.length,
      enabledActivities: ACTIVITY_ORDER.filter((type) => enabled.has(type)),
      href: localeHref(`/app/learning/${unit.slug}`, locale),
    };
  });
}

export function selectLatestAttempts(
  sessions: readonly SessionSummary[],
): ReadonlyMap<string, SessionSummary> {
  const sorted = [...sessions].sort(compareSessionRecency);
  const latest = new Map<string, SessionSummary>();
  for (const session of sorted) {
    const key = sessionIdentityKey(session);
    if (!latest.has(key)) latest.set(key, session);
  }
  return latest;
}

export function selectRecentAttempts(
  sessions: readonly SessionSummary[],
  limit = 5,
): SessionSummary[] {
  return [...sessions].sort(compareSessionRecency).slice(0, Math.max(0, limit));
}

export function buildStudentActivityStatisticsList(
  entries: ReadonlyArray<{
    activityType: ActivityType;
    statistics: StatisticsView;
  }>,
): StudentActivitySummary[] {
  const byType = new Map<ActivityType, StatisticsView>();
  for (const entry of entries) {
    if (!byType.has(entry.activityType)) {
      byType.set(entry.activityType, entry.statistics);
    }
  }
  return ACTIVITY_ORDER.map((activityType) => ({
    activityType,
    statistics: byType.get(activityType) ?? {
      status: 'unavailable',
      aggregate: null,
    },
  }));
}

export interface StudentDashboardDataInput {
  locale: 'en' | 'id';
  units: readonly UnitPublic[] | null;
  sessions: readonly SessionSummary[] | null;
  activityStatistics: readonly StudentActivitySummary[] | null;
  states: StudentDashboardData['sectionStates'];
}

function optionalNumber(value: string | null): number | null {
  return value === null ? null : Number(value);
}
/** Maps the bounded server aggregate into the existing dashboard view model. */
export function mapStudentDashboardDto(
  dto: StudentDashboardDto,
  locale: 'en' | 'id',
): StudentDashboardData {
  const byUnit: Record<
    string,
    {
      status: 'ready' | 'empty' | 'unavailable';
      completedActivities: number | null;
      totalActivities: number | null;
      percent: number | null;
    }
  > = {};
  for (const [slug, entry] of Object.entries(dto.progress.byUnit)) {
    byUnit[slug] = {
      status: entry.status,
      completedActivities: optionalNumber(entry.completedActivities),
      totalActivities: optionalNumber(entry.totalActivities),
      percent: entry.percent,
    };
  }
  return {
    progress: {
      status: dto.progress.status,
      completedActivities: optionalNumber(dto.progress.completedActivities),
      totalActivities: optionalNumber(dto.progress.totalActivities),
      percent: dto.progress.percent,
      byUnit,
    },
    learningUnits: dto.learningUnits.map((unit) => ({
      unitSlug: unit.unitSlug,
      unitTitle: unit.unitTitle,
      unitSummary: unit.unitSummary,
      scenarioCount: Number(unit.scenarioCount),
      objectivesCount: Number(unit.objectivesCount),
      enabledActivities: unit.enabledActivities,
      href: localeHref(`/app/learning/${unit.unitSlug}`, locale),
    })),
    activityStatistics: dto.activityStatistics.activities.map((entry) => ({
      activityType: entry.activityType,
      statistics: entry.statistics,
    })),
    recentActivities: dto.recentActivities,
    attemptSummary: {
      sessionCount: Number(dto.attemptSummary.sessionCount),
      scoredCount: Number(dto.attemptSummary.scoredCount),
      withoutScoreCount: Number(dto.attemptSummary.withoutScoreCount),
      pendingCount: Number(dto.attemptSummary.pendingCount),
      withheldCount: Number(dto.attemptSummary.withheldCount),
      pendingOrWithheldCount: Number(dto.attemptSummary.pendingOrWithheldCount),
      failedOrCancelledCount: Number(dto.attemptSummary.failedOrCancelledCount),
    },
    sectionStates: {
      learning: 'ready',
      history: 'ready',
      statistics: 'ready',
    },
  };
}

export async function loadStudentDashboardData(options?: {
  locale: 'en' | 'id';
}): Promise<StudentDashboardData> {
  const dto = await m06Client.getStudentDashboard();
  return mapStudentDashboardDto(dto, options?.locale ?? 'en');
}

export function buildStudentDashboardData(
  input: StudentDashboardDataInput,
): StudentDashboardData {
  const progress =
    input.units !== null && input.sessions !== null
      ? computeStudentLearningProgress(input.units, input.sessions)
      : unavailableStudentProgress();
  const attemptSummary: StudentAttemptSummary | null =
    input.sessions === null
      ? null
      : (() => {
          const counts = summarizeSessionOutcomes(input.sessions);
          return {
            sessionCount: counts.total,
            scoredCount: counts.scored,
            withoutScoreCount: counts.withoutScore,
            pendingCount: counts.pending,
            withheldCount: counts.withheld,
            pendingOrWithheldCount: counts.pendingOrWithheld,
            failedOrCancelledCount: counts.failedOrCancelled,
          };
        })();
  return {
    progress,
    learningUnits:
      input.units === null
        ? []
        : buildStudentLearningUnits(input.units, input.locale),
    activityStatistics: buildStudentActivityStatisticsList(
      input.activityStatistics ?? [],
    ),
    recentActivities:
      input.sessions === null ? [] : selectRecentAttempts(input.sessions, 5),
    attemptSummary,
    sectionStates: input.states,
  };
}

function assertNotAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }
}

export interface StudentHistoryClient {
  listHistory(params: {
    cursor?: string;
    limit?: number;
  }): Promise<HistoryPage>;
}

/**
 * Fetches every own-history page. Any failed or truncated page throws so
 * callers never present partial data as complete progress.
 */
export async function fetchAllStudentHistory(options?: {
  limit?: number;
  signal?: AbortSignal;
  client?: StudentHistoryClient;
}): Promise<SessionSummary[]> {
  const client = options?.client ?? m03Client;
  const limit = Math.min(100, Math.max(1, options?.limit ?? 100));
  const items: SessionSummary[] = [];
  let cursor: string | undefined;
  const seenCursors = new Set<string>();

  for (;;) {
    assertNotAborted(options?.signal);
    const page = await client.listHistory(
      cursor === undefined ? { limit } : { cursor, limit },
    );
    assertNotAborted(options?.signal);
    items.push(...page.items);
    if (!page.pagination.hasMore) return items;
    const next = page.pagination.nextCursor;
    if (!next) {
      throw new Error(
        'History pagination reported more items without a next cursor',
      );
    }
    if (seenCursors.has(next)) {
      throw new Error('History pagination cursor repeated unexpectedly');
    }
    seenCursors.add(next);
    cursor = next;
  }
}

export interface StudentCatalogClient {
  listPublicUnits(params: {
    page: number;
    pageSize: number;
    sort: 'title';
    direction: 'asc';
  }): Promise<PublicUnitPage>;
  getPublicUnit(slug: string): Promise<UnitPublic>;
}

/**
 * Fetches the complete published catalog (all pages plus each unit detail) so
 * denominator calculations never depend on a paginated preview.
 */
export async function fetchAllPublishedUnits(options?: {
  signal?: AbortSignal;
  client?: StudentCatalogClient;
}): Promise<UnitPublic[]> {
  const client = options?.client ?? m02Client;
  const pageSize = 100;
  const summaries: PublicUnitPage['items'] = [];
  let page = 1;
  let total = 0;

  for (;;) {
    assertNotAborted(options?.signal);
    const result = await client.listPublicUnits({
      page,
      pageSize,
      sort: 'title',
      direction: 'asc',
    });
    assertNotAborted(options?.signal);
    summaries.push(...result.items);
    total = Number(result.pagination.total);
    if (result.items.length === 0 || summaries.length >= total) break;
    page += 1;
    if (page > 10_000) {
      throw new Error('Published unit pagination did not terminate');
    }
  }

  if (summaries.length < total) {
    throw new Error('Published unit pagination returned partial data');
  }

  const slugs = [...new Set(summaries.map((item) => item.slug))];
  const details = await Promise.all(
    slugs.map(async (slug) => {
      assertNotAborted(options?.signal);
      const unit = await client.getPublicUnit(slug);
      assertNotAborted(options?.signal);
      return unit;
    }),
  );
  return details;
}
