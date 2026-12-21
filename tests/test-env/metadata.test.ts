import { afterEach, describe, expect, test } from 'bun:test';
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { resolveConfig } from '../../scripts/test-env/config';
import {
  assertMetadataMatchesConfig,
  createMetadata,
  credentialsPath,
  ensureStateRoot,
  generateGeneration,
  generateSecrets,
  metadataPath,
  readMetadata,
  readSecrets,
  tryReadMetadata,
  writeMetadata,
  writeSecrets,
} from '../../scripts/test-env/metadata';
import { TestEnvError, type TestEnvConfig } from '../../scripts/test-env/types';

const roots: string[] = [];

function tempConfig(): TestEnvConfig {
  const stateRoot = mkdtempSync(join(tmpdir(), 'iserve-testenv-metadata-'));
  const worktree = mkdtempSync(join(tmpdir(), 'iserve-testenv-worktree-'));
  roots.push(stateRoot, worktree);
  return resolveConfig(worktree, { ISE_TEST_ENV_STATE_ROOT: stateRoot });
}

function fixture(config: TestEnvConfig) {
  const generation = generateGeneration();
  const metadata = createMetadata(config, generation, {
    postgres: 5601,
    garageS3: 5602,
    garageAdmin: 5603,
  });
  const secrets = generateSecrets(config, generation);
  metadata.garageBucket = secrets.garageBucket;
  return { generation, metadata, secrets };
}

afterEach(() => {
  while (roots.length > 0) {
    rmSync(roots.pop() as string, { recursive: true, force: true });
  }
});

describe('test-env metadata', () => {
  test('round-trips metadata and secrets for the t1 identity', () => {
    const config = tempConfig();
    const { metadata, secrets } = fixture(config);

    writeMetadata(config, metadata);
    writeSecrets(config, secrets);

    expect(readMetadata(config)).toEqual(metadata);
    expect(readSecrets(config)).toEqual(secrets);
  });

  test('missing metadata and secrets read as null', () => {
    const config = tempConfig();
    expect(readMetadata(config)).toBeNull();
    expect(readSecrets(config)).toBeNull();
  });

  test('malformed JSON fails closed', () => {
    const config = tempConfig();
    mkdirSync(config.stateRoot, { recursive: true, mode: 0o700 });
    writeFileSync(metadataPath(config), '{ broken json');
    writeFileSync(credentialsPath(config), 'not json either');

    expect(() => readMetadata(config)).toThrow(TestEnvError);
    expect(() => readSecrets(config)).toThrow(TestEnvError);
    expect(tryReadMetadata(config).error).toMatch(/Malformed JSON/);
    expect(tryReadMetadata(config).metadata).toBeUndefined();
  });

  test('rejects an invalid slot and malformed metadata shapes', () => {
    const config = tempConfig();
    const { metadata } = fixture(config);

    expect(() =>
      writeMetadata(config, { ...metadata, slot: 't2' as never }),
    ).toThrow(TestEnvError);
    expect(() =>
      writeMetadata(config, {
        ...metadata,
        ports: { ...metadata.ports, postgres: 0 },
      }),
    ).toThrow(TestEnvError);
    expect(() =>
      writeMetadata(config, {
        ...metadata,
        composeProject: 'bad project name',
      }),
    ).toThrow(TestEnvError);
    expect(() =>
      writeMetadata(config, {
        ...metadata,
        status: 'unknown' as never,
      }),
    ).toThrow(TestEnvError);
  });

  test('rejects foreign worktree, slot and compose project metadata', () => {
    const config = tempConfig();
    const { metadata } = fixture(config);

    expect(() =>
      assertMetadataMatchesConfig(config, {
        ...metadata,
        worktreePath: '/someone/else',
      }),
    ).toThrow(/another worktree or slot/);
    expect(() =>
      assertMetadataMatchesConfig(config, {
        ...metadata,
        worktreeHash: 'ffffffffffff',
      }),
    ).toThrow(/another worktree or slot/);
    expect(() =>
      assertMetadataMatchesConfig(config, {
        ...metadata,
        composeProject: 'iserve-testenv-t1-foreign',
      }),
    ).toThrow(/another worktree or slot/);
    expect(() =>
      assertMetadataMatchesConfig(config, { ...metadata, slot: 't2' as never }),
    ).toThrow(/another worktree or slot/);
    expect(() => assertMetadataMatchesConfig(config, metadata)).not.toThrow();
  });

  test('writes private state directory and file modes', () => {
    const config = tempConfig();
    const { metadata, secrets } = fixture(config);

    mkdirSync(config.stateRoot, { recursive: true });
    chmodSync(config.stateRoot, 0o777);
    ensureStateRoot(config);
    writeMetadata(config, metadata);
    writeSecrets(config, secrets);

    expect(statSync(config.stateRoot).mode & 0o777).toBe(0o700);
    expect(statSync(metadataPath(config)).mode & 0o777).toBe(0o600);
    expect(statSync(credentialsPath(config)).mode & 0o777).toBe(0o600);
  });
});
