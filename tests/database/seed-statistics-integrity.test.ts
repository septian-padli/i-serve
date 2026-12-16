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
    startedAt: new Date('2026-12-01T10:00:00Z'),
    endedAt: new Date('2026-12-01T10:05:00Z'),
    lastActivityAt: new Date('2026-12-01T10:05:00Z'),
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
    startedAt: new Date('2026-12-02T10:00:00Z'),
    endedAt: new Date('2026-12-02T10:01:00Z'),
    lastActivityAt: new Date('2026-12-02T10:01:00Z'),
  },
];

describe('seed statistics integrity', () => {
  test('checks values and excludes failed scores without losing practice duration', () => {
    const expected = computeAggregateFromRows(rows);
    expect(expected.sourceSessionCount).toBe(2);
    expect(expected.scoredSessionCount).toBe(1);
    expect(expected.scoreSeries[0]?.averageScore).toBe('80');
    expect(expected.metricDetails).toEqual({
      completedAttempts: '1',
      practiceDurationMs: '360000',
      latestActivityAt: '2026-12-02T10:01:00.000Z',
    });
    expect(
      compareSeedStatistics(expected, {
        definitionVersion: 'synthetic-v1',
        ...expected,
        activityBreakdown: expected.activityBreakdownObj,
      }),
    ).toEqual([]);
  });
  test('rejects corrupted counts, statuses, score averages and duration', () => {
    const expected = computeAggregateFromRows(rows);
    const actual = {
      definitionVersion: 'synthetic-v1',
      ...expected,
      sourceSessionCount: 9,
      scoredSessionCount: 0,
      activityBreakdown: {},
      statusCounts: {},
      scoreSeries: [],
      metricDetails: {},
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
      }),
    ).toEqual(['scoreSeries']);
  });
});
