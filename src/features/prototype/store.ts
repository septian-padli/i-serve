import { toSessionSummary } from './adapters';
import {
  PROTOTYPE_FIXTURES,
  PROTOTYPE_SLUGS,
  createPrototypeStatistics,
} from './fixtures';
import type {
  PrototypeActionFailure,
  PrototypeActionResult,
  PrototypeActivityQuestion,
  PrototypeActivityType,
  PrototypeAssessment,
  PrototypeAssessmentStatus,
  PrototypeMaterial,
  PrototypePracticeStartInput,
  PrototypeScenarioDraftInput,
  PrototypeScenarioDraftPatch,
  PrototypeSession,
  PrototypeSessionStatusPatch,
  PrototypeState,
  PrototypeUnitDraftInput,
  PrototypeUnitDraftPatch,
} from './types';

export type PrototypeStoreAction =
  | { readonly type: 'reset' }
  | { readonly type: 'signOut' }
  | { readonly type: 'switchUser'; readonly userSlug: string }
  | {
      readonly type: 'createUnitDraft';
      readonly input: PrototypeUnitDraftInput;
    }
  | {
      readonly type: 'updateUnitDraft';
      readonly unitSlug: string;
      readonly patch: PrototypeUnitDraftPatch;
    }
  | {
      readonly type: 'createScenarioDraft';
      readonly input: PrototypeScenarioDraftInput;
    }
  | {
      readonly type: 'updateScenarioDraft';
      readonly scenarioSlug: string;
      readonly patch: PrototypeScenarioDraftPatch;
    }
  | {
      readonly type: 'startPractice';
      readonly input: PrototypePracticeStartInput;
    }
  | { readonly type: 'recordQuestionPlayed'; readonly position: number }
  | { readonly type: 'submitQuestion'; readonly position: number }
  | { readonly type: 'finishPractice' }
  | { readonly type: 'cancelPractice' }
  | { readonly type: 'retryPractice'; readonly sessionSlug: string }
  | {
      readonly type: 'updateSessionStatus';
      readonly sessionSlug: string;
      readonly patch: PrototypeSessionStatusPatch;
    }
  | {
      readonly type: 'updateUserStatus';
      readonly userSlug: string;
      readonly status: 'active' | 'inactive';
    }
  | {
      readonly type: 'updateResultStatus';
      readonly sessionSlug: string;
      readonly assessmentStatus: PrototypeAssessmentStatus;
    };

export interface PrototypeActionOutcome {
  readonly state: PrototypeState;
  readonly result: PrototypeActionResult;
}

const SYNTHETIC_NOW = '2026-12-09T12:00:00Z';
const CONTENT_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function isContentSlug(value: string): boolean {
  return CONTENT_SLUG.test(value) && value !== 'create';
}

function success(
  extra: Pick<PrototypeActionResult, 'sessionSlug' | 'questionCount'> = {},
): PrototypeActionResult {
  return { ok: true, ...extra };
}

function failure(reason: PrototypeActionFailure): PrototypeActionResult {
  return { ok: false, reason };
}

function nextRevision(revision: string): string {
  const value = Number.parseInt(revision, 10);
  return Number.isFinite(value) ? String(value + 1) : '1';
}

export function selectEligibleQuestions(
  questions: readonly PrototypeActivityQuestion[],
): PrototypeActivityQuestion[] {
  const selected: PrototypeActivityQuestion[] = [];
  const seenKeys = new Set<string>();
  for (const question of questions) {
    if (!question.eligible || seenKeys.has(question.key)) continue;
    seenKeys.add(question.key);
    selected.push(question);
    if (selected.length === 5) break;
  }
  return selected;
}

export function createPrototypeState(
  activeUserSlug: string | null = PROTOTYPE_SLUGS.users.student,
): PrototypeState {
  return {
    activeUserSlug,
    units: [...PROTOTYPE_FIXTURES.units],
    scenarios: [...PROTOTYPE_FIXTURES.scenarios],
    sessions: PROTOTYPE_FIXTURES.sessions.filter(
      (session) => session.ownerSlug === activeUserSlug,
    ),
    results: PROTOTYPE_FIXTURES.results.filter(
      (result) => result.studentSlug === activeUserSlug,
    ),
    users: [...PROTOTYPE_FIXTURES.users],
    statistics: createPrototypeStatistics(activeUserSlug),
    practice: null,
  };
}

function findUnit(state: PrototypeState, slug: string) {
  return state.units.find((unit) => unit.slug === slug);
}

function findSession(state: PrototypeState, slug: string) {
  return state.sessions.find((session) => session.slug === slug);
}

function startPractice(
  state: PrototypeState,
  scenarioSlug: string,
  activityType: PrototypeActivityType,
): PrototypeActionOutcome {
  if (state.activeUserSlug === null) {
    return { state, result: failure('account_required') };
  }
  const scenario = state.scenarios.find((item) => item.slug === scenarioSlug);
  if (scenario === undefined) {
    return { state, result: failure('scenario_not_found') };
  }
  if (scenario.status !== 'published') {
    return { state, result: failure('scenario_not_published') };
  }
  const availability = scenario.activities.find(
    (item) => item.activityType === activityType,
  );
  if (availability === undefined || !availability.available) {
    return { state, result: failure('activity_unavailable') };
  }

  const selectedQuestions =
    activityType === 'activity'
      ? selectEligibleQuestions(scenario.questions)
      : [];
  if (activityType === 'activity' && selectedQuestions.length !== 5) {
    return { state, result: failure('insufficient_questions') };
  }

  const unit = findUnit(state, scenario.unitSlug);
  const sessionSlug = `sess-local-${activityType}-${String(
    state.sessions.length + 1,
  )}`;
  const session: PrototypeSession = {
    meta: {
      isSynthetic: true,
      source: 'synthetic_fixture',
      persisted: false,
      fixtureId: `local-${sessionSlug}`,
    },
    slug: sessionSlug,
    canonicalSlug: `ses-local-${activityType}-${String(
      state.sessions.length + 1,
    )}-synthetic`,
    ownerSlug: state.activeUserSlug,
    unitSlug: scenario.unitSlug,
    scenarioSlug: scenario.slug,
    unitTitle: unit?.title ?? scenario.unitSlug,
    scenarioTitle: scenario.title,
    activityType,
    interactionStatus: 'active',
    endReason: null,
    assessmentStatus: null,
    feedbackStatus: null,
    stateRevision: '1',
    startedAt: SYNTHETIC_NOW,
    endedAt: null,
    createdAt: SYNTHETIC_NOW,
    updatedAt: SYNTHETIC_NOW,
    pollAfterMs: null,
    finalScore: null,
  };

  return {
    state: {
      ...state,
      sessions: [session, ...state.sessions],
      practice: {
        sessionSlug,
        scenarioSlug: scenario.slug,
        activityType,
        questionKeys: selectedQuestions.map((question) => question.key),
        playedPositions: [],
        acceptedPositions: [],
        currentPosition: activityType === 'activity' ? 1 : null,
      },
    },
    result: success({
      sessionSlug,
      questionCount: activityType === 'activity' ? selectedQuestions.length : 0,
    }),
  };
}

function updateSession(
  state: PrototypeState,
  sessionSlug: string,
  updater: (session: PrototypeSession) => PrototypeSession,
): PrototypeState {
  const current = state.sessions.find(
    (session) => session.slug === sessionSlug,
  );
  if (current === undefined) return state;
  const updated = updater(current);
  return {
    ...state,
    sessions: state.sessions.map((session) =>
      session.slug === sessionSlug ? updated : session,
    ),
    results: state.results.map((result) =>
      result.sessionSlug === sessionSlug
        ? { ...result, summary: toSessionSummary(updated) }
        : result,
    ),
  };
}

function updateAssessmentStatus(
  assessment: PrototypeAssessment | null,
  status: PrototypeAssessmentStatus,
): PrototypeAssessment | null {
  if (assessment === null) return null;
  const base = {
    ...assessment,
    status,
    finalScore: null,
    weightedMean: null,
    cefrLevel: null,
    dimensions: [],
  };
  if (status === 'completed') {
    if (assessment.finalScore === null) return null;
    return {
      ...base,
      finalScore: assessment.finalScore,
      feedbackStatus:
        assessment.feedback === null ? 'not_applicable' : 'completed',
      assessedAt: assessment.assessedAt ?? SYNTHETIC_NOW,
    };
  }
  if (status === 'pending' || status === 'processing') {
    return {
      ...base,
      feedbackStatus: status,
      feedback: null,
      feedbackLanguage: null,
      assessedAt: null,
    };
  }
  return {
    ...base,
    feedbackStatus: status === 'failed' ? 'failed' : 'not_applicable',
    feedback: null,
    feedbackLanguage: null,
    assessedAt: SYNTHETIC_NOW,
  };
}

export function applyPrototypeAction(
  state: PrototypeState,
  action: PrototypeStoreAction,
): PrototypeActionOutcome {
  switch (action.type) {
    case 'reset':
      return {
        state: createPrototypeState(PROTOTYPE_SLUGS.users.student),
        result: success(),
      };
    case 'signOut':
      return { state: createPrototypeState(null), result: success() };
    case 'switchUser': {
      const user = state.users.find((item) => item.slug === action.userSlug);
      if (user === undefined) {
        return { state, result: failure('user_not_found') };
      }
      return {
        state: createPrototypeState(action.userSlug),
        result: success(),
      };
    }
    case 'createUnitDraft': {
      if (!isContentSlug(action.input.slug)) {
        return { state, result: failure('invalid_slug') };
      }
      if (findUnit(state, action.input.slug) !== undefined) {
        return { state, result: failure('slug_in_use') };
      }
      const material: PrototypeMaterial = { type: 'doc', content: [] };
      return {
        state: {
          ...state,
          units: [
            {
              meta: {
                isSynthetic: true,
                source: 'synthetic_fixture',
                persisted: false,
                fixtureId: `draft-unit-${action.input.slug}`,
              },
              slug: action.input.slug,
              title: action.input.title,
              summary: action.input.summary ?? null,
              objectives: [],
              material,
              version: 1,
              status: 'draft',
              updatedAt: SYNTHETIC_NOW,
            },
            ...state.units,
          ],
        },
        result: success(),
      };
    }
    case 'updateUnitDraft': {
      const unit = findUnit(state, action.unitSlug);
      if (unit === undefined) {
        return { state, result: failure('unit_not_found') };
      }
      if (unit.status !== 'draft') {
        return { state, result: failure('invalid_transition') };
      }
      const updated: typeof unit = {
        ...unit,
        title: action.patch.title ?? unit.title,
        summary:
          action.patch.summary === undefined
            ? unit.summary
            : action.patch.summary,
        objectives: action.patch.objectives ?? unit.objectives,
        material: action.patch.material ?? unit.material,
        version: unit.version + 1,
        updatedAt: SYNTHETIC_NOW,
      };
      return {
        state: {
          ...state,
          units: state.units.map((item) =>
            item.slug === unit.slug ? updated : item,
          ),
        },
        result: success(),
      };
    }
    case 'createScenarioDraft': {
      if (!isContentSlug(action.input.slug)) {
        return { state, result: failure('invalid_slug') };
      }
      if (findUnit(state, action.input.unitSlug) === undefined) {
        return { state, result: failure('unit_not_found') };
      }
      if (
        state.scenarios.some((scenario) => scenario.slug === action.input.slug)
      ) {
        return { state, result: failure('slug_in_use') };
      }
      return {
        state: {
          ...state,
          scenarios: [
            {
              meta: {
                isSynthetic: true,
                source: 'synthetic_fixture',
                persisted: false,
                fixtureId: `draft-scenario-${action.input.slug}`,
              },
              slug: action.input.slug,
              unitSlug: action.input.unitSlug,
              title: action.input.title,
              summary: action.input.summary ?? null,
              context: '',
              status: 'draft',
              activities: [
                {
                  activityType: 'conversation',
                  available: false,
                  unavailableReason:
                    'Draft scenarios are not available to students.',
                },
                {
                  activityType: 'activity',
                  available: false,
                  unavailableReason:
                    'Draft scenarios are not available to students.',
                },
                {
                  activityType: 'vocab_focus',
                  available: false,
                  unavailableReason:
                    'Draft scenarios are not available to students.',
                },
              ],
              questions: [],
              vocabReferences: [],
            },
            ...state.scenarios,
          ],
        },
        result: success(),
      };
    }
    case 'updateScenarioDraft': {
      const scenario = state.scenarios.find(
        (item) => item.slug === action.scenarioSlug,
      );
      if (scenario === undefined) {
        return { state, result: failure('scenario_not_found') };
      }
      if (scenario.status !== 'draft') {
        return { state, result: failure('invalid_transition') };
      }
      const updated: typeof scenario = {
        ...scenario,
        title: action.patch.title ?? scenario.title,
        summary:
          action.patch.summary === undefined
            ? scenario.summary
            : action.patch.summary,
        context: action.patch.context ?? scenario.context,
        activities: action.patch.activities ?? scenario.activities,
        questions: action.patch.questions ?? scenario.questions,
        vocabReferences:
          action.patch.vocabReferences ?? scenario.vocabReferences,
      };
      return {
        state: {
          ...state,
          scenarios: state.scenarios.map((item) =>
            item.slug === scenario.slug ? updated : item,
          ),
        },
        result: success(),
      };
    }
    case 'startPractice':
      return startPractice(
        state,
        action.input.scenarioSlug,
        action.input.activityType,
      );
    case 'recordQuestionPlayed': {
      const practice = state.practice;
      if (
        practice === null ||
        practice.activityType !== 'activity' ||
        !Number.isInteger(action.position) ||
        action.position < 1 ||
        action.position > practice.questionKeys.length
      ) {
        return { state, result: failure('invalid_transition') };
      }
      if (practice.playedPositions.includes(action.position)) {
        return { state, result: success() };
      }
      return {
        state: {
          ...state,
          practice: {
            ...practice,
            playedPositions: [...practice.playedPositions, action.position],
          },
        },
        result: success(),
      };
    }
    case 'submitQuestion': {
      const practice = state.practice;
      if (
        practice === null ||
        practice.activityType !== 'activity' ||
        !Number.isInteger(action.position) ||
        action.position < 1 ||
        action.position > practice.questionKeys.length
      ) {
        return { state, result: failure('invalid_transition') };
      }
      if (practice.acceptedPositions.includes(action.position)) {
        return { state, result: success() };
      }
      const acceptedPositions = [
        ...practice.acceptedPositions,
        action.position,
      ];
      const nextPosition =
        [1, 2, 3, 4, 5].find(
          (position) => !acceptedPositions.includes(position),
        ) ?? null;
      const session = findSession(state, practice.sessionSlug);
      const updatedSession =
        session === undefined
          ? session
          : {
              ...session,
              stateRevision: nextRevision(session.stateRevision),
              updatedAt: SYNTHETIC_NOW,
            };
      return {
        state: {
          ...state,
          sessions:
            updatedSession === undefined
              ? state.sessions
              : state.sessions.map((item) =>
                  item.slug === updatedSession.slug ? updatedSession : item,
                ),
          practice: {
            ...practice,
            acceptedPositions,
            currentPosition: nextPosition,
          },
        },
        result: success(),
      };
    }
    case 'finishPractice': {
      const practice = state.practice;
      if (practice === null) {
        return { state, result: failure('invalid_transition') };
      }
      const session = findSession(state, practice.sessionSlug);
      if (session === undefined || session.interactionStatus !== 'active') {
        return { state, result: failure('invalid_transition') };
      }
      const endReason =
        practice.activityType === 'activity' &&
        practice.acceptedPositions.length === 5
          ? 'all_answers'
          : practice.activityType === 'vocab_focus'
            ? 'vocab_policy'
            : 'manual_finish';
      const nextState = updateSession(state, session.slug, (item) => ({
        ...item,
        interactionStatus: 'finished',
        endReason,
        assessmentStatus: 'pending',
        feedbackStatus: 'pending',
        stateRevision: nextRevision(item.stateRevision),
        endedAt: SYNTHETIC_NOW,
        updatedAt: SYNTHETIC_NOW,
      }));
      return {
        state: { ...nextState, practice: null },
        result: success(),
      };
    }
    case 'cancelPractice': {
      const practice = state.practice;
      if (practice === null) {
        return { state, result: failure('invalid_transition') };
      }
      const session = findSession(state, practice.sessionSlug);
      if (session === undefined || session.interactionStatus !== 'active') {
        return { state, result: failure('invalid_transition') };
      }
      const nextState = updateSession(state, session.slug, (item) => ({
        ...item,
        interactionStatus: 'cancelled',
        endReason: 'cancelled',
        assessmentStatus: 'not_applicable',
        feedbackStatus: 'not_applicable',
        stateRevision: nextRevision(item.stateRevision),
        endedAt: SYNTHETIC_NOW,
        updatedAt: SYNTHETIC_NOW,
      }));
      return {
        state: { ...nextState, practice: null },
        result: success(),
      };
    }
    case 'retryPractice': {
      const session = findSession(state, action.sessionSlug);
      if (session === undefined) {
        return { state, result: failure('session_not_found') };
      }
      return startPractice(
        { ...state, practice: null },
        session.scenarioSlug,
        session.activityType,
      );
    }
    case 'updateSessionStatus': {
      const session = findSession(state, action.sessionSlug);
      if (session === undefined) {
        return { state, result: failure('session_not_found') };
      }
      const interactionStatus =
        action.patch.interactionStatus ?? session.interactionStatus;
      const needsEnd =
        interactionStatus === 'finished' ||
        interactionStatus === 'failed' ||
        interactionStatus === 'cancelled';
      const assessmentStatus =
        action.patch.assessmentStatus === undefined
          ? session.assessmentStatus
          : action.patch.assessmentStatus;
      const feedbackStatus =
        assessmentStatus === null
          ? null
          : (action.patch.feedbackStatus ?? session.feedbackStatus);
      const finalScore =
        assessmentStatus === 'completed'
          ? (action.patch.finalScore ?? session.finalScore)
          : null;
      if (assessmentStatus === 'completed' && finalScore === null) {
        return { state, result: failure('invalid_transition') };
      }
      return {
        state: updateSession(state, session.slug, (item) => ({
          ...item,
          interactionStatus,
          endReason: needsEnd
            ? (action.patch.endReason ?? item.endReason ?? 'manual_finish')
            : null,
          assessmentStatus,
          feedbackStatus,
          finalScore,
          stateRevision: nextRevision(item.stateRevision),
          endedAt: needsEnd ? (item.endedAt ?? SYNTHETIC_NOW) : null,
          updatedAt: SYNTHETIC_NOW,
        })),
        result: success(),
      };
    }
    case 'updateUserStatus': {
      const user = state.users.find((item) => item.slug === action.userSlug);
      if (user === undefined) {
        return { state, result: failure('user_not_found') };
      }
      return {
        state: {
          ...state,
          users: state.users.map((item) =>
            item.slug === user.slug
              ? { ...item, status: action.status, updatedAt: SYNTHETIC_NOW }
              : item,
          ),
        },
        result: success(),
      };
    }
    case 'updateResultStatus': {
      const result = state.results.find(
        (item) => item.sessionSlug === action.sessionSlug,
      );
      if (result === undefined) {
        return { state, result: failure('result_not_found') };
      }
      const assessment = updateAssessmentStatus(
        result.assessment,
        action.assessmentStatus,
      );
      if (assessment === null && result.assessment !== null) {
        return { state, result: failure('invalid_transition') };
      }
      const session = findSession(state, action.sessionSlug);
      if (session === undefined) {
        return { state, result: failure('session_not_found') };
      }
      const updatedSession: PrototypeSession = {
        ...session,
        assessmentStatus: action.assessmentStatus,
        feedbackStatus: assessment?.feedbackStatus ?? null,
        finalScore: assessment?.finalScore ?? null,
        stateRevision: nextRevision(session.stateRevision),
        updatedAt: SYNTHETIC_NOW,
      };
      return {
        state: {
          ...state,
          sessions: state.sessions.map((item) =>
            item.slug === updatedSession.slug ? updatedSession : item,
          ),
          results: state.results.map((item) =>
            item.sessionSlug === result.sessionSlug
              ? {
                  ...item,
                  assessment,
                  summary: toSessionSummary(updatedSession),
                }
              : item,
          ),
        },
        result: success(),
      };
    }
    default: {
      return { state, result: failure('invalid_transition') };
    }
  }
}

export interface PrototypeStore {
  getState(): PrototypeState;
  subscribe(listener: () => void): () => void;
  dispatch(action: PrototypeStoreAction): PrototypeActionResult;
}

export function createPrototypeStore(
  initialUserSlug: string | null = PROTOTYPE_SLUGS.users.student,
): PrototypeStore {
  let state = createPrototypeState(initialUserSlug);
  const listeners = new Set<() => void>();
  return {
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    dispatch: (action) => {
      const outcome = applyPrototypeAction(state, action);
      state = outcome.state;
      for (const listener of listeners) listener();
      return outcome.result;
    },
  };
}
