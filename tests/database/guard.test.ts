import { describe, expect, test } from 'bun:test';
import {
  assertIsolatedTestDatabase,
  isTestDatabaseName,
  parseDatabaseTarget,
  readRemoteTestDatabasePolicy,
  type RemoteTestDatabasePolicy,
} from '../../scripts/database/guard';

const loopbackOnly: RemoteTestDatabasePolicy = {
  allowRemote: false,
  allowedHosts: [],
};
const optIn: RemoteTestDatabasePolicy = {
  allowRemote: true,
  allowedHosts: [],
};

const remoteUrl = 'postgresql://db.internal.example:5432/iserve_test';

describe('remote test database guard', () => {
  test('rejects a non-loopback test database by default', () => {
    expect(() =>
      assertIsolatedTestDatabase(remoteUrl, undefined, loopbackOnly),
    ).toThrow(/is not loopback/);
  });

  test('accepts a remote host only with explicit opt-in', () => {
    expect(assertIsolatedTestDatabase(remoteUrl, undefined, optIn).host).toBe(
      'db.internal.example',
    );
  });

  test('accepts a remote host only when listed in the CI allowlist', () => {
    const policy = {
      allowRemote: false,
      allowedHosts: ['other.example', 'db.internal.example'],
    };
    expect(assertIsolatedTestDatabase(remoteUrl, undefined, policy).host).toBe(
      'db.internal.example',
    );
  });

  test('a test-named remote database is never sufficient alone', () => {
    expect(isTestDatabaseName('iserve_test')).toBe(true);
    expect(() =>
      assertIsolatedTestDatabase(
        'postgresql://10.0.0.5:5432/iserve_test',
        undefined,
        loopbackOnly,
      ),
    ).toThrow(/is not loopback/);
  });

  test('accepts every loopback spelling without opt-in', () => {
    for (const host of ['localhost', '127.0.0.1', '[::1]']) {
      expect(
        assertIsolatedTestDatabase(
          `postgresql://${host}:5432/iserve_test`,
          undefined,
          loopbackOnly,
        ).host,
      ).toBe('loopback');
    }
  });

  test('still rejects a non-test database name', () => {
    expect(() =>
      assertIsolatedTestDatabase(
        'postgresql://localhost:5432/iserve',
        undefined,
        loopbackOnly,
      ),
    ).toThrow(/test-named/);
    expect(() =>
      assertIsolatedTestDatabase(
        'postgresql://db.internal.example:5432/production',
        undefined,
        optIn,
      ),
    ).toThrow(/test-named/);
  });

  test('opt-in does not bypass dev-equality checks', () => {
    const dev = 'postgresql://db.internal.example:5432/iserve_test';
    expect(() => assertIsolatedTestDatabase(remoteUrl, dev, optIn)).toThrow(
      /same database as DATABASE_URL/,
    );
    expect(() =>
      assertIsolatedTestDatabase(
        'postgresql://other.internal.example:5432/iserve_test',
        'postgresql://db.internal.example:5432/iserve_test',
        optIn,
      ),
    ).toThrow(/must not reuse the DATABASE_URL database name/);
  });

  test('allowlist does not bypass dev-equality checks', () => {
    const policy = {
      allowRemote: false,
      allowedHosts: ['db.internal.example'],
    };
    expect(() =>
      assertIsolatedTestDatabase(remoteUrl, remoteUrl, policy),
    ).toThrow(/same database as DATABASE_URL/);
  });

  test('rejects malformed or non-postgres URLs', () => {
    expect(() => assertIsolatedTestDatabase('not a url')).toThrow(
      /not a valid URL/,
    );
    expect(() =>
      assertIsolatedTestDatabase('mysql://localhost:3306/iserve_test'),
    ).toThrow(/postgres or postgresql/);
    expect(() =>
      assertIsolatedTestDatabase('postgresql://localhost:5432'),
    ).toThrow(/exactly one database/);
  });

  test('error messages never expose credentials', () => {
    const secret = 'sup3r-s3cret';
    const error = (() => {
      try {
        assertIsolatedTestDatabase(
          `postgresql://user:${secret}@db.internal.example:5432/iserve_test`,
          undefined,
          loopbackOnly,
        );
      } catch (caught) {
        return caught as Error;
      }
      return undefined;
    })();
    expect(error?.message).toContain('db.internal.example');
    expect(error?.message).not.toContain(secret);
    expect(error?.message).not.toContain('user');
  });
});

describe('remote test database policy environment', () => {
  test('defaults to rejecting remote hosts', () => {
    expect(readRemoteTestDatabasePolicy({})).toEqual({
      allowRemote: false,
      allowedHosts: [],
    });
  });

  test('accepts only the exact opt-in value "1"', () => {
    expect(
      readRemoteTestDatabasePolicy({ ALLOW_REMOTE_TEST_DB: '1' }).allowRemote,
    ).toBe(true);
    for (const value of ['true', 'yes', '0', '']) {
      expect(
        readRemoteTestDatabasePolicy({ ALLOW_REMOTE_TEST_DB: value })
          .allowRemote,
      ).toBe(false);
    }
  });

  test('parses a trimmed, lowercased comma-separated allowlist', () => {
    expect(
      readRemoteTestDatabasePolicy({
        TEST_DB_ALLOWED_HOSTS: ' DB.Internal.Example , [::2] ,,',
      }).allowedHosts,
    ).toEqual(['db.internal.example', '::2']);
  });

  test('normalizes the parsed target host for allowlist comparison', () => {
    const target = parseDatabaseTarget(
      'postgresql://DB.Internal.Example:5432/iserve_test',
    );
    expect(target.host).toBe('db.internal.example');
    expect(
      assertIsolatedTestDatabase(
        'postgresql://DB.Internal.Example:5432/iserve_test',
        undefined,
        readRemoteTestDatabasePolicy({
          TEST_DB_ALLOWED_HOSTS: 'db.internal.example',
        }),
      ).host,
    ).toBe('db.internal.example');
  });
});
