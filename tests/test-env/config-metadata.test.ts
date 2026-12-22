import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { redactSecrets, resolveConfig } from '../../scripts/test-env/config';
import {
  assertMetadataMatchesConfig,
  createMetadata,
  generateSecrets,
  metadataPath,
  tryReadMetadata,
  validateMetadata,
  validateSecrets,
} from '../../scripts/test-env/metadata';
import { TestEnvError, type TestEnvConfig } from '../../scripts/test-env/types';

const roots: string[] = [];
let config: TestEnvConfig;

beforeEach(() => {
  const stateRoot = mkdtempSync(join(tmpdir(), 'iserve-testenv-registry-'));
  const worktree = mkdtempSync(join(tmpdir(), 'iserve-testenv-worktree-'));
  roots.push(stateRoot, worktree);
  config = resolveConfig(worktree, { ISE_TEST_ENV_STATE_ROOT: stateRoot });
});

afterEach(() => {
  while (roots.length > 0) {
    rmSync(roots.pop() as string, { recursive: true, force: true });
  }
});

describe('test-env registry regressions', () => {
  it('treats a missing registry as absent without creating files', () => {
    expect(tryReadMetadata(config)).toEqual({});
    expect(existsSync(metadataPath(config))).toBe(false);
  });

  it('validates generated secrets and rejects foreign or incomplete secrets', () => {
    const secrets = generateSecrets(config, 'abcdef1234567890');
    const t2Config = resolveConfig(config.rootDir, {
      ISE_TEST_ENV: 't2',
      ISE_TEST_ENV_STATE_ROOT: config.stateRoot,
    });
    const t2Secrets = generateSecrets(t2Config, 'abcdef1234567890');

    expect(validateSecrets(secrets)).toEqual(secrets);
    expect(validateSecrets(t2Secrets)).toEqual(t2Secrets);
    expect(() => validateSecrets({ ...secrets, slot: 't3' })).toThrow(
      TestEnvError,
    );
    expect(() =>
      validateSecrets({ ...secrets, garageBucket: undefined }),
    ).toThrow(/garageBucket/);
    expect(() => validateSecrets('not-an-object')).toThrow(TestEnvError);
  });

  it('redacts overlapping secrets longest first', () => {
    const redacted = redactSecrets('token=supersecret; short=secret', {
      long: 'supersecret',
      short: 'secret',
    });

    expect(redacted).toBe('token=***; short=***');
  });

  it('binds generated identities to slot, worktree and generation', () => {
    const first = generateSecrets(config, 'aaaaaaaa11111111');
    const second = generateSecrets(config, 'bbbbbbbb22222222');

    expect(first.garageBucket).toContain(`-${config.slot}-`);
    expect(first.garageBucket).toContain(config.worktreeHash.slice(0, 8));
    expect(first.garageBucket).toContain('aaaaaaaa');
    expect(first.postgresUser).toContain('aaaaaaaa');
    expect(first.garageBucket).not.toBe(second.garageBucket);
  });

  it('rejects foreign compose files and malformed metadata shapes', () => {
    const metadata = createMetadata(config, 'abcdef1234567890', {
      postgres: 5600,
      garageS3: 5601,
      garageAdmin: 5602,
    });

    expect(validateMetadata(metadata)).toEqual(metadata);
    expect(() =>
      validateMetadata({ ...metadata, slot: 't3' as never }),
    ).toThrow(TestEnvError);
    expect(() =>
      assertMetadataMatchesConfig(config, {
        ...metadata,
        composeFile: 'compose.yaml' as never,
      }),
    ).toThrow(/another worktree or slot/);
    expect(() => validateMetadata({ ...metadata, schemaVersion: 2 })).toThrow(
      TestEnvError,
    );
    expect(() => validateMetadata({ ...metadata, unexpected: true })).toThrow(
      TestEnvError,
    );
  });
});
