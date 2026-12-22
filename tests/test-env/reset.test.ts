import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { resolveConfig } from '../../scripts/test-env/config';
import { resetEnvironment } from '../../scripts/test-env/lifecycle';
import {
  createMetadata,
  credentialsPath,
  generateSecrets,
  metadataPath,
  readMetadata,
  readSecrets,
  writeMetadata,
  writeSecrets,
} from '../../scripts/test-env/metadata';
import {
  findAvailablePorts,
  portReservationPath,
  reserveAvailablePorts,
} from '../../scripts/test-env/ports';
import { TestEnvError, type TestEnvConfig } from '../../scripts/test-env/types';

const roots: string[] = [];
let config: TestEnvConfig;

function sharedSlotConfigs(): { t1: TestEnvConfig; t2: TestEnvConfig } {
  const stateRoot = mkdtempSync(join(tmpdir(), 'iserve-testenv-reset-'));
  const worktree = mkdtempSync(join(tmpdir(), 'iserve-testenv-worktree-'));
  roots.push(stateRoot, worktree);
  const env = { ISE_TEST_ENV_STATE_ROOT: stateRoot };
  return {
    t1: resolveConfig(worktree, { ...env, ISE_TEST_ENV: 't1' }),
    t2: resolveConfig(worktree, { ...env, ISE_TEST_ENV: 't2' }),
  };
}

function writeFixture(target: TestEnvConfig): void {
  const ports =
    target.slot === 't1'
      ? { postgres: 5601, garageS3: 5602, garageAdmin: 5603 }
      : { postgres: 5701, garageS3: 5702, garageAdmin: 5703 };
  const metadata = createMetadata(target, 'generation-1', ports);
  const secrets = generateSecrets(target, 'generation-1');
  metadata.garageBucket = secrets.garageBucket;
  writeMetadata(target, metadata);
  writeSecrets(target, secrets);
}

beforeEach(() => {
  const stateRoot = mkdtempSync(join(tmpdir(), 'iserve-testenv-reset-'));
  const worktree = mkdtempSync(join(tmpdir(), 'iserve-testenv-worktree-'));
  roots.push(stateRoot, worktree);
  config = resolveConfig(worktree, { ISE_TEST_ENV_STATE_ROOT: stateRoot });
});

afterEach(() => {
  while (roots.length > 0) {
    rmSync(roots.pop() as string, { recursive: true, force: true });
  }
});

describe('reset confirmation', () => {
  it('rejects without confirmation before reading or creating state', async () => {
    let caught: unknown = undefined;
    try {
      await resetEnvironment(config, { confirm: false });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(TestEnvError);
    expect((caught as TestEnvError).exitCode).toBe(2);
    expect((caught as TestEnvError).message).toContain('--confirm');
    expect(readMetadata(config)).toBeNull();
    expect(existsSync(join(config.stateRoot, 'locks'))).toBe(false);
    expect(existsSync(join(config.stateRoot, 'leases'))).toBe(false);
  });

  it('rejects t2 reset without confirmation before touching either slot', async () => {
    const { t1, t2 } = sharedSlotConfigs();
    writeFixture(t1);
    const before = readMetadata(t1);
    await expect(resetEnvironment(t2, { confirm: false })).rejects.toThrow(
      /--confirm/,
    );
    expect(readMetadata(t1)).toEqual(before);
  });
});

describe('guarded reset isolation', () => {
  it('t2 reset with absent metadata leaves t1 metadata, secrets and reservation intact', async () => {
    const { t1, t2 } = sharedSlotConfigs();
    writeFixture(t1);
    await findAvailablePorts(t1, { isAvailable: () => true });
    const t1Metadata = readMetadata(t1);
    const t1Secrets = readSecrets(t1);
    const t1Reservation = portReservationPath(t1);
    expect(existsSync(t1Reservation)).toBe(true);

    await expect(resetEnvironment(t2, { confirm: true })).resolves.toEqual({
      changed: false,
    });

    expect(readMetadata(t1)).toEqual(t1Metadata);
    expect(readSecrets(t1)).toEqual(t1Secrets);
    expect(existsSync(t1Reservation)).toBe(true);
    expect(portReservationPath(t2)).not.toBe(t1Reservation);
  });

  it('t2 reset releases only t2 reservation and keeps t1 reservation', async () => {
    const { t1, t2 } = sharedSlotConfigs();
    await findAvailablePorts(t1, { isAvailable: () => true });
    await findAvailablePorts(t2, { isAvailable: () => true });
    const t1Reservation = portReservationPath(t1);
    const t2Reservation = portReservationPath(t2);
    expect(existsSync(t1Reservation)).toBe(true);
    expect(existsSync(t2Reservation)).toBe(true);

    await expect(resetEnvironment(t2, { confirm: true })).resolves.toEqual({
      changed: true,
    });

    expect(existsSync(t1Reservation)).toBe(true);
    expect(existsSync(t2Reservation)).toBe(false);
  });

  it('refuses copied t1 metadata in the t2 slot and preserves both slots', async () => {
    const { t1, t2 } = sharedSlotConfigs();
    writeFixture(t1);
    mkdirSync(dirname(metadataPath(t2)), { recursive: true, mode: 0o700 });
    mkdirSync(dirname(credentialsPath(t2)), { recursive: true, mode: 0o700 });
    writeFileSync(metadataPath(t2), readFileSync(metadataPath(t1)));
    writeFileSync(credentialsPath(t2), readFileSync(credentialsPath(t1)));
    const t1Metadata = readMetadata(t1);
    const t1Secrets = readSecrets(t1);

    await expect(resetEnvironment(t2, { confirm: true })).rejects.toThrow(
      /another worktree or slot|does not match selected slot/,
    );

    expect(readMetadata(t1)).toEqual(t1Metadata);
    expect(readSecrets(t1)).toEqual(t1Secrets);
    expect(existsSync(metadataPath(t2))).toBe(true);
  });

  it('refuses malformed metadata without deleting it', async () => {
    const { t2 } = sharedSlotConfigs();
    mkdirSync(dirname(metadataPath(t2)), { recursive: true, mode: 0o700 });
    writeFileSync(metadataPath(t2), '{ malformed registry');

    await expect(resetEnvironment(t2, { confirm: true })).rejects.toThrow(
      /[Mm]alformed/,
    );
    expect(readFileSync(metadataPath(t2), 'utf8')).toBe('{ malformed registry');
  });

  it('leaves ephemeral reservations for explicit recovery during metadata-less reset', async () => {
    const { t2 } = sharedSlotConfigs();
    const reservation = await reserveAvailablePorts(t2, 2, {
      isAvailable: () => true,
    });
    await expect(resetEnvironment(t2, { confirm: true })).resolves.toEqual({
      changed: false,
    });
    expect(existsSync(reservation.path)).toBe(true);
    expect(reservation.release()).toBe(true);
  });

  it('refuses mismatched secrets generation before touching Docker', async () => {
    const { t2 } = sharedSlotConfigs();
    writeFixture(t2);
    const secrets = readSecrets(t2);
    if (!secrets) throw new Error('expected secrets fixture');
    writeSecrets(t2, { ...secrets, generation: 'ffffffff' });

    await expect(resetEnvironment(t2, { confirm: true })).rejects.toThrow(
      /Refusing to reset: secrets generation does not match metadata/,
    );
    expect(readMetadata(t2)?.slot).toBe('t2');
  });
});
