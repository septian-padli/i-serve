import { describe, expect, test } from 'bun:test';
import { pilotStatisticsSchema } from '@/contracts/dto/statistics';
import { createSyntheticLecturerDashboardFixture } from '@/features/dashboard/synthetic-fixtures';
import { buildPreviewDashboardData } from './lecturer-dashboard-preview-data';

describe('dashboard preview data', () => {
  test('derives all activity counts from the same synthetic sessions', () => {
    const data = buildPreviewDashboardData('', '');
    expect(data.summary.totalSessions).toBe(7);
    expect(data.summary.participantCount).toBe(3);
    expect(data.summary.scoredSessionCount).toBe(4);
    expect(data.summary.statusCounts.interaction).toEqual({
      finished: '5',
      failed: '1',
      cancelled: '1',
    });
    expect(
      data.unitStatistics.reduce((total, unit) => total + unit.sessionCount, 0),
    ).toBe(7);
    expect(
      data.studentStatistics.reduce(
        (total, student) => total + student.sessionCount,
        0,
      ),
    ).toBe(7);
    expect(
      data.summary.activityBreakdown.map((row) => row.sessionCount),
    ).toEqual(['3', '2', '2']);
    expect(pilotStatisticsSchema.parse(data.activityStatistics)).toEqual(
      data.activityStatistics,
    );
    for (const activity of data.activityStatistics.activities) {
      const summary = data.summary.activityBreakdown.find(
        (row) => row.activityType === activity.activityType,
      )!;
      const aggregate = activity.statistics.aggregate!;
      expect(aggregate.sourceSessionCount).toBe(summary.sessionCount);
      expect(aggregate.scoredSessionCount).toBe(summary.scoredSessionCount);
      expect(aggregate.scoreSeries[0].synthetic).toBe(true);
      expect(aggregate.scoreSeries[0].eligibleCount).toBe(
        summary.scoredSessionCount,
      );
    }
  });
  test('includes the full same-day range and excludes neighboring days', () => {
    const day = buildPreviewDashboardData('2026-12-09', '2026-12-09');
    expect(day.summary.totalSessions).toBe(3);
    expect(day.summary.scoredSessionCount).toBe(3);
    expect(day.reportingPeriod).toEqual({
      from: '2026-12-09T00:00:00.000Z',
      to: '2026-12-10T00:00:00.000Z',
      timezone: 'Asia/Makassar',
    });
    const earliest = buildPreviewDashboardData('2026-12-07', '2026-12-07');
    expect(earliest.summary.totalSessions).toBe(2);
    expect(earliest.summary.statusCounts.interaction.cancelled).toBe('1');
    expect(
      earliest.activityStatistics.activities.every(
        (row) => row.statistics.aggregate?.scoreSeries.length === 0,
      ),
    ).toBe(true);
  });
  test('filters synthetic score averages as well as counts', () => {
    const full = buildPreviewDashboardData('', '');
    const selected = buildPreviewDashboardData('2026-12-08', '2026-12-08');
    expect(selected.summary.totalSessions).toBe(2);
    expect(selected.summary.scoredSessionCount).toBe(1);
    const conversation =
      selected.activityStatistics.activities[0].statistics.aggregate!;
    expect(conversation.scoreSeries[0].averageScore).toBe('81.5');
    expect(conversation.scoreSeries[0].eligibleCount).toBe('1');
    expect(
      full.activityStatistics.activities[0].statistics.aggregate
        ?.scoredSessionCount,
    ).toBe('2');
  });
  test('keeps catalog with zero activity for empty periods', () => {
    const data = buildPreviewDashboardData('2027-01-01', '2027-01-02');
    expect(data.summary.totalSessions).toBe(0);
    expect(data.summary.participantCount).toBe(0);
    expect(data.recentActivities).toEqual([]);
    expect(data.studentStatistics).toEqual([]);
    expect(data.unitStatistics.map((unit) => unit.sessionCount)).toEqual([
      0, 0,
    ]);
    expect(
      data.activityStatistics.activities.every(
        (row) => row.statistics.aggregate?.sourceSessionCount === '0',
      ),
    ).toBe(true);
    expect(data.dailyActivityTrend).toEqual([]);
    expect(data.cefrDistribution).toEqual([]);
    expect(data.workspaceSummary.publishedUnits).toBe(1);
  });
  test('rejects inverted ranges and invalid dates', () => {
    for (const [from, to] of [
      ['2026-12-10', '2026-12-07'],
      ['2026-02-30', ''],
      ['', 'bad-date'],
    ]) {
      expect(() => buildPreviewDashboardData(from, to)).toThrow();
    }
  });
  test('does not mutate base fixture or leak state between previews', () => {
    const before = createSyntheticLecturerDashboardFixture();
    const initial = buildPreviewDashboardData('', '');
    buildPreviewDashboardData('2027-01-01', '2027-01-02');
    expect(buildPreviewDashboardData('', '')).toEqual(initial);
    expect(createSyntheticLecturerDashboardFixture()).toEqual(before);
  });
});
