import { describe, expect, test } from 'bun:test';
import { parseServerEnvironment } from '../../src/infrastructure/config/env';
import {
  AiConfigurationError,
  resolveAiProviderConfig,
} from '../../src/infrastructure/ai/config';
import {
  getTtsGenerator,
  resetAiAdaptersForTests,
  resolveAiAdapters,
  setTtsGeneratorForTest,
} from '../../src/infrastructure/ai/runtime';
import { GeminiEvaluatorAdapter } from '../../src/infrastructure/ai/evaluator/gemini-evaluator-adapter';
import { MockGeminiEvaluatorAdapter } from '../../src/infrastructure/ai/evaluator/mock-gemini-evaluator-adapter';
import { GeminiLiveAdapter } from '../../src/infrastructure/ai/live/gemini-live-adapter';
import { MockLiveAdapter } from '../../src/infrastructure/ai/live/mock-live-adapter';
import { AzureSpeechAdapter } from '../../src/infrastructure/ai/speech/azure-speech-adapter';
import { MockAzureSpeechAdapter } from '../../src/infrastructure/ai/speech/mock-azure-speech-adapter';
import { GeminiTtsGenerator } from '../../src/infrastructure/ai/tts/gemini-tts-generator';
import { MockTtsGenerator } from '../../src/infrastructure/ai/tts/mock-tts-generator';
import { TtsConfigurationError } from '../../src/infrastructure/ai/tts/types';

const BASE_ENV = {
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://iserve:secret@127.0.0.1:5434/iserve',
  BETTER_AUTH_SECRET: 'a'.repeat(32),
  BETTER_AUTH_URL: 'http://localhost:3000',
} satisfies NodeJS.ProcessEnv;

const REAL_CREDENTIALS = {
  GEMINI_API_KEY: 'gemini-test-key',
  GEMINI_LIVE_MODEL: 'gemini-live-test',
  GEMINI_EVALUATOR_MODEL: 'gemini-evaluator-test',
  GEMINI_TTS_MODEL: 'gemini-tts-test',
  AZURE_SPEECH_KEY: 'azure-test-key',
  AZURE_SPEECH_REGION: 'southeastasia',
} satisfies Record<string, string>;

function environment(overrides: Record<string, string>) {
  return parseServerEnvironment({ ...BASE_ENV, ...overrides });
}

describe('resolveAiProviderConfig', () => {
  test('defaults every capability to the deterministic mock', () => {
    const config = resolveAiProviderConfig(environment({}), 'test');
    expect(config.live).toEqual({
      mode: 'mock',
      apiKey: null,
      model: '',
    });
    expect(config.evaluator.mode).toBe('mock');
    expect(config.speech.mode).toBe('mock');
    expect(config.speech.locale).toBe('en-US');
    expect(config.tts.mode).toBe('mock');
  });

  test('resolves complete real credentials without exposing them in errors', () => {
    const config = resolveAiProviderConfig(
      environment({ AI_PROVIDER_MODE: 'real', ...REAL_CREDENTIALS }),
      'test',
    );
    expect(config.live).toEqual({
      mode: 'real',
      apiKey: REAL_CREDENTIALS.GEMINI_API_KEY,
      model: REAL_CREDENTIALS.GEMINI_LIVE_MODEL,
    });
    expect(config.speech).toEqual({
      mode: 'real',
      key: REAL_CREDENTIALS.AZURE_SPEECH_KEY,
      region: REAL_CREDENTIALS.AZURE_SPEECH_REGION,
      endpoint: null,
      locale: 'en-US',
    });
  });

  test('supports a per-capability real override over a mock default', () => {
    const config = resolveAiProviderConfig(
      environment({
        AI_PROVIDER_MODE: 'mock',
        AI_EVALUATOR_MODE: 'real',
        GEMINI_API_KEY: REAL_CREDENTIALS.GEMINI_API_KEY,
        GEMINI_EVALUATOR_MODEL: REAL_CREDENTIALS.GEMINI_EVALUATOR_MODEL,
      }),
      'test',
    );
    expect(config.evaluator.mode).toBe('real');
    expect(config.live.mode).toBe('mock');
    expect(config.speech.mode).toBe('mock');
    expect(config.tts.mode).toBe('mock');
  });

  test('fails closed when a real capability lacks its API key', () => {
    expect(() =>
      resolveAiProviderConfig(
        environment({ AI_PROVIDER_MODE: 'real' }),
        'test',
      ),
    ).toThrow(/GEMINI_API_KEY is required for real live mode/);
  });

  test('fails closed when a real capability lacks its model ID', () => {
    expect(() =>
      resolveAiProviderConfig(
        environment({
          AI_PROVIDER_MODE: 'mock',
          AI_LIVE_MODE: 'real',
          GEMINI_API_KEY: REAL_CREDENTIALS.GEMINI_API_KEY,
        }),
        'test',
      ),
    ).toThrow(/GEMINI_LIVE_MODEL is required for real live mode/);
  });

  test('fails closed on an incomplete Azure speech configuration', () => {
    expect(() =>
      resolveAiProviderConfig(
        environment({
          AI_PROVIDER_MODE: 'mock',
          AI_SPEECH_MODE: 'real',
          AZURE_SPEECH_KEY: 'azure-test-key',
        }),
        'test',
      ),
    ).toThrow(/AZURE_SPEECH_REGION is required for real speech mode/);
  });

  test('rejects synthetic providers in production without the explicit opt-in', () => {
    expect(() =>
      resolveAiProviderConfig(environment({}), 'production'),
    ).toThrow(/Synthetic AI is refused in production for live/);
  });

  test('accepts synthetic providers in production only with the opt-in', () => {
    const config = resolveAiProviderConfig(
      environment({ AI_ALLOW_SYNTHETIC_IN_PRODUCTION: 'true' }),
      'production',
    );
    expect(config.live.mode).toBe('mock');
  });

  test('client deployment profile rejects any mock override even with the production opt-in', () => {
    expect(() =>
      resolveAiProviderConfig(
        environment({
          ISERVE_DEPLOYMENT_PROFILE: 'client',
          AI_PROVIDER_MODE: 'real',
          ...REAL_CREDENTIALS,
          AI_EVALUATOR_MODE: 'mock',
          AI_ALLOW_SYNTHETIC_IN_PRODUCTION: 'true',
        }),
        'test',
      ),
    ).toThrow(/Client deployment profile refuses synthetic AI for evaluator/);
    expect(() =>
      resolveAiProviderConfig(
        environment({
          ISERVE_DEPLOYMENT_PROFILE: 'client',
          AI_ALLOW_SYNTHETIC_IN_PRODUCTION: 'true',
        }),
        'production',
      ),
    ).toThrow(/Client deployment profile refuses synthetic AI/);
  });

  test('client deployment profile accepts a complete real matrix', () => {
    const config = resolveAiProviderConfig(
      environment({
        ISERVE_DEPLOYMENT_PROFILE: 'client',
        AI_PROVIDER_MODE: 'real',
        ...REAL_CREDENTIALS,
      }),
      'production',
    );
    expect(config.live.mode).toBe('real');
    expect(config.evaluator.mode).toBe('real');
    expect(config.speech.mode).toBe('real');
    expect(config.tts.mode).toBe('real');
  });

  test('isolated demo and ci profiles still allow deterministic mocks', () => {
    for (const profile of ['demo', 'ci', 'local'] as const) {
      const config = resolveAiProviderConfig(
        environment({
          ISERVE_DEPLOYMENT_PROFILE: profile,
          AI_ALLOW_SYNTHETIC_IN_PRODUCTION: 'true',
        }),
        'production',
      );
      expect(config.live.mode).toBe('mock');
    }
  });

  test('accepts a fully real production configuration', () => {
    const config = resolveAiProviderConfig(
      environment({ AI_PROVIDER_MODE: 'real', ...REAL_CREDENTIALS }),
      'production',
    );
    expect(config.speech.mode).toBe('real');
  });

  test('rejects an unknown provider mode at parse time', () => {
    expect(() =>
      parseServerEnvironment({ ...BASE_ENV, AI_PROVIDER_MODE: 'automatic' }),
    ).toThrow(/Invalid server configuration/);
  });

  test('rejects an invalid Azure endpoint URL', () => {
    expect(() =>
      parseServerEnvironment({
        ...BASE_ENV,
        AZURE_SPEECH_ENDPOINT: 'not a url',
      }),
    ).toThrow(/Invalid server configuration/);
  });
});

describe('resolveAiAdapters', () => {
  test('builds only mock adapters for the mock matrix', () => {
    const adapters = resolveAiAdapters(environment({}), 'test');
    expect(adapters.live).toBeInstanceOf(MockLiveAdapter);
    expect(adapters.evaluator).toBeInstanceOf(MockGeminiEvaluatorAdapter);
    expect(adapters.speech).toBeInstanceOf(MockAzureSpeechAdapter);
    expect(adapters.tts).toBeInstanceOf(MockTtsGenerator);
  });

  test('wires all real adapters when AI_PROVIDER_MODE=real and never falls back to mock on missing credentials', () => {
    const adapters = resolveAiAdapters(
      environment({ AI_PROVIDER_MODE: 'real', ...REAL_CREDENTIALS }),
      'test',
    );
    expect(adapters.live).toBeInstanceOf(GeminiLiveAdapter);
    expect(adapters.evaluator).toBeInstanceOf(GeminiEvaluatorAdapter);
    expect(adapters.speech).toBeInstanceOf(AzureSpeechAdapter);
    expect(adapters.tts).toBeInstanceOf(GeminiTtsGenerator);

    expect(() =>
      resolveAiAdapters(environment({ AI_PROVIDER_MODE: 'real' }), 'test'),
    ).toThrow(AiConfigurationError);
  });
  test('wires the real Gemini TTS adapter while unimplemented capabilities stay checked', () => {
    const adapters = resolveAiAdapters(
      environment({
        AI_PROVIDER_MODE: 'mock',
        AI_TTS_MODE: 'real',
        GEMINI_API_KEY: REAL_CREDENTIALS.GEMINI_API_KEY,
        GEMINI_TTS_MODEL: REAL_CREDENTIALS.GEMINI_TTS_MODEL,
      }),
      'test',
    );
    expect(adapters.tts).toBeInstanceOf(GeminiTtsGenerator);
    expect(adapters.live).toBeInstanceOf(MockLiveAdapter);
    expect(adapters.evaluator).toBeInstanceOf(MockGeminiEvaluatorAdapter);
    expect(adapters.speech).toBeInstanceOf(MockAzureSpeechAdapter);
    expect(adapters.configuration.tts.mode).toBe('real');
    expect(adapters.configuration.tts.model).toBe(
      REAL_CREDENTIALS.GEMINI_TTS_MODEL,
    );
  });
  test('wires the real Azure Speech adapter when AI_SPEECH_MODE=real', () => {
    const adapters = resolveAiAdapters(
      environment({
        AI_PROVIDER_MODE: 'mock',
        AI_SPEECH_MODE: 'real',
        AZURE_SPEECH_KEY: REAL_CREDENTIALS.AZURE_SPEECH_KEY,
        AZURE_SPEECH_REGION: REAL_CREDENTIALS.AZURE_SPEECH_REGION,
      }),
      'test',
    );
    expect(adapters.speech).toBeInstanceOf(AzureSpeechAdapter);
    expect(adapters.live).toBeInstanceOf(MockLiveAdapter);
    expect(adapters.evaluator).toBeInstanceOf(MockGeminiEvaluatorAdapter);
    expect(adapters.tts).toBeInstanceOf(MockTtsGenerator);
    expect(adapters.configuration.speech.mode).toBe('real');
    expect(adapters.configuration.speech.region).toBe(
      REAL_CREDENTIALS.AZURE_SPEECH_REGION,
    );
  });
  test('wires the real Gemini evaluator adapter when AI_EVALUATOR_MODE=real', () => {
    const adapters = resolveAiAdapters(
      environment({
        AI_PROVIDER_MODE: 'mock',
        AI_EVALUATOR_MODE: 'real',
        GEMINI_API_KEY: REAL_CREDENTIALS.GEMINI_API_KEY,
        GEMINI_EVALUATOR_MODEL: REAL_CREDENTIALS.GEMINI_EVALUATOR_MODEL,
      }),
      'test',
    );
    expect(adapters.evaluator).toBeInstanceOf(GeminiEvaluatorAdapter);
    expect(adapters.live).toBeInstanceOf(MockLiveAdapter);
    expect(adapters.speech).toBeInstanceOf(MockAzureSpeechAdapter);
    expect(adapters.tts).toBeInstanceOf(MockTtsGenerator);
    expect(adapters.configuration.evaluator.mode).toBe('real');
    expect(adapters.configuration.evaluator.model).toBe(
      REAL_CREDENTIALS.GEMINI_EVALUATOR_MODEL,
    );
  });
  test('resetting the shared runtime clears cached adapters and the TTS override', () => {
    const keys = [
      'DATABASE_URL',
      'BETTER_AUTH_SECRET',
      'BETTER_AUTH_URL',
      'AI_PROVIDER_MODE',
      'AI_TTS_MODE',
      'GEMINI_API_KEY',
      'GEMINI_TTS_MODEL',
    ] as const;
    const saved = new Map<string, string | undefined>();
    for (const key of keys) saved.set(key, process.env[key]);
    try {
      for (const [key, value] of Object.entries(BASE_ENV)) {
        if (key === 'NODE_ENV') continue;
        process.env[key] = value;
      }
      process.env.AI_PROVIDER_MODE = 'mock';
      process.env.AI_TTS_MODE = 'real';
      process.env.GEMINI_API_KEY = REAL_CREDENTIALS.GEMINI_API_KEY;
      process.env.GEMINI_TTS_MODEL = REAL_CREDENTIALS.GEMINI_TTS_MODEL;
      resetAiAdaptersForTests();
      expect(getTtsGenerator()).toBeInstanceOf(GeminiTtsGenerator);
      setTtsGeneratorForTest(new MockTtsGenerator());
      expect(getTtsGenerator()).toBeInstanceOf(MockTtsGenerator);
      resetAiAdaptersForTests();
      expect(getTtsGenerator()).toBeInstanceOf(GeminiTtsGenerator);
      process.env.AI_TTS_MODE = 'mock';
      resetAiAdaptersForTests();
      expect(getTtsGenerator()).toBeInstanceOf(MockTtsGenerator);
    } finally {
      for (const key of keys) {
        const value = saved.get(key);
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
      resetAiAdaptersForTests();
    }
  });
  test('invalid real TTS configuration surfaces as a TTS configuration error', () => {
    const keys = [
      'DATABASE_URL',
      'BETTER_AUTH_SECRET',
      'BETTER_AUTH_URL',
      'AI_PROVIDER_MODE',
      'AI_TTS_MODE',
      'GEMINI_API_KEY',
      'GEMINI_TTS_MODEL',
    ] as const;
    const saved = new Map<string, string | undefined>();
    for (const key of keys) saved.set(key, process.env[key]);
    try {
      for (const [key, value] of Object.entries(BASE_ENV)) {
        if (key === 'NODE_ENV') continue;
        process.env[key] = value;
      }
      process.env.AI_PROVIDER_MODE = 'mock';
      process.env.AI_TTS_MODE = 'real';
      process.env.GEMINI_API_KEY = '';
      process.env.GEMINI_TTS_MODEL = '';
      resetAiAdaptersForTests();
      expect(() => getTtsGenerator()).toThrow(TtsConfigurationError);
    } finally {
      for (const key of keys) {
        const value = saved.get(key);
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
      resetAiAdaptersForTests();
    }
  });
});
