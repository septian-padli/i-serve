import type {
  PrototypeLecturerScenarioConfig,
  PrototypeObjective,
} from './types';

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
