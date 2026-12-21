import { describe, expect, test } from 'bun:test';
import {
  AiConfigurationError,
  resolveAiProviderConfig,
} from '../../../src/infrastructure/ai/config';
import { resolveAiAdapters } from '../../../src/infrastructure/ai/runtime';
import { GeminiTtsGenerator } from '../../../src/infrastructure/ai/tts/gemini-tts-generator';
import { MockTtsGenerator } from '../../../src/infrastructure/ai/tts/mock-tts-generator';
import {
  DEFAULT_GEMINI_TTS_MAX_QUEUE_WAIT_MS,
  DEFAULT_GEMINI_TTS_REQUESTS_PER_MINUTE,
  DEFAULT_GEMINI_TTS_TIMEOUT_MS,
  DEFAULT_GEMINI_TTS_VOICE,
} from '../../../src/infrastructure/ai/tts/types';
import { parseServerEnvironment } from '../../../src/infrastructure/config/env';

const BASE_ENV = {
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://iserve:secret@127.0.0.1:5434/iserve',
  BETTER_AUTH_SECRET: 'a'.repeat(32),
  BETTER_AUTH_URL: 'http://localhost:3000',
} satisfies NodeJS.ProcessEnv;

function environment(overrides: Record<string, string>) {
  return parseServerEnvironment({ ...BASE_ENV, ...overrides });
}

const REAL_TTS_ENV = {
  AI_PROVIDER_MODE: 'mock',
  AI_TTS_MODE: 'real',
  GEMINI_API_KEY: 'unit-test-config-key',
  GEMINI_TTS_MODEL: 'gemini-tts-custom',
};

const SENTINEL_GEMINI_KEY = 'sentinel-secret-key-must-not-be-echoed';

/**
 * `requireGemini` runs before the production guard and never reads
 * `nodeEnvironment`, so development and test reach the same branch. Both are
 * exercised explicitly to keep that equivalence under test.
 */
const TTS_FAIL_CLOSED_CASES: Array<{
  scenario: string;
  overrides: Record<string, string>;
  expectedMessage: RegExp;
  suppliedSecret: string | null;
}> = [
  {
    scenario: 'without credentials',
    overrides: {
      AI_PROVIDER_MODE: 'mock',
      AI_TTS_MODE: 'real',
      GEMINI_TTS_MODEL: 'gemini-tts-custom',
    },
    expectedMessage: /GEMINI_API_KEY is required for real tts mode/,
    suppliedSecret: null,
  },
  {
    scenario: 'without a pinned model',
    overrides: {
      AI_PROVIDER_MODE: 'mock',
      AI_TTS_MODE: 'real',
      GEMINI_API_KEY: SENTINEL_GEMINI_KEY,
    },
    expectedMessage: /GEMINI_TTS_MODEL is required for real tts mode/,
    suppliedSecret: SENTINEL_GEMINI_KEY,
  },
];

describe('TTS configuration through the shared AI provider schema', () => {
  test('defaults to the mock provider with bounded tuning defaults', () => {
    const config = resolveAiProviderConfig(environment({}), 'test');
    expect(config.tts).toEqual({
      mode: 'mock',
      apiKey: null,
      model: '',
      voice: DEFAULT_GEMINI_TTS_VOICE,
      timeoutMs: DEFAULT_GEMINI_TTS_TIMEOUT_MS,
      requestsPerMinute: DEFAULT_GEMINI_TTS_REQUESTS_PER_MINUTE,
      maxQueueWaitMs: DEFAULT_GEMINI_TTS_MAX_QUEUE_WAIT_MS,
    });
  });
  for (const nodeEnvironment of ['development', 'test'] as const) {
    for (const {
      scenario,
      overrides,
      expectedMessage,
      suppliedSecret,
    } of TTS_FAIL_CLOSED_CASES) {
      test(`real TTS ${scenario} fails closed in ${nodeEnvironment}`, () => {
        let message = '';
        try {
          resolveAiProviderConfig(environment(overrides), nodeEnvironment);
        } catch (error) {
          message = error instanceof Error ? error.message : String(error);
        }
        expect(message).toMatch(expectedMessage);
        if (suppliedSecret !== null) {
          expect(message).not.toContain(suppliedSecret);
        }
      });
    }
  }
  test('explicit AI_TTS_MODE=real resolves the Gemini adapter in development', () => {
    const adapters = resolveAiAdapters(
      environment(REAL_TTS_ENV),
      'development',
    );
    expect(adapters.configuration.tts.mode).toBe('real');
    expect(adapters.configuration.tts.apiKey).toBe('unit-test-config-key');
    expect(adapters.configuration.tts.model).toBe('gemini-tts-custom');
    expect(adapters.tts).toBeInstanceOf(GeminiTtsGenerator);
  });
  test('an inherited real provider mode reaches TTS in development', () => {
    const config = resolveAiProviderConfig(
      environment({
        AI_PROVIDER_MODE: 'real',
        AI_LIVE_MODE: 'mock',
        AI_EVALUATOR_MODE: 'mock',
        AI_SPEECH_MODE: 'mock',
        GEMINI_API_KEY: 'unit-test-config-key',
        GEMINI_TTS_MODEL: 'gemini-tts-custom',
      }),
      'development',
    );
    expect(config.tts.mode).toBe('real');
    expect(config.tts.apiKey).toBe('unit-test-config-key');
    expect(config.tts.model).toBe('gemini-tts-custom');
  });
  test('an explicit TTS mock override wins over an inherited real global mode', () => {
    const config = resolveAiProviderConfig(
      environment({
        AI_PROVIDER_MODE: 'real',
        AI_TTS_MODE: 'mock',
        AI_LIVE_MODE: 'mock',
        AI_EVALUATOR_MODE: 'mock',
        AI_SPEECH_MODE: 'mock',
        GEMINI_API_KEY: 'unit-test-config-key',
        GEMINI_TTS_MODEL: 'gemini-tts-custom',
      }),
      'development',
    );
    expect(config.tts.mode).toBe('mock');
    expect(config.tts.apiKey).toBeNull();
  });
  test('scoped mock process settings keep the development runtime offline', async () => {
    const adapters = resolveAiAdapters(
      environment({
        AI_PROVIDER_MODE: 'mock',
        AI_LIVE_MODE: 'mock',
        AI_EVALUATOR_MODE: 'mock',
        AI_SPEECH_MODE: 'mock',
        AI_TTS_MODE: 'mock',
        GEMINI_API_KEY: 'unit-test-config-key',
        GEMINI_TTS_MODEL: 'gemini-tts-custom',
      }),
      'development',
    );
    expect(adapters.configuration.tts.mode).toBe('mock');
    expect(adapters.configuration.tts.apiKey).toBeNull();
    expect(adapters.tts).toBeInstanceOf(MockTtsGenerator);
    const result = await adapters.tts.synthesize({
      text: 'Offline development audio sample.',
      kind: 'activity_question_audio',
    });
    expect(result.generationMetadata.synthetic).toBe(true);
    expect(result.generationMetadata.provider).toBe('mock-tts');
    expect(new TextDecoder().decode(result.audioBytes.subarray(0, 4))).toBe(
      'RIFF',
    );
  });
  test('production preserves explicitly configured real TTS', () => {
    const adapters = resolveAiAdapters(
      environment({
        ...REAL_TTS_ENV,
        AI_ALLOW_SYNTHETIC_IN_PRODUCTION: 'true',
      }),
      'production',
    );
    expect(adapters.configuration.tts.mode).toBe('real');
    expect(adapters.tts).toBeInstanceOf(GeminiTtsGenerator);
  });
  test('production refuses synthetic TTS without the explicit opt-in', () => {
    expect(() =>
      resolveAiProviderConfig(
        environment({
          AI_PROVIDER_MODE: 'real',
          AI_TTS_MODE: 'mock',
          GEMINI_API_KEY: 'unit-test-config-key',
          GEMINI_LIVE_MODEL: 'live-model',
          GEMINI_EVALUATOR_MODEL: 'evaluator-model',
          GEMINI_TTS_MODEL: 'tts-model',
          AZURE_SPEECH_KEY: 'azure-key',
          AZURE_SPEECH_REGION: 'southeastasia',
        }),
        'production',
      ),
    ).toThrow(/Synthetic AI is refused in production for tts/);
  });
  test('AI_TTS_MODE=real resolves the Gemini adapter configuration', () => {
    const config = resolveAiProviderConfig(
      environment({
        ...REAL_TTS_ENV,
        GEMINI_TTS_VOICE: 'Aoede',
        GEMINI_TTS_TIMEOUT_MS: '20000',
        GEMINI_TTS_REQUESTS_PER_MINUTE: '12',
        GEMINI_TTS_MAX_QUEUE_WAIT_MS: '3000',
      }),
      'test',
    );
    expect(config.tts).toEqual({
      mode: 'real',
      apiKey: 'unit-test-config-key',
      model: 'gemini-tts-custom',
      voice: 'Aoede',
      timeoutMs: 20_000,
      requestsPerMinute: 12,
      maxQueueWaitMs: 3_000,
    });
    const adapters = resolveAiAdapters(
      environment({
        ...REAL_TTS_ENV,
        GEMINI_TTS_VOICE: 'Aoede',
        GEMINI_TTS_TIMEOUT_MS: '20000',
        GEMINI_TTS_REQUESTS_PER_MINUTE: '12',
        GEMINI_TTS_MAX_QUEUE_WAIT_MS: '3000',
      }),
      'test',
    );
    expect(adapters.tts).toBeInstanceOf(GeminiTtsGenerator);
    expect(adapters.live).toBeDefined();
  });
  test('global AI_PROVIDER_MODE real inherits into TTS', () => {
    const config = resolveAiProviderConfig(
      environment({
        AI_PROVIDER_MODE: 'real',
        GEMINI_API_KEY: 'unit-test-config-key',
        GEMINI_LIVE_MODEL: 'live-model',
        GEMINI_EVALUATOR_MODEL: 'evaluator-model',
        GEMINI_TTS_MODEL: 'tts-model',
        AZURE_SPEECH_KEY: 'azure-key',
        AZURE_SPEECH_REGION: 'southeastasia',
      }),
      'test',
    );
    expect(config.tts.mode).toBe('real');
    expect(config.tts.model).toBe('tts-model');
  });
  test('explicit TTS mock ignores Gemini fields', () => {
    const config = resolveAiProviderConfig(
      environment({
        AI_PROVIDER_MODE: 'mock',
        AI_TTS_MODE: 'mock',
        GEMINI_API_KEY: 'unit-test-config-key',
        GEMINI_TTS_MODEL: 'gemini-tts-custom',
      }),
      'test',
    );
    expect(config.tts.mode).toBe('mock');
    expect(config.tts.apiKey).toBeNull();
  });
  test('invalid voice and out-of-range timeout/RPM are rejected by the environment schema', () => {
    const invalidValues: Array<Record<string, string>> = [
      { GEMINI_TTS_VOICE: '1nvalid Voice!' },
      { GEMINI_TTS_VOICE: 'x'.repeat(65) },
      { GEMINI_TTS_VOICE: '' },
      { GEMINI_TTS_TIMEOUT_MS: '999' },
      { GEMINI_TTS_TIMEOUT_MS: '60001' },
      { GEMINI_TTS_REQUESTS_PER_MINUTE: '0' },
      { GEMINI_TTS_REQUESTS_PER_MINUTE: '61' },
      { GEMINI_TTS_MAX_QUEUE_WAIT_MS: '-1' },
      { GEMINI_TTS_MAX_QUEUE_WAIT_MS: '15001' },
      { AI_TTS_MODE: 'gemini' },
    ];
    for (const values of invalidValues) {
      expect(() => parseServerEnvironment({ ...BASE_ENV, ...values })).toThrow(
        'Invalid server configuration',
      );
    }
  });
  test('a real TTS adapter never silently falls back to mock', () => {
    expect(() =>
      resolveAiAdapters(
        environment({
          AI_PROVIDER_MODE: 'mock',
          AI_TTS_MODE: 'real',
        }),
        'test',
      ),
    ).toThrow(AiConfigurationError);
  });
  test('real live provider resolves without falling back to mock and fails closed without credentials', () => {
    const adapters = resolveAiAdapters(
      environment({
        AI_PROVIDER_MODE: 'mock',
        AI_LIVE_MODE: 'real',
        GEMINI_API_KEY: 'unit-test-config-key',
        GEMINI_LIVE_MODEL: 'live-model',
      }),
      'test',
    );
    expect(adapters.configuration.live.mode).toBe('real');
    expect(() =>
      resolveAiAdapters(
        environment({
          AI_PROVIDER_MODE: 'mock',
          AI_LIVE_MODE: 'real',
        }),
        'test',
      ),
    ).toThrow(AiConfigurationError);
  });
  test('explicit AI_TTS_MODE=mock resolves the mock adapter', () => {
    const adapters = resolveAiAdapters(
      environment({
        AI_PROVIDER_MODE: 'mock',
        AI_TTS_MODE: 'mock',
        GEMINI_API_KEY: 'unit-test-config-key',
        GEMINI_TTS_MODEL: 'gemini-tts-custom',
      }),
      'test',
    );
    expect(adapters.tts).toBeInstanceOf(MockTtsGenerator);
  });
});
