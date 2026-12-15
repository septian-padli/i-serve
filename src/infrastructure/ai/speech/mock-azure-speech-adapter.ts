import { getAiAdapters } from '../runtime';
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
  defaultPronunciationScore?: number;
}

export class MockAzureSpeechAdapter implements SpeechAssessmentAdapter {
  private readonly defaultMode: MockAzureSpeechMode;
  private readonly locale: string;
  private readonly actualModel: string;
  private readonly defaultPronunciationScore: number | undefined;
  private readonly modeQueue: MockAzureSpeechMode[] = [];
  private readonly scoreQueue: number[] = [];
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
    this.recordedCalls.push({
      sessionId: input.sessionId,
      segmentNo: input.segmentNo,
      byteLength: input.pcmBytes.byteLength,
    });

    const mode = this.modeQueue.shift() ?? this.defaultMode;
    const queuedScore = this.scoreQueue.shift();
    const overrideScore = queuedScore ?? this.defaultPronunciationScore;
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
          fluencyScore: '81',
          completenessScore: '92',
          prosodyScore: '79.5',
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
      usageMetrics: { audioDurationMs: durationMs, billed: true },
    };
  }
}

let sharedSpeechAdapterOverride: SpeechAssessmentAdapter | null = null;

/**
 * Shared speech adapter for flows that do not receive one explicitly. It comes
 * from the process-wide AI runtime, so `AI_SPEECH_MODE` applies consistently to
 * the app, worker and realtime processes.
 */
export function getSharedSpeechAssessmentAdapter(): SpeechAssessmentAdapter {
  return sharedSpeechAdapterOverride ?? getAiAdapters().speech;
}

export function setSharedSpeechAssessmentAdapterForTest(
  adapter: SpeechAssessmentAdapter | null,
): void {
  sharedSpeechAdapterOverride = adapter;
}
