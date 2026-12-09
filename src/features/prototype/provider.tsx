'use client';

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { PROTOTYPE_FIXTURES, PROTOTYPE_SLUGS } from './fixtures';
import { createPrototypeStore } from './store';
import type {
  PrototypeLecturerHandler,
  PrototypeStateExtension,
  PrototypeStoreAction,
} from './store';
import type {
  PrototypeActionResult,
  PrototypeActions,
  PrototypeStartResult,
  PrototypeState,
} from './types';

export interface PrototypeContextValue {
  readonly state: PrototypeState;
  readonly actions: PrototypeActions;
}

const PrototypeContext = createContext<PrototypeContextValue | null>(null);

export interface PrototypeProviderProps {
  readonly children: ReactNode;
  readonly initialUserSlug?: string | null;
  /**
   * Role-scoped state seed and action handler. Only the Lecturer shell supplies
   * them, so Student route chunks never carry Lecturer configuration code.
   */
  readonly initialStateExtension?: PrototypeStateExtension;
  readonly lecturerHandler?: PrototypeLecturerHandler;
}

function startResult(result: PrototypeActionResult): PrototypeStartResult {
  if (result.ok && result.sessionSlug !== undefined) {
    return {
      ok: true,
      sessionSlug: result.sessionSlug,
      questionCount: result.questionCount ?? 0,
    };
  }
  return { ok: false, reason: result.reason ?? 'invalid_transition' };
}

export function PrototypeProvider({
  children,
  initialUserSlug = PROTOTYPE_SLUGS.users.student,
  initialStateExtension,
  lecturerHandler,
}: PrototypeProviderProps) {
  const [store] = useState(() => {
    const known =
      initialUserSlug !== null &&
      PROTOTYPE_FIXTURES.users.some((user) => user.slug === initialUserSlug);
    return createPrototypeStore(
      known ? initialUserSlug : null,
      initialStateExtension,
      lecturerHandler,
    );
  });
  const state = useSyncExternalStore(
    store.subscribe,
    store.getState,
    store.getState,
  );

  const execute = useCallback(
    (action: PrototypeStoreAction): PrototypeActionResult =>
      store.dispatch(action),
    [store],
  );

  const actions = useMemo<PrototypeActions>(
    () => ({
      reset: () => {
        execute({ type: 'reset' });
      },
      signOut: () => {
        execute({ type: 'signOut' });
      },
      switchUser: (userSlug) => execute({ type: 'switchUser', userSlug }),
      createUnitDraft: (input) => execute({ type: 'createUnitDraft', input }),
      updateUnitDraft: (unitSlug, patch) =>
        execute({ type: 'updateUnitDraft', unitSlug, patch }),
      setUnitStatus: (unitSlug, status) =>
        execute({ type: 'setUnitStatus', unitSlug, status }),
      deleteUnitDraft: (unitSlug) =>
        execute({ type: 'deleteUnitDraft', unitSlug }),
      createScenarioDraft: (input) =>
        execute({ type: 'createScenarioDraft', input }),
      updateScenarioDraft: (scenarioSlug, patch) =>
        execute({ type: 'updateScenarioDraft', scenarioSlug, patch }),
      setScenarioStatus: (scenarioSlug, status) =>
        execute({ type: 'setScenarioStatus', scenarioSlug, status }),
      deleteScenarioDraft: (scenarioSlug) =>
        execute({ type: 'deleteScenarioDraft', scenarioSlug }),
      updateLecturerScenarioConfig: (scenarioSlug, patch) =>
        execute({ type: 'updateLecturerScenarioConfig', scenarioSlug, patch }),
      setScenarioActivityAvailability: (
        scenarioSlug,
        activityType,
        available,
      ) =>
        execute({
          type: 'setScenarioActivityAvailability',
          scenarioSlug,
          activityType,
          available,
        }),
      startPractice: (input) =>
        startResult(execute({ type: 'startPractice', input })),
      recordQuestionPlayed: (position) =>
        execute({ type: 'recordQuestionPlayed', position }),
      submitQuestion: (position) =>
        execute({ type: 'submitQuestion', position }),
      finishPractice: () => execute({ type: 'finishPractice' }),
      cancelPractice: () => execute({ type: 'cancelPractice' }),
      retryPractice: (sessionSlug) =>
        startResult(execute({ type: 'retryPractice', sessionSlug })),
      updateSessionStatus: (sessionSlug, patch) =>
        execute({ type: 'updateSessionStatus', sessionSlug, patch }),
      updateUserStatus: (userSlug, status) =>
        execute({ type: 'updateUserStatus', userSlug, status }),
      updateResultStatus: (sessionSlug, assessmentStatus) =>
        execute({ type: 'updateResultStatus', sessionSlug, assessmentStatus }),
    }),
    [execute],
  );

  const value = useMemo<PrototypeContextValue>(
    () => ({ state, actions }),
    [state, actions],
  );

  return (
    <PrototypeContext.Provider value={value}>
      {children}
    </PrototypeContext.Provider>
  );
}

export function usePrototype(): PrototypeContextValue {
  const value = useContext(PrototypeContext);
  if (value === null) {
    throw new Error('usePrototype must be used within a PrototypeProvider.');
  }
  return value;
}
