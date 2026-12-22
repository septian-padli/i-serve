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
  deleteMetadata,
  deleteSecrets,
  ensureStateRoot,
  generateGeneration,
  generateSecrets,
  leaseGuardPath,
  leasePath,
  lifecycleLockGuardPath,
  lifecycleLockPath,
  metadataPath,
  readMetadata,
  readSecrets,
  tryReadMetadata,
  writeMetadata,
  writeSecrets,
} from '../../scripts/test-env/metadata';
import {
  TestEnvError,
  type SlotId,
  type TestEnvConfig,
} from '../../scripts/test-env/types';

const roots: string[] = [];

interface TempPair {
  stateRoot: string;
  worktree: string;
  t1: TestEnvConfig;
  t2: TestEnvConfig;
}

function tempPair(): TempPair {
  const stateRoot = mkdtempSync(join(tmpdir(), 'iserve-testenv-metadata-'));
  const worktree = mkdtempSync(join(tmpdir(), 'iserve-testenv-worktree-'));
  roots.push(stateRoot, worktree);
  const configFor = (slot: SlotId) =>
    resolveConfig(worktree, {
      ISE_TEST_ENV: slot,
      ISE_TEST_ENV_STATE_ROOT: stateRoot,
    });
  return {
    stateRoot,
    worktree,
    t1: configFor('t1'),
    t2: configFor('t2'),
  };
}

function tempConfig(slot: SlotId = 't1'): TestEnvConfig {
  const pair = tempPair();
  return slot === 't1' ? pair.t1 : pair.t2;
}

function fixture(config: TestEnvConfig) {
  const generation = generateGeneration();
  const start = config.portRange.start;
  const metadata = createMetadata(config, generation, {
    postgres: start + 1,
    garageS3: start + 2,
    garageAdmin: start + 3,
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

  test('reads legacy t1 metadata and secrets written at the state root', () => {
    const { stateRoot, t1 } = tempPair();
    const { metadata, secrets } = fixture(t1);

    mkdirSync(stateRoot, { recursive: true, mode: 0o700 });
    writeFileSync(join(stateRoot, 'metadata.json'), JSON.stringify(metadata));
    writeFileSync(join(stateRoot, 'secrets.json'), JSON.stringify(secrets));

    expect(metadataPath(t1)).toBe(join(stateRoot, 'metadata.json'));
    expect(credentialsPath(t1)).toBe(join(stateRoot, 'secrets.json'));
    expect(readMetadata(t1)).toEqual(metadata);
    expect(readSecrets(t1)).toEqual(secrets);
  });

  test('missing metadata and secrets read as null', () => {
    const config = tempConfig();
    expect(readMetadata(config)).toBeNull();
    expect(readSecrets(config)).toBeNull();
  });

  test('keeps t1 legacy paths and scopes t2 paths under slots/t2', () => {
    const { stateRoot, t1, t2 } = tempPair();

    expect(metadataPath(t1)).toBe(join(stateRoot, 'metadata.json'));
    expect(credentialsPath(t1)).toBe(join(stateRoot, 'secrets.json'));
    expect(metadataPath(t2)).toBe(
      join(stateRoot, 'slots', 't2', 'metadata.json'),
    );
    expect(credentialsPath(t2)).toBe(
      join(stateRoot, 'slots', 't2', 'secrets.json'),
    );
    expect(metadataPath(t1)).not.toBe(metadataPath(t2));
    expect(credentialsPath(t1)).not.toBe(credentialsPath(t2));
  });

  test('fails closed for unsupported or path-like slots in state paths', () => {
    const { t1 } = tempPair();

    for (const slot of ['t3', 't2/t3', '../t1'] as const) {
      const invalid = { ...t1, slot: slot as never };

      expect(() => metadataPath(invalid)).toThrow(TestEnvError);
      expect(() => credentialsPath(invalid)).toThrow(TestEnvError);
      expect(() => leasePath(invalid)).toThrow(TestEnvError);
      expect(() => leaseGuardPath(invalid)).toThrow(TestEnvError);
      expect(() => lifecycleLockPath(invalid)).toThrow(TestEnvError);
      expect(() => lifecycleLockGuardPath(invalid)).toThrow(TestEnvError);
    }
  });

  test('round-trips independent t1 and t2 metadata and secrets', () => {
    const { t1, t2 } = tempPair();
    const first = fixture(t1);
    const second = fixture(t2);

    writeMetadata(t1, first.metadata);
    writeSecrets(t1, first.secrets);
    writeMetadata(t2, second.metadata);
    writeSecrets(t2, second.secrets);

    expect(readMetadata(t1)).toEqual(first.metadata);
    expect(readSecrets(t1)).toEqual(first.secrets);
    expect(readMetadata(t2)).toEqual(second.metadata);
    expect(readSecrets(t2)).toEqual(second.secrets);

    deleteMetadata(t1);
    deleteSecrets(t1);
    expect(readMetadata(t1)).toBeNull();
    expect(readSecrets(t1)).toBeNull();
    expect(readMetadata(t2)).toEqual(second.metadata);
    expect(readSecrets(t2)).toEqual(second.secrets);
  });

  test('replacing a generation updates only the selected slot', () => {
    const { t1, t2 } = tempPair();
    const first = fixture(t1);
    const second = fixture(t2);
    writeMetadata(t1, first.metadata);
    writeSecrets(t1, first.secrets);
    writeMetadata(t2, second.metadata);
    writeSecrets(t2, second.secrets);

    const nextGeneration = 'ffffffff00000000';
    writeMetadata(t1, createMetadata(t1, nextGeneration, first.metadata.ports));
    writeSecrets(t1, generateSecrets(t1, nextGeneration));

    expect(readMetadata(t1)?.generation).toBe(nextGeneration);
    expect(readSecrets(t1)?.generation).toBe(nextGeneration);
    expect(readMetadata(t2)).toEqual(second.metadata);
    expect(readSecrets(t2)).toEqual(second.secrets);
  });

  test('rejects foreign slot metadata and secrets on read and write', () => {
    const { t1, t2 } = tempPair();
    const first = fixture(t1);
    const second = fixture(t2);

    expect(() => writeMetadata(t1, second.metadata)).toThrow(
      /does not match selected slot/,
    );
    expect(() => writeSecrets(t1, second.secrets)).toThrow(
      /does not match selected slot/,
    );
    expect(() => writeMetadata(t2, first.metadata)).toThrow(
      /does not match selected slot/,
    );
    expect(() => writeSecrets(t2, first.secrets)).toThrow(
      /does not match selected slot/,
    );

    mkdirSync(t1.stateRoot, { recursive: true, mode: 0o700 });
    writeFileSync(metadataPath(t1), JSON.stringify(second.metadata));
    writeFileSync(credentialsPath(t1), JSON.stringify(second.secrets));
    expect(() => readMetadata(t1)).toThrow(/does not match selected slot/);
    expect(() => readSecrets(t1)).toThrow(/does not match selected slot/);
  });

  test('binds ownership checks to slot and worktree in both directions', () => {
    const { t1, t2 } = tempPair();
    const first = fixture(t1);
    const second = fixture(t2);

    expect(() => assertMetadataMatchesConfig(t1, first.metadata)).not.toThrow();
    expect(() =>
      assertMetadataMatchesConfig(t2, second.metadata),
    ).not.toThrow();
    expect(() => assertMetadataMatchesConfig(t1, second.metadata)).toThrow(
      /another worktree or slot/,
    );
    expect(() => assertMetadataMatchesConfig(t2, first.metadata)).toThrow(
      /another worktree or slot/,
    );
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

  test('keeps t2 slot directory and files private', () => {
    const { stateRoot, t2 } = tempPair();
    const { metadata, secrets } = fixture(t2);
    const slotsDirectory = join(stateRoot, 'slots');
    mkdirSync(slotsDirectory, { recursive: true });
    chmodSync(stateRoot, 0o777);
    chmodSync(slotsDirectory, 0o777);

    writeMetadata(t2, metadata);
    writeSecrets(t2, secrets);

    expect(statSync(stateRoot).mode & 0o777).toBe(0o700);
    expect(statSync(join(stateRoot, 'slots')).mode & 0o777).toBe(0o700);
    expect(statSync(join(stateRoot, 'slots', 't2')).mode & 0o777).toBe(0o700);
    expect(statSync(metadataPath(t2)).mode & 0o777).toBe(0o600);
    expect(statSync(credentialsPath(t2)).mode & 0o777).toBe(0o600);
  });
});
