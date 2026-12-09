import {
  SYNTHETIC_FIXTURE_SOURCE,
  type LecturerDashboardData,
  type StudentDashboardData,
} from './types';

/**
 * Deterministic, explicitly labeled synthetic fixtures for foundation layout preview.
 * Never persisted to the database and never contains real participant data,
 * academic rubric weights, pass thresholds, or reference answers.
 */
export function createSyntheticStudentDashboardFixture(): StudentDashboardData {
  return {
    fixtureMeta: {
      isSynthetic: true,
      source: SYNTHETIC_FIXTURE_SOURCE,
      fixtureId: 'student-foundation-preview-v1',
      persisted: false,
      note: 'Synthetic development fixture for Student dashboard layout verification only.',
    },
    overallStatistics: {
      status: 'ready',
      aggregate: {
        definitionVersion: 'synthetic-v1',
        calculatedAt: '2026-12-09T03:00:00Z',
        sourceSessionCount: '5',
        scoredSessionCount: '3',
        statusCounts: {
          interaction: {
            finished: '4',
            cancelled: '1',
          },
          assessment: {
            completed: '3',
            withheld: '1',
            not_applicable: '1',
          },
        },
        activityBreakdown: [
          {
            activityType: 'conversation',
            sessionCount: '3',
            scoredSessionCount: '2',
          },
          {
            activityType: 'activity',
            sessionCount: '2',
            scoredSessionCount: '1',
          },
          {
            activityType: 'vocab_focus',
            sessionCount: '0',
            scoredSessionCount: '0',
          },
        ],
        scoreSeries: [],
      },
    },
    activityStatistics: [
      {
        activityType: 'conversation',
        statistics: {
          status: 'ready',
          aggregate: {
            definitionVersion: 'synthetic-v1',
            calculatedAt: '2026-12-09T03:00:00Z',
            sourceSessionCount: '3',
            scoredSessionCount: '2',
            statusCounts: {
              interaction: { finished: '3' },
              assessment: { completed: '2', withheld: '1' },
            },
            activityBreakdown: [
              {
                activityType: 'conversation',
                sessionCount: '3',
                scoredSessionCount: '2',
              },
            ],
            scoreSeries: [
              {
                activityType: 'conversation',
                comparisonKey: 'synthetic-conversation-preview',
                scoreScale: { minimum: '0', maximum: '100' },
                eligibleCount: '2',
                averageScore: '81.5',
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
            sourceSessionCount: '2',
            scoredSessionCount: '1',
            statusCounts: {
              interaction: { finished: '1', cancelled: '1' },
              assessment: { completed: '1', not_applicable: '1' },
            },
            activityBreakdown: [
              {
                activityType: 'activity',
                sessionCount: '2',
                scoredSessionCount: '1',
              },
            ],
            scoreSeries: [
              {
                activityType: 'activity',
                comparisonKey: 'synthetic-activity-preview',
                scoreScale: { minimum: '0', maximum: '100' },
                eligibleCount: '1',
                averageScore: '78.0',
              },
            ],
          },
        },
      },
      {
        activityType: 'vocab_focus',
        statistics: {
          status: 'pending',
          aggregate: null,
        },
      },
    ],
    continueLearning: [
      {
        isSynthetic: true,
        unitSlug: 'unit-1-telephone-courtesy',
        unitTitle: 'Unit 1: Telephone Courtesy and Reservations',
        scenarioSlug: 'reservation-call-handling',
        scenarioTitle: 'Taking a Dinner Reservation by Phone',
        contextSummary:
          'Greet the caller, confirm seating availability from the scenario sheet, and clarify dietary requests.',
        enabledActivities: ['conversation', 'activity', 'vocab_focus'],
        href: '/app/learning/unit-1-telephone-courtesy',
      },
      {
        isSynthetic: true,
        unitSlug: 'unit-2-menu-talk',
        unitTitle: 'Unit 2: Menu Talk and Order Taking',
        scenarioSlug: 'explaining-daily-specials',
        scenarioTitle: 'Explaining Daily Specials and Guest Preferences',
        contextSummary:
          'Describe menu ingredients accurately, handle allergen questions, and confirm the table order.',
        enabledActivities: ['conversation', 'vocab_focus'],
        href: '/app/learning/unit-2-menu-talk',
      },
    ],
    recentActivities: [
      {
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
      {
        status: {
          sessionSlug: 'ses-sample-conv-02',
          activityType: 'conversation',
          interactionStatus: 'finished',
          endReason: 'manual_finish',
          assessmentStatus: 'withheld',
          feedbackStatus: 'completed',
          stateRevision: 'rev-2',
          startedAt: '2026-12-08T08:30:00Z',
          endedAt: '2026-12-08T08:32:00Z',
          createdAt: '2026-12-08T08:30:00Z',
          updatedAt: '2026-12-08T08:33:00Z',
          pollAfterMs: null,
        },
        unitSlug: 'unit-2-menu-talk',
        scenarioSlug: 'explaining-daily-specials',
        unitTitle: 'Unit 2: Menu Talk and Order Taking',
        scenarioTitle: 'Explaining Daily Specials and Guest Preferences',
        finalScore: null,
      },
      {
        status: {
          sessionSlug: 'ses-sample-act-01',
          activityType: 'activity',
          interactionStatus: 'cancelled',
          endReason: 'cancelled',
          assessmentStatus: 'not_applicable',
          feedbackStatus: 'not_applicable',
          stateRevision: 'rev-1',
          startedAt: '2026-12-07T14:00:00Z',
          endedAt: '2026-12-07T14:02:00Z',
          createdAt: '2026-12-07T14:00:00Z',
          updatedAt: '2026-12-07T14:02:00Z',
          pollAfterMs: null,
        },
        unitSlug: 'unit-1-telephone-courtesy',
        scenarioSlug: 'reservation-call-handling',
        unitTitle: 'Unit 1: Telephone Courtesy and Reservations',
        scenarioTitle: 'Taking a Dinner Reservation by Phone',
        finalScore: null,
      },
    ],
  };
}

export function createSyntheticLecturerDashboardFixture(): LecturerDashboardData {
  return {
    fixtureMeta: {
      isSynthetic: true,
      source: SYNTHETIC_FIXTURE_SOURCE,
      fixtureId: 'lecturer-foundation-preview-v1',
      persisted: false,
      note: 'Synthetic development fixture for Lecturer dashboard layout verification only.',
    },
    overallStatistics: {
      status: 'ready',
      aggregate: {
        definitionVersion: 'synthetic-v1',
        calculatedAt: '2026-12-09T03:00:00Z',
        sourceSessionCount: '14',
        scoredSessionCount: '10',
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
        scoreSeries: [],
      },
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
                },
              ],
            },
          },
        },
      ],
    },
    unitStatistics: [
      {
        isSynthetic: true,
        unitSlug: 'unit-1-telephone-courtesy',
        unitTitle: 'Unit 1: Telephone Courtesy and Reservations',
        publicationStatus: 'published',
        scenarioCount: 2,
        conversationSessions: 4,
        activitySessions: 3,
        vocabFocusSessions: 2,
        href: '/admin/learning/unit-1-telephone-courtesy',
      },
      {
        isSynthetic: true,
        unitSlug: 'unit-2-menu-talk',
        unitTitle: 'Unit 2: Menu Talk and Order Taking',
        publicationStatus: 'draft',
        scenarioCount: 1,
        conversationSessions: 2,
        activitySessions: 2,
        vocabFocusSessions: 1,
        href: '/admin/learning/unit-2-menu-talk',
      },
    ],
    studentStatistics: [
      {
        isSynthetic: true,
        studentSlug: 'usr-sampleparticipant000001',
        studentLabel: 'Sample Participant A',
        conversationSessions: 3,
        activitySessions: 2,
        vocabFocusSessions: 1,
        nonScoredSessions: 1,
        lastActivityAt: '2026-12-08T09:17:00Z',
      },
      {
        isSynthetic: true,
        studentSlug: 'usr-sampleparticipant000002',
        studentLabel: 'Sample Participant B',
        conversationSessions: 2,
        activitySessions: 2,
        vocabFocusSessions: 1,
        nonScoredSessions: 2,
        lastActivityAt: '2026-12-08T07:45:00Z',
      },
      {
        isSynthetic: true,
        studentSlug: 'usr-sampleparticipant000003',
        studentLabel: 'Sample Participant C',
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
        studentName: 'Sample Participant A',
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
        studentName: 'Sample Participant B',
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
        studentName: 'Sample Participant C',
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
