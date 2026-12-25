import type { TtsSynthesisIdentity } from './reuse';

export type TtsAudioKind = 'activity_question_audio' | 'vocab_example_audio';

export const DEFAULT_GEMINI_TTS_VOICE = 'Kore';
export const DEFAULT_GEMINI_TTS_TIMEOUT_MS = 15_000;
export const DEFAULT_GEMINI_TTS_REQUESTS_PER_MINUTE = 3;
export const DEFAULT_GEMINI_TTS_MAX_QUEUE_WAIT_MS = 1_500;

export interface TtsSynthesisInput {
  text: string;
  kind: TtsAudioKind;
  voiceKey?: string;
}

export interface TtsSynthesisResult {
  audioBytes: Uint8Array;
  contentType: string;
  sha256: string;
  sourceDigest: string;
  generationMetadata: Record<string, unknown>;
}

/**
 * Port for generating reference TTS audio for Activity questions and Vocab
 * items. Live Gemini TTS plugs into this interface.
 */
export interface TtsGeneratorPort {
  synthesize(input: TtsSynthesisInput): Promise<TtsSynthesisResult>;
  /** Full synthesis identity; absent on partial test doubles and never reused. */
  identity?(input: TtsSynthesisInput): TtsSynthesisIdentity;
}

/**
 * Normalized provider failure classes. Callers map these onto domain failures;
 * provider HTTP protocol details never leave the adapter.
 */
export type TtsProviderFailureKind =
  | 'quota_unavailable'
  | 'rate_limited'
  | 'unauthorized'
  | 'invalid_request'
  | 'timeout'
  | 'provider_unavailable'
  | 'malformed_response'
  | 'unsupported_audio'
  | 'input_too_large';

export class TtsProviderError extends Error {
  readonly kind: TtsProviderFailureKind;
  readonly providerStatus?: number;
  readonly retryAfterSeconds?: number;
  readonly upstreamAttempted: boolean | null;

  constructor(
    kind: TtsProviderFailureKind,
    message: string,
    options: {
      providerStatus?: number;
      retryAfterSeconds?: number;
      upstreamAttempted?: boolean | null;
    } = {},
  ) {
    super(message);
    this.name = 'TtsProviderError';
    this.kind = kind;
    this.providerStatus = options.providerStatus;
    this.retryAfterSeconds = options.retryAfterSeconds;
    this.upstreamAttempted = options.upstreamAttempted ?? null;
  }
}

/**
 * Raised when the configured provider cannot be constructed. Distinct from a
 * provider request failure so a deployment reports configuration errors.
 */
export class TtsConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TtsConfigurationError';
  }
}
