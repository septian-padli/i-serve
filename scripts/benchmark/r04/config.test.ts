import { describe, expect, test } from 'bun:test';
import {
  R04_REPS_DEFAULT,
  parseRepetitionCount,
  resolveR04Reps,
} from './config';

describe('R04 repetition configuration (FH-06.3)', () => {
  test('defaults to 20 when neither R04_REPS nor R08_REPS is supplied', () => {
    const resolved = resolveR04Reps({});
    expect(resolved).toEqual({ reps: R04_REPS_DEFAULT, source: 'default' });
    expect(resolved.reps).toBe(20);
  });

  test('uses canonical R04_REPS when supplied alone', () => {
    expect(resolveR04Reps({ R04_REPS: '30' })).toEqual({
      reps: 30,
      source: 'R04_REPS',
    });
  });

  test('uses legacy R08_REPS fallback when R04_REPS is absent', () => {
    expect(resolveR04Reps({ R08_REPS: '25' })).toEqual({
      reps: 25,
      source: 'R08_REPS',
    });
  });

  test('R04_REPS takes precedence over legacy R08_REPS', () => {
    expect(resolveR04Reps({ R04_REPS: '12', R08_REPS: '40' })).toEqual({
      reps: 12,
      source: 'R04_REPS',
    });
  });

  test('rejects invalid repetition counts with actionable variable names', () => {
    for (const invalid of ['0', '-1', '1.5', 'abc', '', '   ', '1e3', 'NaN']) {
      expect(() => resolveR04Reps({ R04_REPS: invalid })).toThrow(/R04_REPS/);
      expect(() => resolveR04Reps({ R08_REPS: invalid })).toThrow(/R08_REPS/);
    }
  });

  test('invalid canonical R04_REPS is not silently replaced by R08_REPS', () => {
    expect(() => resolveR04Reps({ R04_REPS: '0', R08_REPS: '30' })).toThrow(
      /R04_REPS/,
    );
  });

  test('parseRepetitionCount accepts positive integers and trims whitespace', () => {
    expect(parseRepetitionCount('R04_REPS', ' 7 ')).toBe(7);
    expect(parseRepetitionCount('R04_REPS', '1')).toBe(1);
  });
});
