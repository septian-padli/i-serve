import { afterEach, describe, expect, test } from 'bun:test';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { resolveConfig } from '../../scripts/test-env/config';
import {
  downEnvironment,
  resetEnvironment,
  upEnvironment,
} from '../../scripts/test-env/lifecycle';
import { acquireLease, releaseLease } from '../../scripts/test-env/locking';
import {
  createMetadata,
  generateSecrets,
  metadataPath,
  readMetadata,
  writeMetadata,
} from '../../scripts/test-env/metadata';
import { TestEnvError, type TestEnvConfig } from '../../scripts/test-env/types';

const roots: string[] = [];

function tempConfig(): TestEnvConfig {
  const stateRoot = mkdtempSync(join(tmpdir(), 'iserve-testenv-lifecycle-'));
  const worktree = mkdtempSync(join(tmpdir(), 'iserve-testenv-worktree-'));
  roots.push(stateRoot, worktree);
  return resolveConfig(worktree, { ISE_TEST_ENV_STATE_ROOT: stateRoot });
}

function writeFixture(config: TestEnvConfig): void {
  const metadata = createMetadata(config, 'generation-1', {
    postgres: 5601,
    garageS3: 5602,
    garageAdmin: 5603,
  });
  const secrets = generateSecrets(config, 'generation-1');
  metadata.garageBucket = secrets.garageBucket;
  writeMetadata(config, metadata);
}

afterEach(() => {
  while (roots.length > 0) {
    rmSync(roots.pop() as string, { recursive: true, force: true });
  }
});

describe('malformed environment state', () => {
  test('up refuses malformed metadata before any compose work', async () => {
    const config = tempConfig();
    mkdirSync(config.stateRoot, { recursive: true, mode: 0o700 });
    writeFileSync(metadataPath(config), '{ malformed registry');

    await expect(upEnvironment(config)).rejects.toThrow(/malformed/);
  });
});

describe('reset confirmation', () => {
  test('rejects reset without confirmation before any mutation', async () => {
    const config = tempConfig();
    writeFixture(config);
    const before = readMetadata(config);

    try {
      await resetEnvironment(config, { confirm: false });
      throw new Error('expected resetEnvironment to throw');
    } catch (error) {
      expect(error).toBeInstanceOf(TestEnvError);
      expect((error as TestEnvError).exitCode).toBe(2);
      expect((error as TestEnvError).message).toContain('--confirm');
    }

    expect(readMetadata(config)).toEqual(before);
    expect(existsSync(join(config.stateRoot, 'locks'))).toBe(false);
  });
});

describe('active lease blocks lifecycle mutations', () => {
  test('down and reset refuse to run while a lease is active', async () => {
    const config = tempConfig();
    writeFixture(config);
    const lease = acquireLease(config, 'blocking-operation');

    try {
      await expect(downEnvironment(config)).rejects.toThrow(/leased/);
      await expect(resetEnvironment(config, { confirm: true })).rejects.toThrow(
        /leased/,
      );
      expect(readMetadata(config)?.generation).toBe('generation-1');
    } finally {
      releaseLease(lease);
    }
  });
});
