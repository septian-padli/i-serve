'use client';

import * as React from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/ui/cn';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { headingVariants } from '@/components/ui/typography';
import { SectionHeader } from './section-header';
import { resolveScoreBandTheme } from './result-detail-helpers';

export interface ActivityVisualTheme {
  accentColor: string;
  softBgClass: string;
  inkTextClass: string;
  indicatorClass: string;
  heroGlowStyle: React.CSSProperties;
}

export const ACTIVITY_VISUAL_THEME: Record<
  'conversation' | 'activity' | 'vocab_focus',
  ActivityVisualTheme
> = {
  conversation: {
    accentColor: 'var(--activity-conversation-ink)',
    softBgClass: 'bg-[var(--activity-conversation-soft)]',
    inkTextClass: 'text-[var(--activity-conversation-ink)]',
    indicatorClass: 'bg-[var(--activity-conversation-ink)]',
    heroGlowStyle: {
      background:
        'radial-gradient(ellipse 85% 60% at 15% 0%, var(--activity-conversation-soft), transparent 70%)',
    },
  },
  activity: {
    accentColor: 'var(--activity-ai-ink)',
    softBgClass: 'bg-[var(--activity-ai-soft)]',
    inkTextClass: 'text-[var(--activity-ai-ink)]',
    indicatorClass: 'bg-[var(--activity-ai-ink)]',
    heroGlowStyle: {
      background:
        'radial-gradient(ellipse 85% 60% at 15% 0%, var(--activity-ai-soft), transparent 70%)',
    },
  },
  vocab_focus: {
    accentColor: 'var(--activity-vocab-ink)',
    softBgClass: 'bg-[var(--activity-vocab-soft)]',
    inkTextClass: 'text-[var(--activity-vocab-ink)]',
    indicatorClass: 'bg-[var(--activity-vocab-ink)]',
    heroGlowStyle: {
      background:
        'radial-gradient(ellipse 85% 60% at 15% 0%, var(--activity-vocab-soft), transparent 70%)',
    },
  },
};

/**
 * Shared result card section that supports mobile-only collapsing or
 * always-collapsible toggle behavior with consistent header chrome.
 */
export function CollapsibleResultSection({
  title,
  badge,
  summaryHint,
  defaultMobileOpen = false,
  alwaysCollapsible = false,
  cardStyle,
  children,
}: {
  title: string;
  badge?: React.ReactNode;
  summaryHint?: string | number;
  defaultMobileOpen?: boolean;
  alwaysCollapsible?: boolean;
  cardStyle?: React.CSSProperties;
  children: React.ReactNode;
}) {
  const [isOpen, setIsOpen] = React.useState(defaultMobileOpen);
  const headingId = React.useId();
  const contentId = React.useId();

  return (
    <Card
      role="group"
      aria-label={title}
      className="overflow-clip"
      style={cardStyle}
    >
      <CardHeader
        className={cn('p-3.5 sm:px-6 sm:py-4', !alwaysCollapsible && 'lg:p-6')}
      >
        <h2 className={cn(!alwaysCollapsible && 'lg:hidden')}>
          <button
            type="button"
            aria-expanded={isOpen}
            aria-controls={contentId}
            onClick={() => setIsOpen((prev) => !prev)}
            className="group -mx-1.5 -my-1 flex min-h-11 w-[calc(100%+0.75rem)] cursor-pointer items-center justify-between gap-3 rounded-[var(--radius-control-soft)] px-1.5 py-1 text-left transition-colors hover:bg-muted/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2.5 gap-y-1.5">
              <span
                className={cn(
                  headingVariants({ role: 'section' }),
                  'text-balance',
                )}
              >
                {title}
              </span>
              {badge}
            </span>
            <span className="flex shrink-0 items-center gap-2">
              {summaryHint !== undefined ? (
                <span className="rounded-full border border-border bg-muted/60 px-2 py-0.5 text-xs font-medium tabular-nums text-muted-foreground">
                  {summaryHint}
                </span>
              ) : null}
              <ChevronDown
                aria-hidden="true"
                className={cn(
                  'size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-hover:text-foreground',
                  isOpen && 'rotate-180',
                )}
              />
            </span>
          </button>
        </h2>

        {!alwaysCollapsible ? (
          <SectionHeader
            id={headingId}
            title={title}
            badge={badge}
            headingLevel="h2"
            className="hidden lg:flex"
          />
        ) : null}
      </CardHeader>

      <CardContent
        id={contentId}
        className={cn(
          !isOpen && (alwaysCollapsible ? 'hidden' : 'hidden lg:block'),
          isOpen &&
            (alwaysCollapsible
              ? 'border-t border-border/60 pt-4'
              : 'border-t border-border/60 pt-4 lg:border-t-0 lg:pt-0'),
        )}
      >
        {children}
      </CardContent>
    </Card>
  );
}

/**
 * Radial 0-100 progress ring for the primary activity score.
 */
export function ScoreRadialRing({
  scoreText,
  numericScore,
  scaleSuffix,
  label,
  accentColor,
  emptyLabel,
}: {
  scoreText: string | null;
  numericScore: number | null;
  scaleSuffix: string;
  label: string;
  accentColor: string;
  emptyLabel: string;
}) {
  const size = 120;
  const strokeWidth = 9;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const pct =
    numericScore !== null && Number.isFinite(numericScore)
      ? Math.max(0, Math.min(100, numericScore))
      : 0;
  const dashOffset = circumference * (1 - pct / 100);
  const hasPositiveScore = numericScore !== null && numericScore > 0;
  const ringColor = resolveScoreBandTheme(numericScore)?.color ?? accentColor;

  return (
    <div className="flex flex-col items-center gap-2 text-center">
      <div
        className="relative flex shrink-0 items-center justify-center"
        style={{ width: size, height: size }}
      >
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          aria-hidden="true"
          className="-rotate-90"
        >
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth={strokeWidth}
            className="text-border/75"
          />
          {numericScore !== null ? (
            <circle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke={hasPositiveScore ? ringColor : 'currentColor'}
              strokeWidth={strokeWidth}
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              className={cn(
                'transition-[stroke-dashoffset] duration-500 ease-out',
                !hasPositiveScore && 'text-muted-foreground/50',
              )}
            />
          ) : null}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center px-3 text-center">
          <span
            className={
              scoreText !== null
                ? 'text-2xl font-bold leading-none tracking-tight tabular-nums text-foreground'
                : 'text-xs font-semibold leading-tight text-muted-foreground'
            }
          >
            {scoreText ?? emptyLabel}
          </span>
          {scoreText !== null ? (
            <span className="mt-1 text-[11px] font-medium tabular-nums text-muted-foreground">
              {scaleSuffix}
            </span>
          ) : null}
        </div>
      </div>

      <p className="text-xs font-medium text-muted-foreground">{label}</p>
    </div>
  );
}

export interface RadarDatum {
  key: string;
  label: string;
  value: number | null;
  displayValue: string;
  isStrongest?: boolean;
}

function wrapAxisLabel(label: string): string[] {
  const words = label.trim().split(/\s+/);
  if (words.length <= 1) return [label];

  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (next.length <= 15 || current === '') {
      current = next;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);

  if (lines.length <= 2) return lines;
  return [lines[0]!, `${lines[1]!.slice(0, 12)}...`];
}

/**
 * Responsive SVG radar chart for multi-criterion rubric scores.
 */
export function RubricRadarChart({
  data,
  scaleMax,
  overallScorePercent,
  accentColor,
  ariaLabel,
}: {
  data: RadarDatum[];
  scaleMax: number;
  overallScorePercent?: number | null;
  accentColor: string;
  ariaLabel: string;
}) {
  const width = 380;
  const height = 304;
  const cx = width / 2;
  const cy = height / 2 + 2;
  const radius = 78;
  const labelRadius = 100;
  const count = data.length;
  const safeMax = scaleMax > 0 ? scaleMax : 6;
  const ringRatios = safeMax === 6 ? [2 / 6, 4 / 6, 1] : [0.33, 0.66, 1];

  const ratedPercentages = data
    .map((item) =>
      item.value !== null && Number.isFinite(item.value)
        ? Math.max(0, Math.min(100, (item.value / safeMax) * 100))
        : null,
    )
    .filter((v): v is number => v !== null);

  const computedMeanPercent =
    overallScorePercent !== undefined && overallScorePercent !== null
      ? overallScorePercent
      : ratedPercentages.length > 0
        ? ratedPercentages.reduce((sum, n) => sum + n, 0) /
          ratedPercentages.length
        : null;

  const polygonColor =
    resolveScoreBandTheme(computedMeanPercent)?.color ?? accentColor;

  const pointAt = (index: number, ratio: number, r = radius) => {
    const angle = -Math.PI / 2 + (index * 2 * Math.PI) / count;
    return {
      x: cx + Math.cos(angle) * r * ratio,
      y: cy + Math.sin(angle) * r * ratio,
      cos: Math.cos(angle),
      sin: Math.sin(angle),
    };
  };

  const polygonPoints = data
    .map((item, idx) => {
      const ratio =
        item.value !== null && Number.isFinite(item.value)
          ? Math.max(0, Math.min(1, item.value / safeMax))
          : 0;
      const pt = pointAt(idx, ratio);
      return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <div className="flex flex-col items-center justify-center rounded-[var(--radius-card)] border border-border/70 bg-muted/20 p-3">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={ariaLabel}
        className="h-auto w-full max-w-[360px] select-none overflow-visible"
      >
        <title>{ariaLabel}</title>

        {ringRatios.map((ratio, idx) => {
          const pts = Array.from({ length: count }, (_, i) => {
            const p = pointAt(i, ratio);
            return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
          }).join(' ');
          return (
            <polygon
              key={idx}
              points={pts}
              fill="none"
              stroke="currentColor"
              strokeWidth={idx === ringRatios.length - 1 ? 1.25 : 1}
              strokeDasharray={idx < ringRatios.length - 1 ? '3 3' : undefined}
              className="text-border"
            />
          );
        })}

        {data.map((item, idx) => {
          const outer = pointAt(idx, 1);
          return (
            <line
              key={item.key}
              x1={cx}
              y1={cy}
              x2={outer.x}
              y2={outer.y}
              stroke="currentColor"
              strokeWidth={1}
              className="text-border/80"
            />
          );
        })}

        <polygon
          points={polygonPoints}
          fill={polygonColor}
          fillOpacity={0.22}
          stroke={polygonColor}
          strokeWidth={2}
          strokeLinejoin="round"
        />

        {data.map((item, idx) => {
          const itemPercent =
            item.value !== null && Number.isFinite(item.value)
              ? Math.max(0, Math.min(100, (item.value / safeMax) * 100))
              : null;
          const ratio = itemPercent !== null ? itemPercent / 100 : 0;
          const pointColor =
            resolveScoreBandTheme(itemPercent)?.color ?? polygonColor;
          const pt = pointAt(idx, ratio);
          const labelPos = pointAt(idx, 1, labelRadius);
          const anchor =
            Math.abs(labelPos.cos) < 0.22
              ? 'middle'
              : labelPos.cos > 0
                ? 'start'
                : 'end';
          const lines = wrapAxisLabel(item.label);
          const baseDy =
            labelPos.sin < -0.55
              ? -((lines.length - 1) * 12) - 4
              : labelPos.sin > 0.55
                ? 8
                : -((lines.length - 1) * 6);

          return (
            <g key={item.key}>
              {item.isStrongest ? (
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={7}
                  fill={pointColor}
                  fillOpacity={0.24}
                />
              ) : null}
              <circle
                cx={pt.x}
                cy={pt.y}
                r={item.isStrongest ? 4.4 : 3.6}
                fill={pointColor}
                stroke="var(--card)"
                strokeWidth={1.5}
              />
              <text
                x={labelPos.x}
                y={labelPos.y + baseDy}
                textAnchor={anchor}
                className="fill-muted-foreground text-[10.5px] font-medium"
              >
                {lines.map((line, lineIdx) => (
                  <tspan
                    key={lineIdx}
                    x={labelPos.x}
                    dy={lineIdx === 0 ? 0 : 12}
                  >
                    {line}
                  </tspan>
                ))}
                <tspan
                  x={labelPos.x}
                  dy={13}
                  style={{ fill: pointColor }}
                  className="text-[10.5px] font-semibold tabular-nums"
                >
                  {item.displayValue}
                </tspan>
              </text>
            </g>
          );
        })}
      </svg>

      <div className="mt-2 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-t border-border/60 pt-2.5 text-[11px] tabular-nums text-muted-foreground">
        {[
          { label: '< 35%', color: 'var(--destructive)' },
          { label: '35-54%', color: 'var(--warning)' },
          { label: '55-74%', color: 'var(--info)' },
          { label: '>= 75%', color: 'var(--success)' },
        ].map((band) => (
          <span key={band.label} className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="size-2 rounded-full"
              style={{ backgroundColor: band.color }}
            />
            <span>{band.label}</span>
          </span>
        ))}
      </div>
    </div>
  );
}
