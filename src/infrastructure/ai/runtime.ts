import { getServerEnvironment, type ServerEnvironment } from '../config/env';
import type { ConversationEvaluatorAdapter } from './evaluator/types';
import type { LiveAdapter } from './live/types';
import type { SpeechAssessmentAdapter } from './speech/types';
import type { TtsGeneratorPort } from './tts/types';
import { MockGeminiEvaluatorAdapter } from './evaluator/mock-gemini-evaluator-adapter';
import { MockLiveAdapter } from './live/mock-live-adapter';
import { MockAzureSpeechAdapter } from './speech/mock-azure-speech-adapter';
import { MockTtsGenerator } from './tts/mock-tts-generator';
import {
  AiConfigurationError,
  resolveAiProviderConfig,
  type AiCapability,
  type AiProviderConfiguration,
  type AiProviderMode,
} from './config';

export interface AiAdapters {
  configuration: AiProviderConfiguration;
  live: LiveAdapter;
  evaluator: ConversationEvaluatorAdapter;
  speech: SpeechAssessmentAdapter;
  tts: TtsGeneratorPort;
}

/**
 * Temporary seam for the Wave 2 provider work (A02–A04). A `real` capability
 * must never silently fall back to the mock adapter: until the real adapter is
 * implemented, resolution fails with an actionable error instead.
 */
function realAdapterUnavailable(capability: AiCapability): never {
  throw new AiConfigurationError(
    `Real AI ${capability} adapter is not implemented yet; keep AI_${capability.toUpperCase()}_MODE=mock until the provider integration lands`,
  );
}

/**
 * Builds the adapter set for the resolved provider configuration. Adapters are
 * selected per capability, so a deployment may run a real evaluator while the
 * staging demo keeps the synthetic TTS until that integration is approved.
 */
export function resolveAiAdapters(
  environment: ServerEnvironment,
  nodeEnvironment: string = process.env.NODE_ENV ?? 'development',
): AiAdapters {
  const configuration = resolveAiProviderConfig(environment, nodeEnvironment);
  return {
    configuration,
    live:
      configuration.live.mode === 'mock'
        ? new MockLiveAdapter()
        : realAdapterUnavailable('live'),
    evaluator:
      configuration.evaluator.mode === 'mock'
        ? new MockGeminiEvaluatorAdapter()
        : realAdapterUnavailable('evaluator'),
    speech:
      configuration.speech.mode === 'mock'
        ? new MockAzureSpeechAdapter()
        : realAdapterUnavailable('speech'),
    tts:
      configuration.tts.mode === 'mock'
        ? new MockTtsGenerator()
        : realAdapterUnavailable('tts'),
  };
}

let cachedAdapters: AiAdapters | null = null;

/**
 * Process-wide adapter set. Startup code calls this once so an incomplete
 * provider configuration fails before the process reports ready.
 */
export function getAiAdapters(): AiAdapters {
  cachedAdapters ??= resolveAiAdapters(getServerEnvironment());
  return cachedAdapters;
}

/** Test-only reset so provider matrices can be exercised in one process. */
export function resetAiAdaptersForTests(): void {
  cachedAdapters = null;
}

/** Read-only provider mode map for readiness reporting. */
export function getAiProviderModes(): Record<AiCapability, AiProviderMode> {
  const { configuration } = getAiAdapters();
  return {
    live: configuration.live.mode,
    evaluator: configuration.evaluator.mode,
    speech: configuration.speech.mode,
    tts: configuration.tts.mode,
  };
}
