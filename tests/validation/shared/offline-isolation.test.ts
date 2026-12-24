import { describe, expect, test } from 'bun:test';
import {
  AiConfigurationError,
  resolveAiProviderConfig,
} from '../../../src/infrastructure/ai/config';
import { parseServerEnvironment } from '../../../src/infrastructure/config/env';
import {
  inspectOfflineIsolation,
  isOfflineIsolationSafe,
  sanitizeOfflineEnvironment,
  syntheticServerEnv,
} from '../../../scripts/validation/shared/offline-isolation';

describe('offline environment isolation', () => {
  test('strips credentials and pins every AI capability to mock', () => {
    const raw: NodeJS.ProcessEnv = {
      PATH: '/usr/bin',
      GEMINI_API_KEY: 'synthetic-secret-value',
      AZURE_SPEECH_KEY: 'synthetic-secret-value',
      AZURE_SPEECH_REGION: 'westus',
      DATABASE_URL: 'postgres://user:pass@localhost/db',
      BETTER_AUTH_SECRET: 'synthetic-secret-value',
      SMTP_PASSWORD: 'synthetic-secret-value',
      AI_PROVIDER_MODE: 'real',
      AI_TTS_MODE: 'real',
      NODE_ENV: 'production',
    };
    const sanitized = sanitizeOfflineEnvironment(raw);
    expect(sanitized.PATH).toBe('/usr/bin');
    expect(sanitized.GEMINI_API_KEY).toBeUndefined();
    expect(sanitized.AZURE_SPEECH_KEY).toBeUndefined();
    expect(sanitized.DATABASE_URL).toBeUndefined();
    expect(sanitized.BETTER_AUTH_SECRET).toBeUndefined();
    expect(sanitized.SMTP_PASSWORD).toBeUndefined();
    expect(sanitized.AI_PROVIDER_MODE).toBe('mock');
    expect(sanitized.AI_TTS_MODE).toBe('mock');
    expect(sanitized.NODE_ENV).toBe('test');

    const configuration = resolveAiProviderConfig(
      parseServerEnvironment(
        syntheticServerEnv({
          AI_PROVIDER_MODE: sanitized.AI_PROVIDER_MODE,
          AI_TTS_MODE: sanitized.AI_TTS_MODE,
        }),
      ),
      'test',
    );
    expect(configuration.live.mode).toBe('mock');
    expect(configuration.evaluator.mode).toBe('mock');
    expect(configuration.speech.mode).toBe('mock');
    expect(configuration.tts.mode).toBe('mock');
    expect(configuration.live.apiKey).toBeNull();
    expect(configuration.evaluator.apiKey).toBeNull();
    expect(configuration.speech.key).toBeNull();
    expect(configuration.tts.apiKey).toBeNull();
  });

  test('report is safe for a credential-bearing raw environment', () => {
    const report = inspectOfflineIsolation({
      GEMINI_API_KEY: 'synthetic-secret-value',
      AI_PROVIDER_MODE: 'real',
    });
    expect(report.rawSensitiveKeyCount).toBeGreaterThan(0);
    expect(report.sanitizedSensitiveKeyCount).toBe(0);
    expect(report.credentialsLoaded).toBe(false);
    expect(report.providerModes).toEqual({
      live: 'mock',
      evaluator: 'mock',
      speech: 'mock',
      tts: 'mock',
    });
    expect(report.realModeWithoutCredentialsFailsClosed).toBe(true);
    expect(report.productionMockRefusedByDefault).toBe(true);
    expect(isOfflineIsolationSafe(report)).toBe(true);
  });

  test('real mode without complete credentials fails closed per capability', () => {
    for (const modeKey of [
      'AI_LIVE_MODE',
      'AI_EVALUATOR_MODE',
      'AI_SPEECH_MODE',
      'AI_TTS_MODE',
    ]) {
      const source: NodeJS.ProcessEnv = syntheticServerEnv({
        AI_PROVIDER_MODE: 'mock',
        [modeKey]: 'real',
        GEMINI_API_KEY: '',
        GEMINI_LIVE_MODEL: '',
        GEMINI_EVALUATOR_MODEL: '',
        GEMINI_TTS_MODEL: '',
        AZURE_SPEECH_KEY: '',
        AZURE_SPEECH_REGION: '',
      });
      expect(() =>
        resolveAiProviderConfig(parseServerEnvironment(source), 'test'),
      ).toThrow(AiConfigurationError);
    }
  });

  test('default configuration is mock for every capability', () => {
    const configuration = resolveAiProviderConfig(
      parseServerEnvironment({
        NODE_ENV: 'test',
        DATABASE_URL: 'postgres://offline:offline@127.0.0.1:5432/offline',
        BETTER_AUTH_SECRET: 'offline-validation-only-synthetic-secret-0000',
        BETTER_AUTH_URL: 'http://127.0.0.1:3000',
      } as NodeJS.ProcessEnv),
      'test',
    );
    expect(configuration.live.mode).toBe('mock');
    expect(configuration.evaluator.mode).toBe('mock');
    expect(configuration.speech.mode).toBe('mock');
    expect(configuration.tts.mode).toBe('mock');
    expect(configuration.live.apiKey).toBeNull();
  });

  test('production refuses synthetic AI unless explicitly allowed', () => {
    expect(() =>
      resolveAiProviderConfig(
        parseServerEnvironment(syntheticServerEnv()),
        'production',
      ),
    ).toThrow(AiConfigurationError);
    const allowed = resolveAiProviderConfig(
      parseServerEnvironment(
        syntheticServerEnv({ AI_ALLOW_SYNTHETIC_IN_PRODUCTION: 'true' }),
      ),
      'production',
    );
    expect(allowed.speech.mode).toBe('mock');
  });
});
