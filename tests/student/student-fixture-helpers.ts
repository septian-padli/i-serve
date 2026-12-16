import { toUnitPublic } from '@/features/prototype';
import type {
  PrototypeResult,
  PrototypeScenario,
  PrototypeSession,
  PrototypeUnit,
} from '@/features/prototype';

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
