import type {
  ActivityType,
  LecturerDashboard as LecturerDashboardDto,
  LecturerResultSummary,
  PilotStatistics,
  UnitManagement,
} from '@/contracts/dto';
import { isQualifyingCompletedInteraction } from '@/features/dashboard/semantics';
import type {
  LecturerCefrBucket,
  LecturerDailyTrendPoint,
  LecturerDashboardData,
  LecturerDashboardSummary,
  LecturerStudentStat,
  LecturerUnitStat,
  LecturerWorkspaceSummary,
  StatusCounts,
} from '@/features/dashboard/types';
import { m06Client } from '@/features/results/api-client';

const ACTIVITY_ORDER: readonly ActivityType[] = [
  'conversation',
  'activity',
  'vocab_focus',
];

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
  cefrDistribution?: readonly LecturerCefrBucket[];
  workspaceSummary?: Partial<LecturerWorkspaceSummary>;
  calculatedAt?: string;
}

const DAILY_TREND_LIMIT = 90;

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

  const dailyTrendMap = new Map<
    string,
    {
      date: string;
      totalSessions: number;
      conversationSessions: number;
      activitySessions: number;
      vocabFocusSessions: number;
      completedInteractions: number;
    }
  >();

  for (const entry of input.results) {
    const { status } = entry.session;
    const dateKey = status.createdAt.slice(0, 10);
    const qualifies = isQualifyingCompletedInteraction(status);
    const existingDay = dailyTrendMap.get(dateKey) ?? {
      date: dateKey,
      totalSessions: 0,
      conversationSessions: 0,
      activitySessions: 0,
      vocabFocusSessions: 0,
      completedInteractions: 0,
    };
    existingDay.totalSessions += 1;
    if (status.activityType === 'conversation') {
      existingDay.conversationSessions += 1;
    } else if (status.activityType === 'activity') {
      existingDay.activitySessions += 1;
    } else {
      existingDay.vocabFocusSessions += 1;
    }
    if (qualifies) existingDay.completedInteractions += 1;
    dailyTrendMap.set(dateKey, existingDay);
  }

  const allDailyTrend: LecturerDailyTrendPoint[] = [
    ...dailyTrendMap.values(),
  ].sort((a, b) => a.date.localeCompare(b.date));
  const dailyActivityTrend =
    allDailyTrend.length > DAILY_TREND_LIMIT
      ? allDailyTrend.slice(-DAILY_TREND_LIMIT)
      : allDailyTrend;

  const publishedUnits = input.units.filter(
    (unit) => unit.status === 'published',
  ).length;
  const draftUnits = input.units.filter(
    (unit) => unit.status === 'draft',
  ).length;
  const totalScenarioCount = Object.values(
    input.scenarioCounts ?? {},
  ).reduce<number>((sum, value) => sum + (value ?? 0), 0);
  const workspaceSummary: LecturerWorkspaceSummary = {
    activeStudents:
      input.workspaceSummary?.activeStudents ?? participantSlugs.size,
    inactiveStudents: input.workspaceSummary?.inactiveStudents ?? 0,
    activeLecturers: input.workspaceSummary?.activeLecturers ?? 1,
    pendingInvitations: input.workspaceSummary?.pendingInvitations ?? 0,
    publishedUnits: input.workspaceSummary?.publishedUnits ?? publishedUnits,
    draftUnits: input.workspaceSummary?.draftUnits ?? draftUnits,
    publishedScenarios:
      input.workspaceSummary?.publishedScenarios ?? totalScenarioCount,
    draftScenarios: input.workspaceSummary?.draftScenarios ?? 0,
    activeBanners: input.workspaceSummary?.activeBanners ?? 0,
    totalBanners: input.workspaceSummary?.totalBanners ?? 0,
  };

  return {
    calculatedAt,
    summary,
    activityStatistics: input.pilotStatistics,
    unitStatistics,
    studentStatistics,
    recentActivities,
    dailyActivityTrend,
    cefrDistribution: input.cefrDistribution ?? [],
    workspaceSummary,
    tableLimits: {
      unitStatistics: {
        returnedCount: unitStatistics.length,
        totalCount: Math.max(unitStatistics.length, input.units.length),
        truncated: input.units.length > unitStatistics.length,
      },
      studentStatistics: {
        returnedCount: studentStatistics.length,
        totalCount: studentStatistics.length,
        truncated: false,
      },
      dailyActivityTrend: {
        returnedCount: dailyActivityTrend.length,
        totalCount: allDailyTrend.length,
        truncated: allDailyTrend.length > dailyActivityTrend.length,
      },
    },
  };
}

export function mapLecturerDashboardDto(
  dto: LecturerDashboardDto,
): LecturerDashboardData {
  return {
    calculatedAt: dto.calculatedAt,
    reportingPeriod: dto.reportingPeriod,
    summary: {
      calculatedAt: dto.summary.calculatedAt,
      participantCount: Number(dto.summary.participantCount),
      totalSessions: Number(dto.summary.totalSessions),
      completedInteractionCount: Number(dto.summary.completedInteractionCount),
      scoredSessionCount: Number(dto.summary.scoredSessionCount),
      statusCounts: dto.summary.statusCounts,
      activityBreakdown: dto.summary.activityBreakdown,
    },
    activityStatistics: dto.activityStatistics,
    unitStatistics: dto.unitStatistics.map((unit) => ({
      unitSlug: unit.unitSlug,
      unitTitle: unit.unitTitle,
      publicationStatus: unit.publicationStatus,
      scenarioCount:
        unit.scenarioCount === null ? null : Number(unit.scenarioCount),
      sessionCount: Number(unit.sessionCount),
      conversationSessions: Number(unit.conversationSessions),
      activitySessions: Number(unit.activitySessions),
      vocabFocusSessions: Number(unit.vocabFocusSessions),
      href: unit.href,
    })),
    tableLimits: {
      unitStatistics: {
        returnedCount: Number(dto.tableLimits.unitStatistics.returnedCount),
        totalCount: Number(dto.tableLimits.unitStatistics.totalCount),
        truncated: dto.tableLimits.unitStatistics.truncated,
      },
      studentStatistics: {
        returnedCount: Number(dto.tableLimits.studentStatistics.returnedCount),
        totalCount: Number(dto.tableLimits.studentStatistics.totalCount),
        truncated: dto.tableLimits.studentStatistics.truncated,
      },
      dailyActivityTrend: {
        returnedCount: Number(dto.tableLimits.dailyActivityTrend.returnedCount),
        totalCount: Number(dto.tableLimits.dailyActivityTrend.totalCount),
        truncated: dto.tableLimits.dailyActivityTrend.truncated,
      },
    },
    studentStatistics: dto.studentStatistics.map((student) => ({
      studentSlug: student.studentSlug,
      studentLabel: student.studentLabel,
      sessionCount: Number(student.sessionCount),
      completedInteractionCount: Number(student.completedInteractionCount),
      conversationSessions: Number(student.conversationSessions),
      activitySessions: Number(student.activitySessions),
      vocabFocusSessions: Number(student.vocabFocusSessions),
      nonScoredSessions: Number(student.nonScoredSessions),
      lastActivityAt: student.lastActivityAt,
    })),
    recentActivities: dto.recentActivities,
    dailyActivityTrend: dto.dailyActivityTrend.map((point) => ({
      date: point.date,
      totalSessions: Number(point.totalSessions),
      conversationSessions: Number(point.conversationSessions),
      activitySessions: Number(point.activitySessions),
      vocabFocusSessions: Number(point.vocabFocusSessions),
      completedInteractions: Number(point.completedInteractions),
    })),
    cefrDistribution: dto.cefrDistribution.map((bucket) => ({
      cefrLevel: bucket.cefrLevel,
      totalCount: Number(bucket.totalCount),
      conversationCount: Number(bucket.conversationCount),
      activityCount: Number(bucket.activityCount),
      vocabFocusCount: Number(bucket.vocabFocusCount),
    })),
    workspaceSummary: {
      activeStudents: Number(dto.workspaceSummary.activeStudents),
      inactiveStudents: Number(dto.workspaceSummary.inactiveStudents),
      activeLecturers: Number(dto.workspaceSummary.activeLecturers),
      pendingInvitations: Number(dto.workspaceSummary.pendingInvitations),
      publishedUnits: Number(dto.workspaceSummary.publishedUnits),
      draftUnits: Number(dto.workspaceSummary.draftUnits),
      publishedScenarios: Number(dto.workspaceSummary.publishedScenarios),
      draftScenarios: Number(dto.workspaceSummary.draftScenarios),
      activeBanners: Number(dto.workspaceSummary.activeBanners),
      totalBanners: Number(dto.workspaceSummary.totalBanners),
    },
  };
}

export async function loadLecturerDashboardData(
  query: {
    from?: string;
    to?: string;
  } = {},
  init?: { signal?: AbortSignal },
): Promise<LecturerDashboardData> {
  const dto = await m06Client.getLecturerDashboard(query, init);
  return mapLecturerDashboardDto(dto);
}
