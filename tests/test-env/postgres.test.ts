import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { resolveConfig } from '../../scripts/test-env/config';
import {
  createMetadata,
  generateSecrets,
} from '../../scripts/test-env/metadata';
import {
  assertPostgresEndpoint,
  assertPostgresIdentity,
  postgresUrl,
  verifyPostgresReady,
} from '../../scripts/test-env/postgres';
import {
  TestEnvError,
  type TestEnvConfig,
  type TestEnvMetadata,
  type TestEnvSecrets,
} from '../../scripts/test-env/types';

const GENERATION = 'aabbccdd';

let tempRoot: string;
let t1: TestEnvConfig;
let t2: TestEnvConfig;
let t1Metadata: TestEnvMetadata;
let t1Secrets: TestEnvSecrets;
let t2Metadata: TestEnvMetadata;
let t2Secrets: TestEnvSecrets;

beforeEach(() => {
  tempRoot = mkdtempSync(join(tmpdir(), 'iserve-postgres-'));
  const worktree = join(tempRoot, 'worktree');
  const stateRoot = join(tempRoot, 'state');
  mkdirSync(worktree, { recursive: true });
  t1 = resolveConfig(worktree, {
    ISE_TEST_ENV: 't1',
    ISE_TEST_ENV_STATE_ROOT: stateRoot,
  });
  t2 = resolveConfig(worktree, {
    ISE_TEST_ENV: 't2',
    ISE_TEST_ENV_STATE_ROOT: stateRoot,
  });
  t1Metadata = createMetadata(t1, GENERATION, {
    postgres: 5600,
    garageS3: 5601,
    garageAdmin: 5602,
  });
  t1Secrets = generateSecrets(t1, GENERATION);
  t2Metadata = createMetadata(t2, GENERATION, {
    postgres: 5700,
    garageS3: 5701,
    garageAdmin: 5702,
  });
  t2Secrets = generateSecrets(t2, GENERATION);
});

afterEach(() => {
  rmSync(tempRoot, { recursive: true, force: true });
});

describe('PostgreSQL endpoint identity', () => {
  it('accepts exact slot endpoints and keeps t1/t2 URLs distinct', () => {
    const url1 = new URL(
      postgresUrl(t1Metadata, t1Secrets, t1Secrets.postgresDatabase, t1),
    );
    const url2 = new URL(
      postgresUrl(t2Metadata, t2Secrets, t2Secrets.postgresDatabase, t2),
    );
    expect(url1.hostname).toBe('127.0.0.1');
    expect(url2.hostname).toBe('127.0.0.1');
    expect(url1.port).toBe('5600');
    expect(url2.port).toBe('5700');
    expect(decodeURIComponent(url1.username)).toBe(
      'iserve_testenv_t1_aabbccdd',
    );
    expect(decodeURIComponent(url2.username)).toBe(
      'iserve_testenv_t2_aabbccdd',
    );
    expect(url1.pathname).toBe('/iserve_testenv_t1_test');
    expect(url2.pathname).toBe('/iserve_testenv_t2_test');
    expect(url1.toString()).not.toBe(url2.toString());
    expect(() => assertPostgresIdentity(t1Metadata, t1Secrets)).not.toThrow();
    expect(() => assertPostgresIdentity(t2Metadata, t2Secrets)).not.toThrow();
  });

  it('rejects ports outside the selected slot range before connecting', async () => {
    const unsafe: TestEnvMetadata = {
      ...t1Metadata,
      ports: { ...t1Metadata.ports, postgres: 5700 },
    };
    expect(() => assertPostgresEndpoint(unsafe)).toThrow(/outside slot t1/);
    expect(() => assertPostgresIdentity(unsafe, t1Secrets)).toThrow(
      /outside slot t1/,
    );
    expect(() => postgresUrl(unsafe, t1Secrets)).toThrow(/outside slot t1/);
    await expect(
      verifyPostgresReady(unsafe, t1Secrets, { timeoutMs: 10 }),
    ).rejects.toThrow(/outside slot t1/);
  });

  it('rejects development ports from the selected policy before connecting', async () => {
    const policy = { ...t1, developmentPorts: [5600] };
    expect(() => assertPostgresEndpoint(t1Metadata, policy)).toThrow(
      /development service/,
    );
    expect(() => assertPostgresIdentity(t1Metadata, t1Secrets, policy)).toThrow(
      /development service/,
    );
    await expect(
      verifyPostgresReady(t1Metadata, t1Secrets, {
        config: policy,
        timeoutMs: 10,
      }),
    ).rejects.toThrow(/development service/);
  });

  it('rejects policies for another slot and invalid ports', () => {
    expect(() => assertPostgresEndpoint(t1Metadata, t2)).toThrow(
      /does not match metadata slot/,
    );
    const invalid: TestEnvMetadata = {
      ...t1Metadata,
      ports: { ...t1Metadata.ports, postgres: 0 },
    };
    expect(() => assertPostgresEndpoint(invalid, t1)).toThrow(
      /Invalid PostgreSQL port/,
    );
  });

  it('requires exact generated role and database identities', () => {
    const badUser: TestEnvSecrets = {
      ...t1Secrets,
      postgresUser: 'prefix_iserve_testenv_t1_aabbccdd_suffix',
    };
    expect(() => assertPostgresIdentity(t1Metadata, badUser)).toThrow(
      TestEnvError,
    );
    expect(() => assertPostgresIdentity(t1Metadata, badUser)).toThrow(
      /generated identity/,
    );
    const badDatabase: TestEnvSecrets = {
      ...t1Secrets,
      postgresDatabase: 'iserve_testenv_t1_extra_test',
    };
    expect(() => assertPostgresIdentity(t1Metadata, badDatabase)).toThrow(
      /generated identity/,
    );
    expect(() =>
      assertPostgresIdentity(t1Metadata, { ...t1Secrets, slot: 't2' }),
    ).toThrow(/slot mismatch/);
    expect(() =>
      assertPostgresIdentity(t1Metadata, {
        ...t1Secrets,
        generation: 'ffffffff',
      }),
    ).toThrow(/generation mismatch/);
  });

  it('honors an explicit matching slot policy for endpoint checks', () => {
    const policy = { ...t1, portRange: { start: 5600, end: 5600 } };
    expect(() => assertPostgresEndpoint(t1Metadata, policy)).not.toThrow();
    const outside = {
      ...t1Metadata,
      ports: { ...t1Metadata.ports, postgres: 5601 },
    };
    expect(() => assertPostgresEndpoint(outside, policy)).toThrow(
      /outside slot t1 range 5600-5600/,
    );
  });
});
