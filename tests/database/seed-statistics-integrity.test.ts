import { describe, expect, test } from 'bun:test';
import { computeAggregateFromRows } from '../../src/features/statistics/statistics-service';
import { compareSeedStatistics } from '../../scripts/database/verify-seed-statistics';

const rows = [
  {
    activityType: 'conversation' as const,
    interactionStatus: 'finished',
    assessmentStatus: 'completed',
    finalScore: '80',
    rubricKey: 'fixture',
    rubricVersionNo: 1,
    rubricFormulaKey: 'cefr',
    rubricScoreMin: '0',
    rubricScoreMax: '100',
    rubricActivityType: 'conversation',
    synthetic: true,
  },
  {
    activityType: 'conversation' as const,
    interactionStatus: 'failed',
    assessmentStatus: 'failed',
    finalScore: null,
    rubricKey: 'fixture',
    rubricVersionNo: 1,
    rubricFormulaKey: 'cefr',
    rubricScoreMin: '0',
    rubricScoreMax: '100',
    rubricActivityType: 'conversation',
    synthetic: true,
  },
];

describe('seed statistics integrity', () => {
  test('checks values and excludes failed scores while keeping unapproved metrics empty', () => {
    const expected = computeAggregateFromRows(rows);
    expect(expected.sourceSessionCount).toBe(2);
    expect(expected.scoredSessionCount).toBe(1);
    expect(expected.scoreSeries[0]?.averageScore).toBe('80');
    expect(
      compareSeedStatistics(expected, {
        definitionVersion: 'synthetic-v1',
        ...expected,
        activityBreakdown: expected.activityBreakdownObj,
        metricDetails: {},
      }),
    ).toEqual([]);
  });
  test('rejects corrupted counts, statuses, score averages and metric details', () => {
    const expected = computeAggregateFromRows(rows);
    const actual = {
      definitionVersion: 'synthetic-v1',
      ...expected,
      sourceSessionCount: 9,
      scoredSessionCount: 0,
      activityBreakdown: {},
      statusCounts: {},
      scoreSeries: [],
      metricDetails: { practiceDurationMs: '360000' },
    };
    expect(compareSeedStatistics(expected, actual)).toEqual([
      'sourceSessionCount',
      'scoredSessionCount',
      'statusCounts',
      'activityBreakdown',
      'scoreSeries',
      'metricDetails',
    ]);
  });
  test('matches expanded source rows when grouped rows carry counts', () => {
    const expanded = [rows[0]!, rows[0]!, rows[1]!];
    const grouped = [
      { ...rows[0]!, rowCount: 2 },
      { ...rows[1]!, rowCount: 1 },
    ];
    const expected = computeAggregateFromRows(expanded);
    const actual = computeAggregateFromRows(grouped);
    // calculatedAt is the wall clock of each call, so it may differ by a millisecond.
    expect(actual).toEqual({ ...expected, calculatedAt: actual.calculatedAt });
    expect(actual.sourceSessionCount).toBe(3);
    expect(actual.scoredSessionCount).toBe(2);
    expect(actual.scoreSeries[0]?.averageScore).toBe('80');
  });
  test('rejects reordered score series', () => {
    const mixedRows = [
      ...rows,
      {
        ...rows[0]!,
        activityType: 'vocab_focus' as const,
        rubricActivityType: 'vocab_focus' as const,
        finalScore: '70',
      },
    ];
    const expected = computeAggregateFromRows(mixedRows);
    expect(
      compareSeedStatistics(expected, {
        definitionVersion: 'synthetic-v1',
        ...expected,
        activityBreakdown: expected.activityBreakdownObj,
        scoreSeries: [...expected.scoreSeries].reverse(),
        metricDetails: {},
      }),
    ).toEqual(['scoreSeries']);
  });
});
