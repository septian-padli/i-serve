import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { resolveConfig } from '../../scripts/test-env/config';
import {
  assertPortsUsable,
  findAvailablePorts,
  isDevelopmentPort,
  isPortAvailable,
} from '../../scripts/test-env/ports';
import { TestEnvError, type TestEnvConfig } from '../../scripts/test-env/types';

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
