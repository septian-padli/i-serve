import type { NormalizedSpeechEvidence } from '../../../contracts/dto';
import type { RubricCriterionSpec } from '../../../features/conversation/scoring';
import type { TimelineEntry } from '../../evidence/types';

export interface EvaluatorCallOptions {
  signal?: AbortSignal;
  /** Absolute epoch milliseconds bounding the whole retry operation. */
  deadlineAtMs?: number;
}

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
  /** Caller cancellation signal; aborts pending I/O or retry delay. */
  signal?: AbortSignal;
}

export interface EvaluatorCallResult {
  rawJudgment: unknown;
  providerRequestId: string | null;
  actualModel: string;
  /** Authoritative adapter provenance; never inferred from model labels. */
  providerKind?: 'mock' | 'live';
  usageMetrics: Record<string, unknown>;
}

export interface ConversationEvaluatorAdapter {
  evaluate(
    input: ConversationEvaluationInput,
    options?: EvaluatorCallOptions,
  ): Promise<EvaluatorCallResult>;
}
