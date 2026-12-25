'use client';

import * as React from 'react';
import { barX, barY, defineChart, stack } from '@tanstack/charts';
import { pie, polar, radialArc } from '@tanstack/charts/polar';
import { Chart } from '@tanstack/charts/react';
import { scaleBand } from '@tanstack/charts/scales/band';
import { scaleLinear } from '@tanstack/charts/scales/linear';
import { scaleOrdinal } from '@tanstack/charts/scales/ordinal';
import { tooltip } from '@tanstack/charts/tooltip';
import type { UiLocale } from '@/lib/ui/types';
import { useDashboardChartPalette } from './chart-theme';
import type {
  ActivityType,
  CefrLevel,
  LecturerCefrBucket,
  LecturerDailyTrendPoint,
  LecturerUnitStat,
  PilotStatistics,
  ScoreSeries,
} from './types';

const ACTIVITY_ORDER: readonly ActivityType[] = [
  'conversation',
  'activity',
  'vocab_focus',
];

const CEFR_LEVELS: readonly CefrLevel[] = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

const SHORT_MONTHS: Readonly<Record<UiLocale, readonly string[]>> = {
  en: [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ],
  id: [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'Mei',
    'Jun',
    'Jul',
    'Agu',
    'Sep',
    'Okt',
    'Nov',
    'Des',
  ],
};

function formatShortUtcDate(isoDate: string, locale: UiLocale): string {
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return isoDate;
  const [, month, day] = parts;
  const monthLabel = SHORT_MONTHS[locale][(month ?? 1) - 1] ?? String(month);
  return locale === 'id' ? `${day} ${monthLabel}` : `${monthLabel} ${day}`;
}

function truncateLabel(value: string, maxLength = 22): string {
  const cleaned = value.replace(/^\[SYNTHETIC\]\s*/i, '').trim();
  if (cleaned.length <= maxLength) return cleaned;
  return `${cleaned.slice(0, maxLength - 1)}…`;
}

function formatIntegerTick(value: number): string {
  return Number.isInteger(value) ? String(value) : '';
}

function formatScoreTick(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

export interface ActivityLegendProps {
  labels: Record<ActivityType, string>;
}

export function ActivityChartLegend({ labels }: ActivityLegendProps) {
  const palette = useDashboardChartPalette();
  return (
    <ul
      className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground"
      aria-hidden="true"
    >
      {ACTIVITY_ORDER.map((type) => (
        <li key={type} className="inline-flex items-center gap-1.5">
          <span
            className="inline-block size-2.5 shrink-0 rounded-full"
            style={{ backgroundColor: palette.activities[type] }}
          />
          <span className="font-medium text-foreground">{labels[type]}</span>
        </li>
      ))}
    </ul>
  );
}

export function DailyActivityTrendChart({
  data,
  locale,
  activityLabels,
  sessionsAxisLabel,
  ariaLabel,
  emptyLabel,
}: {
  data: readonly LecturerDailyTrendPoint[];
  locale: UiLocale;
  activityLabels: Record<ActivityType, string>;
  sessionsAxisLabel: string;
  ariaLabel: string;
  emptyLabel: string;
}) {
  const palette = useDashboardChartPalette();

  const tidyRows = React.useMemo(() => {
    return data.flatMap((point) => {
      const dateLabel = formatShortUtcDate(point.date, locale);
      return [
        {
          key: `${point.date}|conversation`,
          date: point.date,
          dateLabel,
          activity: 'conversation' as const,
          activityLabel: activityLabels.conversation,
          count: point.conversationSessions,
        },
        {
          key: `${point.date}|activity`,
          date: point.date,
          dateLabel,
          activity: 'activity' as const,
          activityLabel: activityLabels.activity,
          count: point.activitySessions,
        },
        {
          key: `${point.date}|vocab_focus`,
          date: point.date,
          dateLabel,
          activity: 'vocab_focus' as const,
          activityLabel: activityLabels.vocab_focus,
          count: point.vocabFocusSessions,
        },
      ];
    });
  }, [data, locale, activityLabels]);

  const seriesOrder = React.useMemo(
    () => ACTIVITY_ORDER.map((type) => activityLabels[type]),
    [activityLabels],
  );

  const colorScale = React.useMemo(
    () =>
      scaleOrdinal<string, string>()
        .domain(seriesOrder)
        .range(ACTIVITY_ORDER.map((type) => palette.activities[type])),
    [seriesOrder, palette],
  );

  const definition = React.useMemo(() => {
    return defineChart({
      marks: [
        barY(tidyRows, {
          x: 'dateLabel',
          y: 'count',
          z: 'activity',
          color: 'activityLabel',
          key: 'key',
          layout: stack({ order: seriesOrder }),
          maxThickness: 36,
          radius: { end: 4, stack: 'each' },
        }),
      ],
      scales: {
        x: {
          scale: () => scaleBand<string>().padding(0.28),
          axis: {
            ticks: {
              format: (value: string) => value,
            },
          },
        },
        y: {
          scale: scaleLinear,
          nice: true,
          grid: true,
          axis: {
            label: sessionsAxisLabel,
            ticks: { format: formatIntegerTick },
          },
        },
      },
      color: {
        scale: colorScale,
      },
      theme: {
        foreground: palette.foreground,
        muted: palette.muted,
        grid: palette.grid,
        background: 'transparent',
      },
      focus: 'group-x',
      tooltip,
    });
  }, [tidyRows, seriesOrder, colorScale, sessionsAxisLabel, palette]);

  if (data.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center rounded-md border border-dashed border-border px-4 text-center text-sm text-muted-foreground">
        {emptyLabel}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <ActivityChartLegend labels={activityLabels} />
      <div className="w-full overflow-hidden">
        <Chart
          definition={definition}
          height={252}
          initialWidth={560}
          ariaLabel={ariaLabel}
        />
      </div>
    </div>
  );
}

export interface OutcomeSegmentInput {
  id: 'scored' | 'pending' | 'withheld' | 'failedOrCancelled' | 'otherUnscored';
  label: string;
  value: number;
}

export function OutcomeDistributionChart({
  segments,
  totalSessions,
  totalLabel,
  ariaLabel,
  emptyLabel,
}: {
  segments: readonly OutcomeSegmentInput[];
  totalSessions: number;
  totalLabel: string;
  ariaLabel: string;
  emptyLabel: string;
}) {
  const palette = useDashboardChartPalette();

  const activeSegments = React.useMemo(
    () => segments.filter((segment) => segment.value > 0),
    [segments],
  );

  const colorMap = React.useMemo(
    () => ({
      scored: palette.statuses.scored,
      pending: palette.statuses.pending,
      withheld: palette.statuses.withheld,
      failedOrCancelled: palette.statuses.failedOrCancelled,
      otherUnscored: palette.statuses.otherUnscored,
    }),
    [palette],
  );

  const definition = React.useMemo(() => {
    const slices = pie(activeSegments, {
      value: 'value',
      gapAngle: activeSegments.length > 1 ? 0.035 : 0,
    });
    const domain = activeSegments.map((item) => item.label);
    const range = activeSegments.map((item) => colorMap[item.id]);
    const colorScale = scaleOrdinal<string, string>()
      .domain(domain)
      .range(range);

    return defineChart({
      marks: [
        polar({
          inset: 6,
          radiusRatio: 0.9,
          scales: {
            angle: null,
            radius: null,
          },
          marks: [
            radialArc(slices, {
              innerRadius: ({ radius }) => radius * 0.62,
              cornerRadius: 5,
              color: 'label',
              key: 'id',
            }),
          ],
        }),
      ],
      scales: {
        x: null,
        y: null,
      },
      color: {
        scale: colorScale,
      },
      theme: {
        foreground: palette.foreground,
        muted: palette.muted,
        grid: palette.grid,
        background: 'transparent',
      },
      tooltip,
    });
  }, [activeSegments, colorMap, palette]);

  if (totalSessions === 0 || activeSegments.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center rounded-md border border-dashed border-border px-4 text-center text-sm text-muted-foreground">
        {emptyLabel}
      </div>
    );
  }

  return (
    <div className="grid items-center gap-4 sm:grid-cols-[minmax(0,10rem)_minmax(0,1fr)]">
      <div className="relative mx-auto w-full max-w-[10.5rem]">
        <Chart
          definition={definition}
          height={172}
          initialWidth={168}
          ariaLabel={ariaLabel}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center"
        >
          <span className="font-[family-name:var(--font-display)] text-2xl font-semibold tracking-tight tabular-nums text-foreground">
            {totalSessions}
          </span>
          <span className="text-[0.6875rem] font-medium text-muted-foreground">
            {totalLabel}
          </span>
        </div>
      </div>

      <dl className="space-y-2">
        {segments.map((segment) => {
          const share =
            totalSessions > 0
              ? Math.round((segment.value / totalSessions) * 100)
              : 0;
          return (
            <div
              key={segment.id}
              className="flex items-center justify-between gap-2 rounded-md border border-border/70 bg-background/60 px-2.5 py-1.5 text-xs"
            >
              <dt className="flex min-w-0 items-center gap-2 text-foreground">
                <span
                  aria-hidden="true"
                  className="inline-block size-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: colorMap[segment.id] }}
                />
                <span className="font-medium leading-tight">
                  {segment.label}
                </span>
              </dt>
              <dd className="flex shrink-0 items-baseline gap-1 tabular-nums">
                <span className="font-semibold text-foreground">
                  {segment.value}
                </span>
                <span className="text-muted-foreground">({share}%)</span>
              </dd>
            </div>
          );
        })}
      </dl>
    </div>
  );
}

export function UnitActivityChart({
  units,
  activityLabels,
  sessionsAxisLabel,
  ariaLabel,
  emptyLabel,
}: {
  units: readonly LecturerUnitStat[];
  activityLabels: Record<ActivityType, string>;
  sessionsAxisLabel: string;
  ariaLabel: string;
  emptyLabel: string;
}) {
  const palette = useDashboardChartPalette();

  const topUnits = React.useMemo(
    () =>
      [...units]
        .filter((unit) => unit.sessionCount > 0)
        .sort((a, b) => b.sessionCount - a.sessionCount)
        .slice(0, 8),
    [units],
  );

  const tidyRows = React.useMemo(() => {
    return topUnits.flatMap((unit) => {
      const unitLabel = truncateLabel(unit.unitTitle, 24);
      return [
        {
          key: `${unit.unitSlug}|conversation`,
          unitSlug: unit.unitSlug,
          unitLabel,
          activity: 'conversation' as const,
          activityLabel: activityLabels.conversation,
          count: unit.conversationSessions,
        },
        {
          key: `${unit.unitSlug}|activity`,
          unitSlug: unit.unitSlug,
          unitLabel,
          activity: 'activity' as const,
          activityLabel: activityLabels.activity,
          count: unit.activitySessions,
        },
        {
          key: `${unit.unitSlug}|vocab_focus`,
          unitSlug: unit.unitSlug,
          unitLabel,
          activity: 'vocab_focus' as const,
          activityLabel: activityLabels.vocab_focus,
          count: unit.vocabFocusSessions,
        },
      ];
    });
  }, [topUnits, activityLabels]);

  const seriesOrder = React.useMemo(
    () => ACTIVITY_ORDER.map((type) => activityLabels[type]),
    [activityLabels],
  );

  const colorScale = React.useMemo(
    () =>
      scaleOrdinal<string, string>()
        .domain(seriesOrder)
        .range(ACTIVITY_ORDER.map((type) => palette.activities[type])),
    [seriesOrder, palette],
  );

  const definition = React.useMemo(() => {
    return defineChart({
      marks: [
        barX(tidyRows, {
          x: 'count',
          y: 'unitLabel',
          z: 'activity',
          color: 'activityLabel',
          key: 'key',
          layout: stack({ order: seriesOrder }),
          maxThickness: 26,
          radius: { end: 4, stack: 'each' },
        }),
      ],
      scales: {
        x: {
          scale: scaleLinear,
          nice: true,
          grid: true,
          axis: {
            label: sessionsAxisLabel,
            ticks: { format: formatIntegerTick },
          },
        },
        y: {
          scale: () => scaleBand<string>().padding(0.28),
        },
      },
      color: {
        scale: colorScale,
      },
      theme: {
        foreground: palette.foreground,
        muted: palette.muted,
        grid: palette.grid,
        background: 'transparent',
      },
      focus: 'group-y',
      tooltip,
    });
  }, [tidyRows, seriesOrder, colorScale, sessionsAxisLabel, palette]);

  if (topUnits.length === 0) {
    return (
      <div className="flex h-48 items-center justify-center rounded-md border border-dashed border-border px-4 text-center text-sm text-muted-foreground">
        {emptyLabel}
      </div>
    );
  }

  const height = Math.max(200, Math.min(340, topUnits.length * 42 + 64));

  return (
    <div className="space-y-3">
      <ActivityChartLegend labels={activityLabels} />
      <div className="w-full overflow-hidden">
        <Chart
          definition={definition}
          height={height}
          initialWidth={640}
          ariaLabel={ariaLabel}
        />
      </div>
    </div>
  );
}

interface ScoreChartRow {
  key: string;
  label: string;
  average: number;
  activityType: ActivityType;
  activityLabel: string;
  comparisonKey: string;
  eligibleCount: number;
  scaleMin: number;
  scaleMax: number;
}

function ScoreScaleSubplot({
  scaleLabel,
  scaleMin,
  scaleMax,
  rows,
  activityLabels,
  ariaLabel,
}: {
  scaleLabel: string;
  scaleMin: number;
  scaleMax: number;
  rows: readonly ScoreChartRow[];
  activityLabels: Record<ActivityType, string>;
  ariaLabel: string;
}) {
  const palette = useDashboardChartPalette();

  const seriesOrder = React.useMemo(
    () => ACTIVITY_ORDER.map((type) => activityLabels[type]),
    [activityLabels],
  );

  const colorScale = React.useMemo(
    () =>
      scaleOrdinal<string, string>()
        .domain(seriesOrder)
        .range(ACTIVITY_ORDER.map((type) => palette.activities[type])),
    [seriesOrder, palette],
  );

  const definition = React.useMemo(() => {
    return defineChart({
      marks: [
        barY(rows, {
          x: 'label',
          y: 'average',
          color: 'activityLabel',
          key: 'key',
          maxThickness: 42,
          radius: { end: 6 },
        }),
      ],
      scales: {
        x: {
          scale: () => scaleBand<string>().padding(0.32),
        },
        y: {
          scale: () => scaleLinear().domain([scaleMin, scaleMax]),
          grid: true,
          axis: {
            label: scaleLabel,
            ticks: { format: formatScoreTick },
          },
        },
      },
      color: {
        scale: colorScale,
      },
      theme: {
        foreground: palette.foreground,
        muted: palette.muted,
        grid: palette.grid,
        background: 'transparent',
      },
      tooltip,
    });
  }, [rows, scaleMin, scaleMax, scaleLabel, colorScale, palette]);

  return (
    <div className="space-y-1.5">
      <p className="text-xs font-medium text-muted-foreground">{scaleLabel}</p>
      <div className="w-full overflow-hidden">
        <Chart
          definition={definition}
          height={210}
          initialWidth={460}
          ariaLabel={`${ariaLabel} (${scaleLabel})`}
        />
      </div>
    </div>
  );
}

export function ScoreSeriesChart({
  activityStatistics,
  activityLabels,
  scalePrefix,
  practiceSuffix,
  ariaLabel,
  emptyLabel,
}: {
  activityStatistics: PilotStatistics;
  activityLabels: Record<ActivityType, string>;
  scalePrefix: string;
  practiceSuffix: string;
  ariaLabel: string;
  emptyLabel: string;
}) {
  const scaleGroups = React.useMemo(() => {
    const groups = new Map<
      string,
      { min: number; max: number; label: string; rows: ScoreChartRow[] }
    >();

    for (const item of activityStatistics.activities) {
      const seriesList: readonly ScoreSeries[] =
        item.statistics.aggregate?.scoreSeries ?? [];
      for (const series of seriesList) {
        if (series.averageScore === null || series.averageScore === undefined) {
          continue;
        }
        const average = Number(series.averageScore);
        const min = Number(series.scoreScale.minimum);
        const max = Number(series.scoreScale.maximum);
        if (
          !Number.isFinite(average) ||
          !Number.isFinite(min) ||
          !Number.isFinite(max)
        ) {
          continue;
        }
        const scaleKey = `${series.scoreScale.minimum}-${series.scoreScale.maximum}`;
        const existing = groups.get(scaleKey) ?? {
          min,
          max,
          label: `${scalePrefix} ${series.scoreScale.minimum}–${series.scoreScale.maximum}`,
          rows: [],
        };
        const parts = series.comparisonKey.split(':');
        const versionTag = parts[1] ?? '';
        const practiceTag = series.synthetic === true ? practiceSuffix : '';
        existing.rows.push({
          key: `${item.activityType}|${series.comparisonKey}`,
          label: `${activityLabels[item.activityType]}${versionTag ? ` · ${versionTag}` : ''}${practiceTag}`,
          average,
          activityType: item.activityType,
          activityLabel: activityLabels[item.activityType],
          comparisonKey: series.comparisonKey,
          eligibleCount: Number(series.eligibleCount),
          scaleMin: min,
          scaleMax: max,
        });
        groups.set(scaleKey, existing);
      }
    }

    return [...groups.entries()];
  }, [activityStatistics, activityLabels, scalePrefix, practiceSuffix]);

  if (scaleGroups.length === 0) {
    return (
      <div className="flex h-52 items-center justify-center rounded-md border border-dashed border-border px-4 text-center text-sm text-muted-foreground">
        {emptyLabel}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <ActivityChartLegend labels={activityLabels} />
      {scaleGroups.map(([scaleKey, group]) => (
        <ScoreScaleSubplot
          key={scaleKey}
          scaleLabel={group.label}
          scaleMin={group.min}
          scaleMax={group.max}
          rows={group.rows}
          activityLabels={activityLabels}
          ariaLabel={ariaLabel}
        />
      ))}
    </div>
  );
}

export function CefrDistributionChart({
  data,
  activityLabels,
  sessionsAxisLabel,
  ariaLabel,
  emptyLabel,
}: {
  data: readonly LecturerCefrBucket[];
  activityLabels: Record<ActivityType, string>;
  sessionsAxisLabel: string;
  ariaLabel: string;
  emptyLabel: string;
}) {
  const palette = useDashboardChartPalette();

  const tidyRows = React.useMemo(() => {
    if (data.length === 0) return [];
    const byLevel = new Map(data.map((bucket) => [bucket.cefrLevel, bucket]));
    return CEFR_LEVELS.flatMap((level) => {
      const bucket = byLevel.get(level);
      return [
        {
          key: `${level}|conversation`,
          level,
          activity: 'conversation' as const,
          activityLabel: activityLabels.conversation,
          count: bucket?.conversationCount ?? 0,
        },
        {
          key: `${level}|activity`,
          level,
          activity: 'activity' as const,
          activityLabel: activityLabels.activity,
          count: bucket?.activityCount ?? 0,
        },
        {
          key: `${level}|vocab_focus`,
          level,
          activity: 'vocab_focus' as const,
          activityLabel: activityLabels.vocab_focus,
          count: bucket?.vocabFocusCount ?? 0,
        },
      ];
    });
  }, [data, activityLabels]);

  const seriesOrder = React.useMemo(
    () => ACTIVITY_ORDER.map((type) => activityLabels[type]),
    [activityLabels],
  );

  const colorScale = React.useMemo(
    () =>
      scaleOrdinal<string, string>()
        .domain(seriesOrder)
        .range(ACTIVITY_ORDER.map((type) => palette.activities[type])),
    [seriesOrder, palette],
  );

  const definition = React.useMemo(() => {
    return defineChart({
      marks: [
        barY(tidyRows, {
          x: 'level',
          y: 'count',
          z: 'activity',
          color: 'activityLabel',
          key: 'key',
          layout: stack({ order: seriesOrder }),
          maxThickness: 38,
          radius: { end: 4, stack: 'each' },
        }),
      ],
      scales: {
        x: {
          scale: () => scaleBand<string>().padding(0.28),
        },
        y: {
          scale: scaleLinear,
          nice: true,
          grid: true,
          axis: {
            label: sessionsAxisLabel,
            ticks: { format: formatIntegerTick },
          },
        },
      },
      color: {
        scale: colorScale,
      },
      theme: {
        foreground: palette.foreground,
        muted: palette.muted,
        grid: palette.grid,
        background: 'transparent',
      },
      focus: 'group-x',
      tooltip,
    });
  }, [tidyRows, seriesOrder, colorScale, sessionsAxisLabel, palette]);

  if (data.length === 0) {
    return (
      <div className="flex h-52 items-center justify-center rounded-md border border-dashed border-border px-4 text-center text-sm text-muted-foreground">
        {emptyLabel}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <ActivityChartLegend labels={activityLabels} />
      <div className="w-full overflow-hidden">
        <Chart
          definition={definition}
          height={232}
          initialWidth={460}
          ariaLabel={ariaLabel}
        />
      </div>
    </div>
  );
}
