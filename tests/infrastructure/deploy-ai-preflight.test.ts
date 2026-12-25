import { describe, expect, test } from 'bun:test';
import {
  evaluateDeploymentAiPreflight,
  parseDeploymentEnvFile,
  parseDeploymentPreflightArgs,
} from '../../scripts/runtime/ai-deployment-preflight';

const REAL_MATRIX = {
  AI_PROVIDER_MODE: 'real',
  GEMINI_API_KEY: 'test-gemini-key',
  GEMINI_LIVE_MODEL: 'test-live-model',
  GEMINI_EVALUATOR_MODEL: 'test-evaluator-model',
  GEMINI_TTS_MODEL: 'test-tts-model',
  AZURE_SPEECH_KEY: 'test-azure-key',
  AZURE_SPEECH_REGION: 'southeastasia',
} as const;

const CAPABILITY_OVERRIDES = [
  'AI_LIVE_MODE',
  'AI_EVALUATOR_MODE',
  'AI_SPEECH_MODE',
  'AI_TTS_MODE',
] as const;

describe('evaluateDeploymentAiPreflight', () => {
  test('allows isolated local, ci and demo profiles to carry deterministic mocks', () => {
    for (const profile of ['local', 'ci', 'demo'] as const) {
      const result = evaluateDeploymentAiPreflight({
        ISERVE_DEPLOYMENT_PROFILE: profile,
        AI_PROVIDER_MODE: 'mock',
        AI_ALLOW_SYNTHETIC_IN_PRODUCTION: 'true',
        AI_LIVE_MODE: 'mock',
      });
      expect(result).toEqual({
        ok: true,
        profile,
        productionTarget: false,
        issues: [],
      });
    }
  });

  test('client profile accepts a complete real matrix without the synthetic opt-in', () => {
    expect(
      evaluateDeploymentAiPreflight({
        ISERVE_DEPLOYMENT_PROFILE: 'client',
        ...REAL_MATRIX,
        AI_ALLOW_SYNTHETIC_IN_PRODUCTION: 'false',
        AI_LIVE_MODE: '',
        AI_EVALUATOR_MODE: 'real',
        AI_SPEECH_MODE: '',
        AI_TTS_MODE: 'real',
      }),
    ).toEqual({
      ok: true,
      profile: 'client',
      productionTarget: false,
      issues: [],
    });
    expect(
      evaluateDeploymentAiPreflight({
        ISERVE_DEPLOYMENT_PROFILE: 'client',
        ...REAL_MATRIX,
      }).ok,
    ).toBe(true);
  });

  test('client profile rejects the synthetic production opt-in even with a real matrix', () => {
    const result = evaluateDeploymentAiPreflight({
      ISERVE_DEPLOYMENT_PROFILE: 'client',
      AI_PROVIDER_MODE: 'real',
      AI_ALLOW_SYNTHETIC_IN_PRODUCTION: 'true',
    });
    expect(result.ok).toBe(false);
    expect(result.issues).toEqual([
      expect.stringContaining('AI_ALLOW_SYNTHETIC_IN_PRODUCTION'),
    ]);
  });

  test('client profile rejects mock global mode and an omitted global mode defaulting to mock', () => {
    const explicit = evaluateDeploymentAiPreflight({
      ISERVE_DEPLOYMENT_PROFILE: 'client',
      AI_PROVIDER_MODE: 'mock',
    });
    expect(explicit.ok).toBe(false);
    expect(explicit.issues).toEqual([
      expect.stringContaining('AI_PROVIDER_MODE must be real'),
    ]);

    const omitted = evaluateDeploymentAiPreflight({
      ISERVE_DEPLOYMENT_PROFILE: 'client',
    });
    expect(omitted.ok).toBe(false);
    expect(omitted.issues).toEqual([
      expect.stringContaining('AI_PROVIDER_MODE must be real'),
    ]);
  });

  test('client profile rejects any single mock capability override over a real global mode', () => {
    for (const variable of CAPABILITY_OVERRIDES) {
      const result = evaluateDeploymentAiPreflight({
        ISERVE_DEPLOYMENT_PROFILE: 'client',
        ...REAL_MATRIX,
        [variable]: 'mock',
      });
      expect(result.ok).toBe(false);
      expect(result.issues).toEqual([
        `${variable} must be empty or real for client/production deployments`,
      ]);
    }
  });

  test('client profile aggregates every synthetic source without printing values', () => {
    const result = evaluateDeploymentAiPreflight({
      ISERVE_DEPLOYMENT_PROFILE: 'client',
      AI_PROVIDER_MODE: 'mock',
      AI_ALLOW_SYNTHETIC_IN_PRODUCTION: 'true',
      AI_EVALUATOR_MODE: 'mock',
      GEMINI_API_KEY: 'top-secret-provider-key',
    });
    expect(result.ok).toBe(false);
    expect(result.issues).toHaveLength(3);
    const rendered = result.issues.join('\n');
    expect(rendered).not.toContain('top-secret-provider-key');
  });

  test('production target applies the strict policy even with a missing or demo profile', () => {
    for (const profile of [undefined, 'local', 'ci', 'demo'] as const) {
      const result = evaluateDeploymentAiPreflight(
        {
          ...(profile === undefined
            ? {}
            : { ISERVE_DEPLOYMENT_PROFILE: profile }),
          AI_PROVIDER_MODE: 'mock',
          AI_ALLOW_SYNTHETIC_IN_PRODUCTION: 'true',
        },
        { productionTarget: true },
      );
      expect(result.ok).toBe(false);
      expect(result.productionTarget).toBe(true);
      expect(result.issues).toEqual([
        expect.stringContaining('AI_ALLOW_SYNTHETIC_IN_PRODUCTION'),
        expect.stringContaining('AI_PROVIDER_MODE must be real'),
      ]);
    }
    expect(
      evaluateDeploymentAiPreflight(
        {
          ISERVE_DEPLOYMENT_PROFILE: 'local',
          ...REAL_MATRIX,
        },
        { productionTarget: true },
      ),
    ).toMatchObject({ ok: true, productionTarget: true });
  });
  test('rejects a real deployment profile with missing provider credentials', () => {
    const result = evaluateDeploymentAiPreflight(
      {
        ISERVE_DEPLOYMENT_PROFILE: 'client',
        AI_PROVIDER_MODE: 'real',
      },
      { productionTarget: true },
    );
    expect(result.ok).toBe(false);
    for (const variable of [
      'GEMINI_API_KEY',
      'GEMINI_LIVE_MODEL',
      'GEMINI_EVALUATOR_MODEL',
      'GEMINI_TTS_MODEL',
      'AZURE_SPEECH_KEY',
      'AZURE_SPEECH_REGION',
    ]) {
      expect(result.issues).toContain(
        `${variable} is required when real AI is enabled for client/production deployments`,
      );
    }
  });

  test('ignores the retired QA access variables left in an environment file', () => {
    expect(
      evaluateDeploymentAiPreflight({
        ISERVE_DEPLOYMENT_PROFILE: 'client',
        ...REAL_MATRIX,
        ISERVE_AI_ACCESS_POLICY: 'internal_qa_only',
        ISERVE_INTERNAL_QA_PROFILE_SLUGS: 'not-a-slug',
      }),
    ).toMatchObject({ ok: true, issues: [] });
  });

  test('--require-profile client rejects missing, local, demo and ci profiles', () => {
    for (const profile of [undefined, 'local', 'ci', 'demo'] as const) {
      const result = evaluateDeploymentAiPreflight(
        {
          ...(profile === undefined
            ? {}
            : { ISERVE_DEPLOYMENT_PROFILE: profile }),
          ...REAL_MATRIX,
        },
        { requiredProfile: 'client' },
      );
      expect(result.ok).toBe(false);
      expect(result.issues).toContain(
        'ISERVE_DEPLOYMENT_PROFILE must be client for --require-profile client',
      );
    }
    expect(
      evaluateDeploymentAiPreflight(
        { ISERVE_DEPLOYMENT_PROFILE: 'client', ...REAL_MATRIX },
        { requiredProfile: 'client' },
      ).ok,
    ).toBe(true);
  });

  test('rejects an unknown deployment profile', () => {
    const result = evaluateDeploymentAiPreflight({
      ISERVE_DEPLOYMENT_PROFILE: 'staging',
      AI_PROVIDER_MODE: 'mock',
    });
    expect(result.ok).toBe(false);
    expect(result.issues).toEqual([
      expect.stringContaining('ISERVE_DEPLOYMENT_PROFILE must be one of'),
    ]);
  });
});

describe('parseDeploymentEnvFile', () => {
  test('parses comments, export prefixes, quoting and CRLF line endings', () => {
    const parsed = parseDeploymentEnvFile(
      [
        '# AI settings',
        '',
        'ISERVE_DEPLOYMENT_PROFILE="client" # trailing comment',
        "export AI_PROVIDER_MODE='real' # trailing comment",
        'AI_SPEECH_MODE=mock # trailing comment',
        'GEMINI_API_KEY=secret-value',
        'malformed line',
        '1INVALID=ignored',
      ].join('\r\n'),
    );
    expect(parsed).toEqual({
      ISERVE_DEPLOYMENT_PROFILE: 'client',
      AI_PROVIDER_MODE: 'real',
      AI_SPEECH_MODE: 'mock',
      GEMINI_API_KEY: 'secret-value',
    });
    const result = evaluateDeploymentAiPreflight(parsed);
    expect(result.ok).toBe(false);
    expect(result.issues).toEqual([
      'AI_SPEECH_MODE must be empty or real for client/production deployments',
    ]);
  });
  test('rejects an explicitly blank deployment profile', () => {
    const result = evaluateDeploymentAiPreflight({
      ISERVE_DEPLOYMENT_PROFILE: '',
      AI_PROVIDER_MODE: 'mock',
    });
    expect(result.ok).toBe(false);
    expect(result.issues).toEqual([
      expect.stringContaining('ISERVE_DEPLOYMENT_PROFILE must be one of'),
    ]);
  });
});
describe('parseDeploymentPreflightArgs', () => {
  test('supports stdin, env-file, positional path and production target flags', () => {
    expect(parseDeploymentPreflightArgs(['--stdin', '--production'])).toEqual({
      envFile: null,
      stdin: true,
      productionTarget: true,
      requiredProfile: null,
    });
    expect(
      parseDeploymentPreflightArgs(['--env-file', '/opt/iserve/.env']),
    ).toEqual({
      envFile: '/opt/iserve/.env',
      stdin: false,
      productionTarget: false,
      requiredProfile: null,
    });
    expect(parseDeploymentPreflightArgs(['.env'])).toEqual({
      envFile: '.env',
      stdin: false,
      productionTarget: false,
      requiredProfile: null,
    });
    expect(() => parseDeploymentPreflightArgs(['--stdin', '.env'])).toThrow(
      /mutually exclusive/,
    );
    expect(() => parseDeploymentPreflightArgs(['--unknown'])).toThrow(
      /unknown argument/,
    );
  });

  test('parses --require-profile for client staging enforcement', () => {
    expect(
      parseDeploymentPreflightArgs(['--stdin', '--require-profile', 'client']),
    ).toEqual({
      envFile: null,
      stdin: true,
      productionTarget: false,
      requiredProfile: 'client',
    });
    expect(
      parseDeploymentPreflightArgs([
        '--require-profile=client',
        '--production',
      ]),
    ).toEqual({
      envFile: null,
      stdin: false,
      productionTarget: true,
      requiredProfile: 'client',
    });
    expect(() => parseDeploymentPreflightArgs(['--require-profile'])).toThrow(
      '--require-profile requires a profile',
    );
    expect(() =>
      parseDeploymentPreflightArgs(['--require-profile', 'staging']),
    ).toThrow('--require-profile must be one of local|ci|demo|client');
  });
});
