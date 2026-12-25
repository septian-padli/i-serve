import type { ServerEnvironment } from '../config/env';

/** AI capabilities that each have their own adapter port. */
export type AiCapability = 'live' | 'evaluator' | 'speech' | 'tts';

export type AiProviderMode = 'mock' | 'real';

export interface GeminiCapabilityConfiguration {
  mode: AiProviderMode;
  apiKey: string | null;
  model: string;
}

export interface SpeechCapabilityConfiguration {
  mode: AiProviderMode;
  key: string | null;
  region: string | null;
  endpoint: string | null;
  locale: string;
}

export interface TtsCapabilityConfiguration extends GeminiCapabilityConfiguration {
  voice: string;
  timeoutMs: number;
  requestsPerMinute: number;
  maxQueueWaitMs: number;
}

export interface AiProviderConfiguration {
  live: GeminiCapabilityConfiguration;
  evaluator: GeminiCapabilityConfiguration;
  speech: SpeechCapabilityConfiguration;
  tts: TtsCapabilityConfiguration;
}

export class AiConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AiConfigurationError';
  }
}

function resolveMode(
  override: string,
  fallback: AiProviderMode,
): AiProviderMode {
  return override === '' ? fallback : (override as AiProviderMode);
}

function requireGemini(
  capability: AiCapability,
  mode: AiProviderMode,
  apiKey: string,
  model: string,
  modelVariable: string,
): GeminiCapabilityConfiguration {
  if (mode === 'mock') {
    return { mode, apiKey: null, model };
  }
  if (apiKey === '') {
    throw new AiConfigurationError(
      `Incomplete AI configuration: GEMINI_API_KEY is required for real ${capability} mode`,
    );
  }
  if (model === '') {
    throw new AiConfigurationError(
      `Incomplete AI configuration: ${modelVariable} is required for real ${capability} mode`,
    );
  }
  return { mode, apiKey, model };
}

/**
 * Resolves the provider mode and credentials for all four AI capabilities.
 *
 * The function fails closed: a `real` capability without its complete
 * credential set throws, and synthetic providers in production require the
 * explicit `AI_ALLOW_SYNTHETIC_IN_PRODUCTION` opt-in. It never falls back from
 * `real` to `mock`, because a synthetic result recorded as a participant
 * assessment would misreport academic evidence.
 */
export function resolveAiProviderConfig(
  environment: ServerEnvironment,
  nodeEnvironment: string = process.env.NODE_ENV ?? 'development',
): AiProviderConfiguration {
  const globalMode = environment.AI_PROVIDER_MODE;
  const configuration: AiProviderConfiguration = {
    live: requireGemini(
      'live',
      resolveMode(environment.AI_LIVE_MODE, globalMode),
      environment.GEMINI_API_KEY,
      environment.GEMINI_LIVE_MODEL,
      'GEMINI_LIVE_MODEL',
    ),
    evaluator: requireGemini(
      'evaluator',
      resolveMode(environment.AI_EVALUATOR_MODE, globalMode),
      environment.GEMINI_API_KEY,
      environment.GEMINI_EVALUATOR_MODEL,
      'GEMINI_EVALUATOR_MODEL',
    ),
    speech: {
      mode: resolveMode(environment.AI_SPEECH_MODE, globalMode),
      key: null,
      region: null,
      endpoint: null,
      locale: environment.AZURE_SPEECH_LOCALE,
    },
    tts: {
      ...requireGemini(
        'tts',
        resolveMode(environment.AI_TTS_MODE, globalMode),
        environment.GEMINI_API_KEY,
        environment.GEMINI_TTS_MODEL,
        'GEMINI_TTS_MODEL',
      ),
      voice: environment.GEMINI_TTS_VOICE,
      timeoutMs: environment.GEMINI_TTS_TIMEOUT_MS,
      requestsPerMinute: environment.GEMINI_TTS_REQUESTS_PER_MINUTE,
      maxQueueWaitMs: environment.GEMINI_TTS_MAX_QUEUE_WAIT_MS,
    },
  };

  if (configuration.speech.mode === 'real') {
    if (environment.AZURE_SPEECH_KEY === '') {
      throw new AiConfigurationError(
        'Incomplete AI configuration: AZURE_SPEECH_KEY is required for real speech mode',
      );
    }
    if (environment.AZURE_SPEECH_REGION === '') {
      throw new AiConfigurationError(
        'Incomplete AI configuration: AZURE_SPEECH_REGION is required for real speech mode',
      );
    }
    if (environment.AZURE_SPEECH_LOCALE === '') {
      throw new AiConfigurationError(
        'Incomplete AI configuration: AZURE_SPEECH_LOCALE must not be empty for real speech mode',
      );
    }
    configuration.speech = {
      mode: 'real',
      key: environment.AZURE_SPEECH_KEY,
      region: environment.AZURE_SPEECH_REGION,
      endpoint:
        environment.AZURE_SPEECH_ENDPOINT === ''
          ? null
          : environment.AZURE_SPEECH_ENDPOINT,
      locale: environment.AZURE_SPEECH_LOCALE,
    };
  }

  if (environment.ISERVE_DEPLOYMENT_PROFILE === 'client') {
    for (const capability of Object.keys(configuration) as AiCapability[]) {
      if (configuration[capability].mode === 'mock') {
        throw new AiConfigurationError(
          `Client deployment profile refuses synthetic AI for ${capability}; configure real provider credentials or use an isolated demo/ci profile`,
        );
      }
    }
  }

  if (nodeEnvironment === 'production') {
    for (const capability of Object.keys(configuration) as AiCapability[]) {
      if (
        configuration[capability].mode === 'mock' &&
        !environment.AI_ALLOW_SYNTHETIC_IN_PRODUCTION
      ) {
        throw new AiConfigurationError(
          `Synthetic AI is refused in production for ${capability}; set AI_ALLOW_SYNTHETIC_IN_PRODUCTION=true only for the synthetic staging demo`,
        );
      }
    }
  }

  return configuration;
}
