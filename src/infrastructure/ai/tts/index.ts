import {
  getServerEnvironment,
  resolveTtsProviderConfig,
  type TtsProviderConfig,
} from '../../config/env';
import { GeminiTtsGenerator } from './gemini-tts-generator';
import { MockTtsGenerator } from './mock-tts-generator';
import { TtsConfigurationError, type TtsGeneratorPort } from './types';

export function createTtsGenerator(
  config: TtsProviderConfig,
): TtsGeneratorPort {
  if (config.provider === 'mock') return new MockTtsGenerator();
  return new GeminiTtsGenerator({
    apiKey: config.apiKey,
    model: config.model,
    voice: config.voice,
    timeoutMs: config.timeoutMs,
    requestsPerMinute: config.requestsPerMinute,
    maxQueueWaitMs: config.maxQueueWaitMs,
  });
}

let defaultTtsGenerator: TtsGeneratorPort | null = null;

/**
 * Returns the configured speech synthesis provider. A configuration failure
 * throws instead of falling back to mock audio, so a misconfigured deployment
 * never publishes synthetic speech as real speech.
 */
export function getTtsGenerator(): TtsGeneratorPort {
  if (!defaultTtsGenerator) {
    let config: TtsProviderConfig;
    try {
      config = resolveTtsProviderConfig(getServerEnvironment());
    } catch (error) {
      throw new TtsConfigurationError(
        error instanceof Error
          ? error.message
          : 'Invalid TTS provider configuration',
      );
    }
    defaultTtsGenerator = createTtsGenerator(config);
  }
  return defaultTtsGenerator;
}

export function setTtsGeneratorForTest(
  generator: TtsGeneratorPort | null,
): void {
  defaultTtsGenerator = generator;
}
