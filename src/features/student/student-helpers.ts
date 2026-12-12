import {
  toUnitPublic,
  type PrototypeResult,
  type PrototypeScenario,
  type PrototypeSession,
  type PrototypeUnit,
} from '@/features/prototype';
import type { StatusBadgeKind } from '@/components/patterns';
import type { UiLocale } from '@/lib/ui/types';

type PrototypeActivityType = PrototypeSession['activityType'];
type PrototypeActivityAvailability = PrototypeScenario['activities'][number];

export function findPublishedUnit(
  units: readonly PrototypeUnit[],
  unitSlug: string,
): PrototypeUnit | undefined {
  return units.find(
    (unit) => unit.slug === unitSlug && unit.status === 'published',
  );
}

export function findPublishedScenariosForUnit(
  scenarios: readonly PrototypeScenario[],
  unitSlug: string,
): PrototypeScenario[] {
  return scenarios.filter(
    (scenario) =>
      scenario.unitSlug === unitSlug && scenario.status === 'published',
  );
}

export function findPublishedScenarioInUnit(
  units: readonly PrototypeUnit[],
  scenarios: readonly PrototypeScenario[],
  unitSlug: string,
  scenarioSlug: string,
): { unit: PrototypeUnit; scenario: PrototypeScenario } | null {
  const unit = findPublishedUnit(units, unitSlug);
  if (!unit) return null;
  const scenario = scenarios.find(
    (item) =>
      item.slug === scenarioSlug &&
      item.unitSlug === unit.slug &&
      item.status === 'published',
  );
  if (!scenario) return null;
  return { unit, scenario };
}

export function getActivityAvailability(
  scenario: PrototypeScenario,
  activityType: PrototypeActivityType,
): PrototypeActivityAvailability | undefined {
  return scenario.activities.find((item) => item.activityType === activityType);
}

export function getPublishedUnitsWithPublicSummary(
  units: readonly PrototypeUnit[],
  scenarios: readonly PrototypeScenario[],
) {
  return units
    .filter((unit) => unit.status === 'published')
    .map((unit) => {
      const unitScenarios = findPublishedScenariosForUnit(scenarios, unit.slug);
      const publicUnit = toUnitPublic(unit, scenarios);
      const availableActivities = Array.from(
        new Set(
          publicUnit.scenarios.flatMap((scenario) =>
            scenario.activities
              .filter((activity) => activity.available)
              .map((activity) => activity.activityType),
          ),
        ),
      );
      return {
        unit,
        publicUnit,
        publishedScenarioCount: unitScenarios.length,
        availableActivities,
      };
    });
}

export function getOwnSessions(
  sessions: readonly PrototypeSession[],
  activeUserSlug: string | null,
): PrototypeSession[] {
  if (!activeUserSlug) return [];
  return sessions.filter((session) => session.ownerSlug === activeUserSlug);
}

export function findOwnSession(
  sessions: readonly PrototypeSession[],
  activeUserSlug: string | null,
  sessionSlug: string,
): PrototypeSession | undefined {
  if (!activeUserSlug) return undefined;
  return sessions.find(
    (session) =>
      session.slug === sessionSlug && session.ownerSlug === activeUserSlug,
  );
}

export function findOwnResult(
  results: readonly PrototypeResult[],
  activeUserSlug: string | null,
  sessionSlug: string,
): PrototypeResult | undefined {
  if (!activeUserSlug) return undefined;
  return results.find(
    (result) =>
      result.sessionSlug === sessionSlug &&
      result.studentSlug === activeUserSlug,
  );
}

export function summarizeSessions(sessions: readonly PrototypeSession[]) {
  let scored = 0;
  let pending = 0;
  let withheld = 0;
  let failedOrCancelled = 0;
  for (const session of sessions) {
    if (
      session.assessmentStatus === 'completed' &&
      session.finalScore !== null
    ) {
      scored += 1;
    }
    if (
      session.assessmentStatus === 'pending' ||
      session.assessmentStatus === 'processing'
    ) {
      pending += 1;
    } else if (session.assessmentStatus === 'withheld') {
      withheld += 1;
    }
    if (
      session.interactionStatus === 'failed' ||
      session.interactionStatus === 'cancelled' ||
      session.assessmentStatus === 'failed'
    ) {
      failedOrCancelled += 1;
    }
  }

  const total = sessions.length;

  return {
    total,
    scored,
    pendingOrWithheld: pending + withheld,
    failedOrCancelled,
    pending,
    withheld,
    withoutScore: total - scored,
  };
}

export function interactionStatusBadgeKind(
  status: PrototypeSession['interactionStatus'],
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
  status: PrototypeSession['assessmentStatus'],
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
  activityType: PrototypeActivityType,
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
