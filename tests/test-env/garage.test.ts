import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { resolveConfig } from '../../scripts/test-env/config';
import { assertGarageIdentity } from '../../scripts/test-env/garage';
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
});
