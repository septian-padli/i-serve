import { describe, expect, test } from 'bun:test';
import { PROTOTYPE_FIXTURES, PROTOTYPE_SLUGS } from './fixtures';
import { createEmptyLecturerScenarioConfig } from './lecturer-config';
import { createInitialLecturerScenarioConfigs } from './lecturer-fixtures';
import { applyLecturerAction } from './lecturer-store';
import {
  applyPrototypeAction,
  createPrototypeState,
  evaluateScenarioReadiness,
  evaluateUnitReadiness,
  selectEligibleQuestions,
} from './store';
import type { PrototypeActionOutcome, PrototypeStoreAction } from './store';
import type { PrototypeState } from './types';

function run(
  state: PrototypeState,
  action: PrototypeStoreAction,
): PrototypeActionOutcome {
  return applyPrototypeAction(state, action, applyLecturerAction);
}

function initial(): PrototypeState {
  return createPrototypeState(PROTOTYPE_SLUGS.users.student, {
    lecturerScenarioConfigs: createInitialLecturerScenarioConfigs(),
  });
}

describe('practice selection and transitions', () => {
  test('starts an activity with exactly five distinct eligible questions', () => {
    const outcome = run(initial(), {
      type: 'startPractice',
      input: {
        scenarioSlug: PROTOTYPE_SLUGS.scenarios.reservationCall,
        activityType: 'activity',
      },
    });
    expect(outcome.result.ok).toBe(true);
    expect(outcome.result.questionCount).toBe(5);
    expect(outcome.state.practice?.questionKeys).toHaveLength(5);
    expect(new Set(outcome.state.practice?.questionKeys).size).toBe(5);
    const scenario = PROTOTYPE_FIXTURES.scenarios.find(
      (item) => item.slug === PROTOTYPE_SLUGS.scenarios.reservationCall,
    );
    const eligibleKeys = new Set(
      scenario?.questions
        .filter((question) => question.eligible)
        .map((question) => question.key),
    );
    for (const key of outcome.state.practice?.questionKeys ?? []) {
      expect(eligibleKeys.has(key)).toBe(true);
    }
  });

  test('never fabricates replacements when fewer than five questions exist', () => {
    const roomService = PROTOTYPE_FIXTURES.scenarios.find(
      (scenario) => scenario.slug === PROTOTYPE_SLUGS.scenarios.roomService,
    );
    expect(selectEligibleQuestions(roomService?.questions ?? [])).toHaveLength(
      2,
    );
    const duplicated = selectEligibleQuestions([
      { key: 'a', text: 'One', eligible: true },
      { key: 'a', text: 'One duplicate', eligible: true },
      { key: 'b', text: 'Two', eligible: true },
      { key: 'c', text: 'Three', eligible: true },
      { key: 'd', text: 'Four', eligible: true },
      { key: 'e', text: 'Five', eligible: true },
      { key: 'f', text: 'Six', eligible: true },
    ]);
    expect(duplicated).toHaveLength(5);
    expect(new Set(duplicated.map((question) => question.key)).size).toBe(5);
  });

  test('blocks unavailable, unpublished and unknown scenarios', () => {
    const state = initial();
    const disabled = run(state, {
      type: 'startPractice',
      input: {
        scenarioSlug: PROTOTYPE_SLUGS.scenarios.roomService,
        activityType: 'conversation',
      },
    });
    const draft = run(state, {
      type: 'startPractice',
      input: {
        scenarioSlug: PROTOTYPE_SLUGS.scenarios.orderTaking,
        activityType: 'vocab_focus',
      },
    });
    const unavailable = run(state, {
      type: 'startPractice',
      input: {
        scenarioSlug: PROTOTYPE_SLUGS.scenarios.reservationCall,
        activityType: 'vocab_focus',
      },
    });
    const missing = run(state, {
      type: 'startPractice',
      input: {
        scenarioSlug: PROTOTYPE_SLUGS.invalid.scenario,
        activityType: 'conversation',
      },
    });
    expect(disabled.result.reason).toBe('scenario_not_published');
    expect(draft.result.reason).toBe('scenario_not_published');
    expect(unavailable.result.reason).toBe('activity_unavailable');
    expect(missing.result.reason).toBe('scenario_not_found');
  });

  test('progresses, finishes and retries an activity without inventing a score', () => {
    const started = run(initial(), {
      type: 'startPractice',
      input: {
        scenarioSlug: PROTOTYPE_SLUGS.scenarios.reservationCall,
        activityType: 'activity',
      },
    });
    const sessionSlug = started.result.sessionSlug;
    expect(sessionSlug).toBeDefined();

    let state = started.state;
    expect(
      run(state, { type: 'recordQuestionPlayed', position: 0 }).result.ok,
    ).toBe(false);
    state = run(state, { type: 'recordQuestionPlayed', position: 1 }).state;
    state = run(state, { type: 'recordQuestionPlayed', position: 1 }).state;
    expect(state.practice?.playedPositions).toEqual([1]);

    for (const position of [1, 2, 3, 4, 5]) {
      state = run(state, { type: 'submitQuestion', position }).state;
    }
    expect(state.practice?.acceptedPositions).toHaveLength(5);
    expect(state.practice?.currentPosition).toBeNull();

    state = run(state, { type: 'finishPractice' }).state;
    expect(state.practice).toBeNull();
    const session = state.sessions.find((item) => item.slug === sessionSlug);
    expect(session?.interactionStatus).toBe('finished');
    expect(session?.assessmentStatus).toBe('pending');
    expect(session?.finalScore).toBeNull();
    expect(
      state.results.some((result) => result.sessionSlug === sessionSlug),
    ).toBe(false);

    const retried = run(state, {
      type: 'retryPractice',
      sessionSlug: sessionSlug ?? '',
    });
    expect(retried.result.ok).toBe(true);
    expect(retried.state.practice?.questionKeys).toHaveLength(5);
  });

  test('cancels an active practice with an ended status', () => {
    const started = run(initial(), {
      type: 'startPractice',
      input: {
        scenarioSlug: PROTOTYPE_SLUGS.scenarios.reservationCall,
        activityType: 'conversation',
      },
    });
    const cancelled = run(started.state, { type: 'cancelPractice' });
    expect(cancelled.result.ok).toBe(true);
    expect(cancelled.state.practice).toBeNull();
    const session = cancelled.state.sessions.find(
      (item) => item.slug === started.result.sessionSlug,
    );
    expect(session?.interactionStatus).toBe('cancelled');
    expect(session?.endReason).toBe('cancelled');
    expect(session?.endedAt).not.toBeNull();
  });

  test('an early activity finish is manual, not all answers', () => {
    let state = run(initial(), {
      type: 'startPractice',
      input: {
        scenarioSlug: PROTOTYPE_SLUGS.scenarios.reservationCall,
        activityType: 'activity',
      },
    }).state;
    const sessionSlug = state.practice?.sessionSlug;
    state = run(state, { type: 'submitQuestion', position: 1 }).state;
    state = run(state, { type: 'finishPractice' }).state;
    const session = state.sessions.find((item) => item.slug === sessionSlug);
    expect(session?.endReason).toBe('manual_finish');
  });

  test('rejects unknown sessions and users without changing state', () => {
    const state = initial();
    const retry = run(state, {
      type: 'retryPractice',
      sessionSlug: PROTOTYPE_SLUGS.invalid.session,
    });
    expect(retry.result.reason).toBe('session_not_found');
    const switchUser = run(state, {
      type: 'switchUser',
      userSlug: PROTOTYPE_SLUGS.invalid.user,
    });
    expect(switchUser.result.reason).toBe('user_not_found');
    expect(switchUser.state).toBe(state);
  });
});

describe('draft editing', () => {
  test('creates and edits draft content only', () => {
    let state = initial();
    const created = run(state, {
      type: 'createUnitDraft',
      input: { slug: 'draft-unit-one', title: 'Draft Unit One' },
    });
    expect(created.result.ok).toBe(true);
    state = run(created.state, {
      type: 'updateUnitDraft',
      unitSlug: 'draft-unit-one',
      patch: {
        title: 'Draft Unit One Updated',
        objectives: [{ key: 'draft-objective', text: 'Draft objective text.' }],
      },
    }).state;
    const draft = state.units.find((unit) => unit.slug === 'draft-unit-one');
    expect(draft?.title).toBe('Draft Unit One Updated');
    expect(draft?.objectives).toHaveLength(1);
    expect(draft?.version).toBe(2);

    const publishedEdit = run(state, {
      type: 'updateUnitDraft',
      unitSlug: PROTOTYPE_SLUGS.units.telephoneCourtesy,
      patch: { title: 'Changed' },
    });
    expect(publishedEdit.result.reason).toBe('invalid_transition');

    const duplicate = run(state, {
      type: 'createUnitDraft',
      input: {
        slug: PROTOTYPE_SLUGS.units.telephoneCourtesy,
        title: 'Duplicate',
      },
    });
    expect(duplicate.result.reason).toBe('slug_in_use');

    const invalid = run(state, {
      type: 'createUnitDraft',
      input: { slug: 'create', title: 'Invalid' },
    });
    expect(invalid.result.reason).toBe('invalid_slug');

    const scenario = run(state, {
      type: 'createScenarioDraft',
      input: {
        slug: 'draft-scenario-one',
        unitSlug: 'draft-unit-one',
        title: 'Draft Scenario One',
        configuration: createEmptyLecturerScenarioConfig(),
      },
    });
    expect(scenario.result.ok).toBe(true);
    state = run(scenario.state, {
      type: 'updateScenarioDraft',
      scenarioSlug: 'draft-scenario-one',
      patch: {
        questions: [
          { key: 'draft-q1', text: 'Draft question one?', eligible: true },
        ],
      },
    }).state;
    expect(
      state.scenarios.find((item) => item.slug === 'draft-scenario-one')
        ?.questions,
    ).toHaveLength(1);

    const start = run(state, {
      type: 'startPractice',
      input: {
        scenarioSlug: 'draft-scenario-one',
        activityType: 'conversation',
      },
    });
    expect(start.result.reason).toBe('scenario_not_published');
  });
});

describe('status previews and academic guards', () => {
  test('does not mark a session completed without an existing score', () => {
    const state = initial();
    const outcome = run(state, {
      type: 'updateSessionStatus',
      sessionSlug: PROTOTYPE_SLUGS.sessions.pending,
      patch: { assessmentStatus: 'completed' },
    });
    expect(outcome.result.reason).toBe('invalid_transition');
  });

  test('clears scores when a held result status is previewed', () => {
    const state = initial();
    const outcome = run(state, {
      type: 'updateResultStatus',
      sessionSlug: PROTOTYPE_SLUGS.sessions.conversation,
      assessmentStatus: 'withheld',
    });
    expect(outcome.result.ok).toBe(true);
    const result = outcome.state.results.find(
      (item) => item.sessionSlug === PROTOTYPE_SLUGS.sessions.conversation,
    );
    expect(result?.assessment?.finalScore).toBeNull();
    expect(result?.summary.finalScore).toBeNull();

    const restored = run(outcome.state, {
      type: 'updateResultStatus',
      sessionSlug: PROTOTYPE_SLUGS.sessions.conversation,
      assessmentStatus: 'completed',
    });
    expect(restored.result.reason).toBe('invalid_transition');
  });

  test('previews account status without touching sessions', () => {
    const state = initial();
    const outcome = run(state, {
      type: 'updateUserStatus',
      userSlug: PROTOTYPE_SLUGS.users.student2,
      status: 'active',
    });
    expect(outcome.result.ok).toBe(true);
    expect(
      outcome.state.users.find(
        (user) => user.slug === PROTOTYPE_SLUGS.users.student2,
      )?.status,
    ).toBe('active');
    expect(outcome.state.sessions).toHaveLength(state.sessions.length);

    const missing = run(state, {
      type: 'updateUserStatus',
      userSlug: PROTOTYPE_SLUGS.invalid.user,
      status: 'active',
    });
    expect(missing.result.reason).toBe('user_not_found');
  });
});

describe('reset and account boundaries', () => {
  test('reset clears drafts and active practice back to fixtures', () => {
    let state = run(initial(), {
      type: 'createUnitDraft',
      input: { slug: 'reset-draft', title: 'Reset Draft' },
    }).state;
    state = run(state, {
      type: 'startPractice',
      input: {
        scenarioSlug: PROTOTYPE_SLUGS.scenarios.reservationCall,
        activityType: 'conversation',
      },
    }).state;
    const reset = run(state, { type: 'reset' });
    expect(reset.state.activeUserSlug).toBe(PROTOTYPE_SLUGS.users.student);
    expect(reset.state.practice).toBeNull();
    expect(reset.state.units.some((unit) => unit.slug === 'reset-draft')).toBe(
      false,
    );
    expect(reset.state.sessions).toHaveLength(
      PROTOTYPE_FIXTURES.sessions.length,
    );
  });

  test('account change clears practice, edits and prior account data', () => {
    let state = run(initial(), {
      type: 'startPractice',
      input: {
        scenarioSlug: PROTOTYPE_SLUGS.scenarios.reservationCall,
        activityType: 'conversation',
      },
    }).state;
    const startedSlug = state.practice?.sessionSlug;
    state = run(state, {
      type: 'createUnitDraft',
      input: { slug: 'account-draft', title: 'Account Draft' },
    }).state;

    const switched = run(state, {
      type: 'switchUser',
      userSlug: PROTOTYPE_SLUGS.users.student2,
    });
    expect(switched.result.ok).toBe(true);
    expect(switched.state.activeUserSlug).toBe(PROTOTYPE_SLUGS.users.student2);
    expect(switched.state.practice).toBeNull();
    expect(switched.state.sessions).toEqual([]);
    expect(switched.state.results).toEqual([]);
    expect(switched.state.statistics.overall.status).toBe('unavailable');
    expect(
      switched.state.units.some((unit) => unit.slug === 'account-draft'),
    ).toBe(false);

    const back = run(switched.state, {
      type: 'switchUser',
      userSlug: PROTOTYPE_SLUGS.users.student,
    }).state;
    expect(back.practice).toBeNull();
    expect(back.sessions.some((session) => session.slug === startedSlug)).toBe(
      false,
    );
    expect(back.sessions).toHaveLength(PROTOTYPE_FIXTURES.sessions.length);
  });

  test('sign out clears account state and blocks new practice', () => {
    const signedOut = run(initial(), { type: 'signOut' });
    expect(signedOut.state.activeUserSlug).toBeNull();
    expect(signedOut.state.sessions).toEqual([]);
    expect(signedOut.state.results).toEqual([]);
    expect(signedOut.state.statistics.overall.status).toBe('unavailable');
    const start = run(signedOut.state, {
      type: 'startPractice',
      input: {
        scenarioSlug: PROTOTYPE_SLUGS.scenarios.reservationCall,
        activityType: 'conversation',
      },
    });
    expect(start.result.reason).toBe('account_required');
  });
});

describe('lecturer readiness, publication and config persistence', () => {
  test('validates unit readiness and toggles unit status in memory', () => {
    let state = run(initial(), {
      type: 'createUnitDraft',
      input: { slug: 'draft-ready-unit', title: 'Draft Ready Unit' },
    }).state;

    const emptyPublish = run(state, {
      type: 'setUnitStatus',
      unitSlug: 'draft-ready-unit',
      status: 'published',
    });
    expect(emptyPublish.result.ok).toBe(false);
    expect(emptyPublish.result.reason).toBe('invalid_transition');

    state = run(state, {
      type: 'updateUnitDraft',
      unitSlug: 'draft-ready-unit',
      patch: {
        material: {
          type: 'doc',
          content: [
            {
              type: 'paragraph',
              content: [{ type: 'text', text: 'Updated study material.' }],
            },
          ],
        },
      },
    }).state;
    const unit = state.units.find((item) => item.slug === 'draft-ready-unit');
    expect(evaluateUnitReadiness(unit!, []).ready).toBe(true);

    const published = run(state, {
      type: 'setUnitStatus',
      unitSlug: 'draft-ready-unit',
      status: 'published',
    });
    expect(published.result.ok).toBe(true);
    expect(
      published.state.units.find((item) => item.slug === 'draft-ready-unit')
        ?.status,
    ).toBe('published');

    const blockedDelete = run(published.state, {
      type: 'deleteUnitDraft',
      unitSlug: 'draft-ready-unit',
    });
    expect(blockedDelete.result.reason).toBe('invalid_transition');

    const unpublished = run(published.state, {
      type: 'setUnitStatus',
      unitSlug: 'draft-ready-unit',
      status: 'draft',
    });
    const deleted = run(unpublished.state, {
      type: 'deleteUnitDraft',
      unitSlug: 'draft-ready-unit',
    });
    expect(deleted.result.ok).toBe(true);
    expect(
      deleted.state.units.some((item) => item.slug === 'draft-ready-unit'),
    ).toBe(false);
  });

  test('enforces five distinct eligible questions before enabling or publishing Activity', () => {
    let state = run(initial(), {
      type: 'createScenarioDraft',
      input: {
        slug: 'new-order-scenario',
        unitSlug: PROTOTYPE_SLUGS.units.menuTalk,
        title: 'New Order Scenario',
        context: 'Synthetic order line.',
        configuration: createEmptyLecturerScenarioConfig(),
      },
    }).state;

    state = run(state, {
      type: 'updateScenarioDraft',
      scenarioSlug: 'new-order-scenario',
      patch: {
        questions: [
          { key: 'q1', text: 'One?', eligible: true },
          { key: 'q2', text: 'Two?', eligible: true },
          { key: 'q3', text: 'Three?', eligible: true },
          { key: 'q4', text: 'Four?', eligible: true },
          { key: 'q4', text: 'Duplicate key?', eligible: true },
        ],
      },
    }).state;

    const enableAttempt = run(state, {
      type: 'setScenarioActivityAvailability',
      scenarioSlug: 'new-order-scenario',
      activityType: 'activity',
      available: true,
    });
    expect(enableAttempt.result.ok).toBe(false);
    expect(enableAttempt.result.reason).toBe('insufficient_questions');

    state = run(state, {
      type: 'updateScenarioDraft',
      scenarioSlug: 'new-order-scenario',
      patch: {
        questions: [
          { key: 'q1', text: 'One?', eligible: true },
          { key: 'q2', text: 'Two?', eligible: true },
          { key: 'q3', text: 'Three?', eligible: true },
          { key: 'q4', text: 'Four?', eligible: true },
          { key: 'q5', text: 'Five?', eligible: true },
        ],
      },
    }).state;

    const enabled = run(state, {
      type: 'setScenarioActivityAvailability',
      scenarioSlug: 'new-order-scenario',
      activityType: 'activity',
      available: true,
    });
    expect(enabled.result.ok).toBe(true);

    const readiness = evaluateScenarioReadiness(
      enabled.state.scenarios.find(
        (item) => item.slug === 'new-order-scenario',
      )!,
      enabled.state.lecturerScenarioConfigs?.['new-order-scenario'],
    );
    expect(readiness.ready).toBe(true);
    expect(readiness.eligibleQuestionCount).toBe(5);

    const published = run(enabled.state, {
      type: 'setScenarioStatus',
      scenarioSlug: 'new-order-scenario',
      status: 'published',
    });
    expect(published.result.ok).toBe(true);
  });

  test('persists lecturer conversation and question details while keeping unresolved policy fields null', () => {
    const state = initial();
    const updated = run(state, {
      type: 'updateLecturerScenarioConfig',
      scenarioSlug: PROTOTYPE_SLUGS.scenarios.orderTaking,
      patch: {
        conversation: {
          initiator: 'ai',
          studentRole: 'Senior Server',
          inactivityLimitMs: '9999',
          maxDurationMs: '9999',
        },
        questionDetails: {
          'ord-1': {
            referenceAnswer: 'Today’s soup is roasted tomato basil.',
            expectedPoints: ['Name the soup clearly'],
            audioStatus: 'ready',
          },
        },
      },
    });
    expect(updated.result.ok).toBe(true);
    const config =
      updated.state.lecturerScenarioConfigs?.[
        PROTOTYPE_SLUGS.scenarios.orderTaking
      ];
    expect(config?.conversation.studentRole).toBe('Senior Server');
    expect(config?.conversation.inactivityLimitMs).toBeNull();
    expect(config?.conversation.maxDurationMs).toBeNull();
    expect(config?.activityConfig.replayLimit).toBeNull();
    expect(config?.vocabConfig.minimumScore).toBeNull();
    expect(config?.questionDetails['ord-1']?.expectedPoints).toEqual([
      'Name the soup clearly',
    ]);
  });

  test('starts vocab_focus practice on published menu-explanation fixture with unresolved policy fields null', () => {
    const start = run(initial(), {
      type: 'startPractice',
      input: {
        scenarioSlug: PROTOTYPE_SLUGS.scenarios.menuExplanation,
        activityType: 'vocab_focus',
      },
    });
    expect(start.result.ok).toBe(true);
    expect(start.state.practice?.scenarioSlug).toBe(
      PROTOTYPE_SLUGS.scenarios.menuExplanation,
    );
    expect(start.state.practice?.activityType).toBe('vocab_focus');
    const vocabConfig =
      start.state.lecturerScenarioConfigs?.[
        PROTOTYPE_SLUGS.scenarios.menuExplanation
      ]?.vocabConfig;
    expect(vocabConfig?.itemCount).toBeNull();
    expect(vocabConfig?.minimumScore).toBeNull();
    expect(vocabConfig?.maxAcademicAttempts).toBeNull();
  });
});
