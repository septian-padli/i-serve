import type {
  ConversationEvaluationInput,
  ConversationEvaluatorAdapter,
  EvaluatorCallOptions,
  EvaluatorCallResult,
} from './types';

export type MockEvaluatorScriptStep =
  | { mode: 'worked_example'; feedback?: string | null }
  | {
      mode: 'ratings';
      ratings: Record<string, string | null>;
      neKeys?: string[];
      feedback?: string | null;
    }
  | { mode: 'ne'; neKey: string; feedback?: string | null }
  | { mode: 'malformed'; rawJudgment?: unknown }
  | { mode: 'throw'; errorCode?: string };

const WORKED_EXAMPLE_RATINGS: Record<string, string> = {
  coherence: '4',
  fluency: '3',
  pronunciation: '4',
  grammar: '3',
  vocabulary: '4',
  interaction: '4',
};

export class MockGeminiEvaluatorAdapter implements ConversationEvaluatorAdapter {
  private readonly defaultStep: MockEvaluatorScriptStep;
  private readonly actualModel: string;
  private readonly scriptQueue: MockEvaluatorScriptStep[] = [];
  readonly recordedCalls: Array<{
    sessionId: string;
    aiConfigurationVersionId: string;
    attemptIndex: number;
  }> = [];

  constructor(
    options: {
      defaultStep?: MockEvaluatorScriptStep;
      actualModel?: string;
    } = {},
  ) {
    this.defaultStep = options.defaultStep ?? {
      mode: 'worked_example',
      feedback: 'Clear task completion with moderate fluency pauses.',
    };
    this.actualModel = options.actualModel ?? 'gemini-evaluator-mock-v1';
  }

  enqueueSteps(...steps: MockEvaluatorScriptStep[]): void {
    this.scriptQueue.push(...steps);
  }

  async evaluate(
    input: ConversationEvaluationInput,
    options: EvaluatorCallOptions = {},
  ): Promise<EvaluatorCallResult> {
    const signal = options.signal ?? input.signal;
    if (signal?.aborted) {
      throw signal.reason ?? new DOMException('Aborted', 'AbortError');
    }
    const attemptIndex = this.recordedCalls.length + 1;
    this.recordedCalls.push({
      sessionId: input.sessionId,
      aiConfigurationVersionId: input.aiConfigurationVersionId,
      attemptIndex,
    });

    const step = this.scriptQueue.shift() ?? this.defaultStep;
    const providerRequestId = `mock-gem-${crypto.randomUUID()}`;

    if (step.mode === 'throw') {
      throw new Error(step.errorCode ?? 'EVALUATOR_PROVIDER_UNAVAILABLE');
    }

    if (step.mode === 'malformed') {
      return {
        rawJudgment: step.rawJudgment ?? {
          sessionId: input.sessionId,
          rubricVersionId: input.rubricVersionId,
          aiConfigurationVersionId: input.aiConfigurationVersionId,
          judgments: [],
          feedback: null,
        },
        providerRequestId,
        actualModel: this.actualModel,
        providerKind: 'mock',
        usageMetrics: { inputTokens: 120, outputTokens: 20 },
      };
    }

    const defaultRef =
      input.timeline[0] !== undefined
        ? `turn:${input.timeline[0].turnNo}`
        : 'segment:1';

    if (step.mode === 'ne') {
      return {
        rawJudgment: {
          sessionId: input.sessionId,
          rubricVersionId: input.rubricVersionId,
          aiConfigurationVersionId: input.aiConfigurationVersionId,
          judgments: input.criteria.map((criterion) =>
            criterion.criterionKey === step.neKey
              ? {
                  criterionKey: criterion.criterionKey,
                  evidenceStatus: 'ne',
                  rating: null,
                  feedback: 'Insufficient observable student speech evidence.',
                  supportingReferences: [],
                }
              : {
                  criterionKey: criterion.criterionKey,
                  evidenceStatus: 'rated',
                  rating: WORKED_EXAMPLE_RATINGS[criterion.criterionKey] ?? '4',
                  feedback: `Observed performance for ${criterion.criterionKey}.`,
                  supportingReferences: [defaultRef],
                },
          ),
          feedback:
            step.feedback !== undefined
              ? step.feedback
              : 'Partial evidence recorded; overall rating withheld.',
        },
        providerRequestId,
        actualModel: this.actualModel,
        providerKind: 'mock',
        usageMetrics: { inputTokens: 240, outputTokens: 140 },
      };
    }

    const neSet = new Set(step.mode === 'ratings' ? (step.neKeys ?? []) : []);
    const customRatings = step.mode === 'ratings' ? step.ratings : {};

    return {
      rawJudgment: {
        sessionId: input.sessionId,
        rubricVersionId: input.rubricVersionId,
        aiConfigurationVersionId: input.aiConfigurationVersionId,
        judgments: input.criteria.map((criterion) => {
          if (neSet.has(criterion.criterionKey)) {
            return {
              criterionKey: criterion.criterionKey,
              evidenceStatus: 'ne',
              rating: null,
              feedback: 'Not enough evidence.',
              supportingReferences: [],
            };
          }
          const rating =
            customRatings[criterion.criterionKey] ??
            WORKED_EXAMPLE_RATINGS[criterion.criterionKey] ??
            '4';
          return {
            criterionKey: criterion.criterionKey,
            evidenceStatus: 'rated',
            rating,
            feedback: `Criterion ${criterion.criterionKey} evaluated.`,
            supportingReferences: [defaultRef],
          };
        }),
        feedback:
          step.feedback !== undefined
            ? step.feedback
            : 'Clear task completion with moderate fluency pauses.',
      },
      providerRequestId,
      actualModel: this.actualModel,
      providerKind: 'mock',
      usageMetrics: { inputTokens: 320, outputTokens: 185 },
    };
  }
}
