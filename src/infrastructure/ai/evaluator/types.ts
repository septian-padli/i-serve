import type { NormalizedSpeechEvidence } from '../../../contracts/dto';
import type { RubricCriterionSpec } from '../../../features/conversation/scoring';
import type { TimelineEntry } from '../../evidence/types';

export interface ConversationEvaluationInput {
  sessionId: string;
  rubricVersionId: string;
  aiConfigurationVersionId: string;
  scenarioTitle: string;
  scenarioContext: Record<string, unknown>;
  studentRole: string;
  meaning: string | null;
  rules: Array<{ key: string; text: string }>;
  objectiveOutcomes: Record<string, unknown> | null;
  timeline: TimelineEntry[];
  speechEvidence: NormalizedSpeechEvidence[];
  criteria: RubricCriterionSpec[];
}

export interface EvaluatorCallResult {
  rawJudgment: unknown;
  providerRequestId: string | null;
  actualModel: string;
  usageMetrics: Record<string, unknown>;
}

export interface ConversationEvaluatorAdapter {
  evaluate(input: ConversationEvaluationInput): Promise<EvaluatorCallResult>;
}
