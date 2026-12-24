'use client';

import * as React from 'react';
import { barX, defineChart, stack } from '@tanstack/charts';
import { Chart } from '@tanstack/charts/react';
import { scaleBand } from '@tanstack/charts/scales/band';
import { scaleLinear } from '@tanstack/charts/scales/linear';
import { scaleOrdinal } from '@tanstack/charts/scales/ordinal';
import { tooltip } from '@tanstack/charts/tooltip';
import { Card } from '@/components/ui/card';
import { useDashboardChartPalette } from '@/features/dashboard/chart-theme';

export interface HistoryOutcomeChartProps {
  total: number;
  scored: number;
  pendingOrWithheld: number;
  failedOrCancelled: number;
  title: string;
  ariaLabel: string;
  labels: {
    scored: string;
    pendingOrWithheld: string;
    failedOrCancelled: string;
    inProgress: string;
  };
}

type SegmentId =
  'scored' | 'pendingOrWithheld' | 'failedOrCancelled' | 'inProgress';

interface OutcomeBarSegment {
  id: SegmentId;
  row: string;
  label: string;
  value: number;
  color: string;
}

/**
 * Compact horizontal stacked proportion bar built with TanStack Charts using
 * `globals.css` theme tokens to visualize filtered history outcomes without
 * displacing the session table below.
 */
export function HistoryOutcomeChart({
  total,
  scored,
  pendingOrWithheld,
  failedOrCancelled,
  title,
  ariaLabel,
  labels,
}: HistoryOutcomeChartProps) {
  const palette = useDashboardChartPalette();

  const legendSegments = React.useMemo<OutcomeBarSegment[]>(() => {
    const accounted = scored + pendingOrWithheld + failedOrCancelled;
    const inProgress = Math.max(0, total - accounted);

    const base: OutcomeBarSegment[] = [
      {
        id: 'scored',
        row: ariaLabel,
        label: labels.scored,
        value: scored,
        color: palette.statuses.scored,
      },
      {
        id: 'pendingOrWithheld',
        row: ariaLabel,
        label: labels.pendingOrWithheld,
        value: pendingOrWithheld,
        color: palette.statuses.withheld,
      },
      {
        id: 'failedOrCancelled',
        row: ariaLabel,
        label: labels.failedOrCancelled,
        value: failedOrCancelled,
        color: palette.statuses.otherUnscored,
      },
    ];

    if (inProgress > 0) {
      base.push({
        id: 'inProgress',
        row: ariaLabel,
        label: labels.inProgress,
        value: inProgress,
        color: palette.statuses.pending,
      });
    }

    return base;
  }, [
    total,
    scored,
    pendingOrWithheld,
    failedOrCancelled,
    ariaLabel,
    labels,
    palette,
  ]);

  const activeSegments = React.useMemo(
    () => legendSegments.filter((segment) => segment.value > 0),
    [legendSegments],
  );

  const definition = React.useMemo(() => {
    const seriesOrder = activeSegments.map((segment) => segment.label);
    const colorScale = scaleOrdinal<string, string>()
      .domain(seriesOrder)
      .range(activeSegments.map((segment) => segment.color));

    return defineChart({
      marks: [
        barX(activeSegments, {
          x: 'value',
          y: 'row',
          z: 'label',
          color: 'label',
          key: 'id',
          layout: stack({ order: seriesOrder }),
          maxThickness: 20,
          radius: 4,
        }),
      ],
      scales: {
        x: {
          scale: scaleLinear,
          nice: false,
          grid: false,
          axis: false,
        },
        y: {
          scale: () => scaleBand<string>().padding(0.08),
          axis: false,
        },
      },
      guides: false,
      margin: { top: 2, right: 2, bottom: 2, left: 2 },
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
  }, [activeSegments, palette]);

  if (total <= 0 || activeSegments.length === 0) {
    return null;
  }

  return (
    <Card
      variant="subtle"
      className="border-border bg-card/80 p-3.5 sm:px-4 sm:py-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="text-xs font-semibold text-foreground">{title}</p>
        <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
          {legendSegments.map((segment) => {
            const share =
              total > 0 ? Math.round((segment.value / total) * 100) : 0;
            return (
              <li key={segment.id} className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="inline-block size-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: segment.color }}
                />
                <span>{segment.label}:</span>
                <span className="font-semibold tabular-nums text-foreground">
                  {segment.value}
                </span>
                <span className="tabular-nums">({share}%)</span>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="mt-2.5 w-full">
        <Chart
          definition={definition}
          height={28}
          initialWidth={640}
          ariaLabel={ariaLabel}
        />
      </div>
    </Card>
  );
}
