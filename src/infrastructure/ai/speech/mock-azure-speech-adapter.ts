import type {
  SpeechAssessmentAdapter,
  SpeechAssessmentCallResult,
  SpeechSegmentInput,
} from './types';

export type MockAzureSpeechMode =
  'valid' | 'insufficient' | 'technical_failed' | 'throw';

export interface MockAzureSpeechAdapterOptions {
  defaultMode?: MockAzureSpeechMode;
  locale?: string;
  actualModel?: string;
}

export class MockAzureSpeechAdapter implements SpeechAssessmentAdapter {
  private readonly defaultMode: MockAzureSpeechMode;
  private readonly locale: string;
  private readonly actualModel: string;
  private readonly modeQueue: MockAzureSpeechMode[] = [];
  readonly recordedCalls: Array<{
    sessionId: string;
    segmentNo: number;
    byteLength: number;
  }> = [];

  constructor(options: MockAzureSpeechAdapterOptions = {}) {
    this.defaultMode = options.defaultMode ?? 'valid';
    this.locale = options.locale ?? 'en-US';
    this.actualModel =
      options.actualModel ?? 'azure-speech-pronunciation-mock-v1';
  }

  enqueueModes(...modes: MockAzureSpeechMode[]): void {
    this.modeQueue.push(...modes);
  }

  async assessSegment(
    input: SpeechSegmentInput,
  ): Promise<SpeechAssessmentCallResult> {
    this.recordedCalls.push({
      sessionId: input.sessionId,
      segmentNo: input.segmentNo,
      byteLength: input.pcmBytes.byteLength,
    });

    const mode = this.modeQueue.shift() ?? this.defaultMode;
    const durationMs = Math.max(
      1,
      Math.round(
        (input.pcmBytes.byteLength * 1000) /
          (input.sampleRateHz * input.channels * 2),
      ),
    );
    const requestId = `mock-az-${crypto.randomUUID()}`;
    const locale = input.locale ?? this.locale;

    if (mode === 'throw') {
      throw new Error('SPEECH_PROVIDER_UNAVAILABLE');
    }

    if (mode === 'technical_failed') {
      return {
        evidence: {
          sessionId: input.sessionId,
          aiConfigurationVersionId: input.aiConfigurationVersionId,
          source: {
            kind: 'conversation',
            conversationSessionId: input.sessionId,
          },
          segmentNo: input.segmentNo,
          status: 'technical_failed',
          provider: 'azure',
          actualModel: this.actualModel,
          locale,
          assessmentMode: 'unscripted',
          metrics: null,
          audioDurationMs: String(durationMs),
          failureCode: 'SPEECH_PROVIDER_TIMEOUT',
        },
        providerRequestId: requestId,
        actualModel: this.actualModel,
        usageMetrics: { audioDurationMs: durationMs, billed: false },
      };
    }

    if (mode === 'insufficient') {
      return {
        evidence: {
          sessionId: input.sessionId,
          aiConfigurationVersionId: input.aiConfigurationVersionId,
          source: {
            kind: 'conversation',
            conversationSessionId: input.sessionId,
          },
          segmentNo: input.segmentNo,
          status: 'insufficient',
          provider: 'azure',
          actualModel: this.actualModel,
          locale,
          assessmentMode: 'unscripted',
          metrics: {
            accuracyScore: null,
            fluencyScore: null,
            completenessScore: null,
            prosodyScore: null,
            pronunciationScore: null,
            words: [],
          },
          audioDurationMs: String(durationMs),
          failureCode: 'INSUFFICIENT_SPEECH',
        },
        providerRequestId: requestId,
        actualModel: this.actualModel,
        usageMetrics: { audioDurationMs: durationMs, billed: true },
      };
    }

    return {
      evidence: {
        sessionId: input.sessionId,
        aiConfigurationVersionId: input.aiConfigurationVersionId,
        source: {
          kind: 'conversation',
          conversationSessionId: input.sessionId,
        },
        segmentNo: input.segmentNo,
        status: 'valid',
        provider: 'azure',
        actualModel: this.actualModel,
        locale,
        assessmentMode: 'unscripted',
        metrics: {
          accuracyScore: '86.5',
          fluencyScore: '81',
          completenessScore: '92',
          prosodyScore: '79.5',
          pronunciationScore: '84',
          words: [
            {
              word: 'hello',
              accuracyScore: '90',
              phonemes: [{ phoneme: 'h', accuracyScore: '92' }],
            },
          ],
        },
        audioDurationMs: String(durationMs),
        failureCode: null,
      },
      providerRequestId: requestId,
      actualModel: this.actualModel,
      usageMetrics: { audioDurationMs: durationMs, billed: true },
    };
  }
}
