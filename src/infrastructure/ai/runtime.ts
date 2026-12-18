import { getServerEnvironment, type ServerEnvironment } from '../config/env';
import type { ConversationEvaluatorAdapter } from './evaluator/types';
import type { LiveAdapter } from './live/types';
import type { SpeechAssessmentAdapter } from './speech/types';
import { TtsConfigurationError, type TtsGeneratorPort } from './tts/types';
import { GeminiEvaluatorAdapter } from './evaluator/gemini-evaluator-adapter';
import { MockGeminiEvaluatorAdapter } from './evaluator/mock-gemini-evaluator-adapter';
import { MockLiveAdapter } from './live/mock-live-adapter';
import { AzureSpeechAdapter } from './speech/azure-speech-adapter';
import { MockAzureSpeechAdapter } from './speech/mock-azure-speech-adapter';
import { GeminiTtsGenerator } from './tts/gemini-tts-generator';
import { MockTtsGenerator } from './tts/mock-tts-generator';
import {
  AiConfigurationError,
  resolveAiProviderConfig,
  type AiCapability,
  type AiProviderConfiguration,
  type AiProviderMode,
  type GeminiCapabilityConfiguration,
  type SpeechCapabilityConfiguration,
  type TtsCapabilityConfiguration,
} from './config';

export interface AiAdapters {
  configuration: AiProviderConfiguration;
  live: LiveAdapter;
  evaluator: ConversationEvaluatorAdapter;
  speech: SpeechAssessmentAdapter;
  tts: TtsGeneratorPort;
}

/**
 * Temporary seam for the remaining Wave 2 provider work (A02–A04). A `real`
 * capability must never silently fall back to the mock adapter: until the real
 * adapter is implemented, resolution fails with an actionable error instead.
 */
function realAdapterUnavailable(capability: AiCapability): never {
  throw new AiConfigurationError(
    `Real AI ${capability} adapter is not implemented yet; keep AI_${capability.toUpperCase()}_MODE=mock until the provider integration lands`,
  );
}

function createEvaluatorAdapter(
  configuration: GeminiCapabilityConfiguration,
): ConversationEvaluatorAdapter {
  if (configuration.mode === 'mock') {
    return new MockGeminiEvaluatorAdapter();
  }
  if (configuration.apiKey === null || configuration.model === '') {
    throw new AiConfigurationError(
      'Incomplete AI configuration: GEMINI_API_KEY and GEMINI_EVALUATOR_MODEL are required for real evaluator mode',
    );
  }
  return new GeminiEvaluatorAdapter({
    apiKey: configuration.apiKey,
    model: configuration.model,
  });
}

function createSpeechAdapter(
  configuration: SpeechCapabilityConfiguration,
): SpeechAssessmentAdapter {
  if (configuration.mode === 'mock') {
    return new MockAzureSpeechAdapter({ locale: configuration.locale });
  }
  if (configuration.key === null || configuration.region === null) {
    throw new AiConfigurationError(
      'Incomplete AI configuration: AZURE_SPEECH_KEY and AZURE_SPEECH_REGION are required for real speech mode',
    );
  }
  return new AzureSpeechAdapter({
    key: configuration.key,
    region: configuration.region,
    endpoint: configuration.endpoint,
    locale: configuration.locale,
  });
}

function createTtsAdapter(
  configuration: TtsCapabilityConfiguration,
): TtsGeneratorPort {
  if (configuration.mode === 'mock') return new MockTtsGenerator();
  if (configuration.apiKey === null) {
    throw new AiConfigurationError(
      'Incomplete AI configuration: GEMINI_API_KEY is required for real tts mode',
    );
  }
  return new GeminiTtsGenerator({
    apiKey: configuration.apiKey,
    model: configuration.model,
    voice: configuration.voice,
    timeoutMs: configuration.timeoutMs,
    requestsPerMinute: configuration.requestsPerMinute,
    maxQueueWaitMs: configuration.maxQueueWaitMs,
  });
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
    evaluator: createEvaluatorAdapter(configuration.evaluator),
    speech: createSpeechAdapter(configuration.speech),
    tts: createTtsAdapter(configuration.tts),
  };
}

let cachedAdapters: AiAdapters | null = null;
let ttsGeneratorOverride: TtsGeneratorPort | null = null;
let sharedSpeechAdapterOverride: SpeechAssessmentAdapter | null = null;

/**
 * Process-wide adapter set. Startup code calls this once so an incomplete
 * provider configuration fails before the process reports ready.
 */
export function getAiAdapters(): AiAdapters {
  cachedAdapters ??= resolveAiAdapters(getServerEnvironment());
  return cachedAdapters;
}

/**
 * Shared TTS generator. Resolution follows `AI_TTS_MODE` through the
 * process-wide AI runtime, so question-bank and vocab audio use the configured
 * provider instead of an implicit mock.
 */
export function getTtsGenerator(): TtsGeneratorPort {
  if (ttsGeneratorOverride) return ttsGeneratorOverride;
  try {
    return getAiAdapters().tts;
  } catch (error) {
    if (error instanceof AiConfigurationError) {
      throw new TtsConfigurationError(error.message);
    }
    throw error;
  }
}

/** Test-only override so audio generation can be exercised deterministically. */
export function setTtsGeneratorForTest(
  generator: TtsGeneratorPort | null,
): void {
  ttsGeneratorOverride = generator;
}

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

/**
 * Test-only reset so provider matrices can be exercised in one process. It
 * also clears the TTS override so no stale adapter, quota gate or test double
 * leaks between suites.
 */
export function resetAiAdaptersForTests(): void {
  cachedAdapters = null;
  ttsGeneratorOverride = null;
  sharedSpeechAdapterOverride = null;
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
