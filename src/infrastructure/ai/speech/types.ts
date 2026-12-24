import type { NormalizedSpeechEvidence } from '../../../contracts/dto';

export interface SpeechSegmentInput {
  sessionId: string;
  aiConfigurationVersionId: string;
  source?: NormalizedSpeechEvidence['source'];
  segmentNo: number;
  startMs: number;
  endMs: number;
  sampleRateHz: number;
  channels: number;
  pcmBytes: Uint8Array;
  locale?: string;
  referenceText?: string;
  assessmentMode?: 'unscripted' | 'scripted';
  /** Caller cancellation signal; aborts provider I/O without mapping to a timeout. */
  signal?: AbortSignal;
}

export interface SpeechAssessmentCallResult {
  evidence: NormalizedSpeechEvidence;
  providerRequestId: string | null;
  actualModel: string;
  /** Authoritative provider provenance; never inferred from model labels. */
  providerKind: 'mock' | 'live';
  usageMetrics: Record<string, unknown>;
}

export interface SpeechAssessmentAdapter {
  assessSegment(input: SpeechSegmentInput): Promise<SpeechAssessmentCallResult>;
}
