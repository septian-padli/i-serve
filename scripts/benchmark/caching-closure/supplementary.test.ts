import { describe, expect, test } from 'bun:test';
import {
  evaluateSupplementaryHardGates,
  type SupplementaryPerformanceResult,
} from './supplementary';

function artifact(overrides: Record<string, unknown> = {}) {
  return {
    r04HardGates: {
      warmFreshDataGet: {
        beforeMean: 0,
        afterMean: 0,
        afterMax: 0,
        afterFailed: 0,
      },
      coldDataGet: {
        beforeMean: 2,
        afterMean: 2,
        afterMax: 2,
        cohort50AfterMax: 2,
        afterFailed: 0,
      },
      authorizationGet: {
        coldBeforeMean: 2,
        coldAfterMean: 2,
        warmBeforeMean: 1,
        warmAfterMean: 1,
        coldPass: true,
        warmPass: true,
      },
      ...overrides,
    },
  };
}

function check(
  result: SupplementaryPerformanceResult,
  id: string,
): SupplementaryPerformanceResult['checks'][number] {
  const found = result.checks.find((entry) => entry.id === id);
  if (!found) throw new Error(`missing check ${id}`);
  return found;
}

describe('supplementary R04 hard gates', () => {
  test('passes when all aggregate-only gates hold', () => {
    const result = evaluateSupplementaryHardGates(artifact());
    expect(result.status).toBe('PASS');
    expect(result.issues).toEqual([]);
    expect(result.checks).toHaveLength(3);
    expect(result.checks.every((entry) => entry.status === 'PASS')).toBe(true);
  });

  test('ignores artifacts without r04HardGates', () => {
    expect(evaluateSupplementaryHardGates({}).status).toBe('NOT_APPLICABLE');
  });

  test('fails closed when r04HardGates is malformed', () => {
    expect(
      evaluateSupplementaryHardGates({ r04HardGates: 'invalid' }).status,
    ).toBe('FAIL');
    expect(evaluateSupplementaryHardGates({ r04HardGates: [] }).status).toBe(
      'FAIL',
    );
  });

  test('fails each missing mandatory aggregate metric', () => {
    for (const key of ['warmFreshDataGet', 'coldDataGet', 'authorizationGet']) {
      const result = evaluateSupplementaryHardGates(
        artifact({ [key]: undefined }),
      );
      expect(result.status).toBe('FAIL');
      expect(result.issues.join(' ')).toContain(key);
    }
  });

  test('fails warm fresh data GET regression', () => {
    const result = evaluateSupplementaryHardGates(
      artifact({
        warmFreshDataGet: {
          beforeMean: 0,
          afterMean: 1,
          afterMax: 1,
          afterFailed: 0,
        },
      }),
    );
    expect(result.status).toBe('FAIL');
    expect(check(result, 'supplementary_warm_fresh_data_get').status).toBe(
      'FAIL',
    );
  });

  test('fails cold data GET above budget or with failures', () => {
    for (const coldDataGet of [
      { afterMean: 3, afterMax: 2, cohort50AfterMax: 2, afterFailed: 0 },
      { afterMean: 2, afterMax: 3, cohort50AfterMax: 2, afterFailed: 0 },
      { afterMean: 2, afterMax: 2, cohort50AfterMax: 3, afterFailed: 0 },
      { afterMean: 2, afterMax: 2, afterFailed: 0 },
      { afterMean: 2, afterMax: 2, cohort50AfterMax: 2, afterFailed: 1 },
    ]) {
      const result = evaluateSupplementaryHardGates(artifact({ coldDataGet }));
      expect(result.status).toBe('FAIL');
      expect(check(result, 'supplementary_cold_data_get').status).toBe('FAIL');
    }
  });

  test('fails authorization GET increase on either side', () => {
    for (const authorizationGet of [
      {
        coldBeforeMean: 2,
        coldAfterMean: 2,
        warmBeforeMean: 1,
        warmAfterMean: 1,
        coldPass: false,
        warmPass: true,
      },
      {
        coldBeforeMean: 2,
        coldAfterMean: 2,
        warmBeforeMean: 1,
        warmAfterMean: 1,
        coldPass: true,
        warmPass: false,
      },
      {
        coldBeforeMean: 2,
        coldAfterMean: 3,
        warmBeforeMean: 1,
        warmAfterMean: 1,
        coldPass: true,
        warmPass: true,
      },
      {
        coldBeforeMean: 2,
        coldAfterMean: 2,
        warmBeforeMean: 1,
        warmAfterMean: 1,
        coldPass: 'yes',
        warmPass: true,
      },
    ]) {
      const result = evaluateSupplementaryHardGates(
        artifact({ authorizationGet }),
      );
      expect(result.status).toBe('FAIL');
      expect(check(result, 'supplementary_authorization_get').status).toBe(
        'FAIL',
      );
    }
  });
});
