import type {
  SpeechAssessmentAdapter,
  SpeechAssessmentCallResult,
  SpeechSegmentInput,
} from './types';

function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) {
    throw signal.reason ?? new DOMException('Aborted', 'AbortError');
  }
}

export type MockAzureSpeechMode =
  'valid' | 'insufficient' | 'technical_failed' | 'throw';

export interface MockAzureSpeechAdapterOptions {
  defaultMode?: MockAzureSpeechMode;
  locale?: string;
  actualModel?: string;
  defaultPronunciationScore?: number;
}

export class MockAzureSpeechAdapter implements SpeechAssessmentAdapter {
  private readonly defaultMode: MockAzureSpeechMode;
  private readonly locale: string;
  private readonly actualModel: string;
  private readonly defaultPronunciationScore: number | undefined;
  private readonly modeQueue: MockAzureSpeechMode[] = [];
  private readonly scoreQueue: number[] = [];
  private readonly e2eReferenceCalls = new Map<string, number>();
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
    this.defaultPronunciationScore = options.defaultPronunciationScore;
  }

  enqueueModes(...modes: MockAzureSpeechMode[]): void {
    this.modeQueue.push(...modes);
  }

  enqueueScores(...scores: number[]): void {
    this.scoreQueue.push(...scores);
  }

  async assessSegment(
    input: SpeechSegmentInput,
  ): Promise<SpeechAssessmentCallResult> {
    throwIfAborted(input.signal);
    this.recordedCalls.push({
      sessionId: input.sessionId,
      segmentNo: input.segmentNo,
      byteLength: input.pcmBytes.byteLength,
    });
    const e2eResponse = this.e2eFixtureResponse(input);
    const mode =
      e2eResponse?.mode ?? this.modeQueue.shift() ?? this.defaultMode;
    const queuedScore = this.scoreQueue.shift();
    const overrideScore =
      e2eResponse?.score ?? queuedScore ?? this.defaultPronunciationScore;
    const assessmentMode = input.assessmentMode ?? 'unscripted';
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

    const source = input.source ?? {
      kind: 'conversation' as const,
      conversationSessionId: input.sessionId,
    };

    if (mode === 'technical_failed') {
      return {
        evidence: {
          sessionId: input.sessionId,
          aiConfigurationVersionId: input.aiConfigurationVersionId,
          source,
          segmentNo: input.segmentNo,
          status: 'technical_failed',
          provider: 'azure',
          actualModel: this.actualModel,
          locale,
          assessmentMode,
          metrics: null,
          audioDurationMs: String(durationMs),
          failureCode: 'SPEECH_PROVIDER_TIMEOUT',
        },
        providerRequestId: requestId,
        actualModel: this.actualModel,
        providerKind: 'mock',
        usageMetrics: { audioDurationMs: durationMs, billed: false },
      };
    }

    if (mode === 'insufficient') {
      return {
        evidence: {
          sessionId: input.sessionId,
          aiConfigurationVersionId: input.aiConfigurationVersionId,
          source,
          segmentNo: input.segmentNo,
          status: 'insufficient',
          provider: 'azure',
          actualModel: this.actualModel,
          locale,
          assessmentMode,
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
        providerKind: 'mock',
        usageMetrics: { audioDurationMs: durationMs, billed: true },
      };
    }

    const refFirstWord = input.referenceText?.trim().split(/\s+/)[0];
    const sampleWord =
      refFirstWord && refFirstWord.length > 0 ? refFirstWord : 'hello';
    const pronunciationScore =
      overrideScore !== undefined ? String(overrideScore) : '84';
    const accuracyScore =
      overrideScore !== undefined ? String(overrideScore) : '86.5';
    const fluencyScore =
      overrideScore !== undefined ? String(overrideScore) : '81';
    const completenessScore =
      overrideScore !== undefined ? String(overrideScore) : '92';
    const prosodyScore =
      overrideScore !== undefined ? String(overrideScore) : '79.5';
    const wordAccuracy =
      overrideScore !== undefined ? String(overrideScore) : '90';
    const phonemeAccuracy =
      overrideScore !== undefined ? String(overrideScore) : '92';

    return {
      evidence: {
        sessionId: input.sessionId,
        aiConfigurationVersionId: input.aiConfigurationVersionId,
        source,
        segmentNo: input.segmentNo,
        status: 'valid',
        provider: 'azure',
        actualModel: this.actualModel,
        locale,
        assessmentMode,
        metrics: {
          accuracyScore,
          fluencyScore,
          completenessScore,
          prosodyScore,
          pronunciationScore,
          words: [
            {
              word: sampleWord,
              accuracyScore: wordAccuracy,
              phonemes: [
                {
                  phoneme: sampleWord[0]?.toLowerCase() ?? 'h',
                  accuracyScore: phonemeAccuracy,
                },
              ],
            },
          ],
        },
        audioDurationMs: String(durationMs),
        failureCode: null,
      },
      providerRequestId: requestId,
      actualModel: this.actualModel,
      providerKind: 'mock',
      usageMetrics: { audioDurationMs: durationMs, billed: true },
    };
  }
  /**
   * E2E-only deterministic response script. Disabled unless the E2E server
   * explicitly sets ISERVE_E2E_SPEECH_FIXTURES=true. Sequences are keyed by
   * the synthetic reference text marker so item randomization cannot change
   * which scenario is exercised. Never used for real provider verification.
   */
  private e2eFixtureResponse(
    input: SpeechSegmentInput,
  ): { mode: MockAzureSpeechMode; score?: number } | null {
    if (process.env.ISERVE_E2E_SPEECH_FIXTURES !== 'true') return null;
    const text = input.referenceText ?? '';
    const callIndex = this.e2eReferenceCalls.get(text) ?? 0;
    this.e2eReferenceCalls.set(text, callIndex + 1);
    if (text.includes('[E2E-TECH]')) {
      const sequence: Array<{ mode: MockAzureSpeechMode; score?: number }> = [
        { mode: 'technical_failed' },
        { mode: 'valid', score: 65 },
        { mode: 'valid', score: 92 },
      ];
      return sequence[Math.min(callIndex, sequence.length - 1)] ?? null;
    }
    if (text.includes('[E2E-EXHAUST]')) {
      const sequence: Array<{ mode: MockAzureSpeechMode; score?: number }> = [
        { mode: 'valid', score: 65 },
        { mode: 'valid', score: 70 },
        { mode: 'valid', score: 92 },
      ];
      return sequence[Math.min(callIndex, sequence.length - 1)] ?? null;
    }
    return { mode: 'valid', score: 90 };
  }
}
