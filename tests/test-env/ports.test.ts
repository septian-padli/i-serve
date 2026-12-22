import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { resolveConfig } from '../../scripts/test-env/config';
import {
  assertPortsUsable,
  findAvailablePorts,
  isDevelopmentPort,
  isPortAvailable,
  portReservationPath,
  probeManagedPorts,
  releaseEphemeralPortReservation,
  releasePortReservation,
  reserveAvailablePorts,
} from '../../scripts/test-env/ports';
import {
  TEST_ENV_SCHEMA_VERSION,
  TestEnvError,
  type TestEnvConfig,
} from '../../scripts/test-env/types';

let tempRoot: string;
let config: TestEnvConfig;

beforeEach(() => {
  tempRoot = mkdtempSync(join(tmpdir(), 'iserve-testenv-ports-'));
  const worktree = join(tempRoot, 'worktree');
  mkdirSync(worktree, { recursive: true });
  config = resolveConfig(worktree, {
    ISE_TEST_ENV: 't1',
    ISE_TEST_ENV_STATE_ROOT: join(tempRoot, 'state'),
  });
});

afterEach(() => {
  rmSync(tempRoot, { recursive: true, force: true });
});

describe('port classification', () => {
  it('recognizes development ports only', () => {
    expect(isDevelopmentPort(config, 5432)).toBe(true);
    expect(isDevelopmentPort(config, 3900)).toBe(true);
    expect(isDevelopmentPort(config, 5600)).toBe(false);
  });

  it('rejects invalid ports without opening a socket', async () => {
    expect(await isPortAvailable(0)).toBe(false);
    expect(await isPortAvailable(65536)).toBe(false);
    expect(await isPortAvailable(1.5)).toBe(false);
  });
});

describe('candidate selection', () => {
  it('skips development ports and occupied candidates deterministically', async () => {
    const candidateConfig: TestEnvConfig = {
      ...config,
      portRange: { start: 5600, end: 5605 },
      developmentPorts: [5601],
    };
    const ports = await findAvailablePorts(candidateConfig, {
      isAvailable: (port) => port !== 5603,
    });
    expect(ports).toEqual({
      postgres: 5600,
      garageS3: 5602,
      garageAdmin: 5604,
    });
  });

  it('treats a throwing availability probe as unavailable', async () => {
    const candidateConfig: TestEnvConfig = {
      ...config,
      portRange: { start: 5600, end: 5604 },
    };
    const ports = await findAvailablePorts(candidateConfig, {
      isAvailable: (port) => {
        if (port === 5600) throw new Error('probe failed');
        return port !== 5601;
      },
    });
    expect(ports).toEqual({
      postgres: 5602,
      garageS3: 5603,
      garageAdmin: 5604,
    });
  });

  it('fails when the range cannot supply three free ports', async () => {
    const candidateConfig: TestEnvConfig = {
      ...config,
      portRange: { start: 5600, end: 5601 },
    };
    await expect(
      findAvailablePorts(candidateConfig, { isAvailable: () => false }),
    ).rejects.toThrow(/No 3 free test environment ports/);
  });
});

describe('slot port partitions and reservations', () => {
  function t2Config(): TestEnvConfig {
    return resolveConfig(join(tempRoot, 'worktree'), {
      ISE_TEST_ENV: 't2',
      ISE_TEST_ENV_STATE_ROOT: join(tempRoot, 'state'),
    });
  }

  function writeReservation(
    slot: 't1' | 't2',
    id: string,
    ports: number[],
    kind: 'persistent' | 'ephemeral' = 'persistent',
  ): string {
    const directory = join(tempRoot, 'state', 'ports');
    mkdirSync(directory, { recursive: true });
    const name = kind === 'persistent' ? `${slot}.json` : `${slot}.${id}.json`;
    const path = join(directory, name);
    writeFileSync(
      path,
      JSON.stringify({
        schemaVersion: TEST_ENV_SCHEMA_VERSION,
        slot,
        kind,
        id,
        ports,
        updatedAt: new Date().toISOString(),
      }),
    );
    return path;
  }

  it('uses disjoint config port ranges for t1 and t2', async () => {
    const first = config;
    const second = t2Config();
    expect(first.portRange).toEqual({ start: 5600, end: 5699 });
    expect(second.portRange).toEqual({ start: 5700, end: 5799 });
    const t1Ports = await findAvailablePorts(first, {
      isAvailable: () => true,
    });
    const t2Ports = await findAvailablePorts(second, {
      isAvailable: () => true,
    });
    expect(t1Ports).toEqual({
      postgres: 5600,
      garageS3: 5601,
      garageAdmin: 5602,
    });
    expect(t2Ports).toEqual({
      postgres: 5700,
      garageS3: 5701,
      garageAdmin: 5702,
    });
    for (const port of Object.values(t1Ports)) {
      expect(port).toBeGreaterThanOrEqual(5600);
      expect(port).toBeLessThanOrEqual(5699);
    }
    for (const port of Object.values(t2Ports)) {
      expect(port).toBeGreaterThanOrEqual(5700);
      expect(port).toBeLessThanOrEqual(5799);
    }
  });

  it('persists and releases the persistent slot reservation', async () => {
    await findAvailablePorts(config, { isAvailable: () => true });
    const path = portReservationPath(config);
    expect(existsSync(path)).toBe(true);
    const record = JSON.parse(readFileSync(path, 'utf8')) as {
      slot: string;
      kind: string;
      ports: number[];
    };
    expect(record.slot).toBe('t1');
    expect(record.kind).toBe('persistent');
    expect(record.ports).toEqual([5600, 5601, 5602]);
    expect(releasePortReservation(config)).toBe(true);
    expect(existsSync(path)).toBe(false);
    expect(releasePortReservation(config)).toBe(false);
  });

  it('skips ports reserved by another slot even when ranges overlap', async () => {
    const overlappingT2: TestEnvConfig = {
      ...t2Config(),
      portRange: { start: 5600, end: 5605 },
    };
    const t2Ports = await findAvailablePorts(overlappingT2, {
      isAvailable: () => true,
    });
    expect(t2Ports).toEqual({
      postgres: 5600,
      garageS3: 5601,
      garageAdmin: 5602,
    });
    const t1Ports = await findAvailablePorts(
      { ...config, portRange: { start: 5600, end: 5605 } },
      { isAvailable: () => true },
    );
    expect(t1Ports).toEqual({
      postgres: 5603,
      garageS3: 5604,
      garageAdmin: 5605,
    });
  });

  it('serializes concurrent allocations with the host-global lock', async () => {
    const overlappingT2: TestEnvConfig = {
      ...t2Config(),
      portRange: { start: 5600, end: 5605 },
    };
    const [first, second] = await Promise.all([
      findAvailablePorts(
        { ...config, portRange: { start: 5600, end: 5605 } },
        { isAvailable: () => true },
      ),
      findAvailablePorts(overlappingT2, { isAvailable: () => true }),
    ]);
    const all = [
      first.postgres,
      first.garageS3,
      first.garageAdmin,
      second.postgres,
      second.garageS3,
      second.garageAdmin,
    ];
    expect(new Set(all).size).toBe(6);
  });

  it('reserves ephemeral ports and blocks lifecycle allocation on them', async () => {
    const reservation = await reserveAvailablePorts(
      { ...config, portRange: { start: 5600, end: 5605 } },
      2,
      { isAvailable: () => true },
    );
    expect(reservation.ports).toEqual([5600, 5601]);
    const lifecycle = await findAvailablePorts(
      { ...config, portRange: { start: 5600, end: 5605 } },
      { isAvailable: () => true },
    );
    expect(lifecycle).toEqual({
      postgres: 5602,
      garageS3: 5603,
      garageAdmin: 5604,
    });
    expect(reservation.release()).toBe(true);
    expect(reservation.release()).toBe(true);
  });

  it('exposes the reservation id/path and releases only the matching ephemeral file', async () => {
    const reservation = await reserveAvailablePorts(config, 2, {
      isAvailable: () => true,
    });
    expect(reservation.id).toMatch(/^[a-f0-9]{16}$/);
    expect(reservation.path).toBe(
      join(config.stateRoot, 'ports', `t1.${reservation.id}.json`),
    );
    expect(existsSync(reservation.path)).toBe(true);
    expect(releaseEphemeralPortReservation(config, reservation.id)).toBe(true);
    expect(existsSync(reservation.path)).toBe(false);
    expect(releaseEphemeralPortReservation(config, reservation.id)).toBe(false);
    expect(reservation.release()).toBe(true);
  });

  it('accepts a deterministic ephemeral reservation id and rejects reuse', async () => {
    const id = '0123456789abcdef';
    const reservation = await reserveAvailablePorts(config, 2, {
      isAvailable: () => true,
      id,
    });
    expect(reservation.id).toBe(id);
    expect(reservation.path).toBe(
      join(config.stateRoot, 'ports', `t1.${id}.json`),
    );
    expect(reservation.ports).toEqual([5600, 5601]);
    expect(existsSync(reservation.path)).toBe(true);

    await expect(
      reserveAvailablePorts(config, 2, {
        isAvailable: () => true,
        id,
      }),
    ).rejects.toThrow(/already exists; refusing to overwrite/);
    expect(existsSync(reservation.path)).toBe(true);
    expect(reservation.release()).toBe(true);
  });

  it('rejects malformed deterministic ephemeral reservation ids', async () => {
    for (const id of [
      '',
      '123',
      'ABCDEF0123456789',
      'g123456789abcdef',
      '../t1',
    ]) {
      await expect(
        reserveAvailablePorts(config, 2, {
          isAvailable: () => true,
          id,
        }),
      ).rejects.toThrow(/Invalid ephemeral port reservation id/);
    }
    expect(existsSync(join(tempRoot, 'state', 'ports'))).toBe(false);
  });

  it('refuses invalid, malformed or foreign ephemeral reservation removal', async () => {
    expect(() => releaseEphemeralPortReservation(config, '../t1')).toThrow(
      TestEnvError,
    );
    expect(() => releaseEphemeralPortReservation(config, 'not-an-id')).toThrow(
      /Invalid ephemeral port reservation id/,
    );

    const reservation = await reserveAvailablePorts(config, 2, {
      isAvailable: () => true,
    });
    const t2 = t2Config();
    const foreignPath = join(
      t2.stateRoot,
      'ports',
      `t2.${reservation.id}.json`,
    );
    mkdirSync(join(t2.stateRoot, 'ports'), { recursive: true });
    writeFileSync(foreignPath, readFileSync(reservation.path));
    expect(() => releaseEphemeralPortReservation(t2, reservation.id)).toThrow(
      /slot does not match file name/,
    );
    expect(existsSync(foreignPath)).toBe(true);
    expect(existsSync(reservation.path)).toBe(true);

    writeFileSync(foreignPath, '{ malformed reservation');
    expect(() => releaseEphemeralPortReservation(t2, reservation.id)).toThrow(
      /Malformed port reservation/,
    );
    expect(existsSync(foreignPath)).toBe(true);
    reservation.release();
  });

  it('excludes caller-supplied ports from ephemeral reservations', async () => {
    const reservation = await reserveAvailablePorts(
      { ...config, portRange: { start: 5600, end: 5605 } },
      2,
      { isAvailable: () => true, excluded: [5600] },
    );
    expect(reservation.ports).toEqual([5601, 5602]);
    reservation.release();
  });

  it('fails closed on malformed or conflicting reservation data', async () => {
    const directory = join(tempRoot, 'state', 'ports');
    mkdirSync(directory, { recursive: true });
    writeFileSync(join(directory, 't1.json'), '{ malformed reservation');
    await expect(
      findAvailablePorts(config, { isAvailable: () => true }),
    ).rejects.toThrow(/Malformed port reservation/);
    rmSync(join(directory, 't1.json'));

    writeReservation('t1', 'aabbccddeeff0011', [5600, 5601, 5602]);
    writeReservation('t2', 'aabbccddeeff0022', [5600, 5701, 5702]);
    await expect(
      findAvailablePorts(config, { isAvailable: () => true }),
    ).rejects.toThrow(/Conflicting test environment port 5600/);
  });

  it('fails closed on reservation records with wrong slot, kind or ports', async () => {
    const directory = join(tempRoot, 'state', 'ports');
    mkdirSync(directory, { recursive: true });
    writeFileSync(
      join(directory, 't1.json'),
      JSON.stringify({
        schemaVersion: TEST_ENV_SCHEMA_VERSION,
        slot: 't2',
        kind: 'persistent',
        id: 'aabbccddeeff0011',
        ports: [5600, 5601, 5602],
        updatedAt: new Date().toISOString(),
      }),
    );
    await expect(
      findAvailablePorts(config, { isAvailable: () => true }),
    ).rejects.toThrow(/slot does not match file name/);
    rmSync(join(directory, 't1.json'));
    writeFileSync(
      join(directory, 't1.json'),
      JSON.stringify({
        schemaVersion: TEST_ENV_SCHEMA_VERSION,
        slot: 't1',
        kind: 'persistent',
        id: 'aabbccddeeff0011',
        ports: [5600, 5600, 5602],
        updatedAt: new Date().toISOString(),
      }),
    );
    await expect(
      findAvailablePorts(config, { isAvailable: () => true }),
    ).rejects.toThrow(/ports must be distinct/);
  });

  it('rejects malformed reservation filenames and ignores non-json files', async () => {
    const directory = join(tempRoot, 'state', 'ports');
    mkdirSync(directory, { recursive: true });
    writeFileSync(join(directory, 't3.json'), '{}');
    await expect(
      findAvailablePorts(config, { isAvailable: () => true }),
    ).rejects.toThrow(/unsupported slot "t3"/);
    rmSync(join(directory, 't3.json'));

    writeFileSync(join(directory, 't1.bad.json'), '{}');
    await expect(
      findAvailablePorts(config, { isAvailable: () => true }),
    ).rejects.toThrow(/malformed reservation identifier/);
    rmSync(join(directory, 't1.bad.json'));

    writeFileSync(join(directory, 't1.txt'), 'not a reservation');
    await expect(
      findAvailablePorts(config, { isAvailable: () => true }),
    ).resolves.toEqual({
      postgres: 5600,
      garageS3: 5601,
      garageAdmin: 5602,
    });
  });

  it('rejects every malformed reservation record shape', async () => {
    const directory = join(tempRoot, 'state', 'ports');
    mkdirSync(directory, { recursive: true });
    const base = {
      schemaVersion: TEST_ENV_SCHEMA_VERSION,
      slot: 't1' as const,
      kind: 'persistent' as const,
      id: 'aabbccddeeff0011',
      ports: [5600, 5601, 5602],
      updatedAt: new Date().toISOString(),
    };
    const cases: Array<{
      name: string;
      record: Record<string, unknown>;
      pattern: RegExp;
    }> = [
      {
        name: 't1.json',
        record: { ...base, extra: true },
        pattern: /unexpected keys extra/,
      },
      {
        name: 't1.json',
        record: { ...base, schemaVersion: 2 },
        pattern: /schemaVersion must be 1/,
      },
      {
        name: 't1.json',
        record: { ...base, kind: 'ephemeral' },
        pattern: /kind does not match file name/,
      },
      {
        name: 't1.json',
        record: { ...base, id: 'XYZ' },
        pattern: /invalid reservation id/,
      },
      {
        name: 't1.json',
        record: { ...base, updatedAt: 'not-a-date' },
        pattern: /updatedAt must be an ISO timestamp/,
      },
      {
        name: 't1.json',
        record: { ...base, ports: [] },
        pattern: /ports must be a non-empty array/,
      },
      {
        name: 't1.json',
        record: { ...base, ports: [5600] },
        pattern: /persistent reservation must contain 3 ports/,
      },
      {
        name: 't1.json',
        record: { ...base, ports: [5600, 5601, 70000] },
        pattern: /integers between 1 and 65535/,
      },
      {
        name: 't1.aabbccddeeff0011.json',
        record: {
          ...base,
          kind: 'ephemeral',
          ports: Array.from({ length: 17 }, (_, index) => 5600 + index),
        },
        pattern: /ephemeral reservation contains too many ports/,
      },
    ];
    for (const item of cases) {
      const path = join(directory, item.name);
      writeFileSync(path, JSON.stringify(item.record));
      await expect(
        findAvailablePorts(config, { isAvailable: () => true }),
      ).rejects.toThrow(item.pattern);
      rmSync(path);
    }
  });

  it('replaces its own persistent reservation on re-allocation', async () => {
    await findAvailablePorts(config, { isAvailable: () => true });
    const ports = await findAvailablePorts(config, {
      isAvailable: (port) => port > 5602,
    });
    expect(ports).toEqual({
      postgres: 5603,
      garageS3: 5604,
      garageAdmin: 5605,
    });
    const record = JSON.parse(
      readFileSync(portReservationPath(config), 'utf8'),
    ) as { ports: number[] };
    expect(record.ports).toEqual([5603, 5604, 5605]);
  });

  it('rejects invalid ephemeral reservation counts', async () => {
    for (const count of [0, 17, 1.5]) {
      await expect(
        reserveAvailablePorts(config, count, { isAvailable: () => true }),
      ).rejects.toThrow(/between 1 and 16/);
    }
  });

  it('refuses to release an ephemeral reservation whose identity changed', async () => {
    const reservation = await reserveAvailablePorts(config, 2, {
      isAvailable: () => true,
    });
    const directory = join(tempRoot, 'state', 'ports');
    const [name] = readdirSync(directory).filter((entry) =>
      entry.startsWith('t1.'),
    );
    if (!name) throw new Error('expected an ephemeral reservation file');
    const path = join(directory, name);
    const record = JSON.parse(readFileSync(path, 'utf8')) as Record<
      string,
      unknown
    >;
    writeFileSync(path, JSON.stringify({ ...record, id: 'ffffffffffffffff' }));

    expect(reservation.release()).toBe(false);
    expect(existsSync(path)).toBe(true);
  });
});

describe('managed port probing', () => {
  it('returns only open ports in input order using an injected probe', async () => {
    await expect(
      probeManagedPorts([5600, 5601, 5602], (port) => port !== 5601),
    ).resolves.toEqual([5600, 5602]);
    await expect(
      probeManagedPorts([5600, 5601], async (port) => port === 5601),
    ).resolves.toEqual([5601]);
    await expect(probeManagedPorts([], () => true)).resolves.toEqual([]);
  });
});

describe('port validation', () => {
  const ports = { postgres: 5600, garageS3: 5601, garageAdmin: 5602 };

  it('rejects an occupied port using the injected probe', async () => {
    await expect(
      assertPortsUsable(config, ports, {
        isAvailable: (port) => port !== 5601,
      }),
    ).rejects.toThrow(/Port 5601 is already in use/);
  });

  it('rejects NaN, string, float and out-of-range port shapes', async () => {
    const invalidPorts = [
      { postgres: Number.NaN, garageS3: 5601, garageAdmin: 5602 },
      {
        postgres: '5600' as unknown as number,
        garageS3: 5601,
        garageAdmin: 5602,
      },
      { postgres: 5600, garageS3: 5601.5, garageAdmin: 5602 },
      { postgres: 65536, garageS3: 5601, garageAdmin: 5602 },
      { postgres: -1, garageS3: 5601, garageAdmin: 5602 },
    ];
    for (const invalid of invalidPorts) {
      await expect(
        assertPortsUsable(config, invalid, { isAvailable: () => true }),
      ).rejects.toThrow(/integer between 1 and 65535/);
    }
  });

  it('rejects duplicate ports', async () => {
    await expect(
      assertPortsUsable(
        config,
        { postgres: 5600, garageS3: 5600, garageAdmin: 5602 },
        { isAvailable: () => true },
      ),
    ).rejects.toThrow(/must be distinct/);
  });

  it('rejects invalid, out-of-range and development ports', async () => {
    await expect(
      assertPortsUsable(
        config,
        { postgres: 0, garageS3: 5601, garageAdmin: 5602 },
        { isAvailable: () => true },
      ),
    ).rejects.toThrow(TestEnvError);
    await expect(
      assertPortsUsable(
        config,
        { postgres: 5600, garageS3: 1.5, garageAdmin: 5602 },
        { isAvailable: () => true },
      ),
    ).rejects.toThrow(/integer between 1 and 65535/);
    await expect(
      assertPortsUsable(
        config,
        { postgres: 5800, garageS3: 5601, garageAdmin: 5602 },
        { isAvailable: () => true },
      ),
    ).rejects.toThrow(/outside the test environment range/);
    await expect(
      assertPortsUsable(
        { ...config, developmentPorts: [5600] },
        { postgres: 5600, garageS3: 5601, garageAdmin: 5602 },
        { isAvailable: () => true },
      ),
    ).rejects.toThrow(/belongs to a development service/);
  });
});
