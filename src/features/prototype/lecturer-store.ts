import { evaluateScenarioReadiness } from './store';
import {
  countDistinctEligibleQuestions,
  failure,
  findUnit,
  isContentSlug,
  success,
  type PrototypeActionOutcome,
  type PrototypeLecturerAction,
} from './store';
import type { PrototypeLecturerScenarioConfig, PrototypeState } from './types';

/**
 * Lecturer-only content and configuration transitions. The shared prototype
 * store receives this handler from the Lecturer shell, so Student route chunks
 * never carry the Lecturer configuration state or template.
 */
export function applyLecturerAction(
  state: PrototypeState,
  action: PrototypeLecturerAction,
): PrototypeActionOutcome {
  const configs = state.lecturerScenarioConfigs ?? {};
  switch (action.type) {
    case 'deleteUnitDraft': {
      const unit = findUnit(state, action.unitSlug);
      if (unit === undefined) {
        return { state, result: failure('unit_not_found') };
      }
      if (
        unit.status !== 'draft' ||
        state.sessions.some((session) => session.unitSlug === unit.slug)
      ) {
        return { state, result: failure('invalid_transition') };
      }
      const removedScenarioSlugs = new Set(
        state.scenarios
          .filter((scenario) => scenario.unitSlug === unit.slug)
          .map((scenario) => scenario.slug),
      );
      if (
        state.sessions.some((session) =>
          removedScenarioSlugs.has(session.scenarioSlug),
        )
      ) {
        return { state, result: failure('invalid_transition') };
      }
      const nextConfigs = { ...configs };
      for (const slug of removedScenarioSlugs) {
        delete nextConfigs[slug];
      }
      return {
        state: {
          ...state,
          units: state.units.filter((item) => item.slug !== unit.slug),
          scenarios: state.scenarios.filter(
            (scenario) => scenario.unitSlug !== unit.slug,
          ),
          lecturerScenarioConfigs: nextConfigs,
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
              context: action.input.context ?? '',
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
          lecturerScenarioConfigs: {
            ...configs,
            [action.input.slug]: action.input.configuration,
          },
        },
        result: success(),
      };
    }
    case 'setScenarioStatus': {
      const scenario = state.scenarios.find(
        (item) => item.slug === action.scenarioSlug,
      );
      if (scenario === undefined) {
        return { state, result: failure('scenario_not_found') };
      }
      if (action.status === 'published') {
        const config = configs[scenario.slug];
        const readiness = evaluateScenarioReadiness(scenario, config);
        if (!readiness.ready) {
          const hasInsufficientQuestions = readiness.issues.some(
            (issue) => issue.code === 'insufficient_questions',
          );
          return {
            state,
            result: failure(
              hasInsufficientQuestions
                ? 'insufficient_questions'
                : 'invalid_transition',
            ),
          };
        }
      }
      return {
        state: {
          ...state,
          scenarios: state.scenarios.map((item) =>
            item.slug === scenario.slug
              ? { ...item, status: action.status }
              : item,
          ),
        },
        result: success(),
      };
    }
    case 'deleteScenarioDraft': {
      const scenario = state.scenarios.find(
        (item) => item.slug === action.scenarioSlug,
      );
      if (scenario === undefined) {
        return { state, result: failure('scenario_not_found') };
      }
      if (
        scenario.status !== 'draft' ||
        state.sessions.some((session) => session.scenarioSlug === scenario.slug)
      ) {
        return { state, result: failure('invalid_transition') };
      }
      const nextConfigs = { ...configs };
      delete nextConfigs[scenario.slug];
      return {
        state: {
          ...state,
          scenarios: state.scenarios.filter(
            (item) => item.slug !== scenario.slug,
          ),
          lecturerScenarioConfigs: nextConfigs,
        },
        result: success(),
      };
    }
    case 'updateLecturerScenarioConfig': {
      const scenario = state.scenarios.find(
        (item) => item.slug === action.scenarioSlug,
      );
      if (scenario === undefined) {
        return { state, result: failure('scenario_not_found') };
      }
      if (scenario.status !== 'draft') {
        return { state, result: failure('invalid_transition') };
      }
      const existing = configs[scenario.slug];
      if (existing === undefined) {
        return { state, result: failure('invalid_transition') };
      }
      const updatedConfig: PrototypeLecturerScenarioConfig = {
        ...existing,
        objectives: action.patch.objectives ?? existing.objectives,
        notes:
          action.patch.notes === undefined
            ? existing.notes
            : action.patch.notes,
        conversation: action.patch.conversation
          ? {
              ...existing.conversation,
              ...action.patch.conversation,
              guestProfile: action.patch.conversation.guestProfile
                ? {
                    ...existing.conversation.guestProfile,
                    ...action.patch.conversation.guestProfile,
                  }
                : existing.conversation.guestProfile,
              inactivityLimitMs: null,
              maxDurationMs: null,
            }
          : existing.conversation,
        questionDetails:
          action.patch.questionDetails ?? existing.questionDetails,
        vocabDetails: action.patch.vocabDetails ?? existing.vocabDetails,
      };
      return {
        state: {
          ...state,
          lecturerScenarioConfigs: {
            ...configs,
            [scenario.slug]: updatedConfig,
          },
        },
        result: success(),
      };
    }
    case 'setScenarioActivityAvailability': {
      const scenario = state.scenarios.find(
        (item) => item.slug === action.scenarioSlug,
      );
      if (scenario === undefined) {
        return { state, result: failure('scenario_not_found') };
      }
      if (scenario.status !== 'draft') {
        return { state, result: failure('invalid_transition') };
      }
      const config = configs[scenario.slug];
      if (action.available) {
        if (
          action.activityType === 'activity' &&
          countDistinctEligibleQuestions(scenario.questions) < 5
        ) {
          return { state, result: failure('insufficient_questions') };
        }
        if (action.activityType === 'vocab_focus') {
          const eligibleVocab = scenario.vocabReferences.filter((item) => {
            if (item.text.trim().length === 0) return false;
            const detail = config?.vocabDetails[item.key];
            return detail ? detail.eligible : true;
          }).length;
          if (eligibleVocab < 1) {
            return { state, result: failure('invalid_transition') };
          }
        }
        if (
          action.activityType === 'conversation' &&
          scenario.context.trim().length === 0
        ) {
          return { state, result: failure('invalid_transition') };
        }
      }
      const nextActivities = scenario.activities.map((item) =>
        item.activityType === action.activityType
          ? {
              ...item,
              available: action.available,
              unavailableReason: action.available
                ? null
                : 'Disabled by lecturer configuration.',
            }
          : item,
      );
      return {
        state: {
          ...state,
          scenarios: state.scenarios.map((item) =>
            item.slug === scenario.slug
              ? { ...item, activities: nextActivities }
              : item,
          ),
        },
        result: success(),
      };
    }
  }
}
