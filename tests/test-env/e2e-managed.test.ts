import { afterEach, describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { resolveConfig } from '../../scripts/test-env/config';
import { TestEnvError } from '../../scripts/test-env/types';
import {
  assertManagedPlaywrightEnvironment,
  createManagedE2eCredentials,
  findManagedE2ePorts,
  isTcpPortOpen,
  managedE2eOutputDir,
  managedE2eReservationId,
  reserveManagedE2ePorts,
  waitForManagedPortsClosed,
} from '../../scripts/test/e2e-managed';

const roots: string[] = [];

function configFixture() {
  const stateRoot = mkdtempSync(join(tmpdir(), 'iserve-e2e-state-'));
  const worktree = mkdtempSync(join(tmpdir(), 'iserve-e2e-worktree-'));
  roots.push(stateRoot, worktree);
  return resolveConfig(worktree, { ISE_TEST_ENV_STATE_ROOT: stateRoot });
}

afterEach(() => {
  while (roots.length > 0) {
    rmSync(roots.pop()!, { recursive: true, force: true });
  }
});

describe('managed E2E ports and credentials', () => {
  test('allocates two reserved ports and skips excluded or busy ports', async () => {
    const config = configFixture();
    const ports = await findManagedE2ePorts(config, [5600], {
      isAvailable: (port) => port >= 5601 && port <= 5602,
    });
    expect(ports).toEqual({ app: 5601, realtime: 5602 });
  });

  test('fails closed when fewer than two ports are available', async () => {
    const config = configFixture();
    await expect(
      findManagedE2ePorts(config, [], { isAvailable: (port) => port === 5601 }),
    ).rejects.toBeInstanceOf(TestEnvError);
  });

  test('keeps t1 and t2 managed port allocation in disjoint slot partitions', async () => {
    const stateRoot = mkdtempSync(join(tmpdir(), 'iserve-e2e-state-'));
    const worktree = mkdtempSync(join(tmpdir(), 'iserve-e2e-worktree-'));
    roots.push(stateRoot, worktree);
    const t1 = resolveConfig(worktree, {
      ISE_TEST_ENV: 't1',
      ISE_TEST_ENV_STATE_ROOT: stateRoot,
    });
    const t2 = resolveConfig(worktree, {
      ISE_TEST_ENV: 't2',
      ISE_TEST_ENV_STATE_ROOT: stateRoot,
    });
    const t1Ports = await findManagedE2ePorts(t1, [], {
      isAvailable: () => true,
    });
    const t2Ports = await findManagedE2ePorts(t2, [], {
      isAvailable: () => true,
    });
    expect(t1Ports).toEqual({ app: 5600, realtime: 5601 });
    expect(t2Ports).toEqual({ app: 5700, realtime: 5701 });
    expect(Math.max(t1Ports.app, t1Ports.realtime)).toBeLessThan(
      Math.min(t2Ports.app, t2Ports.realtime),
    );
  });

  test('reserves managed ports atomically and releases the selected slot', async () => {
    const stateRoot = mkdtempSync(join(tmpdir(), 'iserve-e2e-state-'));
    const worktree = mkdtempSync(join(tmpdir(), 'iserve-e2e-worktree-'));
    roots.push(stateRoot, worktree);
    const t1 = resolveConfig(worktree, {
      ISE_TEST_ENV: 't1',
      ISE_TEST_ENV_STATE_ROOT: stateRoot,
    });
    const t2 = resolveConfig(worktree, {
      ISE_TEST_ENV: 't2',
      ISE_TEST_ENV_STATE_ROOT: stateRoot,
    });
    const deterministicId = 'f'.repeat(16);
    const first = await reserveManagedE2ePorts(t1, [5600], {
      id: deterministicId,
      isAvailable: (port) => port === 5601 || port === 5602,
    });
    const second = await reserveManagedE2ePorts(t2, [], {
      isAvailable: (port) => port === 5701 || port === 5702,
    });
    try {
      expect(first.ports).toEqual({ app: 5601, realtime: 5602 });
      expect(second.ports).toEqual({ app: 5701, realtime: 5702 });
      expect(first.id).toBe(deterministicId);
      expect(second.id).toMatch(/^[a-f0-9]{16}$/);
      expect(first.path).toContain(join('ports', `t1.${first.id}.json`));
      expect(second.path).toContain(join('ports', `t2.${second.id}.json`));
    } finally {
      expect(first.release()).toBe(true);
      expect(second.release()).toBe(true);
    }
  });

  test('derives a deterministic 16-hex reservation id from runToken', async () => {
    const token = '0123456789abcdef'.repeat(2);
    expect(managedE2eReservationId(token)).toBe('0123456789abcdef');
    expect(() => managedE2eReservationId('bad')).toThrow(/32 lowercase/);
    expect(() => managedE2eReservationId('A'.repeat(32))).toThrow(
      /32 lowercase/,
    );
    const config = configFixture();
    await expect(
      reserveManagedE2ePorts(config, [], {
        id: 'not-a-valid-id',
        isAvailable: () => true,
      }),
    ).rejects.toThrow(/16 lowercase hexadecimal/);
  });

  test('creates run-unique synthetic Lecturer credentials', () => {
    const first = createManagedE2eCredentials('a'.repeat(32));
    const second = createManagedE2eCredentials('a'.repeat(32));
    expect(first.email).toMatch(/^e2e-lecturer-[a-z0-9-]+@example\.test$/);
    expect(first.password.length).toBeGreaterThanOrEqual(8);
    expect(first.email).not.toBe(second.email);
    expect(first.password).not.toBe(second.password);
  });

  test('creates an isolated output directory per run token', () => {
    const root = mkdtempSync(join(tmpdir(), 'iserve-e2e-output-'));
    roots.push(root);
    const first = managedE2eOutputDir(root, 'run-one');
    const second = managedE2eOutputDir(root, 'run-two');
    expect(first).not.toBe(second);
    expect(first).toContain(join('.tmp', 'e2e-runs', 'run-one'));
  });

  test('rejects unsafe managed Playwright environment overrides', () => {
    const valid = {
      ISE_TEST_ENV: 't2',
      ISE_E2E_MANAGED: '1',
      E2E_DATABASE_URL:
        'postgresql://user:pass@127.0.0.1:5600/iserve_e2e_x_test',
      E2E_PORT: '5700',
      E2E_REALTIME_PORT: '5701',
    };
    expect(() =>
      assertManagedPlaywrightEnvironment(valid, 5700, 5701),
    ).not.toThrow();
    expect(() =>
      assertManagedPlaywrightEnvironment(
        { ...valid, E2E_BASE_URL: 'http://127.0.0.1:3000' },
        5700,
        5701,
      ),
    ).toThrow(/refuses E2E_BASE_URL/);
    expect(() =>
      assertManagedPlaywrightEnvironment(
        { ...valid, E2E_WEB_SERVER_COMMAND: 'bun dev' },
        5700,
        5701,
      ),
    ).toThrow(/command overrides/);
    expect(() =>
      assertManagedPlaywrightEnvironment(
        { ...valid, E2E_REUSE_EXISTING_SERVER: '1' },
        5700,
        5701,
      ),
    ).toThrow(/reuse is disabled/);
    expect(() =>
      assertManagedPlaywrightEnvironment(
        {
          ...valid,
          E2E_REALTIME_PUBLIC_URL: 'ws://127.0.0.1:9999',
        },
        5700,
        5701,
      ),
    ).toThrow(/REALTIME_PUBLIC_URL/);
    expect(() =>
      assertManagedPlaywrightEnvironment(
        { ...valid, E2E_DATABASE_URL: '' },
        5700,
        5701,
      ),
    ).toThrow(/isolated E2E_DATABASE_URL/);
    expect(() => assertManagedPlaywrightEnvironment(valid, 5700, 5700)).toThrow(
      /ports must differ/,
    );
  });

  test('enforces selected slot port range and development-port denylist', () => {
    const t1 = configFixture();
    const t1Env = {
      ISE_TEST_ENV: 't1',
      ISE_E2E_MANAGED: '1',
      E2E_DATABASE_URL:
        'postgresql://user:pass@127.0.0.1:5600/iserve_e2e_x_test',
    };
    expect(() =>
      assertManagedPlaywrightEnvironment(t1Env, 5600, 5601, t1),
    ).not.toThrow();
    expect(() =>
      assertManagedPlaywrightEnvironment(
        { ...t1Env, ISE_TEST_ENV: 't2' },
        5600,
        5601,
        resolveConfig(t1.rootDir, {
          ISE_TEST_ENV: 't2',
          ISE_TEST_ENV_STATE_ROOT: t1.stateRoot,
        }),
      ),
    ).toThrow(/outside slot t2 range/);
    expect(() =>
      assertManagedPlaywrightEnvironment(
        { ...t1Env, ISE_TEST_ENV: 't1' },
        5700,
        5701,
        t1,
      ),
    ).toThrow(/outside slot t1 range/);
    const withDevelopmentPort = {
      ...t1,
      developmentPorts: [...t1.developmentPorts, 5602],
    };
    expect(() =>
      assertManagedPlaywrightEnvironment(
        { ...t1Env, ISE_TEST_ENV: 't1' },
        5600,
        5602,
        withDevelopmentPort,
      ),
    ).toThrow(/development service/);
  });

  test('reports closed ports as safe to drop the database', async () => {
    const closed = await waitForManagedPortsClosed([1], 100);
    expect(closed).toBe(true);
  });
  test('classifies open, refused and invalid port probes fail-closed', async () => {
    const server = net.createServer();
    const listening = Promise.withResolvers<number>();
    server.once('error', (error) => listening.reject(error));
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (address !== null && typeof address === 'object') {
        listening.resolve(address.port);
      } else {
        listening.reject(new Error('expected a TCP port'));
      }
    });
    const port = await listening.promise;
    try {
      expect(await isTcpPortOpen(port)).toBe(true);
    } finally {
      const closed = Promise.withResolvers<void>();
      server.close(() => closed.resolve());
      await closed.promise;
    }
    expect(await isTcpPortOpen(port)).toBe(false);
    await expect(isTcpPortOpen(-1)).rejects.toThrow();
  });
});
