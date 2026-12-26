import {
  ACTIVITY_BREAKDOWN_SOURCE_ID,
  AGGREGATE_SOURCE_ID,
  LECTURER_DASHBOARD_SOURCE_ID,
  LECTURER_RESULT_DETAIL_SOURCE_ID,
  LECTURER_RESULT_SUMMARY_SOURCE_ID,
  PILOT_STATISTICS_SOURCE_ID,
  RESULT_PAGE_SOURCE_ID,
  SCORE_SERIES_SOURCE_ID,
  STATISTICS_VIEW_SOURCE_ID,
  STATUS_COUNTS_SOURCE_ID,
  STUDENT_DASHBOARD_SOURCE_ID,
} from '../../../src/contracts/dto';
import type { DtoParityCase } from './parity-cases';

const UUID_1 = '019b0000-0000-7000-8000-000000000001';
const UUID_2 = '019b0000-0000-7000-8000-000000000002';
const USER_SLUG = 'usr-0123456789abcdefghijkl';
const SESSION_SLUG = 'ses-0123456789abcdefghijkl';

const sessionSummarySample = {
  status: {
    sessionSlug: SESSION_SLUG,
    activityType: 'conversation',
    interactionStatus: 'finished',
    endReason: 'manual_finish',
    assessmentStatus: 'completed',
    feedbackStatus: 'completed',
    stateRevision: '3',
    startedAt: '2026-12-11T00:00:00Z',
    endedAt: '2026-12-11T00:05:00Z',
    createdAt: '2026-12-11T00:00:00Z',
    updatedAt: '2026-12-11T00:05:10Z',
    pollAfterMs: null,
  },
  unitSlug: 'synthetic-unit',
  scenarioSlug: 'synthetic-scenario',
  unitTitle: '[SYNTHETIC] Unit',
  scenarioTitle: '[SYNTHETIC] Scenario',
  finalScore: '82.5',
};

const resultDetailSample = {
  session: sessionSummarySample,
  versions: {
    unitVersion: 1,
    scenarioVersion: 1,
    configurationVersion: 1,
    aiConfigurationVersionId: UUID_1,
    rubricVersionId: UUID_2,
  },
  assessment: null,
  speechMetrics: [],
  activityQuestions: [],
  vocabItems: [],
  provenance: null,
};

const statusCountsSample = {
  interaction: { finished: '2', cancelled: '1' },
  assessment: { completed: '2', not_applicable: '1' },
};

const activityBreakdownSample = {
  activityType: 'conversation',
  sessionCount: '3',
  scoredSessionCount: '2',
};

const scoreSeriesSample = {
  activityType: 'conversation',
  comparisonKey: 'rubric:synthetic-v1',
  scoreScale: { minimum: '0', maximum: '100' },
  eligibleCount: '2',
  averageScore: '82.5',
  synthetic: true,
};

const aggregateSample = {
  definitionVersion: 'synthetic-v1',
  calculatedAt: '2026-12-11T00:10:00Z',
  sourceSessionCount: '3',
  scoredSessionCount: '2',
  statusCounts: statusCountsSample,
  activityBreakdown: [activityBreakdownSample],
  scoreSeries: [scoreSeriesSample],
};
const pilotStatisticsSample = {
  status: 'ready',
  activities: [
    {
      activityType: 'conversation',
      statistics: { status: 'ready', aggregate: aggregateSample },
    },
  ],
};
const studentDashboardSample = {
  calculatedAt: '2026-12-11T00:10:00Z',
  progress: {
    status: 'empty',
    completedActivities: '0',
    totalActivities: '0',
    percent: null,
    byUnit: {},
  },
  learningUnits: [],
  activityStatistics: pilotStatisticsSample,
  recentActivities: [],
  attemptSummary: {
    sessionCount: '0',
    scoredCount: '0',
    withoutScoreCount: '0',
    pendingCount: '0',
    withheldCount: '0',
    pendingOrWithheldCount: '0',
    failedOrCancelledCount: '0',
  },
  learningProjection: {
    unitAttemptSummaries: {},
    activities: [],
    truncated: false,
  },
};
const lecturerDashboardSample = {
  calculatedAt: '2026-12-11T00:10:00Z',
  reportingPeriod: {
    from: '2026-12-01T00:00:00.000Z',
    to: '2026-12-12T00:00:00.000Z',
    timezone: 'Asia/Makassar',
  },
  summary: {
    calculatedAt: '2026-12-11T00:10:00Z',
    participantCount: '1',
    totalSessions: '1',
    completedInteractionCount: '1',
    scoredSessionCount: '1',
    statusCounts: statusCountsSample,
    activityBreakdown: [activityBreakdownSample],
  },
  activityStatistics: pilotStatisticsSample,
  unitStatistics: [],
  studentStatistics: [],
  recentActivities: [],
  dailyActivityTrend: [
    {
      date: '2026-12-11',
      totalSessions: '1',
      conversationSessions: '1',
      activitySessions: '0',
      vocabFocusSessions: '0',
      completedInteractions: '1',
    },
  ],
  cefrDistribution: [
    {
      cefrLevel: 'B1',
      totalCount: '1',
      conversationCount: '1',
      activityCount: '0',
      vocabFocusCount: '0',
    },
  ],
  workspaceSummary: {
    activeStudents: '1',
    inactiveStudents: '0',
    activeLecturers: '1',
    pendingInvitations: '0',
    publishedUnits: '1',
    draftUnits: '0',
    publishedScenarios: '1',
    draftScenarios: '0',
    activeBanners: '1',
    totalBanners: '1',
  },
  tableLimits: {
    unitStatistics: { returnedCount: '0', totalCount: '0', truncated: false },
    studentStatistics: {
      returnedCount: '0',
      totalCount: '0',
      truncated: false,
    },
    dailyActivityTrend: {
      returnedCount: '1',
      totalCount: '1',
      truncated: false,
    },
  },
};

export const resultsStatsAuthoredCases: DtoParityCase[] = [
  {
    dto: 'lecturerResultSummary',
    schemaId: LECTURER_RESULT_SUMMARY_SOURCE_ID,
    data: {
      studentSlug: USER_SLUG,
      studentName: 'Budi Santoso',
      session: sessionSummarySample,
    },
    expectedValid: true,
    note: 'valid lecturer result summary',
    origin: 'tests/contracts authored case',
  },
  {
    dto: 'lecturerResultSummary',
    schemaId: LECTURER_RESULT_SUMMARY_SOURCE_ID,
    data: {
      studentSlug: 'bad-slug',
      studentName: 'Budi Santoso',
      session: sessionSummarySample,
    },
    expectedValid: false,
    note: 'invalid userSlug rejected',
    origin: 'tests/contracts authored case',
  },
  {
    dto: 'lecturerResultDetail',
    schemaId: LECTURER_RESULT_DETAIL_SOURCE_ID,
    data: {
      studentSlug: USER_SLUG,
      studentName: 'Budi Santoso',
      result: resultDetailSample,
    },
    expectedValid: true,
    note: 'valid lecturer result detail',
    origin: 'tests/contracts authored case',
  },
  {
    dto: 'lecturerResultDetail',
    schemaId: LECTURER_RESULT_DETAIL_SOURCE_ID,
    data: {
      studentSlug: USER_SLUG,
      studentName: '',
      result: resultDetailSample,
    },
    expectedValid: false,
    note: 'empty studentName rejected',
    origin: 'tests/contracts authored case',
  },
  {
    dto: 'resultPage',
    schemaId: RESULT_PAGE_SOURCE_ID,
    data: {
      items: [
        {
          studentSlug: USER_SLUG,
          studentName: 'Budi Santoso',
          session: sessionSummarySample,
        },
      ],
      pagination: { page: 1, pageSize: 20, total: '1' },
    },
    expectedValid: true,
    note: 'valid lecturer result page',
    origin: 'tests/contracts authored case',
  },
  {
    dto: 'resultPage',
    schemaId: RESULT_PAGE_SOURCE_ID,
    data: {
      items: [],
      pagination: { page: 0, pageSize: 20, total: '0' },
    },
    expectedValid: false,
    note: 'page < 1 rejected',
    origin: 'tests/contracts authored case',
  },
  {
    dto: 'statusCounts',
    schemaId: STATUS_COUNTS_SOURCE_ID,
    data: statusCountsSample,
    expectedValid: true,
    note: 'valid status counts',
    origin: 'tests/contracts authored case',
  },
  {
    dto: 'statusCounts',
    schemaId: STATUS_COUNTS_SOURCE_ID,
    data: {
      interaction: { finished: '-1' },
      assessment: {},
    },
    expectedValid: false,
    note: 'negative integer string rejected',
    origin: 'tests/contracts authored case',
  },
  {
    dto: 'activityBreakdown',
    schemaId: ACTIVITY_BREAKDOWN_SOURCE_ID,
    data: activityBreakdownSample,
    expectedValid: true,
    note: 'valid activity breakdown',
    origin: 'tests/contracts authored case',
  },
  {
    dto: 'activityBreakdown',
    schemaId: ACTIVITY_BREAKDOWN_SOURCE_ID,
    data: { ...activityBreakdownSample, activityType: 'unknown' },
    expectedValid: false,
    note: 'invalid activityType rejected',
    origin: 'tests/contracts authored case',
  },
  {
    dto: 'scoreSeries',
    schemaId: SCORE_SERIES_SOURCE_ID,
    data: scoreSeriesSample,
    expectedValid: true,
    note: 'valid score series',
    origin: 'tests/contracts authored case',
  },
  {
    dto: 'scoreSeries',
    schemaId: SCORE_SERIES_SOURCE_ID,
    data: { ...scoreSeriesSample, comparisonKey: '' },
    expectedValid: false,
    note: 'empty comparisonKey rejected',
    origin: 'tests/contracts authored case',
  },
  {
    dto: 'aggregate',
    schemaId: AGGREGATE_SOURCE_ID,
    data: aggregateSample,
    expectedValid: true,
    note: 'valid aggregate snapshot',
    origin: 'tests/contracts authored case',
  },
  {
    dto: 'aggregate',
    schemaId: AGGREGATE_SOURCE_ID,
    data: {
      ...aggregateSample,
      activityBreakdown: [
        activityBreakdownSample,
        { ...activityBreakdownSample, activityType: 'activity' },
        { ...activityBreakdownSample, activityType: 'vocab_focus' },
        activityBreakdownSample,
      ],
    },
    expectedValid: false,
    note: 'more than 3 activityBreakdown entries rejected',
    origin: 'tests/contracts authored case',
  },
  {
    dto: 'statisticsView',
    schemaId: STATISTICS_VIEW_SOURCE_ID,
    data: { status: 'ready', aggregate: aggregateSample },
    expectedValid: true,
    note: 'valid ready statisticsView',
    origin: 'tests/contracts authored case',
  },
  {
    dto: 'statisticsView',
    schemaId: STATISTICS_VIEW_SOURCE_ID,
    data: { status: 'ready', aggregate: null },
    expectedValid: false,
    note: 'ready statisticsView requires aggregate',
    origin: 'tests/contracts authored case',
  },
  {
    dto: 'pilotStatistics',
    schemaId: PILOT_STATISTICS_SOURCE_ID,
    data: {
      status: 'ready',
      activities: [
        {
          activityType: 'conversation',
          statistics: { status: 'ready', aggregate: aggregateSample },
        },
      ],
    },
    expectedValid: true,
    note: 'valid pilot statistics',
    origin: 'tests/contracts authored case',
  },
  {
    dto: 'pilotStatistics',
    schemaId: PILOT_STATISTICS_SOURCE_ID,
    data: {
      status: 'bogus',
      activities: [],
    },
    expectedValid: false,
    note: 'invalid pilot statistics status rejected',
    origin: 'tests/contracts authored case',
  },
  {
    dto: 'studentDashboard',
    schemaId: STUDENT_DASHBOARD_SOURCE_ID,
    data: studentDashboardSample,
    expectedValid: true,
    note: 'valid bounded student dashboard aggregate',
    origin: 'tests/contracts authored case',
  },
  {
    dto: 'studentDashboard',
    schemaId: STUDENT_DASHBOARD_SOURCE_ID,
    data: {
      ...studentDashboardSample,
      recentActivities: Array.from({ length: 6 }, () => sessionSummarySample),
    },
    expectedValid: false,
    note: 'student dashboard recent activities are bounded to five',
    origin: 'tests/contracts authored case',
  },
  {
    dto: 'lecturerDashboard',
    schemaId: LECTURER_DASHBOARD_SOURCE_ID,
    data: lecturerDashboardSample,
    expectedValid: true,
    note: 'valid period-filtered lecturer dashboard aggregate',
    origin: 'tests/contracts authored case',
  },
  {
    dto: 'lecturerDashboard',
    schemaId: LECTURER_DASHBOARD_SOURCE_ID,
    data: {
      ...lecturerDashboardSample,
      reportingPeriod: {
        from: null,
        to: null,
        timezone: 'Europe/Jakarta',
      },
    },
    expectedValid: false,
    note: 'lecturer dashboard reporting timezone must be a supported account zone',
    origin: 'tests/contracts authored case',
  },
  {
    dto: 'lecturerDashboard',
    schemaId: LECTURER_DASHBOARD_SOURCE_ID,
    data: {
      ...lecturerDashboardSample,
      cefrDistribution: [
        {
          cefrLevel: 'C3',
          totalCount: '1',
          conversationCount: '1',
          activityCount: '0',
          vocabFocusCount: '0',
        },
      ],
    },
    expectedValid: false,
    note: 'lecturer dashboard CEFR distribution must use A1..C2 levels',
    origin: 'tests/contracts authored case',
  },
];
