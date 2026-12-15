import type {
  ActivityType,
  LecturerResultSummary,
  PilotStatistics,
  UnitManagement,
} from '@/contracts/dto';
import { isQualifyingCompletedInteraction } from '@/features/dashboard/semantics';
import type {
  LecturerDashboardData,
  LecturerDashboardSummary,
  LecturerStudentStat,
  LecturerUnitStat,
  StatusCounts,
} from '@/features/dashboard/types';
import { m02Client } from '@/features/learning-content/api-client';
import { m06Client } from '@/features/results/api-client';

const ACTIVITY_ORDER: readonly ActivityType[] = [
  'conversation',
  'activity',
  'vocab_focus',
];

function unavailablePilotStatistics(): PilotStatistics {
  return {
    status: 'unavailable',
    activities: ACTIVITY_ORDER.map((activityType) => ({
      activityType,
      statistics: { status: 'unavailable', aggregate: null },
    })),
  };
}

function compareResultsNewestFirst(
  a: LecturerResultSummary,
  b: LecturerResultSummary,
): number {
  const createdDiff = b.session.status.createdAt.localeCompare(
    a.session.status.createdAt,
  );
  if (createdDiff !== 0) return createdDiff;
  const updatedDiff = b.session.status.updatedAt.localeCompare(
    a.session.status.updatedAt,
  );
  if (updatedDiff !== 0) return updatedDiff;
  return b.session.status.sessionSlug.localeCompare(
    a.session.status.sessionSlug,
  );
}

export interface BuildLecturerDashboardDataInput {
  results: readonly LecturerResultSummary[];
  pilotStatistics: PilotStatistics;
  units: readonly UnitManagement[];
  scenarioCounts?: Readonly<Record<string, number | null>>;
  calculatedAt?: string;
}

export function buildLecturerDashboardData(
  input: BuildLecturerDashboardDataInput,
): LecturerDashboardData {
  const calculatedAt = input.calculatedAt ?? new Date().toISOString();
  const interactionCounts: Record<string, number> = {};
  const assessmentCounts: Record<string, number> = {};
  const breakdown = new Map<ActivityType, { total: number; scored: number }>(
    ACTIVITY_ORDER.map((type) => [type, { total: 0, scored: 0 }]),
  );
  const participantSlugs = new Set<string>();
  let completedInteractionCount = 0;
  let scoredSessionCount = 0;

  interface MutableStudentStat {
    studentSlug: string;
    studentLabel: string;
    sessionCount: number;
    completedInteractionCount: number;
    conversationSessions: number;
    activitySessions: number;
    vocabFocusSessions: number;
    nonScoredSessions: number;
    lastActivityAt: string;
  }
  const studentMap = new Map<string, MutableStudentStat>();
  interface MutableUnitActivity {
    unitSlug: string;
    unitTitle: string;
    sessionCount: number;
    conversationSessions: number;
    activitySessions: number;
    vocabFocusSessions: number;
  }
  const unitActivityMap = new Map<string, MutableUnitActivity>();

  for (const entry of input.results) {
    const { studentSlug, studentName, session } = entry;
    const { status } = session;
    participantSlugs.add(studentSlug);
    interactionCounts[status.interactionStatus] =
      (interactionCounts[status.interactionStatus] ?? 0) + 1;
    if (status.assessmentStatus) {
      assessmentCounts[status.assessmentStatus] =
        (assessmentCounts[status.assessmentStatus] ?? 0) + 1;
    }

    const qualifies = isQualifyingCompletedInteraction(status);
    if (qualifies) completedInteractionCount += 1;
    const scored =
      status.assessmentStatus === 'completed' && session.finalScore !== null;
    if (scored) scoredSessionCount += 1;

    const activityCounts = breakdown.get(status.activityType);
    if (activityCounts) {
      activityCounts.total += 1;
      if (scored) activityCounts.scored += 1;
    }

    const existingStudent = studentMap.get(studentSlug);
    if (existingStudent) {
      existingStudent.studentLabel =
        studentName || existingStudent.studentLabel;
      existingStudent.sessionCount += 1;
      if (qualifies) existingStudent.completedInteractionCount += 1;
      if (status.activityType === 'conversation') {
        existingStudent.conversationSessions += 1;
      } else if (status.activityType === 'activity') {
        existingStudent.activitySessions += 1;
      } else {
        existingStudent.vocabFocusSessions += 1;
      }
      if (!scored) existingStudent.nonScoredSessions += 1;
      const latest = [status.createdAt, status.updatedAt].sort().at(-1);
      if (latest && latest > existingStudent.lastActivityAt) {
        existingStudent.lastActivityAt = latest;
      }
    } else {
      studentMap.set(studentSlug, {
        studentSlug,
        studentLabel: studentName,
        sessionCount: 1,
        completedInteractionCount: qualifies ? 1 : 0,
        conversationSessions: status.activityType === 'conversation' ? 1 : 0,
        activitySessions: status.activityType === 'activity' ? 1 : 0,
        vocabFocusSessions: status.activityType === 'vocab_focus' ? 1 : 0,
        nonScoredSessions: scored ? 0 : 1,
        lastActivityAt: [status.createdAt, status.updatedAt].sort().at(-1)!,
      });
    }

    const existingUnit = unitActivityMap.get(session.unitSlug);
    if (existingUnit) {
      existingUnit.sessionCount += 1;
      if (status.activityType === 'conversation') {
        existingUnit.conversationSessions += 1;
      } else if (status.activityType === 'activity') {
        existingUnit.activitySessions += 1;
      } else {
        existingUnit.vocabFocusSessions += 1;
      }
    } else {
      unitActivityMap.set(session.unitSlug, {
        unitSlug: session.unitSlug,
        unitTitle: session.unitTitle,
        sessionCount: 1,
        conversationSessions: status.activityType === 'conversation' ? 1 : 0,
        activitySessions: status.activityType === 'activity' ? 1 : 0,
        vocabFocusSessions: status.activityType === 'vocab_focus' ? 1 : 0,
      });
    }
  }

  const summary: LecturerDashboardSummary = {
    calculatedAt,
    participantCount: participantSlugs.size,
    totalSessions: input.results.length,
    completedInteractionCount,
    scoredSessionCount,
    statusCounts: {
      interaction: Object.fromEntries(
        Object.entries(interactionCounts).map(([key, value]) => [
          key,
          String(value),
        ]),
      ) as StatusCounts['interaction'],
      assessment: Object.fromEntries(
        Object.entries(assessmentCounts).map(([key, value]) => [
          key,
          String(value),
        ]),
      ) as StatusCounts['assessment'],
    },
    activityBreakdown: ACTIVITY_ORDER.map((activityType) => {
      const counts = breakdown.get(activityType) ?? { total: 0, scored: 0 };
      return {
        activityType,
        sessionCount: String(counts.total),
        scoredSessionCount: String(counts.scored),
      };
    }),
  };

  const unitStatistics: LecturerUnitStat[] = [];
  const seenUnits = new Set<string>();
  for (const unit of input.units) {
    seenUnits.add(unit.slug);
    const activity = unitActivityMap.get(unit.slug);
    const title =
      unit.published?.content.title ??
      unit.draft?.content.title ??
      activity?.unitTitle ??
      unit.slug;
    unitStatistics.push({
      unitSlug: unit.slug,
      unitTitle: title,
      publicationStatus: unit.status,
      scenarioCount: input.scenarioCounts?.[unit.slug] ?? null,
      sessionCount: activity?.sessionCount ?? 0,
      conversationSessions: activity?.conversationSessions ?? 0,
      activitySessions: activity?.activitySessions ?? 0,
      vocabFocusSessions: activity?.vocabFocusSessions ?? 0,
      href: `/admin/learning/${unit.slug}`,
    });
  }
  for (const activity of unitActivityMap.values()) {
    if (seenUnits.has(activity.unitSlug)) continue;
    unitStatistics.push({
      unitSlug: activity.unitSlug,
      unitTitle: activity.unitTitle,
      publicationStatus: 'unavailable',
      scenarioCount: null,
      sessionCount: activity.sessionCount,
      conversationSessions: activity.conversationSessions,
      activitySessions: activity.activitySessions,
      vocabFocusSessions: activity.vocabFocusSessions,
      href: `/admin/learning/${activity.unitSlug}`,
    });
  }

  const studentStatistics: LecturerStudentStat[] = [...studentMap.values()]
    .map((student) => ({ ...student }))
    .sort((a, b) => b.lastActivityAt.localeCompare(a.lastActivityAt));
  const recentActivities = [...input.results]
    .sort(compareResultsNewestFirst)
    .slice(0, 5);

  return {
    calculatedAt,
    summary,
    activityStatistics: input.pilotStatistics,
    unitStatistics,
    studentStatistics,
    recentActivities,
  };
}

export async function fetchAllLecturerResults(): Promise<
  LecturerResultSummary[]
> {
  const pageSize = 100;
  const items: LecturerResultSummary[] = [];
  let page = 1;
  let total = 0;
  for (;;) {
    const result = await m06Client.listResults({
      page,
      pageSize,
      sort: 'createdAt',
      direction: 'desc',
    });
    items.push(...result.items);
    total = Number(result.pagination.total);
    if (items.length >= total) return items;
    if (result.items.length === 0) {
      throw new Error('Lecturer results pagination returned partial data');
    }
    page += 1;
    if (page > 10_000) {
      throw new Error('Lecturer results pagination did not terminate');
    }
  }
}

async function fetchAllManagementUnits(): Promise<UnitManagement[]> {
  const pageSize = 100;
  const units: UnitManagement[] = [];
  let page = 1;
  let total = 0;
  for (;;) {
    const result = await m02Client.listUnits({ page, pageSize });
    units.push(...result.items);
    total = Number(result.pagination.total);
    if (units.length >= total) return units;
    if (result.items.length === 0) {
      throw new Error('Unit management pagination returned partial data');
    }
    page += 1;
    if (page > 10_000) {
      throw new Error('Unit management pagination did not terminate');
    }
  }
}

export async function loadLecturerDashboardData(): Promise<LecturerDashboardData> {
  const [results, pilotStatistics, units] = await Promise.all([
    fetchAllLecturerResults(),
    m06Client.getPilotStatistics().catch(unavailablePilotStatistics),
    fetchAllManagementUnits().catch(() => [] as UnitManagement[]),
  ]);

  const scenarioCountEntries = await Promise.all(
    units.map(async (unit) => {
      try {
        const page = await m02Client.listScenarios(unit.slug, {
          page: 1,
          pageSize: 1,
        });
        return [unit.slug, Number(page.pagination.total)] as const;
      } catch {
        return [unit.slug, null] as const;
      }
    }),
  );
  const scenarioCounts: Record<string, number | null> = {};
  for (const [slug, count] of scenarioCountEntries) {
    scenarioCounts[slug] = count;
  }

  return buildLecturerDashboardData({
    results,
    pilotStatistics,
    units,
    scenarioCounts,
  });
}
