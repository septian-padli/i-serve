import type { StatusBadgeKind } from '@/components/patterns';
import type {
  ActivityType,
  AssessmentStatus,
  InteractionStatus,
} from '@/contracts/dto';
import type { UiLocale } from '@/lib/ui/types';

export function interactionStatusBadgeKind(
  status: InteractionStatus,
): StatusBadgeKind {
  switch (status) {
    case 'finished':
      return 'finished';
    case 'active':
    case 'created':
      return 'in_progress';
    case 'interrupted':
      return 'interrupted';
    case 'failed':
      return 'failed';
    case 'cancelled':
      return 'cancelled';
  }
}

export function assessmentStatusBadgeKind(
  status: AssessmentStatus | null,
): StatusBadgeKind {
  switch (status) {
    case 'completed':
      return 'completed';
    case 'pending':
      return 'pending';
    case 'processing':
      return 'processing';
    case 'withheld':
      return 'withheld';
    case 'failed':
      return 'failed';
    case 'not_applicable':
    case null:
      return 'unavailable';
  }
}

export function activityHref(
  unitSlug: string,
  scenarioSlug: string,
  activityType: ActivityType,
): string {
  switch (activityType) {
    case 'conversation':
      return `/app/learning/${unitSlug}/${scenarioSlug}/conversation`;
    case 'activity':
      return `/app/learning/${unitSlug}/${scenarioSlug}/activity`;
    case 'vocab_focus':
      return `/app/learning/${unitSlug}/${scenarioSlug}/vocab-focus`;
  }
}

type RelativeUnit =
  'second' | 'minute' | 'hour' | 'day' | 'week' | 'month' | 'year';

/**
 * Formats an ISO timestamp as a relative label ("2 days ago") in the active UI
 * locale. Returns null when the timestamp cannot be parsed so callers can fall
 * back to the absolute UTC timestamp without inventing a value.
 */
export function formatRelativeTimestamp(
  isoTimestamp: string,
  locale: UiLocale,
  now: Date = new Date(),
): string | null {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  const diffSeconds = Math.round((date.getTime() - now.getTime()) / 1000);
  const absSeconds = Math.abs(diffSeconds);

  let unit: RelativeUnit = 'second';
  let divisor = 1;
  if (absSeconds >= 365 * 24 * 3600) {
    unit = 'year';
    divisor = 365 * 24 * 3600;
  } else if (absSeconds >= 30 * 24 * 3600) {
    unit = 'month';
    divisor = 30 * 24 * 3600;
  } else if (absSeconds >= 7 * 24 * 3600) {
    unit = 'week';
    divisor = 7 * 24 * 3600;
  } else if (absSeconds >= 24 * 3600) {
    unit = 'day';
    divisor = 24 * 3600;
  } else if (absSeconds >= 3600) {
    unit = 'hour';
    divisor = 3600;
  } else if (absSeconds >= 60) {
    unit = 'minute';
    divisor = 60;
  }

  const value = Math.round(diffSeconds / divisor);
  const formatter = new Intl.RelativeTimeFormat(locale === 'id' ? 'id' : 'en', {
    numeric: 'auto',
  });
  return formatter.format(value, unit);
}

/**
 * Formats an ISO timestamp as a deterministic date in Asia/Jakarta time.
 */
export function formatStudentDate(
  isoTimestamp: string,
  locale: UiLocale,
): string {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) {
    return isoTimestamp;
  }
  return new Intl.DateTimeFormat(locale === 'id' ? 'id-ID' : 'en-US', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  }).format(date);
}

/**
 * Formats an ISO timestamp with WIB time in Asia/Jakarta time so students
 * never see raw UTC offsets.
 */
export function formatStudentDateTime(
  isoTimestamp: string,
  locale: UiLocale,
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
      timeZone: 'Asia/Jakarta',
    },
  ).format(date);
  return `${formatted} WIB`;
}
