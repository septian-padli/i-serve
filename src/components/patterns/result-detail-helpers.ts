import type { Assessment, SpeechEvidenceView } from '@/contracts/dto';
import type { UiLocale } from '@/lib/ui/types';
import { TIME_ZONE_LABELS, type TimeZone } from '@/lib/time-zone';

/**
 * Formats numeric decimal strings from assessments cleanly (up to 3 decimals),
 * stripping noisy trailing precision like 60.833333333333 while keeping 0 exact.
 */
export function formatResultScore(rawScore: string | null): string | null {
  if (rawScore === null || rawScore.trim() === '') return null;
  const parsed = Number(rawScore);
  if (!Number.isFinite(parsed)) return null;
  const rounded = Math.round(parsed * 1000) / 1000;
  return Number.isInteger(rounded)
    ? String(rounded)
    : Number(rounded.toFixed(3)).toString();
}

/**
 * Formats an ISO timestamp in the viewer's account time zone for deterministic
 * SSR/client display in the active UI locale.
 */
export function formatLocalDateTime(
  isoTimestamp: string,
  locale: UiLocale,
  timeZone: TimeZone,
): string {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) {
    return isoTimestamp;
  }
  const formatted = new Intl.DateTimeFormat(
    locale === 'id' ? 'id-ID' : 'en-US',
    {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone,
    },
  ).format(date);
  return `${formatted} ${TIME_ZONE_LABELS[timeZone]}`;
}

/**
 * Formats elapsed session duration from ISO timestamps in the active UI locale.
 */
export function formatSessionDuration(
  startedAt: string | null,
  endedAt: string | null,
  locale: UiLocale,
): string | null {
  if (!startedAt || !endedAt) return null;
  const startMs = new Date(startedAt).getTime();
  const endMs = new Date(endedAt).getTime();
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < startMs) {
    return null;
  }

  const totalSeconds = Math.round((endMs - startMs) / 1000);
  if (totalSeconds < 1) {
    return locale === 'id' ? '< 1 dtk' : '< 1s';
  }
  if (totalSeconds < 60) {
    return locale === 'id' ? `${totalSeconds} dtk` : `${totalSeconds}s`;
  }

  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) {
    return locale === 'id'
      ? minutes > 0
        ? `${hours} j ${minutes} mnt`
        : `${hours} j`
      : minutes > 0
        ? `${hours}h ${minutes}m`
        : `${hours}h`;
  }

  return locale === 'id'
    ? seconds > 0
      ? `${minutes} mnt ${seconds} dtk`
      : `${minutes} mnt`
    : seconds > 0
      ? `${minutes}m ${seconds}s`
      : `${minutes}m`;
}

/**
 * Determines the rubric criterion rating scale max from verified assessment fields.
 */
export function resolveRubricScaleMax(
  dimensions: Assessment['dimensions'],
  assessment: Assessment | null,
): number {
  const numericRatings = dimensions
    .map((d) => (d.rating !== null ? Number(d.rating) : Number.NaN))
    .filter((n) => Number.isFinite(n));

  const maxObserved =
    numericRatings.length > 0 ? Math.max(...numericRatings) : 0;

  if (assessment?.cefrLevel !== null || assessment?.weightedMean !== null) {
    return Math.max(6, Math.ceil(maxObserved));
  }
  if (maxObserved <= 6) return 6;
  if (maxObserved <= 10) return 10;
  return Math.max(100, Math.ceil(maxObserved));
}

export interface RubricHighlightKeys {
  strongestKey: string | null;
  focusKey: string | null;
}

/**
 * Identifies the highest and lowest rated rubric criterion when variance exists.
 */
export function analyzeRubricHighlights(
  dimensions: Assessment['dimensions'],
): RubricHighlightKeys {
  const rated = dimensions
    .map((d) => ({
      key: d.criterionKey,
      value:
        d.evidenceStatus === 'rated' && d.rating !== null
          ? Number(d.rating)
          : Number.NaN,
    }))
    .filter((item) => Number.isFinite(item.value));

  if (rated.length < 2) {
    return { strongestKey: null, focusKey: null };
  }

  const maxVal = Math.max(...rated.map((r) => r.value));
  const minVal = Math.min(...rated.map((r) => r.value));
  if (maxVal === minVal) {
    return { strongestKey: null, focusKey: null };
  }

  const strongest = rated.find((r) => r.value === maxVal) ?? null;
  const focus = rated.find((r) => r.value === minVal) ?? null;
  return {
    strongestKey: strongest?.key ?? null,
    focusKey: focus?.key ?? null,
  };
}

export type ScoreColorTier = 'low' | 'mid' | 'good' | 'high';

export interface ScoreBandTheme {
  tier: ScoreColorTier;
  color: string;
}

/**
 * Maps a 0..100 score percentage to existing semantic color tokens from globals.css:
 * < 35%: destructive (red), 35-54%: warning (amber), 55-74%: info (blue), >= 75%: success (green).
 */
export function resolveScoreBandTheme(
  percent: number | null,
): ScoreBandTheme | null {
  if (percent === null || !Number.isFinite(percent)) return null;
  const clamped = Math.max(0, Math.min(100, percent));
  if (clamped >= 75) {
    return { tier: 'high', color: 'var(--success)' };
  }
  if (clamped >= 55) {
    return { tier: 'good', color: 'var(--info)' };
  }
  if (clamped >= 35) {
    return { tier: 'mid', color: 'var(--warning)' };
  }
  return { tier: 'low', color: 'var(--destructive)' };
}

export interface SpeechMetricsSummary {
  totalSegments: number;
  scoredSegments: number;
  accuracy: number | null;
  fluency: number | null;
  completeness: number | null;
  pronunciation: number | null;
  prosody: number | null;
}

function averageScore(values: Array<string | null | undefined>): number | null {
  const nums = values
    .map((v) =>
      v !== null && v !== undefined && v.trim() !== '' ? Number(v) : Number.NaN,
    )
    .filter((n) => Number.isFinite(n));
  if (nums.length === 0) return null;
  const mean = nums.reduce((acc, n) => acc + n, 0) / nums.length;
  return Math.round(mean * 10) / 10;
}

/**
 * Aggregates speech evidence segments into average sub-scores for overview display.
 */
export function summarizeSpeechMetrics(
  speechMetrics: SpeechEvidenceView[],
): SpeechMetricsSummary {
  const withMetrics = speechMetrics.filter((item) => item.metrics !== null);
  return {
    totalSegments: speechMetrics.length,
    scoredSegments: withMetrics.length,
    accuracy: averageScore(withMetrics.map((s) => s.metrics?.accuracyScore)),
    fluency: averageScore(withMetrics.map((s) => s.metrics?.fluencyScore)),
    completeness: averageScore(
      withMetrics.map((s) => s.metrics?.completenessScore),
    ),
    pronunciation: averageScore(
      withMetrics.map((s) => s.metrics?.pronunciationScore),
    ),
    prosody: averageScore(withMetrics.map((s) => s.metrics?.prosodyScore)),
  };
}
