import { describe, expect, test } from 'bun:test';
import {
  ACCESS_VOCABULARY,
  AUTH_MANAGED_TABLES,
  assertAccessValue,
  assertDatabaseTables,
  assertErrorCodes,
  latestSnapshotTables,
  problemCodeValues,
} from '../../scripts/contracts/check';
import { loadSchemaRegistry } from '../../scripts/contracts/lib/contracts';

const problemCodes = problemCodeValues(loadSchemaRegistry());
const tableNames = latestSnapshotTables();

describe('contract annotation validation', () => {
  test('accepts every x-access value in the fixed vocabulary', () => {
    for (const value of Object.keys(ACCESS_VOCABULARY)) {
      expect(assertAccessValue(value, 'op')).toBe(value);
    }
  });

  test('rejects an unknown x-access value', () => {
    expect(() => assertAccessValue('admin', 'op')).toThrow(/unknown value/);
    expect(() => assertAccessValue(undefined, 'op')).toThrow(
      /must be a string/,
    );
  });

  test('accepts tables present in the Drizzle snapshot', () => {
    expect(tableNames.has('practice_sessions')).toBe(true);
    expect(() =>
      assertDatabaseTables(['practice_sessions'], 'op', tableNames),
    ).not.toThrow();
  });

  test('accepts the explicit auth-managed table allowlist', () => {
    for (const name of Object.keys(AUTH_MANAGED_TABLES)) {
      expect(() =>
        assertDatabaseTables([name], 'op', tableNames),
      ).not.toThrow();
    }
  });

  test('rejects a table missing from the snapshot', () => {
    expect(() =>
      assertDatabaseTables(['not_a_table'], 'op', tableNames),
    ).toThrow(/unknown table not_a_table/);
  });

  test('accepts status-mapped error codes from the Problem enum', () => {
    expect(problemCodes.has('VALIDATION_FAILED')).toBe(true);
    expect(() =>
      assertErrorCodes(
        { '400': ['VALIDATION_FAILED'], '401': ['UNAUTHENTICATED'] },
        'op',
        problemCodes,
      ),
    ).not.toThrow();
  });

  test('rejects an error code outside the Problem enum', () => {
    expect(() =>
      assertErrorCodes({ '400': ['NOT_A_CODE'] }, 'op', problemCodes),
    ).toThrow(/unknown code NOT_A_CODE/);
  });

  test('rejects a non-mapping x-error-codes annotation', () => {
    expect(() =>
      assertErrorCodes(['VALIDATION_FAILED'], 'op', problemCodes),
    ).toThrow(/must be a mapping/);
  });
});
