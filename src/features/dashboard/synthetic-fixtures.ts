import type { LecturerDashboardData } from './types';

/**
 * Isolated component-test fixture. Never used as a runtime fallback; production
 * dashboard data must come from persisted APIs.
 */
export function createSyntheticLecturerDashboardFixture(): LecturerDashboardData {
  return {
    calculatedAt: '2026-12-09T03:00:00Z',
    summary: {
      calculatedAt: '2026-12-09T03:00:00Z',
      participantCount: 3,
      totalSessions: 14,
      completedInteractionCount: 11,
      scoredSessionCount: 10,
      statusCounts: {
        interaction: {
          finished: '11',
          failed: '1',
          cancelled: '2',
        },
        assessment: {
          completed: '10',
          withheld: '1',
          pending: '1',
          not_applicable: '2',
        },
      },
      activityBreakdown: [
        {
          activityType: 'conversation',
          sessionCount: '6',
          scoredSessionCount: '5',
        },
        {
          activityType: 'activity',
          sessionCount: '5',
          scoredSessionCount: '3',
        },
        {
          activityType: 'vocab_focus',
          sessionCount: '3',
          scoredSessionCount: '2',
        },
      ],
    },
    activityStatistics: {
      status: 'ready',
      activities: [
        {
          activityType: 'conversation',
          statistics: {
            status: 'ready',
            aggregate: {
              definitionVersion: 'synthetic-v1',
              calculatedAt: '2026-12-09T03:00:00Z',
              sourceSessionCount: '6',
              scoredSessionCount: '5',
              statusCounts: {
                interaction: { finished: '6' },
                assessment: { completed: '5', withheld: '1' },
              },
              activityBreakdown: [
                {
                  activityType: 'conversation',
                  sessionCount: '6',
                  scoredSessionCount: '5',
                },
              ],
              scoreSeries: [
                {
                  activityType: 'conversation',
                  comparisonKey: 'synthetic-pilot-conv',
                  scoreScale: { minimum: '0', maximum: '100' },
                  eligibleCount: '5',
                  averageScore: '82.4',
                  synthetic: true,
                },
              ],
            },
          },
        },
        {
          activityType: 'activity',
          statistics: {
            status: 'ready',
            aggregate: {
              definitionVersion: 'synthetic-v1',
              calculatedAt: '2026-12-09T03:00:00Z',
              sourceSessionCount: '5',
              scoredSessionCount: '3',
              statusCounts: {
                interaction: { finished: '4', cancelled: '1' },
                assessment: {
                  completed: '3',
                  pending: '1',
                  not_applicable: '1',
                },
              },
              activityBreakdown: [
                {
                  activityType: 'activity',
                  sessionCount: '5',
                  scoredSessionCount: '3',
                },
              ],
              scoreSeries: [
                {
                  activityType: 'activity',
                  comparisonKey: 'synthetic-pilot-act',
                  scoreScale: { minimum: '0', maximum: '100' },
                  eligibleCount: '3',
                  averageScore: '79.0',
                  synthetic: true,
                },
              ],
            },
          },
        },
        {
          activityType: 'vocab_focus',
          statistics: {
            status: 'ready',
            aggregate: {
              definitionVersion: 'synthetic-v1',
              calculatedAt: '2026-12-09T03:00:00Z',
              sourceSessionCount: '3',
              scoredSessionCount: '2',
              statusCounts: {
                interaction: { finished: '2', failed: '1' },
                assessment: { completed: '2', not_applicable: '1' },
              },
              activityBreakdown: [
                {
                  activityType: 'vocab_focus',
                  sessionCount: '3',
                  scoredSessionCount: '2',
                },
              ],
              scoreSeries: [
                {
                  activityType: 'vocab_focus',
                  comparisonKey: 'synthetic-pilot-vocab',
                  scoreScale: { minimum: '0', maximum: '100' },
                  eligibleCount: '2',
                  averageScore: '85.0',
                  synthetic: true,
                },
              ],
            },
          },
        },
      ],
    },
    unitStatistics: [
      {
        unitSlug: 'unit-1-telephone-courtesy',
        unitTitle: 'Unit 1: Telephone Courtesy and Reservations',
        publicationStatus: 'published',
        scenarioCount: 2,
        sessionCount: 9,
        conversationSessions: 4,
        activitySessions: 3,
        vocabFocusSessions: 2,
        href: '/admin/learning/unit-1-telephone-courtesy',
      },
      {
        unitSlug: 'unit-2-menu-talk',
        unitTitle: 'Unit 2: Menu Talk and Order Taking',
        publicationStatus: 'draft',
        scenarioCount: 1,
        sessionCount: 5,
        conversationSessions: 2,
        activitySessions: 2,
        vocabFocusSessions: 1,
        href: '/admin/learning/unit-2-menu-talk',
      },
    ],
    tableLimits: {
      unitStatistics: { returnedCount: 2, totalCount: 2, truncated: false },
      studentStatistics: { returnedCount: 3, totalCount: 3, truncated: false },
      dailyActivityTrend: { returnedCount: 2, totalCount: 2, truncated: false },
    },
    dailyActivityTrend: [
      {
        date: '2026-12-07',
        totalSessions: 5,
        conversationSessions: 2,
        activitySessions: 2,
        vocabFocusSessions: 1,
        completedInteractions: 4,
      },
      {
        date: '2026-12-08',
        totalSessions: 9,
        conversationSessions: 4,
        activitySessions: 3,
        vocabFocusSessions: 2,
        completedInteractions: 7,
      },
    ],
    cefrDistribution: [
      {
        cefrLevel: 'B1',
        totalCount: 4,
        conversationCount: 2,
        activityCount: 1,
        vocabFocusCount: 1,
      },
      {
        cefrLevel: 'B2',
        totalCount: 6,
        conversationCount: 3,
        activityCount: 2,
        vocabFocusCount: 1,
      },
    ],
    workspaceSummary: {
      activeStudents: 3,
      inactiveStudents: 0,
      activeLecturers: 1,
      pendingInvitations: 0,
      publishedUnits: 1,
      draftUnits: 1,
      publishedScenarios: 2,
      draftScenarios: 1,
      activeBanners: 2,
      totalBanners: 3,
    },
    studentStatistics: [
      {
        studentSlug: 'usr-sampleparticipant000001',
        studentLabel: 'Alya Putri',
        sessionCount: 6,
        completedInteractionCount: 5,
        conversationSessions: 3,
        activitySessions: 2,
        vocabFocusSessions: 1,
        nonScoredSessions: 1,
        lastActivityAt: '2026-12-08T09:17:00Z',
      },
      {
        studentSlug: 'usr-sampleparticipant000002',
        studentLabel: 'Budi Santoso',
        sessionCount: 5,
        completedInteractionCount: 4,
        conversationSessions: 2,
        activitySessions: 2,
        vocabFocusSessions: 1,
        nonScoredSessions: 2,
        lastActivityAt: '2026-12-08T07:45:00Z',
      },
      {
        studentSlug: 'usr-sampleparticipant000003',
        studentLabel: 'Citra Dewi',
        sessionCount: 3,
        completedInteractionCount: 2,
        conversationSessions: 1,
        activitySessions: 1,
        vocabFocusSessions: 1,
        nonScoredSessions: 1,
        lastActivityAt: '2026-12-07T16:20:00Z',
      },
    ],
    recentActivities: [
      {
        studentSlug: 'usr-sampleparticipant000001',
        studentName: 'Alya Putri',
        session: {
          status: {
            sessionSlug: 'ses-sample-conv-01',
            activityType: 'conversation',
            interactionStatus: 'finished',
            endReason: 'objectives_met',
            assessmentStatus: 'completed',
            feedbackStatus: 'completed',
            stateRevision: 'rev-1',
            startedAt: '2026-12-08T09:10:00Z',
            endedAt: '2026-12-08T09:16:00Z',
            createdAt: '2026-12-08T09:10:00Z',
            updatedAt: '2026-12-08T09:17:00Z',
            pollAfterMs: null,
          },
          unitSlug: 'unit-1-telephone-courtesy',
          scenarioSlug: 'reservation-call-handling',
          unitTitle: 'Unit 1: Telephone Courtesy and Reservations',
          scenarioTitle: 'Taking a Dinner Reservation by Phone',
          finalScore: '81.5',
        },
      },
      {
        studentSlug: 'usr-sampleparticipant000002',
        studentName: 'Budi Santoso',
        session: {
          status: {
            sessionSlug: 'ses-sample-act-02',
            activityType: 'activity',
            interactionStatus: 'finished',
            endReason: 'all_answers',
            assessmentStatus: 'pending',
            feedbackStatus: 'pending',
            stateRevision: 'rev-1',
            startedAt: '2026-12-08T07:35:00Z',
            endedAt: '2026-12-08T07:44:00Z',
            createdAt: '2026-12-08T07:35:00Z',
            updatedAt: '2026-12-08T07:45:00Z',
            pollAfterMs: 3000,
          },
          unitSlug: 'unit-1-telephone-courtesy',
          scenarioSlug: 'reservation-call-handling',
          unitTitle: 'Unit 1: Telephone Courtesy and Reservations',
          scenarioTitle: 'Taking a Dinner Reservation by Phone',
          finalScore: null,
        },
      },
      {
        studentSlug: 'usr-sampleparticipant000003',
        studentName: 'Citra Dewi',
        session: {
          status: {
            sessionSlug: 'ses-sample-vocab-01',
            activityType: 'vocab_focus',
            interactionStatus: 'failed',
            endReason: 'technical_failure',
            assessmentStatus: 'not_applicable',
            feedbackStatus: 'not_applicable',
            stateRevision: 'rev-1',
            startedAt: '2026-12-07T16:15:00Z',
            endedAt: '2026-12-07T16:19:00Z',
            createdAt: '2026-12-07T16:15:00Z',
            updatedAt: '2026-12-07T16:20:00Z',
            pollAfterMs: null,
          },
          unitSlug: 'unit-2-menu-talk',
          scenarioSlug: 'explaining-daily-specials',
          unitTitle: 'Unit 2: Menu Talk and Order Taking',
          scenarioTitle: 'Explaining Daily Specials and Guest Preferences',
          finalScore: null,
        },
      },
    ],
  };
}
