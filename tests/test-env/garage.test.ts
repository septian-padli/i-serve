import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { resolveConfig } from '../../scripts/test-env/config';
import {
  assertGarageIdentity,
  garageAdminEndpoint,
  garageS3Endpoint,
} from '../../scripts/test-env/garage';
import {
  createMetadata,
  generateSecrets,
} from '../../scripts/test-env/metadata';
import {
  TestEnvError,
  type SlotId,
  type TestEnvConfig,
  type TestEnvMetadata,
  type TestEnvSecrets,
} from '../../scripts/test-env/types';

const PORTS = { postgres: 5600, garageS3: 5601, garageAdmin: 5602 };

let tempRoot: string;
let config: TestEnvConfig;
let metadata: TestEnvMetadata;
let secrets: TestEnvSecrets;

beforeEach(() => {
  tempRoot = mkdtempSync(join(tmpdir(), 'iserve-testenv-garage-'));
  const worktree = join(tempRoot, 'worktree');
  mkdirSync(worktree, { recursive: true });
  config = resolveConfig(worktree, {
    ISE_TEST_ENV: 't1',
    ISE_TEST_ENV_STATE_ROOT: join(tempRoot, 'state'),
  });
  metadata = createMetadata(config, 'aabbccdd', PORTS);
  secrets = generateSecrets(config, metadata.generation);
  metadata.garageEnabled = true;
  metadata.garageBucket = secrets.garageBucket;
});

afterEach(() => {
  rmSync(tempRoot, { recursive: true, force: true });
});

describe('Garage identity', () => {
  it('accepts matching metadata and secrets', () => {
    expect(() => assertGarageIdentity(metadata, secrets)).not.toThrow();
  });

  it('rejects a bucket mismatch between metadata and secrets', () => {
    expect(() =>
      assertGarageIdentity(
        { ...metadata, garageBucket: `${secrets.garageBucket}-other` },
        secrets,
      ),
    ).toThrow(/bucket mismatch/);
  });

  it('rejects a missing bucket', () => {
    expect(() =>
      assertGarageIdentity({ ...metadata, garageBucket: undefined }, secrets),
    ).toThrow(/bucket is missing/);
  });

  it('rejects generation and slot mismatches', () => {
    expect(() =>
      assertGarageIdentity(metadata, { ...secrets, generation: 'ffffffff' }),
    ).toThrow(/generation mismatch/);
    expect(() =>
      assertGarageIdentity(metadata, {
        ...secrets,
        slot: 't2' as unknown as SlotId,
      }),
    ).toThrow(/slot mismatch/);
  });

  it('rejects reserved, development and invalid Garage ports', () => {
    expect(() =>
      assertGarageIdentity(
        { ...metadata, ports: { ...metadata.ports, garageS3: 3900 } },
        secrets,
      ),
    ).toThrow(/reserved development or test port/);
    expect(() =>
      assertGarageIdentity(
        { ...metadata, ports: { ...metadata.ports, garageAdmin: 0 } },
        secrets,
      ),
    ).toThrow(/integer from 1 to 65535/);
    expect(() =>
      assertGarageIdentity(
        { ...metadata, ports: { ...metadata.ports, garageAdmin: 3903 } },
        secrets,
      ),
    ).toThrow(/reserved development or test port/);
  });

  it('rejects a bucket that does not carry the slot identity', () => {
    const foreign = 'iserve-testenv-x9-abcdef12-assets';
    expect(() =>
      assertGarageIdentity(
        { ...metadata, garageBucket: foreign },
        { ...secrets, garageBucket: foreign },
      ),
    ).toThrow(TestEnvError);
  });

  it('rejects a bucket that does not carry this generation', () => {
    const staleBucket =
      `iserve-testenv-t1-${config.worktreeHash.slice(0, 8)}-` +
      'ffffffff-assets';
    expect(() =>
      assertGarageIdentity(
        { ...metadata, garageBucket: staleBucket },
        { ...secrets, garageBucket: staleBucket },
      ),
    ).toThrow(/does not carry this environment generation/);
  });

  it('rejects an unsupported metadata slot', () => {
    expect(() =>
      assertGarageIdentity(
        { ...metadata, slot: 't3' as unknown as SlotId },
        secrets,
      ),
    ).toThrow(/not a supported test environment slot/);
  });

  it('rejects bucket names with invalid length or characters', () => {
    const cases: Array<[string, RegExp]> = [
      [
        `iserve-testenv-t1-${'a'.repeat(60)}-aabbccdd-assets`,
        /at most 63 characters/,
      ],
      [
        'iserve-testenv-t1-abc_def-aabbccdd-assets',
        /lowercase letters, digits, dots or hyphens/,
      ],
    ];
    for (const [bucket, pattern] of cases) {
      expect(() =>
        assertGarageIdentity(
          { ...metadata, garageBucket: bucket },
          { ...secrets, garageBucket: bucket },
        ),
      ).toThrow(pattern);
    }
  });

  it('keeps t1 and t2 Garage identities distinct', () => {
    const t2Config = resolveConfig(join(tempRoot, 'worktree'), {
      ISE_TEST_ENV: 't2',
      ISE_TEST_ENV_STATE_ROOT: join(tempRoot, 'state'),
    });
    const t2Metadata = createMetadata(t2Config, 'aabbccdd', {
      postgres: 5700,
      garageS3: 5701,
      garageAdmin: 5702,
    });
    const t2Secrets = generateSecrets(t2Config, t2Metadata.generation);
    t2Metadata.garageEnabled = true;
    t2Metadata.garageBucket = t2Secrets.garageBucket;
    expect(() => assertGarageIdentity(t2Metadata, t2Secrets)).not.toThrow();
    expect(t2Secrets.garageBucket).not.toBe(secrets.garageBucket);
    expect(t2Secrets.s3AccessKeyId).not.toBe(secrets.s3AccessKeyId);
    expect(t2Secrets.postgresUser).not.toBe(secrets.postgresUser);
    expect(() => assertGarageIdentity(t2Metadata, secrets)).toThrow(
      /slot mismatch/,
    );
    expect(() => assertGarageIdentity(metadata, t2Secrets)).toThrow(
      /slot mismatch/,
    );
    expect(garageS3Endpoint(t2Metadata)).toBe('http://127.0.0.1:5701');
    expect(garageAdminEndpoint(t2Metadata)).toBe('http://127.0.0.1:5702');
    expect(garageS3Endpoint(t2Metadata)).not.toBe(garageS3Endpoint(metadata));
  });

  it('rejects foreign slot credentials and colliding ports; endpoint stays loopback', () => {
    expect(() =>
      assertGarageIdentity(metadata, {
        ...secrets,
        s3AccessKeyId: 'iserve-t2-deadbeefdeadbeef',
      }),
    ).toThrow(/access key/);
    expect(() =>
      assertGarageIdentity(
        {
          ...metadata,
          ports: { ...metadata.ports, garageAdmin: metadata.ports.garageS3 },
        },
        secrets,
      ),
    ).toThrow(/must be distinct/);
    expect(() =>
      assertGarageIdentity(
        {
          ...metadata,
          ports: { ...metadata.ports, garageS3: metadata.ports.postgres },
        },
        secrets,
      ),
    ).toThrow(/must not collide with the PostgreSQL port/);
    expect(
      garageS3Endpoint({
        ...metadata,
        ports: { ...metadata.ports, garageS3: 5601 },
      }),
    ).toBe('http://127.0.0.1:5601');
  });
});
