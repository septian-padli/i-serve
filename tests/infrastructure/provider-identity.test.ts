import { describe, expect, test } from 'bun:test';
import { parseServerEnvironment } from '../../src/infrastructure/config/env';
import {
  AiConfigurationError,
  resolveAiProviderConfig,
} from '../../src/infrastructure/ai/config';
import {
  effectiveCapabilityKind,
  effectiveCapabilityProvider,
  recordedProvider,
} from '../../src/infrastructure/ai/provider-identity';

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

const CAPABILITIES = ['live', 'evaluator', 'speech', 'tts'] as const;
const CAPABILITY_OVERRIDES = {
  live: 'AI_LIVE_MODE',
  evaluator: 'AI_EVALUATOR_MODE',
  speech: 'AI_SPEECH_MODE',
  tts: 'AI_TTS_MODE',
} as const;

function environment(overrides: Record<string, string>) {
  return parseServerEnvironment({ ...BASE_ENV, ...overrides });
}
function processEnv(
  values: Record<string, string | undefined> = {},
): NodeJS.ProcessEnv {
  return { NODE_ENV: 'test', ...values };
}
describe('effectiveCapabilityKind', () => {
  test('defaults every capability to mock and treats any non-real override as mock', () => {
    for (const capability of CAPABILITIES) {
      expect(effectiveCapabilityKind(capability, processEnv())).toBe('mock');
      expect(
        effectiveCapabilityKind(
          capability,
          processEnv({ AI_PROVIDER_MODE: 'real' }),
        ),
      ).toBe('live');
    }
    expect(
      effectiveCapabilityKind('speech', processEnv({ AI_SPEECH_MODE: 'mock' })),
    ).toBe('mock');
  });
  test('trims whitespace so blank overrides inherit the global real mode', () => {
    const env = processEnv({
      AI_PROVIDER_MODE: ' real ',
      AI_LIVE_MODE: '   ',
      AI_EVALUATOR_MODE: '',
    });
    for (const capability of CAPABILITIES) {
      expect(effectiveCapabilityKind(capability, env)).toBe('live');
    }
  });
  test('a per-capability real override changes only that capability', () => {
    for (const capability of CAPABILITIES) {
      const env = processEnv({
        AI_PROVIDER_MODE: 'mock',
        [CAPABILITY_OVERRIDES[capability]]: 'real',
      });
      for (const other of CAPABILITIES) {
        expect(effectiveCapabilityKind(other, env)).toBe(
          other === capability ? 'live' : 'mock',
        );
      }
    }
  });
  test('a per-capability mock override isolates a mock inside a real matrix', () => {
    for (const capability of CAPABILITIES) {
      const env = processEnv({
        AI_PROVIDER_MODE: 'real',
        [CAPABILITY_OVERRIDES[capability]]: 'mock',
      });
      for (const other of CAPABILITIES) {
        expect(effectiveCapabilityKind(other, env)).toBe(
          other === capability ? 'mock' : 'live',
        );
      }
    }
  });
});

describe('recordedProvider and effectiveCapabilityProvider', () => {
  test('maps mock and live vendor adapters to distinct recorded values', () => {
    expect(recordedProvider('google', 'mock')).toBe('mock-google');
    expect(recordedProvider('azure', 'mock')).toBe('mock-azure');
    expect(recordedProvider('google', 'live')).toBe('google');
    expect(recordedProvider('azure', 'live')).toBe('azure');
    // Adapter doubles may omit providerKind; the vendor is then the fallback.
    expect(recordedProvider('google')).toBe('google');
    expect(recordedProvider('azure')).toBe('azure');
  });

  test('adapter results stay authoritative over the current environment', () => {
    expect(
      recordedProvider(
        'google',
        effectiveCapabilityKind(
          'evaluator',
          processEnv({ AI_PROVIDER_MODE: 'mock' }),
        ),
      ),
    ).toBe('mock-google');
    expect(
      recordedProvider(
        'google',
        effectiveCapabilityKind(
          'evaluator',
          processEnv({ AI_PROVIDER_MODE: 'real' }),
        ),
      ),
    ).toBe('google');
  });

  test('failure-path identities follow the same per-capability isolation', () => {
    const env = processEnv({
      AI_PROVIDER_MODE: 'mock',
      AI_EVALUATOR_MODE: 'real',
      AI_SPEECH_MODE: 'real',
    });
    expect(effectiveCapabilityProvider('live', 'google', env)).toBe(
      'mock-google',
    );
    expect(effectiveCapabilityProvider('evaluator', 'google', env)).toBe(
      'google',
    );
    expect(effectiveCapabilityProvider('speech', 'azure', env)).toBe('azure');
    expect(effectiveCapabilityProvider('tts', 'google', env)).toBe(
      'mock-google',
    );
  });

  test('a real mode with missing credentials does not silently downgrade identity', () => {
    const env = processEnv({
      AI_PROVIDER_MODE: 'real',
      AI_LIVE_MODE: 'real',
      GEMINI_API_KEY: '',
    });
    expect(effectiveCapabilityKind('live', env)).toBe('live');
    expect(effectiveCapabilityProvider('live', 'google', env)).toBe('google');
    expect(() =>
      resolveAiProviderConfig(
        environment({ AI_PROVIDER_MODE: 'real' }),
        'test',
      ),
    ).toThrow(AiConfigurationError);
  });

  test('client profile accepts only a real matrix and refuses synthetic identities', () => {
    const clientReal = environment({
      ISERVE_DEPLOYMENT_PROFILE: 'client',
      AI_PROVIDER_MODE: 'real',
      ...REAL_CREDENTIALS,
    });
    const config = resolveAiProviderConfig(clientReal, 'production');
    for (const capability of CAPABILITIES) {
      expect(config[capability].mode).toBe('real');
      expect(
        effectiveCapabilityKind(
          capability,
          processEnv({
            ISERVE_DEPLOYMENT_PROFILE: 'client',
            AI_PROVIDER_MODE: 'real',
          }),
        ),
      ).toBe('live');
    }
    const clientRealEnv = processEnv({
      ISERVE_DEPLOYMENT_PROFILE: 'client',
      AI_PROVIDER_MODE: 'real',
    });
    expect(
      effectiveCapabilityProvider('evaluator', 'google', clientRealEnv),
    ).toBe('google');
    expect(effectiveCapabilityProvider('speech', 'azure', clientRealEnv)).toBe(
      'azure',
    );

    expect(() =>
      resolveAiProviderConfig(
        environment({
          ISERVE_DEPLOYMENT_PROFILE: 'client',
          AI_ALLOW_SYNTHETIC_IN_PRODUCTION: 'true',
        }),
        'production',
      ),
    ).toThrow(/Client deployment profile refuses synthetic AI/);
    expect(() =>
      resolveAiProviderConfig(
        environment({
          ISERVE_DEPLOYMENT_PROFILE: 'client',
          AI_PROVIDER_MODE: 'real',
          ...REAL_CREDENTIALS,
          AI_TTS_MODE: 'mock',
        }),
        'production',
      ),
    ).toThrow(/Client deployment profile refuses synthetic AI for tts/);
  });
});
