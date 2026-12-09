import type { components } from '@/contracts/generated/api-types';
import type {
  PrototypeResult,
  PrototypeScenario,
  PrototypeSession,
  PrototypeUnit,
} from './types';

type Schemas = components['schemas'];

export interface HistoryPageOptions {
  readonly nextCursor?: string | null;
}

export function toUnitPublicSummary(
  unit: PrototypeUnit,
): Schemas['UnitPublicSummary'] {
  return {
    slug: unit.slug,
    title: unit.title,
    summary: unit.summary,
  };
}

export function toUnitPublic(
  unit: PrototypeUnit,
  scenarios: readonly PrototypeScenario[],
): Schemas['UnitPublic'] {
  return {
    slug: unit.slug,
    title: unit.title,
    summary: unit.summary,
    objectives: [...unit.objectives],
    materials: unit.material,
    version: unit.version,
    scenarios: scenarios
      .filter(
        (scenario) =>
          scenario.unitSlug === unit.slug && scenario.status === 'published',
      )
      .map(toScenarioPublicSummary),
  };
}

export function toScenarioPublicSummary(
  scenario: PrototypeScenario,
): Schemas['ScenarioPublicSummary'] {
  return {
    slug: scenario.slug,
    title: scenario.title,
    summary: scenario.summary,
    activities: scenario.activities.map((activity) => ({
      activityType: activity.activityType,
      available: activity.available,
    })),
  };
}

export function toSessionSummary(
  session: PrototypeSession,
): Schemas['SessionSummary'] {
  return {
    status: {
      sessionSlug: session.canonicalSlug,
      activityType: session.activityType,
      interactionStatus: session.interactionStatus,
      endReason: session.endReason,
      assessmentStatus: session.assessmentStatus,
      feedbackStatus: session.feedbackStatus,
      stateRevision: session.stateRevision,
      startedAt: session.startedAt,
      endedAt: session.endedAt,
      createdAt: session.createdAt,
      updatedAt: session.updatedAt,
      pollAfterMs: session.pollAfterMs,
    },
    unitSlug: session.unitSlug,
    scenarioSlug: session.scenarioSlug,
    unitTitle: session.unitTitle,
    scenarioTitle: session.scenarioTitle,
    finalScore: session.finalScore,
  };
}

export function toHistoryPage(
  sessions: readonly PrototypeSession[],
  options: HistoryPageOptions = {},
): Schemas['HistoryPage'] {
  const nextCursor = options.nextCursor ?? null;
  return {
    items: sessions.map(toSessionSummary),
    pagination: {
      nextCursor,
      hasMore: nextCursor !== null,
    },
  };
}

export function toResultDetail(
  result: PrototypeResult,
): Schemas['ResultDetail'] {
  return {
    session: result.summary,
    versions: result.versions,
    assessment: result.assessment,
    speechMetrics: [...result.speechMetrics],
    activityQuestions: [...result.activityQuestions],
    vocabItems: [...result.vocabItems],
    provenance: result.provenance,
  };
}

export function toLecturerResultDetail(
  result: PrototypeResult,
): Schemas['LecturerResultDetail'] {
  return {
    studentSlug: result.studentCanonicalSlug,
    studentName: result.studentName,
    result: toResultDetail(result),
  };
}
