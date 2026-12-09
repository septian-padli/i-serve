import type {
  PrototypeAssessment,
  PrototypeActivityQuestion,
  PrototypeFixtureMeta,
  PrototypeHistoricalQuestion,
  PrototypeLecturerQuestionDetail,
  PrototypeLecturerScenarioConfig,
  PrototypeLecturerVocabDetail,
  PrototypeMaterial,
  PrototypeObjective,
  PrototypeResult,
  PrototypeScenario,
  PrototypeSession,
  PrototypeSessionSummary,
  PrototypeStatistics,
  PrototypeStatisticsView,
  PrototypeUnit,
  PrototypeUser,
  PrototypeVersionPins,
} from './types';

export const PROTOTYPE_SLUGS = {
  units: {
    telephoneCourtesy: 'telephone-courtesy',
    menuTalk: 'menu-talk',
  },
  scenarios: {
    reservationCall: 'reservation-call',
    menuExplanation: 'menu-explanation',
    orderTaking: 'order-taking',
    roomService: 'room-service',
  },
  sessions: {
    conversation: 'sess-demo-conversation',
    activity: 'sess-demo-activity',
    vocab: 'sess-demo-vocab',
    pending: 'sess-demo-pending',
    zero: 'sess-demo-zero',
    failed: 'sess-demo-failed',
    cancelled: 'sess-demo-cancelled',
  },
  users: {
    student: 'usr-demo-student',
    student2: 'usr-demo-student-2',
  },
  invalid: {
    unit: 'unit-missing',
    scenario: 'scenario-missing',
    session: 'session-missing',
    user: 'user-missing',
  },
} as const;

const TIMESTAMPS = {
  conversationStart: '2026-12-08T09:10:00Z',
  conversationEnd: '2026-12-08T09:16:00Z',
  activityStart: '2026-12-08T10:00:00Z',
  activityEnd: '2026-12-08T10:12:00Z',
  vocabStart: '2026-12-07T14:00:00Z',
  vocabEnd: '2026-12-07T14:05:00Z',
  pendingStart: '2026-12-09T02:00:00Z',
  pendingEnd: '2026-12-09T02:04:00Z',
  zeroStart: '2026-12-06T08:00:00Z',
  zeroEnd: '2026-12-06T08:05:00Z',
  failedStart: '2026-12-08T11:00:00Z',
  failedEnd: '2026-12-08T11:01:00Z',
  cancelledAt: '2026-12-08T12:00:00Z',
  updatedAt: '2026-12-09T03:00:00Z',
} as const;

const VERSION_PINS: PrototypeVersionPins = {
  unitVersion: 3,
  scenarioVersion: 2,
  configurationVersion: 1,
  aiConfigurationVersionId: '0190f000-0000-7000-8000-000000000001',
  rubricVersionId: '0190f000-0000-7000-8000-000000000002',
};

const ILLUSTRATIVE_NOTE =
  'Illustrative synthetic sample only; not an academic assessment.';

function fixtureMeta(fixtureId: string): PrototypeFixtureMeta {
  return {
    isSynthetic: true,
    source: 'synthetic_fixture',
    persisted: false,
    fixtureId,
  };
}

function materialDoc(paragraph: string): PrototypeMaterial {
  return {
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        content: [{ type: 'text', text: paragraph }],
      },
    ],
  };
}

function question(
  key: string,
  text: string,
  eligible = true,
): PrototypeActivityQuestion {
  return { key, text, eligible };
}

const units: PrototypeUnit[] = [
  {
    meta: fixtureMeta('unit-telephone-courtesy'),
    slug: PROTOTYPE_SLUGS.units.telephoneCourtesy,
    title: 'Telephone Courtesy',
    summary:
      'Answer hotel calls, greet the guest and take a dinner reservation.',
    objectives: [
      {
        key: 'greet-caller',
        text: 'Greet the caller politely and identify the hotel.',
      },
      {
        key: 'confirm-reservation',
        text: 'Confirm date, time and party size for a reservation.',
      },
    ],
    material: materialDoc(
      'Synthetic study notes for telephone courtesy. Content is illustrative and not researcher-approved.',
    ),
    version: 3,
    status: 'published',
    updatedAt: TIMESTAMPS.updatedAt,
  },
  {
    meta: fixtureMeta('unit-menu-talk'),
    slug: PROTOTYPE_SLUGS.units.menuTalk,
    title: 'Menu Talk',
    summary:
      'Explain dishes, answer menu questions and take a food order by phone.',
    objectives: [
      {
        key: 'describe-dish',
        text: 'Describe a daily special in clear English.',
      },
      {
        key: 'take-order',
        text: 'Repeat an order back to the guest for confirmation.',
      },
    ],
    material: materialDoc(
      'Synthetic study notes for menu talk. Content is illustrative and not researcher-approved.',
    ),
    version: 2,
    status: 'published',
    updatedAt: TIMESTAMPS.updatedAt,
  },
];

const scenarios: PrototypeScenario[] = [
  {
    meta: fixtureMeta('scenario-reservation-call'),
    slug: PROTOTYPE_SLUGS.scenarios.reservationCall,
    unitSlug: PROTOTYPE_SLUGS.units.telephoneCourtesy,
    title: 'Taking a Reservation by Phone',
    summary:
      'A guest calls to book a table for dinner. Confirm the details politely.',
    context:
      'Synthetic hotel reservation desk. You are the receptionist; the guest asks for a table for four at 19:00.',
    status: 'published',
    activities: [
      {
        activityType: 'conversation',
        available: true,
        unavailableReason: null,
      },
      { activityType: 'activity', available: true, unavailableReason: null },
      {
        activityType: 'vocab_focus',
        available: false,
        unavailableReason:
          'No approved vocabulary reference set is configured for this scenario.',
      },
    ],
    questions: [
      question('res-1', 'Could I book a table for four at seven this evening?'),
      question('res-2', 'Is there a table by the window available?'),
      question('res-3', 'Do you have any vegetarian options?'),
      question('res-4', 'Can we stay for two hours?'),
      question('res-5', 'Could you confirm the booking by email?'),
    ],
    vocabReferences: [],
  },
  {
    meta: fixtureMeta('scenario-menu-explanation'),
    slug: PROTOTYPE_SLUGS.scenarios.menuExplanation,
    unitSlug: PROTOTYPE_SLUGS.units.menuTalk,
    title: 'Explaining Daily Specials',
    summary:
      'Introduce menu items and practice hospitality vocabulary pronunciation.',
    context:
      'Synthetic restaurant dining table. You are introducing daily specials and clarifying ingredients.',
    status: 'published',
    activities: [
      {
        activityType: 'conversation',
        available: true,
        unavailableReason: null,
      },
      {
        activityType: 'activity',
        available: false,
        unavailableReason:
          'No five-question Activity bank is configured for this scenario.',
      },
      { activityType: 'vocab_focus', available: true, unavailableReason: null },
    ],
    questions: [],
    vocabReferences: [
      { key: 'exp-v1', text: 'appetizer', textKind: 'word' },
      { key: 'exp-v2', text: 'daily special', textKind: 'phrase' },
      {
        key: 'exp-v3',
        text: 'Would you like to hear today\u2019s specials?',
        textKind: 'sentence',
      },
    ],
  },
  {
    meta: fixtureMeta('scenario-order-taking'),
    slug: PROTOTYPE_SLUGS.scenarios.orderTaking,
    unitSlug: PROTOTYPE_SLUGS.units.menuTalk,
    title: 'Taking a Food Order',
    summary:
      'A guest orders from the menu. Clarify dishes and confirm the order.',
    context:
      'Synthetic restaurant phone line. You are taking an order for a guest who is unsure about the daily special.',
    status: 'draft',
    activities: [
      {
        activityType: 'conversation',
        available: true,
        unavailableReason: null,
      },
      {
        activityType: 'activity',
        available: false,
        unavailableReason:
          'The question bank is still in draft and not available to students.',
      },
      { activityType: 'vocab_focus', available: true, unavailableReason: null },
    ],
    questions: [
      question('ord-1', 'What is today\u2019s soup?'),
      question('ord-2', 'Is the pasta dish spicy?'),
      question('ord-3', 'Can I have the salad without cheese?'),
      question('ord-4', 'How long will the main course take?'),
      question('ord-5', 'Could I add a side of bread?'),
    ],
    vocabReferences: [
      { key: 'ord-v1', text: 'daily special', textKind: 'phrase' },
      { key: 'ord-v2', text: 'side order', textKind: 'phrase' },
    ],
  },
  {
    meta: fixtureMeta('scenario-room-service'),
    slug: PROTOTYPE_SLUGS.scenarios.roomService,
    unitSlug: PROTOTYPE_SLUGS.units.menuTalk,
    title: 'Room Service Requests',
    summary:
      'A guest requests room service. The scenario is disabled in this prototype.',
    context:
      'Synthetic room service line. This scenario is disabled for student practice.',
    status: 'disabled',
    activities: [
      {
        activityType: 'conversation',
        available: false,
        unavailableReason: 'This scenario is disabled and cannot be started.',
      },
      {
        activityType: 'activity',
        available: false,
        unavailableReason: 'This scenario is disabled and cannot be started.',
      },
      {
        activityType: 'vocab_focus',
        available: false,
        unavailableReason: 'This scenario is disabled and cannot be started.',
      },
    ],
    questions: [
      question('room-1', 'Could I order breakfast to my room?'),
      question('room-2', 'What time does room service finish?'),
      question('room-3', 'Do you have decaffeinated coffee?', false),
    ],
    vocabReferences: [],
  },
];

const student = PROTOTYPE_SLUGS.users.student;

const sessions: PrototypeSession[] = [
  {
    meta: fixtureMeta('session-demo-conversation'),
    slug: PROTOTYPE_SLUGS.sessions.conversation,
    canonicalSlug: 'ses-demo-conversation-synthetic-1',
    ownerSlug: student,
    unitSlug: PROTOTYPE_SLUGS.units.telephoneCourtesy,
    scenarioSlug: PROTOTYPE_SLUGS.scenarios.reservationCall,
    unitTitle: 'Telephone Courtesy',
    scenarioTitle: 'Taking a Reservation by Phone',
    activityType: 'conversation',
    interactionStatus: 'finished',
    endReason: 'objectives_met',
    assessmentStatus: 'completed',
    feedbackStatus: 'completed',
    stateRevision: '3',
    startedAt: TIMESTAMPS.conversationStart,
    endedAt: TIMESTAMPS.conversationEnd,
    createdAt: TIMESTAMPS.conversationStart,
    updatedAt: '2026-12-08T09:17:00Z',
    pollAfterMs: null,
    finalScore: '81.5',
  },
  {
    meta: fixtureMeta('session-demo-activity'),
    slug: PROTOTYPE_SLUGS.sessions.activity,
    canonicalSlug: 'ses-demo-activity-synthetic-1',
    ownerSlug: student,
    unitSlug: PROTOTYPE_SLUGS.units.telephoneCourtesy,
    scenarioSlug: PROTOTYPE_SLUGS.scenarios.reservationCall,
    unitTitle: 'Telephone Courtesy',
    scenarioTitle: 'Taking a Reservation by Phone',
    activityType: 'activity',
    interactionStatus: 'finished',
    endReason: 'all_answers',
    assessmentStatus: 'completed',
    feedbackStatus: 'completed',
    stateRevision: '6',
    startedAt: TIMESTAMPS.activityStart,
    endedAt: TIMESTAMPS.activityEnd,
    createdAt: TIMESTAMPS.activityStart,
    updatedAt: '2026-12-08T10:13:00Z',
    pollAfterMs: null,
    finalScore: '78.25',
  },
  {
    meta: fixtureMeta('session-demo-vocab'),
    slug: PROTOTYPE_SLUGS.sessions.vocab,
    canonicalSlug: 'ses-demo-vocab-synthetic-1',
    ownerSlug: student,
    unitSlug: PROTOTYPE_SLUGS.units.menuTalk,
    scenarioSlug: PROTOTYPE_SLUGS.scenarios.orderTaking,
    unitTitle: 'Menu Talk',
    scenarioTitle: 'Taking a Food Order',
    activityType: 'vocab_focus',
    interactionStatus: 'finished',
    endReason: 'vocab_policy',
    assessmentStatus: 'withheld',
    feedbackStatus: 'completed',
    stateRevision: '4',
    startedAt: TIMESTAMPS.vocabStart,
    endedAt: TIMESTAMPS.vocabEnd,
    createdAt: TIMESTAMPS.vocabStart,
    updatedAt: '2026-12-07T14:06:00Z',
    pollAfterMs: null,
    finalScore: null,
  },
  {
    meta: fixtureMeta('session-demo-pending'),
    slug: PROTOTYPE_SLUGS.sessions.pending,
    canonicalSlug: 'ses-demo-pending-synthetic-1',
    ownerSlug: student,
    unitSlug: PROTOTYPE_SLUGS.units.telephoneCourtesy,
    scenarioSlug: PROTOTYPE_SLUGS.scenarios.reservationCall,
    unitTitle: 'Telephone Courtesy',
    scenarioTitle: 'Taking a Reservation by Phone',
    activityType: 'conversation',
    interactionStatus: 'finished',
    endReason: 'manual_finish',
    assessmentStatus: 'pending',
    feedbackStatus: 'pending',
    stateRevision: '2',
    startedAt: TIMESTAMPS.pendingStart,
    endedAt: TIMESTAMPS.pendingEnd,
    createdAt: TIMESTAMPS.pendingStart,
    updatedAt: '2026-12-09T02:05:00Z',
    pollAfterMs: 5000,
    finalScore: null,
  },
  {
    meta: fixtureMeta('session-demo-zero'),
    slug: PROTOTYPE_SLUGS.sessions.zero,
    canonicalSlug: 'ses-demo-zero-synthetic-x1',
    ownerSlug: student,
    unitSlug: PROTOTYPE_SLUGS.units.telephoneCourtesy,
    scenarioSlug: PROTOTYPE_SLUGS.scenarios.reservationCall,
    unitTitle: 'Telephone Courtesy',
    scenarioTitle: 'Taking a Reservation by Phone',
    activityType: 'activity',
    interactionStatus: 'finished',
    endReason: 'all_answers',
    assessmentStatus: 'completed',
    feedbackStatus: 'completed',
    stateRevision: '6',
    startedAt: TIMESTAMPS.zeroStart,
    endedAt: TIMESTAMPS.zeroEnd,
    createdAt: TIMESTAMPS.zeroStart,
    updatedAt: '2026-12-06T08:06:00Z',
    pollAfterMs: null,
    finalScore: '0',
  },
  {
    meta: fixtureMeta('session-demo-failed'),
    slug: PROTOTYPE_SLUGS.sessions.failed,
    canonicalSlug: 'ses-demo-failed-synthetic-1',
    ownerSlug: student,
    unitSlug: PROTOTYPE_SLUGS.units.telephoneCourtesy,
    scenarioSlug: PROTOTYPE_SLUGS.scenarios.reservationCall,
    unitTitle: 'Telephone Courtesy',
    scenarioTitle: 'Taking a Reservation by Phone',
    activityType: 'activity',
    interactionStatus: 'failed',
    endReason: 'technical_failure',
    assessmentStatus: 'failed',
    feedbackStatus: 'failed',
    stateRevision: '2',
    startedAt: TIMESTAMPS.failedStart,
    endedAt: TIMESTAMPS.failedEnd,
    createdAt: TIMESTAMPS.failedStart,
    updatedAt: '2026-12-08T11:02:00Z',
    pollAfterMs: null,
    finalScore: null,
  },
  {
    meta: fixtureMeta('session-demo-cancelled'),
    slug: PROTOTYPE_SLUGS.sessions.cancelled,
    canonicalSlug: 'ses-demo-cancelled-synthetic-1',
    ownerSlug: student,
    unitSlug: PROTOTYPE_SLUGS.units.menuTalk,
    scenarioSlug: PROTOTYPE_SLUGS.scenarios.roomService,
    unitTitle: 'Menu Talk',
    scenarioTitle: 'Room Service Requests',
    activityType: 'conversation',
    interactionStatus: 'cancelled',
    endReason: 'cancelled',
    assessmentStatus: 'not_applicable',
    feedbackStatus: 'not_applicable',
    stateRevision: '1',
    startedAt: null,
    endedAt: TIMESTAMPS.cancelledAt,
    createdAt: TIMESTAMPS.cancelledAt,
    updatedAt: '2026-12-08T12:01:00Z',
    pollAfterMs: null,
    finalScore: null,
  },
];

function findSession(slug: string): PrototypeSession {
  const session = sessions.find((item) => item.slug === slug);
  if (session === undefined) {
    throw new Error(`Missing session fixture: ${slug}`);
  }
  return session;
}

function toSummary(session: PrototypeSession): PrototypeSessionSummary {
  return {
    status: {
      sessionSlug: session.canonicalSlug,
      activityType: session.activityType,
      interactionStatus: session.interactionStatus,
      endReason: session.endReason,
      assessmentStatus: session.assessmentStatus,
      feedbackStatus: session.feedbackStatus,
      stateRevision: session.stateRevision,
      startedAt: session.startedAt,
      endedAt: session.endedAt,
      createdAt: session.createdAt,
      updatedAt: session.updatedAt,
      pollAfterMs: session.pollAfterMs,
    },
    unitSlug: session.unitSlug,
    scenarioSlug: session.scenarioSlug,
    unitTitle: session.unitTitle,
    scenarioTitle: session.scenarioTitle,
    finalScore: session.finalScore,
  };
}

function completedAssessment(
  finalScore: string,
  feedback: string,
): PrototypeAssessment {
  return {
    status: 'completed',
    finalScore,
    weightedMean: null,
    cefrLevel: null,
    feedbackStatus: 'completed',
    feedback,
    feedbackLanguage: 'en',
    assessedAt: TIMESTAMPS.updatedAt,
    dimensions: [],
  };
}

function unavailableAssessment(
  status: 'pending' | 'withheld' | 'failed' | 'not_applicable',
  feedbackStatus: PrototypeAssessment['feedbackStatus'],
  feedback: string | null,
  assessedAt: string | null,
): PrototypeAssessment {
  return {
    status,
    finalScore: null,
    weightedMean: null,
    cefrLevel: null,
    feedbackStatus,
    feedback,
    feedbackLanguage: feedback === null ? null : 'en',
    assessedAt,
    dimensions: [],
  };
}

function historicalQuestions(
  scenarioSlug: string,
  accepted: boolean,
): PrototypeHistoricalQuestion[] {
  const scenario = scenarios.find((item) => item.slug === scenarioSlug);
  if (scenario === undefined) return [];
  return scenario.questions
    .filter((item) => item.eligible)
    .slice(0, 5)
    .map((item, index) => ({
      position: index + 1,
      questionText: item.text,
      acceptedSubmissionNo: accepted ? 1 : null,
      submissions: accepted
        ? [
            {
              submissionNo: 1,
              position: index + 1,
              status: 'accepted' as const,
              acceptedAt: TIMESTAMPS.updatedAt,
              failureCode: null,
              stateRevision: '1',
            },
          ]
        : [],
    }));
}

function resultFor(
  sessionSlug: string,
  assessment: PrototypeAssessment,
  activityQuestions: PrototypeHistoricalQuestion[],
  vocabItems: PrototypeResult['vocabItems'],
  illustrativeNote: string | null,
): PrototypeResult {
  const session = findSession(sessionSlug);
  return {
    meta: fixtureMeta(`result-${sessionSlug}`),
    sessionSlug,
    summary: toSummary(session),
    versions: VERSION_PINS,
    assessment,
    speechMetrics: [],
    activityQuestions,
    vocabItems,
    provenance: null,
    studentSlug: student,
    studentCanonicalSlug: 'usr-demo-student-synthetic-1',
    studentName: 'Demo Student',
    illustrativeNote,
  };
}

const results: PrototypeResult[] = [
  resultFor(
    PROTOTYPE_SLUGS.sessions.conversation,
    completedAssessment(
      '81.5',
      'Synthetic sample feedback: the call was clear and the reservation details were confirmed.',
    ),
    [],
    [],
    ILLUSTRATIVE_NOTE,
  ),
  resultFor(
    PROTOTYPE_SLUGS.sessions.activity,
    completedAssessment(
      '78.25',
      'Synthetic sample feedback: most menu questions were understood.',
    ),
    historicalQuestions(PROTOTYPE_SLUGS.scenarios.reservationCall, true),
    [],
    ILLUSTRATIVE_NOTE,
  ),
  resultFor(
    PROTOTYPE_SLUGS.sessions.zero,
    completedAssessment(
      '0',
      'Synthetic zero-score sample used to verify that zero is distinct from an absent score.',
    ),
    historicalQuestions(PROTOTYPE_SLUGS.scenarios.reservationCall, true),
    [],
    'Synthetic zero-score sample only; not an academic assessment.',
  ),
  resultFor(
    PROTOTYPE_SLUGS.sessions.vocab,
    unavailableAssessment(
      'withheld',
      'completed',
      'The synthetic assessment is withheld in this prototype. Academic policy is unresolved.',
      TIMESTAMPS.updatedAt,
    ),
    [],
    [
      {
        position: 1,
        referenceText: 'daily special',
        textKind: 'phrase',
        status: 'pending',
        selectedSubmissionNo: null,
        attempts: [],
      },
    ],
    'Assessment withheld; academic policy unresolved.',
  ),
  resultFor(
    PROTOTYPE_SLUGS.sessions.pending,
    unavailableAssessment('pending', 'pending', null, null),
    [],
    [],
    'Assessment pending; no score is available.',
  ),
  resultFor(
    PROTOTYPE_SLUGS.sessions.failed,
    unavailableAssessment('failed', 'failed', null, TIMESTAMPS.updatedAt),
    [],
    [],
    'Technical failure is not an academic zero.',
  ),
];

const users: PrototypeUser[] = [
  {
    meta: fixtureMeta('user-demo-student'),
    slug: PROTOTYPE_SLUGS.users.student,
    canonicalSlug: 'usr-demo-student-synthetic-1',
    name: 'Demo Student',
    email: 'student@example.test',
    role: 'student',
    status: 'active',
    preferredLocale: 'en',
    createdAt: '2026-11-01T08:00:00Z',
    updatedAt: TIMESTAMPS.updatedAt,
  },
  {
    meta: fixtureMeta('user-demo-student-2'),
    slug: PROTOTYPE_SLUGS.users.student2,
    canonicalSlug: 'usr-demo-student-synthetic-2',
    name: 'Demo Student Two',
    email: 'student2@example.test',
    role: 'student',
    status: 'inactive',
    preferredLocale: 'id',
    createdAt: '2026-11-02T08:00:00Z',
    updatedAt: TIMESTAMPS.updatedAt,
  },
];

const readyAggregate: NonNullable<PrototypeStatisticsView['aggregate']> = {
  definitionVersion: 'synthetic-v1',
  calculatedAt: TIMESTAMPS.updatedAt,
  sourceSessionCount: '7',
  scoredSessionCount: '3',
  statusCounts: {
    interaction: {
      created: '0',
      active: '0',
      interrupted: '0',
      finished: '5',
      failed: '1',
      cancelled: '1',
    },
    assessment: {
      pending: '1',
      processing: '0',
      completed: '3',
      withheld: '1',
      failed: '1',
      not_applicable: '1',
    },
  },
  activityBreakdown: [
    {
      activityType: 'conversation',
      sessionCount: '3',
      scoredSessionCount: '1',
    },
    { activityType: 'activity', sessionCount: '3', scoredSessionCount: '2' },
    { activityType: 'vocab_focus', sessionCount: '1', scoredSessionCount: '0' },
  ],
  scoreSeries: [],
};

const readyView: PrototypeStatisticsView = {
  status: 'ready',
  aggregate: readyAggregate,
};

const pendingView: PrototypeStatisticsView = {
  status: 'pending',
  aggregate: null,
};

const staleView: PrototypeStatisticsView = {
  status: 'stale',
  aggregate: null,
};

const unavailableView: PrototypeStatisticsView = {
  status: 'unavailable',
  aggregate: null,
};

export function createPrototypeStatistics(
  activeUserSlug: string | null,
): PrototypeStatistics {
  const hasStatistics = activeUserSlug === PROTOTYPE_SLUGS.users.student;
  return {
    meta: fixtureMeta(`statistics-${activeUserSlug ?? 'anonymous'}`),
    overall: hasStatistics ? readyView : unavailableView,
    byActivity: hasStatistics
      ? {
          conversation: readyView,
          activity: readyView,
          vocab_focus: pendingView,
        }
      : {
          conversation: unavailableView,
          activity: unavailableView,
          vocab_focus: unavailableView,
        },
    pendingSample: hasStatistics ? pendingView : unavailableView,
    staleSample: hasStatistics ? staleView : unavailableView,
  };
}

export interface PrototypeFixtures {
  readonly units: readonly PrototypeUnit[];
  readonly scenarios: readonly PrototypeScenario[];
  readonly sessions: readonly PrototypeSession[];
  readonly results: readonly PrototypeResult[];
  readonly users: readonly PrototypeUser[];
}

export const PROTOTYPE_FIXTURES: PrototypeFixtures = {
  units,
  scenarios,
  sessions,
  results,
  users,
};

export function createEmptyLecturerScenarioConfig(
  objectives: readonly PrototypeObjective[] = [],
): PrototypeLecturerScenarioConfig {
  return {
    objectives: [...objectives],
    notes: null,
    conversation: {
      initiator: 'ai',
      studentRole: 'Restaurant / Hotel Staff',
      guestProfile: {
        name: 'Virtual Guest (synthetic)',
        brief: null,
        personality: [],
        preferences: [],
        requirements: [],
      },
      referenceDialogues: [],
      meaning: null,
      rules: [],
      simulationFacts: [],
      inactivityLimitMs: null,
      maxDurationMs: null,
    },
    activityConfig: {
      replayLimit: null,
      showQuestionText: null,
      maxAnswerDurationMs: null,
      maxAnswerSubmissions: null,
    },
    questionDetails: {},
    vocabConfig: {
      itemCount: null,
      minimumScore: null,
      maxAcademicAttempts: null,
      referenceAudioEnabled: null,
      referenceAudioReplayLimit: null,
    },
    vocabDetails: {},
  };
}

function defaultQuestionDetails(
  scenarioSlug: string,
  extraPoints: Readonly<Record<string, readonly string[]>> = {},
): Readonly<Record<string, PrototypeLecturerQuestionDetail>> {
  const scenario = scenarios.find((item) => item.slug === scenarioSlug);
  if (!scenario) return {};
  const details: Record<string, PrototypeLecturerQuestionDetail> = {};
  for (const q of scenario.questions) {
    details[q.key] = {
      referenceAnswer: null,
      expectedPoints: extraPoints[q.key] ? [...extraPoints[q.key]] : [],
      audioStatus:
        scenarioSlug === PROTOTYPE_SLUGS.scenarios.reservationCall
          ? 'ready'
          : 'not_generated',
    };
  }
  return details;
}

function defaultVocabDetails(
  scenarioSlug: string,
): Readonly<Record<string, PrototypeLecturerVocabDetail>> {
  const scenario = scenarios.find((item) => item.slug === scenarioSlug);
  if (!scenario) return {};
  const details: Record<string, PrototypeLecturerVocabDetail> = {};
  for (const item of scenario.vocabReferences) {
    details[item.key] = {
      eligible: true,
      audioStatus: 'not_generated',
    };
  }
  return details;
}

export function createInitialLecturerScenarioConfigs(): Readonly<
  Record<string, PrototypeLecturerScenarioConfig>
> {
  return {
    [PROTOTYPE_SLUGS.scenarios.reservationCall]: {
      ...createEmptyLecturerScenarioConfig([
        {
          key: 'greet-politely',
          text: 'Answer the phone with a polite hospitality greeting.',
        },
        {
          key: 'confirm-booking',
          text: 'Confirm date, time, party size, and guest preferences.',
        },
      ]),
      notes: materialDoc(
        'Synthetic lecturer notes: verify the student confirms party size (4 guests) and evening seating (19:00).',
      ),
      conversation: {
        initiator: 'ai',
        studentRole: 'Hotel Front Desk / Reservation Receptionist',
        guestProfile: {
          name: 'Alex Morgan (synthetic guest)',
          brief: 'Calling to book a dinner table for four at 19:00.',
          personality: ['Polite', 'Detail-oriented'],
          preferences: ['Window table if available'],
          requirements: ['Clarify vegetarian options'],
        },
        referenceDialogues: [
          {
            speaker: 'student',
            text: 'Good afternoon, Harbour Hotel Dining, how may I help you?',
          },
          {
            speaker: 'guest',
            text: 'Hello, I would like to book a table for four at seven tonight.',
          },
        ],
        meaning:
          'Focus on polite telephone etiquette, confirming booking parameters, and answering dietary inquiries clearly.',
        rules: [
          {
            key: 'no-invented-menu',
            text: 'Answer strictly from configured synthetic scenario facts.',
          },
          {
            key: 'confirm-repeat',
            text: 'Repeat party size and reservation time before closing.',
          },
        ],
        simulationFacts: [
          {
            key: 'dinner-hours',
            description: 'Evening dining service window (synthetic)',
            value: '18:00 - 22:00',
          },
          {
            key: 'vegetarian-set',
            description: 'Vegetarian availability (synthetic)',
            value: 'Seasonal roasted vegetable risotto available',
          },
        ],
        inactivityLimitMs: null,
        maxDurationMs: null,
      },
      questionDetails: {
        'res-1': {
          referenceAnswer:
            'Certainly, let me check availability for four guests at 19:00 this evening.',
          expectedPoints: [
            'Acknowledge party size (4)',
            'Confirm time (19:00 / 7 PM)',
          ],
          audioStatus: 'ready',
        },
        'res-2': {
          referenceAnswer:
            'We can note a window table request depending on seating availability.',
          expectedPoints: ['Respond politely about window seating'],
          audioStatus: 'ready',
        },
        'res-3': {
          referenceAnswer:
            'Yes, we offer seasonal vegetarian dishes such as vegetable risotto.',
          expectedPoints: ['Confirm vegetarian menu availability'],
          audioStatus: 'ready',
        },
        'res-4': {
          referenceAnswer:
            'Yes, standard dinner reservations allow two hours at the table.',
          expectedPoints: ['Confirm seating duration clearly'],
          audioStatus: 'ready',
        },
        'res-5': {
          referenceAnswer:
            'Of course, could you spell your email address so I can send the confirmation?',
          expectedPoints: ['Offer confirmation and ask for contact details'],
          audioStatus: 'ready',
        },
      },
      vocabDetails: {},
    },
    [PROTOTYPE_SLUGS.scenarios.menuExplanation]: {
      ...createEmptyLecturerScenarioConfig([
        {
          key: 'pronounce-menu-terms',
          text: 'Pronounce key dish names and service phrases clearly.',
        },
      ]),
      notes: materialDoc(
        'Synthetic lecturer notes: published Menu Talk scenario enabling Vocab Focus simulation.',
      ),
      conversation: {
        initiator: 'ai',
        studentRole: 'Restaurant Server',
        guestProfile: {
          name: 'Casey Patel (synthetic guest)',
          brief: 'Asking about daily specials and menu terminology.',
          personality: ['Curious'],
          preferences: ['Lighter starter options'],
          requirements: [],
        },
        referenceDialogues: [
          {
            speaker: 'guest',
            text: 'Could you recommend an appetizer and explain the daily special?',
          },
        ],
        meaning:
          'Help guests understand dish descriptions with clear pronunciation.',
        rules: [
          {
            key: 'clear-articulation',
            text: 'Articulate menu vocabulary clearly without inventing dishes.',
          },
        ],
        simulationFacts: [
          {
            key: 'starter-special',
            description: 'Synthetic starter option',
            value: 'Garden herb soup',
          },
        ],
        inactivityLimitMs: null,
        maxDurationMs: null,
      },
      questionDetails: {},
      vocabDetails: defaultVocabDetails(
        PROTOTYPE_SLUGS.scenarios.menuExplanation,
      ),
    },
    [PROTOTYPE_SLUGS.scenarios.orderTaking]: {
      ...createEmptyLecturerScenarioConfig([
        {
          key: 'explain-special',
          text: 'Describe daily specials and ingredients in clear English.',
        },
        {
          key: 'confirm-order',
          text: 'Repeat the full order to avoid kitchen errors.',
        },
      ]),
      notes: materialDoc(
        'Synthetic lecturer notes: draft scenario for Menu Talk and order clarification.',
      ),
      conversation: {
        initiator: 'student',
        studentRole: 'Restaurant Order Taker',
        guestProfile: {
          name: 'Taylor Lee (synthetic guest)',
          brief: 'Ordering dinner by phone and asking about today’s special.',
          personality: ['Inquisitive'],
          preferences: ['Mild spice level'],
          requirements: ['Check cheese/dairy options'],
        },
        referenceDialogues: [
          {
            speaker: 'student',
            text: 'Good evening, thank you for calling. Are you ready to order?',
          },
          {
            speaker: 'guest',
            text: 'Could you tell me about today’s special first?',
          },
        ],
        meaning:
          'Practice describing food items, checking dietary restrictions, and confirming orders.',
        rules: [
          {
            key: 'clarify-allergens',
            text: 'Confirm whether cheese or spice can be adjusted.',
          },
        ],
        simulationFacts: [
          {
            key: 'daily-special',
            description: 'Today’s synthetic special',
            value: 'Grilled herb chicken with seasonal greens',
          },
        ],
        inactivityLimitMs: null,
        maxDurationMs: null,
      },
      questionDetails: defaultQuestionDetails(
        PROTOTYPE_SLUGS.scenarios.orderTaking,
        {
          'ord-1': ['Mention soup ingredients clearly'],
          'ord-2': ['Clarify spice level honestly'],
          'ord-3': ['Confirm kitchen modification option'],
          'ord-4': ['Give realistic preparation estimate'],
          'ord-5': ['Confirm side order addition and repeat'],
        },
      ),
      vocabDetails: defaultVocabDetails(PROTOTYPE_SLUGS.scenarios.orderTaking),
    },
    [PROTOTYPE_SLUGS.scenarios.roomService]: {
      ...createEmptyLecturerScenarioConfig([
        {
          key: 'verify-room',
          text: 'Verify guest room number and delivery window politely.',
        },
      ]),
      notes: null,
      conversation: {
        initiator: 'ai',
        studentRole: 'Room Service Attendant',
        guestProfile: {
          name: 'Jordan Kim (synthetic guest)',
          brief: 'Disabled scenario example for room service requests.',
          personality: [],
          preferences: [],
          requirements: [],
        },
        referenceDialogues: [],
        meaning: null,
        rules: [],
        simulationFacts: [],
        inactivityLimitMs: null,
        maxDurationMs: null,
      },
      questionDetails: defaultQuestionDetails(
        PROTOTYPE_SLUGS.scenarios.roomService,
      ),
      vocabDetails: defaultVocabDetails(PROTOTYPE_SLUGS.scenarios.roomService),
    },
  };
}
