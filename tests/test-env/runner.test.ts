import { afterEach, describe, expect, it } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { resolveConfig } from '../../scripts/test-env/config';
import {
  acquireLease,
  getLeaseState,
  releaseLease,
} from '../../scripts/test-env/locking';
import {
  createMetadata,
  generateGeneration,
  generateSecrets,
  metadataPath,
  readMetadata,
  writeMetadata,
  writeSecrets,
} from '../../scripts/test-env/metadata';
import { postgresUrl } from '../../scripts/test-env/postgres';
import { TestEnvError, type TestEnvConfig } from '../../scripts/test-env/types';
import {
  prepareRunnerIntegration,
  resolveSelectedSlot,
  runnerPlaceholderDatabaseUrl,
  scrubAmbientServiceEnvironment,
  selectedTestEnv,
} from '../../scripts/test/test-env-runner';
import {
  RUNNER_SHUTDOWN_GRACE_MS,
  cleanupFailureExitCode,
  runSuite,
  signalExitCode,
} from '../../scripts/test/run-suite';

const roots: string[] = [];

function tempRoot(): string {
  const directory = mkdtempSync(join(tmpdir(), 'iserve-runner-slot-'));
  roots.push(directory);
  return directory;
}

afterEach(() => {
  while (roots.length > 0) {
    rmSync(roots.pop() as string, { recursive: true, force: true });
  }
});

describe('test environment selection', () => {
  it('treats an absent or blank ISE_TEST_ENV as no opt-in', async () => {
    expect(selectedTestEnv({})).toBeUndefined();
    expect(selectedTestEnv({ ISE_TEST_ENV: '   ' })).toBeUndefined();
    expect(resolveSelectedSlot({})).toBeUndefined();
    expect(await prepareRunnerIntegration({}, 'integration')).toBeNull();
    expect(await prepareRunnerIntegration({}, 'e2e')).toBeNull();
  });

  it('does not resolve dependencies without an opt-in (standalone)', async () => {
    for (const env of [{}, { ISE_TEST_ENV: '   ' }]) {
      let called = false;
      const result = await prepareRunnerIntegration(env, 'unit', undefined, {
        resolveConfig: () => {
          called = true;
          throw new Error('must not resolve config');
        },
        acquireRunnerContext: async () => {
          called = true;
          throw new Error('must not acquire context');
        },
      });
      expect(result).toBeNull();
      expect(called).toBe(false);
    }
  });

  it('trims and accepts both supported slots', () => {
    expect(selectedTestEnv({ ISE_TEST_ENV: ' t1 ' })).toBe('t1');
    expect(resolveSelectedSlot({ ISE_TEST_ENV: ' t1 ' })).toBe('t1');
    expect(selectedTestEnv({ ISE_TEST_ENV: 't2' })).toBe('t2');
    expect(resolveSelectedSlot({ ISE_TEST_ENV: ' t2 ' })).toBe('t2');
  });

  it('fails closed for an unknown slot', () => {
    for (const slot of ['t3', 'dev', 'T1']) {
      try {
        resolveSelectedSlot({ ISE_TEST_ENV: slot });
        throw new Error('expected resolveSelectedSlot to throw');
      } catch (error) {
        expect(error).toBeInstanceOf(TestEnvError);
        expect((error as TestEnvError).exitCode).toBe(2);
        expect((error as Error).message).toMatch(
          /not a supported test environment/,
        );
      }
    }
  });

  it('fails closed at the runner entry for an unknown slot without resolving', async () => {
    let resolved = false;
    let thrown: unknown;
    try {
      await prepareRunnerIntegration(
        { ISE_TEST_ENV: 't3' },
        'unit',
        undefined,
        {
          resolveConfig: () => {
            resolved = true;
            throw new Error('must not resolve config');
          },
          acquireRunnerContext: async () => {
            resolved = true;
            throw new Error('must not acquire context');
          },
        },
      );
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(TestEnvError);
    expect((thrown as TestEnvError).exitCode).toBe(2);
    expect((thrown as Error).message).toMatch(
      /not a supported test environment/,
    );
    expect(resolved).toBe(false);
  });

  it('routes t2 explicitly through t2 config and context without fallback', async () => {
    const stateRoot = tempRoot();
    const t2Config = resolveConfig(undefined, {
      ISE_TEST_ENV: 't2',
      ISE_TEST_ENV_STATE_ROOT: stateRoot,
    });
    const acquired: TestEnvConfig[] = [];
    const integration = await prepareRunnerIntegration(
      { ISE_TEST_ENV: 't2' },
      'unit',
      undefined,
      {
        resolveConfig: () => t2Config,
        acquireRunnerContext: async (config) => {
          acquired.push(config);
          return {
            templateUrl:
              'postgresql://iserve_t2:secret@127.0.0.1:5700/iserve_testenv_t2_test',
            leaseToken: 'lease-t2',
            generation: 'generation-t2',
            release: () => true,
          };
        },
      },
    );

    expect(integration?.config.slot).toBe('t2');
    expect(integration?.config.portRange).toEqual({
      start: 5700,
      end: 5799,
    });
    expect(integration?.context.templateUrl).toContain(
      ':5700/iserve_testenv_t2_test',
    );
    expect(acquired).toHaveLength(1);
    expect(acquired[0]?.slot).toBe('t2');
  });

  it('refuses a resolved config whose slot differs from the explicit selection', async () => {
    const t1Config = resolveConfig(undefined, { ISE_TEST_ENV: 't1' });
    let acquired = false;
    await expect(
      prepareRunnerIntegration({ ISE_TEST_ENV: 't2' }, 'unit', undefined, {
        resolveConfig: () => t1Config,
        acquireRunnerContext: async () => {
          acquired = true;
          throw new Error('must not acquire context');
        },
      }),
    ).rejects.toThrow(/does not match explicitly selected slot/);
    expect(acquired).toBe(false);
  });

  it('refuses a database endpoint outside the selected slot port range', async () => {
    const stateRoot = tempRoot();
    const t2Config = resolveConfig(undefined, {
      ISE_TEST_ENV: 't2',
      ISE_TEST_ENV_STATE_ROOT: stateRoot,
    });
    await expect(
      prepareRunnerIntegration(
        { ISE_TEST_ENV: 't2' },
        'integration',
        undefined,
        {
          resolveConfig: () => t2Config,
          acquireRunnerContext: async () => ({
            templateUrl:
              'postgresql://iserve_t1:secret@127.0.0.1:5600/iserve_testenv_t1_test',
            leaseToken: 'lease-t2',
            generation: 'generation-t2',
            release: () => true,
          }),
        },
      ),
    ).rejects.toThrow(/outside selected slot t2 range/);
  });

  it('fails t2 closed while t1 is active and keeps t1 state untouched', async () => {
    const stateRoot = tempRoot();
    const worktree = tempRoot();
    const t1 = resolveConfig(worktree, {
      ISE_TEST_ENV: 't1',
      ISE_TEST_ENV_STATE_ROOT: stateRoot,
    });
    const t2 = resolveConfig(worktree, {
      ISE_TEST_ENV: 't2',
      ISE_TEST_ENV_STATE_ROOT: stateRoot,
    });
    expect(metadataPath(t1)).toBe(join(stateRoot, 'metadata.json'));
    expect(metadataPath(t2)).toBe(
      join(stateRoot, 'slots', 't2', 'metadata.json'),
    );

    const generation = generateGeneration();
    const metadata = {
      ...createMetadata(t1, generation, {
        postgres: 5600,
        garageS3: 5601,
        garageAdmin: 5602,
      }),
      status: 'ready' as const,
    };
    writeSecrets(t1, generateSecrets(t1, generation));
    writeMetadata(t1, metadata);
    const lease = acquireLease(t1, 'test-runner');
    try {
      let thrown: unknown;
      try {
        await prepareRunnerIntegration(
          { ISE_TEST_ENV: 't2', ISE_TEST_ENV_STATE_ROOT: stateRoot },
          'integration',
          worktree,
        );
      } catch (error) {
        thrown = error;
      }
      expect(thrown).toBeInstanceOf(TestEnvError);
      const message = (thrown as Error).message;
      expect(message).toMatch(
        /No test environment is initialized|metadata|legacy/i,
      );
      expect(message).not.toMatch(/Docker/);

      expect(getLeaseState(t1).status).toBe('active');
      expect(readMetadata(t1)).toEqual(metadata);
    } finally {
      releaseLease(lease);
    }
  });

  it('isolates database identity and ambient SMTP between slots', () => {
    const stateRoot = tempRoot();
    const worktree = tempRoot();
    const t1 = resolveConfig(worktree, {
      ISE_TEST_ENV: 't1',
      ISE_TEST_ENV_STATE_ROOT: stateRoot,
    });
    const t2 = resolveConfig(worktree, {
      ISE_TEST_ENV: 't2',
      ISE_TEST_ENV_STATE_ROOT: stateRoot,
    });
    const generation1 = generateGeneration();
    const generation2 = generateGeneration();
    const t1Metadata = createMetadata(t1, generation1, {
      postgres: 5600,
      garageS3: 5601,
      garageAdmin: 5602,
    });
    const t2Metadata = createMetadata(t2, generation2, {
      postgres: 5700,
      garageS3: 5701,
      garageAdmin: 5702,
    });
    const t1Secrets = generateSecrets(t1, generation1);
    const t2Secrets = generateSecrets(t2, generation2);

    expect(t1Secrets.postgresDatabase).toContain('_t1_test');
    expect(t2Secrets.postgresDatabase).toContain('_t2_test');
    expect(t1Secrets.postgresDatabase).not.toBe(t2Secrets.postgresDatabase);
    expect(t1Secrets.postgresUser).not.toBe(t2Secrets.postgresUser);
    expect(postgresUrl(t1Metadata, t1Secrets)).not.toBe(
      postgresUrl(t2Metadata, t2Secrets),
    );
    expect(t1.portRange.end).toBeLessThan(t2.portRange.start);
    const scrubbed = scrubAmbientServiceEnvironment({
      SMTP_HOST: 'smtp.example',
      SMTP_PORT: '2525',
      SMTP_SECURE: 'true',
      SMTP_USER: 'ambient-user',
      SMTP_PASSWORD: 'ambient-password',
      ISERVE_TEST_SMTP_OWNER: 'owner',
      ISE_TEST_ENV: 't2',
    });
    expect(scrubbed.SMTP_HOST).toBeUndefined();
    expect(scrubbed.SMTP_PORT).toBeUndefined();
    expect(scrubbed.SMTP_SECURE).toBeUndefined();
    expect(scrubbed.SMTP_USER).toBeUndefined();
    expect(scrubbed.SMTP_PASSWORD).toBeUndefined();
    expect(scrubbed.ISERVE_TEST_SMTP_OWNER).toBeUndefined();
    expect(scrubbed.ASSET_STORAGE_DRIVER).toBe('mock');
  });

  it('routes E2E opt-in through dedicated environment resolution', async () => {
    try {
      await prepareRunnerIntegration(
        {
          ISE_TEST_ENV: 't1',
          ISE_TEST_ENV_STATE_ROOT: '/tmp/iserve-absent-state',
        },
        'e2e',
      );
      throw new Error('expected prepareRunnerIntegration to throw');
    } catch (error) {
      expect(error).toBeInstanceOf(TestEnvError);
      expect((error as Error).message).not.toMatch(/E2E is not supported/);
      expect((error as Error).message).toMatch(
        /No test environment is initialized/,
      );
    }
  });

  it('provides a loopback placeholder URL that cannot be a live service', () => {
    const url = new URL(runnerPlaceholderDatabaseUrl());
    expect(url.hostname).toBe('127.0.0.1');
    expect(url.port).toBe('1');
  });
});

describe('runner workspace wiring', () => {
  it('passes options.cwd to the opt-in runner integration resolver', async () => {
    let seenMode: string | undefined;
    let seenRoot: string | undefined;
    const code = await runSuite({
      mode: 'unit',
      cwd: '/tmp/iserve-cwd-root',
      env: { ISE_TEST_ENV: 't2' },
      prepareIntegration: async (_env, mode, root) => {
        seenMode = mode;
        seenRoot = root;
        throw new TestEnvError('stop before database contact', 7);
      },
    });
    expect(seenMode).toBe('unit');
    expect(seenRoot).toBe('/tmp/iserve-cwd-root');
    expect(code).toBe(7);
  });

  it('does not resolve opt-in integration when ISE_TEST_ENV is unset', async () => {
    let called = false;
    const code = await runSuite({
      mode: 'unit',
      env: {},
      prepareIntegration: async () => {
        called = true;
        throw new Error('must not resolve opt-in integration');
      },
    });
    expect(called).toBe(false);
    expect(code).toBe(1);
  });
});

describe('runner interruption exit codes', () => {
  it('maps SIGINT and SIGTERM to conventional shell exit codes', () => {
    expect(signalExitCode('SIGINT')).toBe(130);
    expect(signalExitCode('SIGTERM')).toBe(143);
  });

  it('forces a nonzero exit on cleanup failure without masking other failures', () => {
    expect(cleanupFailureExitCode(0, false)).toBe(0);
    expect(cleanupFailureExitCode(0, true)).toBe(1);
    expect(cleanupFailureExitCode(2, true)).toBe(2);
    expect(cleanupFailureExitCode(130, true)).toBe(130);
    expect(cleanupFailureExitCode(143, true)).toBe(143);
  });

  it('uses a bounded five second grace before SIGKILL', () => {
    expect(RUNNER_SHUTDOWN_GRACE_MS).toBe(5_000);
  });
});

describe('ambient environment scrubbing', () => {
  it('drops ambient service/provider configuration and pins mocks', () => {
    const scrubbed = scrubAmbientServiceEnvironment({
      DATABASE_URL: 'postgres://dev@127.0.0.1:5432/iserve',
      TEST_DATABASE_URL: 'postgres://dev@127.0.0.1:5432/iserve_test',
      E2E_DATABASE_URL: 'postgres://dev@127.0.0.1:5432/iserve_e2e',
      TEST_DB_ALLOWED_HOSTS: 'remote.example',
      ALLOW_REMOTE_TEST_DB: '1',
      S3_ENDPOINT: 'https://s3.example',
      GARAGE_ADMIN_TOKEN: 'garage-token',
      AWS_ACCESS_KEY_ID: 'aws-key',
      SMTP_HOST: 'smtp.example',
      POSTGRES_USER: 'dev',
      PGHOST: '127.0.0.1',
      GEMINI_API_KEY: 'gemini-key',
      AZURE_OPENAI_API_KEY: 'azure-key',
      GOOGLE_APPLICATION_CREDENTIALS: '/tmp/google.json',
      ISERVE_TEST_SMTP_OWNER: 'owner',
      BETTER_AUTH_COOKIE_PREFIX: 'dev',
      REALTIME_PUBLIC_URL: 'ws://127.0.0.1:3003',
      E2E_BASE_URL: 'http://127.0.0.1:3100',
      E2E_WEB_SERVER_COMMAND: 'bun dev',
      E2E_REALTIME_COMMAND: 'bun realtime',
      E2E_REUSE_EXISTING_SERVER: '1',
      E2E_REALTIME_PUBLIC_URL: 'ws://127.0.0.1:9999',
      ENABLE_QUEUE_DISPATCH: 'true',
      BETTER_AUTH_SECRET: 'keep-me',
      ASSET_STORAGE_DRIVER: 's3',
      AI_PROVIDER_MODE: 'live',
      NODE_ENV: 'test',
      FOO: 'bar',
      EMPTY: undefined,
    });

    for (const key of [
      'DATABASE_URL',
      'TEST_DATABASE_URL',
      'E2E_DATABASE_URL',
      'TEST_DB_ALLOWED_HOSTS',
      'ALLOW_REMOTE_TEST_DB',
      'S3_ENDPOINT',
      'GARAGE_ADMIN_TOKEN',
      'AWS_ACCESS_KEY_ID',
      'SMTP_HOST',
      'POSTGRES_USER',
      'PGHOST',
      'GEMINI_API_KEY',
      'AZURE_OPENAI_API_KEY',
      'GOOGLE_APPLICATION_CREDENTIALS',
      'ISERVE_TEST_SMTP_OWNER',
      'BETTER_AUTH_COOKIE_PREFIX',
      'REALTIME_PUBLIC_URL',
      'E2E_BASE_URL',
      'E2E_WEB_SERVER_COMMAND',
      'E2E_REALTIME_COMMAND',
      'E2E_REUSE_EXISTING_SERVER',
      'E2E_REALTIME_PUBLIC_URL',
      'ENABLE_QUEUE_DISPATCH',
      'EMPTY',
    ]) {
      expect(scrubbed[key]).toBeUndefined();
    }
    expect(scrubbed.BETTER_AUTH_SECRET).toBe('keep-me');
    expect(scrubbed.ASSET_STORAGE_DRIVER).toBe('mock');
    expect(scrubbed.AI_PROVIDER_MODE).toBe('mock');
    expect(scrubbed.AI_LIVE_MODE).toBe('mock');
    expect(scrubbed.AI_EVALUATOR_MODE).toBe('mock');
    expect(scrubbed.AI_SPEECH_MODE).toBe('mock');
    expect(scrubbed.AI_TTS_MODE).toBe('mock');
    expect(scrubbed.NODE_ENV).toBe('test');
    expect(scrubbed.FOO).toBe('bar');
  });
});
