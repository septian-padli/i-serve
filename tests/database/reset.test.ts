import { describe, expect, test } from 'bun:test';
import { assertResetTarget } from '../../scripts/database/reset';

const stagingUrl = 'postgresql://unused:unused@db:5432/iserve_staging';

describe('database reset target guards', () => {
  test('development mode still refuses a production process', () => {
    expect(() =>
      assertResetTarget(stagingUrl, 'development', 'production'),
    ).toThrow('db-reset refuses to run with NODE_ENV=production');
  });

  test('development mode still refuses non-loopback and test-named targets', () => {
    expect(() =>
      assertResetTarget(
        'postgresql://unused:unused@remote.example.com/iserve',
        'development',
        'development',
      ),
    ).toThrow('loopback development database only');
    expect(() =>
      assertResetTarget(
        'postgresql://unused:unused@127.0.0.1:5432/iserve_test',
        'development',
        'development',
      ),
    ).toThrow('test-named database');
  });

  test('staging mode requires a production process', () => {
    expect(() =>
      assertResetTarget(stagingUrl, 'staging', 'development'),
    ).toThrow(
      'staging db-reset refused: Staging operations require NODE_ENV=production',
    );
  });

  test('local rehearsal mode requires non-production loopback test-named databases', () => {
    expect(() =>
      assertResetTarget(
        'postgresql://unused:unused@127.0.0.1:5434/iserve_test',
        'local-rehearsal',
        'test',
      ),
    ).not.toThrow();
    expect(() =>
      assertResetTarget(
        'postgresql://unused:unused@127.0.0.1:5434/iserve_test',
        'local-rehearsal',
        'production',
      ),
    ).toThrow(
      'local-rehearsal db-reset refuses to run with NODE_ENV=production',
    );
    expect(() =>
      assertResetTarget(
        'postgresql://unused:unused@127.0.0.1:5434/iserve',
        'local-rehearsal',
        'test',
      ),
    ).toThrow('loopback test-named database');
    expect(() =>
      assertResetTarget(
        'postgresql://unused:unused@db:5432/iserve_test',
        'local-rehearsal',
        'test',
      ),
    ).toThrow('loopback test-named database');
  });

  test('staging mode accepts only the exact staging target', () => {
    expect(() =>
      assertResetTarget(stagingUrl, 'staging', 'production'),
    ).not.toThrow();
    for (const url of [
      'postgresql://unused:unused@other:5432/iserve_staging',
      'postgresql://unused:unused@db:5433/iserve_staging',
      'postgresql://unused:unused@db:5432/iserve',
      'postgresql://unused:unused@db:5432/iserve_production',
    ]) {
      expect(() => assertResetTarget(url, 'staging', 'production')).toThrow(
        'staging db-reset refused: Staging operations refuse target',
      );
    }
  });
});
