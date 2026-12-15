import { afterEach, describe, expect, test } from 'bun:test';
import {
  getServerEnvironment,
  resolveTtsProviderConfig,
} from '../../../src/infrastructure/config/env';
import {
  DEFAULT_GEMINI_TTS_MAX_QUEUE_WAIT_MS,
  DEFAULT_GEMINI_TTS_MODEL,
  DEFAULT_GEMINI_TTS_REQUESTS_PER_MINUTE,
  DEFAULT_GEMINI_TTS_TIMEOUT_MS,
  DEFAULT_GEMINI_TTS_VOICE,
} from '../../../src/infrastructure/ai/tts/types';

const ENV_KEYS = [
  'TTS_PROVIDER',
  'GEMINI_API_KEY',
  'GEMINI_TTS_MODEL',
  'GEMINI_TTS_VOICE',
  'GEMINI_TTS_TIMEOUT_MS',
  'GEMINI_TTS_REQUESTS_PER_MINUTE',
  'GEMINI_TTS_MAX_QUEUE_WAIT_MS',
] as const;
type EnvKey = (typeof ENV_KEYS)[number];
const saved = new Map<EnvKey, string | undefined>();

function remember(): void {
  for (const key of ENV_KEYS) saved.set(key, process.env[key]);
}

function restore(): void {
  for (const key of ENV_KEYS) {
    const value = saved.get(key);
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

function clearTtsKeys(): void {
  for (const key of ENV_KEYS) delete process.env[key];
}

function withEnvironment<T>(
  values: Partial<Record<EnvKey, string>>,
  run: () => T,
): T {
  remember();
  try {
    clearTtsKeys();
    for (const [key, value] of Object.entries(values)) {
      if (value !== undefined) process.env[key] = value;
    }
    return run();
  } finally {
    restore();
  }
}

afterEach(() => {
  restore();
});

describe('TTS provider configuration', () => {
  test('defaults to the mock provider', () => {
    withEnvironment({}, () => {
      expect(getServerEnvironment().TTS_PROVIDER).toBe('mock');
      expect(resolveTtsProviderConfig(getServerEnvironment())).toEqual({
        provider: 'mock',
      });
    });
  });

  test('explicit gemini with key resolves every configurable field', () => {
    withEnvironment(
      {
        TTS_PROVIDER: 'gemini',
        GEMINI_API_KEY: 'unit-test-config-key',
        GEMINI_TTS_MODEL: 'gemini-tts-custom',
        GEMINI_TTS_VOICE: 'Aoede',
        GEMINI_TTS_TIMEOUT_MS: '20000',
        GEMINI_TTS_REQUESTS_PER_MINUTE: '12',
        GEMINI_TTS_MAX_QUEUE_WAIT_MS: '3000',
      },
      () => {
        const environment = getServerEnvironment();
        expect(environment.GEMINI_TTS_VOICE).toBe('Aoede');
        expect(resolveTtsProviderConfig(environment)).toEqual({
          provider: 'gemini',
          apiKey: 'unit-test-config-key',
          model: 'gemini-tts-custom',
          voice: 'Aoede',
          timeoutMs: 20_000,
          requestsPerMinute: 12,
          maxQueueWaitMs: 3_000,
        });
      },
    );
  });

  test('gemini defaults all optional tunables when only the key is set', () => {
    withEnvironment(
      { TTS_PROVIDER: 'gemini', GEMINI_API_KEY: 'unit-test-config-key' },
      () => {
        expect(resolveTtsProviderConfig(getServerEnvironment())).toEqual({
          provider: 'gemini',
          apiKey: 'unit-test-config-key',
          model: DEFAULT_GEMINI_TTS_MODEL,
          voice: DEFAULT_GEMINI_TTS_VOICE,
          timeoutMs: DEFAULT_GEMINI_TTS_TIMEOUT_MS,
          requestsPerMinute: DEFAULT_GEMINI_TTS_REQUESTS_PER_MINUTE,
          maxQueueWaitMs: DEFAULT_GEMINI_TTS_MAX_QUEUE_WAIT_MS,
        });
      },
    );
  });

  test('gemini without a key fails closed and never echoes the key value', () => {
    withEnvironment({ TTS_PROVIDER: 'gemini' }, () => {
      let message = '';
      try {
        resolveTtsProviderConfig(getServerEnvironment());
      } catch (error) {
        message = error instanceof Error ? error.message : String(error);
      }
      expect(message).toContain('GEMINI_API_KEY');
      expect(message).not.toContain('unit-test-config-key');
    });
  });

  test('invalid voice and out-of-range timeout/RPM are rejected by getServerEnvironment', () => {
    const invalidValues: Array<Partial<Record<EnvKey, string>>> = [
      { GEMINI_TTS_VOICE: '1nvalid Voice!' },
      { GEMINI_TTS_VOICE: 'x'.repeat(65) },
      { GEMINI_TTS_VOICE: '' },
      { GEMINI_TTS_TIMEOUT_MS: '999' },
      { GEMINI_TTS_TIMEOUT_MS: '60001' },
      { GEMINI_TTS_REQUESTS_PER_MINUTE: '0' },
      { GEMINI_TTS_REQUESTS_PER_MINUTE: '61' },
      { GEMINI_TTS_MAX_QUEUE_WAIT_MS: '-1' },
      { GEMINI_TTS_MAX_QUEUE_WAIT_MS: '15001' },
    ];
    for (const values of invalidValues) {
      withEnvironment(values, () => {
        expect(() => getServerEnvironment()).toThrow(
          'Invalid server configuration',
        );
      });
    }
  });

  test('explicit mock ignores Gemini fields', () => {
    withEnvironment(
      {
        TTS_PROVIDER: 'mock',
        GEMINI_API_KEY: 'unit-test-config-key',
        GEMINI_TTS_MODEL: 'gemini-tts-custom',
        GEMINI_TTS_VOICE: 'Aoede',
        GEMINI_TTS_TIMEOUT_MS: '20000',
        GEMINI_TTS_REQUESTS_PER_MINUTE: '12',
        GEMINI_TTS_MAX_QUEUE_WAIT_MS: '3000',
      },
      () => {
        expect(resolveTtsProviderConfig(getServerEnvironment())).toEqual({
          provider: 'mock',
        });
      },
    );
  });
});
