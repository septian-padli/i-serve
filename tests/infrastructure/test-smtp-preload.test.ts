import { describe, expect, test } from 'bun:test';
import { clearFastTestEnvironment } from '../../scripts/test/fast-env';
import {
  SMTP_OWNERSHIP_ENV_KEY,
  applySmtpEnvironment,
  createSmtpOwnershipMarker,
  isLoopbackSmtpHost,
  ownsSmtpServer,
  parseSmtpOwnershipMarker,
  resolveSmtpPreload,
} from '../setup/test-smtp-ownership';

const OWNER_PID = 4242;
const COORDINATOR_PID = 4343;
const LOOPBACK_ENDPOINT = { host: '127.0.0.1', port: 2525 };

function markerFor(endpoint: { host: string; port: number }): string {
  return createSmtpOwnershipMarker({ ...endpoint, ownerPid: OWNER_PID });
}

function wrappedEnvironment(
  overrides: Record<string, string | undefined> = {},
): Record<string, string | undefined> {
  return {
    [SMTP_OWNERSHIP_ENV_KEY]: markerFor(LOOPBACK_ENDPOINT),
    SMTP_HOST: LOOPBACK_ENDPOINT.host,
    SMTP_PORT: String(LOOPBACK_ENDPOINT.port),
    SMTP_SECURE: 'false',
    SMTP_USER: 'test',
    SMTP_PASSWORD: 'test',
    ...overrides,
  };
}

const directChild = { parentPid: OWNER_PID };

describe('isLoopbackSmtpHost', () => {
  test('accepts only loopback names and addresses', () => {
    expect(isLoopbackSmtpHost('127.0.0.1')).toBe(true);
    expect(isLoopbackSmtpHost('::1')).toBe(true);
    expect(isLoopbackSmtpHost('LOCALHOST')).toBe(true);
    expect(isLoopbackSmtpHost('smtp.example.com')).toBe(false);
    expect(isLoopbackSmtpHost('10.0.0.5')).toBe(false);
    expect(isLoopbackSmtpHost('127.0.0.1.evil.test')).toBe(false);
  });
});

describe('SMTP ownership marker', () => {
  test('round-trips a loopback endpoint and parent pid', () => {
    expect(parseSmtpOwnershipMarker(markerFor(LOOPBACK_ENDPOINT))).toEqual({
      ...LOOPBACK_ENDPOINT,
      ownerPid: OWNER_PID,
    });
  });

  test('refuses to mint a marker for a non-loopback host or bad port', () => {
    expect(() =>
      createSmtpOwnershipMarker({
        host: 'smtp.example.com',
        port: 25,
        ownerPid: OWNER_PID,
      }),
    ).toThrow();
    expect(() =>
      createSmtpOwnershipMarker({
        host: '127.0.0.1',
        port: 0,
        ownerPid: OWNER_PID,
      }),
    ).toThrow();
    expect(() =>
      createSmtpOwnershipMarker({
        host: '127.0.0.1',
        port: 2525,
        ownerPid: 0,
      }),
    ).toThrow();
  });
});

describe('resolveSmtpPreload', () => {
  test('reuses the parent-owned stub when marker and endpoint match', () => {
    const decision = resolveSmtpPreload(wrappedEnvironment(), directChild);
    expect(decision).toEqual({
      kind: 'reuse-parent',
      endpoint: LOOPBACK_ENDPOINT,
      ownerPid: OWNER_PID,
    });
    expect(ownsSmtpServer(decision)).toBe(false);
  });

  test('reuses the runner stub from a Bun parallel worker process', () => {
    const decision = resolveSmtpPreload(wrappedEnvironment(), {
      parentPid: COORDINATOR_PID,
      ancestorPids: [OWNER_PID],
    });
    expect(decision).toEqual({
      kind: 'reuse-parent',
      endpoint: LOOPBACK_ENDPOINT,
      ownerPid: OWNER_PID,
    });
    expect(ownsSmtpServer(decision)).toBe(false);
  });

  test('direct invocation without a marker starts its own stub', () => {
    const decision = resolveSmtpPreload({}, directChild);
    expect(decision).toEqual({
      kind: 'start-local',
      reason: 'missing-or-invalid-ownership',
    });
    expect(ownsSmtpServer(decision)).toBe(true);
  });

  test('rejects malformed ownership metadata', () => {
    const malformed = [
      '',
      'v1',
      'v2;host=127.0.0.1;port=2525;pid=4242',
      'v1;host=127.0.0.1;port=2525',
      'v1;host=127.0.0.1;port=2525;pid=4242;extra=1',
      'v1;host=127.0.0.1;host=127.0.0.1;port=2525;pid=4242',
      'v1;host=;port=2525;pid=4242',
    ];
    for (const marker of malformed) {
      const decision = resolveSmtpPreload(
        wrappedEnvironment({ [SMTP_OWNERSHIP_ENV_KEY]: marker }),
        directChild,
      );
      expect(decision.kind).toBe('start-local');
    }
  });

  test('rejects a marker whose endpoint differs from SMTP_HOST/SMTP_PORT', () => {
    expect(
      resolveSmtpPreload(
        wrappedEnvironment({ SMTP_PORT: '2526' }),
        directChild,
      ),
    ).toEqual({ kind: 'start-local', reason: 'endpoint-mismatch' });
    expect(
      resolveSmtpPreload(wrappedEnvironment({ SMTP_HOST: '::1' }), directChild),
    ).toEqual({ kind: 'start-local', reason: 'endpoint-mismatch' });
  });

  test('rejects a non-loopback host even with a matching marker shape', () => {
    expect(
      resolveSmtpPreload(
        wrappedEnvironment({
          [SMTP_OWNERSHIP_ENV_KEY]: 'v1;host=10.0.0.5;port=2525;pid=4242',
          SMTP_HOST: '10.0.0.5',
        }),
        directChild,
      ),
    ).toEqual({
      kind: 'start-local',
      reason: 'missing-or-invalid-ownership',
    });
  });

  test('rejects invalid ports', () => {
    for (const port of ['0', '65536', 'abc', '-1', '']) {
      const decision = resolveSmtpPreload(
        wrappedEnvironment({
          [SMTP_OWNERSHIP_ENV_KEY]: `v1;host=127.0.0.1;port=${port};pid=4242`,
          SMTP_PORT: port,
        }),
        directChild,
      );
      expect(decision.kind).toBe('start-local');
    }
  });

  test('rejects a marker owned by a process outside the ancestor chain', () => {
    expect(
      resolveSmtpPreload(wrappedEnvironment(), {
        parentPid: COORDINATOR_PID,
        ancestorPids: [9999],
      }),
    ).toEqual({ kind: 'start-local', reason: 'untrusted-owner' });
  });

  test('rejects reuse when SMTP_SECURE contradicts the plain stub', () => {
    expect(
      resolveSmtpPreload(
        wrappedEnvironment({ SMTP_SECURE: 'true' }),
        directChild,
      ),
    ).toEqual({ kind: 'start-local', reason: 'secure-smtp-inconsistent' });
  });

  test('does not trust inherited SMTP config without a marker', () => {
    const decision = resolveSmtpPreload(
      {
        SMTP_HOST: 'smtp.example.com',
        SMTP_PORT: '587',
        SMTP_SECURE: 'true',
        SMTP_USER: 'real-user',
        SMTP_PASSWORD: 'real-password',
      },
      directChild,
    );
    expect(decision.kind).toBe('start-local');
  });

  test('does not trust inherited SMTP config with a mismatched marker', () => {
    const decision = resolveSmtpPreload(
      {
        [SMTP_OWNERSHIP_ENV_KEY]: markerFor(LOOPBACK_ENDPOINT),
        SMTP_HOST: 'smtp.example.com',
        SMTP_PORT: '587',
        SMTP_SECURE: 'true',
      },
      directChild,
    );
    expect(decision.kind).toBe('start-local');
  });
});

describe('applySmtpEnvironment', () => {
  test('replaces inherited configuration with the stub endpoint', () => {
    const env: Record<string, string | undefined> = {
      SMTP_HOST: 'smtp.example.com',
      SMTP_PORT: '587',
      SMTP_SECURE: 'true',
      SMTP_USER: 'real-user',
      SMTP_PASSWORD: 'real-password',
    };
    applySmtpEnvironment(env, { host: '127.0.0.1', port: 3030 });
    expect(env).toEqual({
      SMTP_HOST: '127.0.0.1',
      SMTP_PORT: '3030',
      SMTP_SECURE: 'false',
      SMTP_USER: 'test',
      SMTP_PASSWORD: 'test',
      EMAIL_FROM_NAME: 'i-serve test',
      EMAIL_FROM_ADDRESS: 'noreply@example.test',
    });
  });
});

describe('clearFastTestEnvironment', () => {
  test('strips ownership marker, SMTP and mail sender variables', () => {
    const env: Record<string, string | undefined> = {
      [SMTP_OWNERSHIP_ENV_KEY]: markerFor(LOOPBACK_ENDPOINT),
      SMTP_HOST: '127.0.0.1',
      SMTP_PORT: '2525',
      SMTP_SECURE: 'false',
      SMTP_USER: 'test',
      SMTP_PASSWORD: 'test',
      EMAIL_FROM_NAME: 'i-serve test',
      EMAIL_FROM_ADDRESS: 'noreply@example.test',
      KEEP_ME: 'kept',
    };
    clearFastTestEnvironment(env);
    expect(env[SMTP_OWNERSHIP_ENV_KEY]).toBeUndefined();
    expect(env.SMTP_HOST).toBeUndefined();
    expect(env.SMTP_PORT).toBeUndefined();
    expect(env.SMTP_SECURE).toBeUndefined();
    expect(env.SMTP_USER).toBeUndefined();
    expect(env.SMTP_PASSWORD).toBeUndefined();
    expect(env.EMAIL_FROM_NAME).toBeUndefined();
    expect(env.EMAIL_FROM_ADDRESS).toBeUndefined();
    expect(env.KEEP_ME).toBe('kept');
    expect(env.NODE_ENV).toBe('test');
    expect(env.ASSET_STORAGE_DRIVER).toBe('mock');
  });
});
