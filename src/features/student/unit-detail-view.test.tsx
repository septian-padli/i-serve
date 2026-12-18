import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import {
  PathnameContext,
  SearchParamsContext,
} from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import type { Profile, SessionSummary, UnitPublic } from '@/contracts/dto';
import { StudentProtectedDashboard } from '@/features/application/student-protected-dashboard';
import type { StudentLearningProjection } from './student-data';
import { getStudentUiCopy } from './student-copy';
import {
  UnitDetailView,
  resolveUnitDetailLatestAttemptDisplay,
  resolveUnitDetailLatestAttemptState,
  resolveUnitDetailProjection,
  type UnitDetailProjectionSnapshot,
} from './unit-detail-view';

const PROFILE: Profile = {
  slug: 'usr-unit-detail-test-student',
  name: 'Unit Detail Test',
  email: 'unit-detail-test@example.test',
  image: null,
  role: 'student',
  status: 'active',
  preferredLocale: 'en',
  preferredTheme: 'dark',
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-09T00:00:00Z',
};

const MOCK_APP_ROUTER = {
  back: () => {},
  forward: () => {},
  refresh: () => {},
  push: () => {},
  replace: () => {},
  prefetch: () => {},
  bfcacheId: 'test-bfcache',
};

const UNIT: UnitPublic = {
  slug: 'unit-detail-test',
  title: 'Unit Detail Test',
  summary: null,
  objectives: [],
  materials: { type: 'doc', content: [] },
  version: 1,
  scenarios: [
    {
      slug: 'scenario-a',
      title: 'Scenario A',
      summary: null,
      activities: [{ activityType: 'conversation', available: true }],
    },
  ],
};

describe('Unit Detail projection state resolution', () => {
  const readySnapshot: UnitDetailProjectionSnapshot = {
    unitSlug: 'unit-a',
    reloadNonce: 0,
    state: 'ready',
    data: {
      progressByUnit: {},
      unitAttemptSummaries: {},
      activities: [],
      truncated: false,
    },
  };

  test('uses data only when the snapshot matches the current unit and reload', () => {
    expect(resolveUnitDetailProjection(readySnapshot, 'unit-a', 0)).toEqual({
      state: 'ready',
      data: readySnapshot.data,
    });
    expect(resolveUnitDetailProjection(readySnapshot, 'unit-b', 0)).toEqual({
      state: 'loading',
      data: null,
    });
    expect(resolveUnitDetailProjection(readySnapshot, 'unit-a', 1)).toEqual({
      state: 'loading',
      data: null,
    });
  });

  test('distinguishes loading, failure, truncated and confirmed absence', () => {
    expect(
      resolveUnitDetailLatestAttemptState({
        projectionState: 'loading',
        truncated: false,
        hasLatestAttempt: false,
      }),
    ).toBe('loading');
    expect(
      resolveUnitDetailLatestAttemptState({
        projectionState: 'error',
        truncated: true,
        hasLatestAttempt: false,
      }),
    ).toBe('unavailable');
    expect(
      resolveUnitDetailLatestAttemptState({
        projectionState: 'ready',
        truncated: true,
        hasLatestAttempt: true,
      }),
    ).toBe('present');
    expect(
      resolveUnitDetailLatestAttemptState({
        projectionState: 'ready',
        truncated: true,
        hasLatestAttempt: false,
      }),
    ).toBe('incomplete');
    expect(
      resolveUnitDetailLatestAttemptState({
        projectionState: 'ready',
        truncated: false,
        hasLatestAttempt: false,
      }),
    ).toBe('empty');
  });

  test('never claims no attempts while the projection is loading', () => {
    const copy = getStudentUiCopy('en');
    const markup = renderToStaticMarkup(
      <AppRouterContext.Provider value={MOCK_APP_ROUTER}>
        <PathnameContext.Provider value="/app">
          <SearchParamsContext.Provider value={new URLSearchParams()}>
            <StudentProtectedDashboard profile={PROFILE} preferredLocale="en">
              <UnitDetailView unitSlug={UNIT.slug} initialUnit={UNIT} />
            </StudentProtectedDashboard>
          </SearchParamsContext.Provider>
        </PathnameContext.Provider>
      </AppRouterContext.Provider>,
    );
    expect(markup).toContain(copy.unitDetail.latestAttemptLoading);
    expect(markup).toContain(copy.unitDetail.progressLoading);
    expect(markup).not.toContain(copy.unitDetail.noAttemptsYet);
  });

  test('renders [SYNTHETIC] prefix as a separate badge while keeping clean heading text', () => {
    for (const locale of ['en', 'id'] as const) {
      const copy = getStudentUiCopy(locale);
      const markup = renderToStaticMarkup(
        <AppRouterContext.Provider value={MOCK_APP_ROUTER}>
          <PathnameContext.Provider value="/app/learning/handling-complaint">
            <SearchParamsContext.Provider value={new URLSearchParams()}>
              <StudentProtectedDashboard
                profile={PROFILE}
                preferredLocale={locale}
              >
                <UnitDetailView
                  unitSlug="handling-complaint"
                  initialUnit={{
                    ...UNIT,
                    slug: 'handling-complaint',
                    title: '[SYNTHETIC] Handling Complaint',
                  }}
                />
              </StudentProtectedDashboard>
            </SearchParamsContext.Provider>
          </PathnameContext.Provider>
        </AppRouterContext.Provider>,
      );

      expect(markup).not.toContain('[SYNTHETIC] Handling Complaint');
      expect(markup).toContain('>Handling Complaint<');
      expect(markup).toContain(copy.learning.syntheticBadgeLabel);
    }
  });

  test('renders collapsible objectives and materials sections with sticky desktop objectives', () => {
    const copy = getStudentUiCopy('id');
    const markup = renderToStaticMarkup(
      <AppRouterContext.Provider value={MOCK_APP_ROUTER}>
        <PathnameContext.Provider value="/app/learning/unit-detail-test">
          <SearchParamsContext.Provider value={new URLSearchParams()}>
            <StudentProtectedDashboard profile={PROFILE} preferredLocale="id">
              <UnitDetailView unitSlug={UNIT.slug} initialUnit={UNIT} />
            </StudentProtectedDashboard>
          </SearchParamsContext.Provider>
        </PathnameContext.Provider>
      </AppRouterContext.Provider>,
    );

    expect(markup).toContain('overflow-clip');
    expect(markup).toContain('lg:sticky lg:top-20');
    expect(markup).toContain(copy.unitDetail.objectivesTitle);
    expect(markup).toContain(copy.unitDetail.materialsTitle);
    expect(
      markup.match(/aria-expanded="true"/g)?.length,
    ).toBeGreaterThanOrEqual(2);
    expect(markup.match(/aria-controls="/g)?.length).toBeGreaterThanOrEqual(2);
  });

  function makeSessionSummary(
    overrides: Partial<SessionSummary['status']> & {
      activityType?: SessionSummary['status']['activityType'];
      finalScore?: string | null;
    },
  ): SessionSummary {
    return {
      status: {
        sessionSlug: overrides.sessionSlug ?? 'sess-001',
        activityType: overrides.activityType ?? 'conversation',
        interactionStatus: overrides.interactionStatus ?? 'finished',
        endReason:
          overrides.interactionStatus &&
          overrides.interactionStatus !== 'finished' &&
          overrides.interactionStatus !== 'failed' &&
          overrides.interactionStatus !== 'cancelled'
            ? null
            : (overrides.endReason ?? 'manual_finish'),
        assessmentStatus:
          overrides.assessmentStatus === undefined
            ? 'completed'
            : overrides.assessmentStatus,
        feedbackStatus:
          overrides.feedbackStatus === undefined
            ? 'completed'
            : overrides.feedbackStatus,
        stateRevision: '1',
        startedAt: '2026-12-01T00:00:00Z',
        endedAt:
          overrides.interactionStatus &&
          overrides.interactionStatus !== 'finished' &&
          overrides.interactionStatus !== 'failed' &&
          overrides.interactionStatus !== 'cancelled'
            ? null
            : '2026-12-01T00:05:00Z',
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-01T00:05:00Z',
        pollAfterMs: null,
      },
      unitSlug: UNIT.slug,
      scenarioSlug: 'scenario-a',
      unitTitle: UNIT.title,
      scenarioTitle: 'Scenario A',
      finalScore:
        overrides.finalScore === undefined ? '88' : overrides.finalScore,
    };
  }

  test('resolves one student-friendly outcome badge without double status badges', () => {
    const copyId = getStudentUiCopy('id').unitDetail;

    expect(
      resolveUnitDetailLatestAttemptDisplay(
        makeSessionSummary({
          interactionStatus: 'finished',
          assessmentStatus: 'completed',
          finalScore: '88',
        }),
        copyId,
      ),
    ).toEqual({
      badgeVariant: 'success',
      badgeLabel: 'Ternilai · 88',
      hint: null,
    });

    expect(
      resolveUnitDetailLatestAttemptDisplay(
        makeSessionSummary({
          interactionStatus: 'finished',
          assessmentStatus: 'pending',
          finalScore: null,
        }),
        copyId,
      ),
    ).toEqual({
      badgeVariant: 'warning',
      badgeLabel: 'Menunggu nilai',
      hint: copyId.latestAttemptHints.pending,
    });

    expect(
      resolveUnitDetailLatestAttemptDisplay(
        makeSessionSummary({
          interactionStatus: 'finished',
          assessmentStatus: 'withheld',
          finalScore: null,
        }),
        copyId,
      ),
    ).toEqual({
      badgeVariant: 'warning',
      badgeLabel: 'Tidak dapat dinilai',
      hint: copyId.latestAttemptHints.withheld,
    });

    expect(
      resolveUnitDetailLatestAttemptDisplay(
        makeSessionSummary({
          interactionStatus: 'cancelled',
          endReason: 'cancelled',
          assessmentStatus: 'not_applicable',
          finalScore: null,
        }),
        copyId,
      ),
    ).toEqual({
      badgeVariant: 'warning',
      badgeLabel: 'Dibatalkan',
      hint: null,
    });
  });

  test('renders single outcome badge, hint, and history detail link on UnitDetailView cards', () => {
    const copyId = getStudentUiCopy('id');
    const unitWithThreeModes: UnitPublic = {
      ...UNIT,
      scenarios: [
        {
          slug: 'scenario-a',
          title: 'Scenario A',
          summary: null,
          activities: [
            { activityType: 'conversation', available: true },
            { activityType: 'activity', available: true },
            { activityType: 'vocab_focus', available: true },
          ],
        },
      ],
    };

    const projection: StudentLearningProjection = {
      progressByUnit: {
        [UNIT.slug]: {
          status: 'ready',
          completedActivities: 3,
          totalActivities: 3,
          percent: 100,
        },
      },
      unitAttemptSummaries: {
        [UNIT.slug]: {
          sessionCount: 3,
          scoredCount: 1,
          withoutScoreCount: 2,
        },
      },
      activities: [
        {
          unitSlug: UNIT.slug,
          scenarioSlug: 'scenario-a',
          activityType: 'conversation',
          completed: true,
          latestAttempt: makeSessionSummary({
            sessionSlug: 'sess-pending',
            activityType: 'conversation',
            interactionStatus: 'finished',
            assessmentStatus: 'pending',
            finalScore: null,
          }),
        },
        {
          unitSlug: UNIT.slug,
          scenarioSlug: 'scenario-a',
          activityType: 'activity',
          completed: true,
          latestAttempt: makeSessionSummary({
            sessionSlug: 'sess-withheld',
            activityType: 'activity',
            interactionStatus: 'finished',
            assessmentStatus: 'withheld',
            finalScore: null,
          }),
        },
        {
          unitSlug: UNIT.slug,
          scenarioSlug: 'scenario-a',
          activityType: 'vocab_focus',
          completed: true,
          latestAttempt: makeSessionSummary({
            sessionSlug: 'sess-scored',
            activityType: 'vocab_focus',
            interactionStatus: 'finished',
            assessmentStatus: 'completed',
            finalScore: '92',
          }),
        },
      ],
      truncated: false,
    };

    const markup = renderToStaticMarkup(
      <AppRouterContext.Provider value={MOCK_APP_ROUTER}>
        <PathnameContext.Provider value="/app/learning/unit-detail-test">
          <SearchParamsContext.Provider value={new URLSearchParams()}>
            <StudentProtectedDashboard profile={PROFILE} preferredLocale="id">
              <UnitDetailView
                unitSlug={UNIT.slug}
                initialUnit={unitWithThreeModes}
                initialProjection={projection}
              />
            </StudentProtectedDashboard>
          </SearchParamsContext.Provider>
        </PathnameContext.Provider>
      </AppRouterContext.Provider>,
    );

    const scenariosMarkup = markup.slice(
      markup.indexOf(copyId.unitDetail.scenariosTitle),
    );
    expect(scenariosMarkup).toContain(
      copyId.unitDetail.latestAttemptStatuses.pending,
    );
    expect(scenariosMarkup).toContain(
      copyId.unitDetail.latestAttemptStatuses.withheld,
    );
    expect(scenariosMarkup).toContain('Ternilai · 92');
    expect(scenariosMarkup).toContain(
      copyId.unitDetail.latestAttemptHints.withheld,
    );
    expect(scenariosMarkup).toContain('/app/history/sess-withheld?locale=id');
    expect(scenariosMarkup).toContain(copyId.unitDetail.viewLatestResultAction);
    expect(scenariosMarkup).not.toContain('Ditahan (NE)');
    expect(scenariosMarkup).not.toContain('>Selesai<');
    expect(scenariosMarkup).toContain('/assets/images/meet-the-guest.webp');
    expect(scenariosMarkup).toContain('/assets/images/catch-the-point.webp');
    expect(scenariosMarkup).toContain('/assets/images/language-boost.webp');
    expect(scenariosMarkup).toContain('md:grid-cols-2 lg:grid-cols-3');
    expect(scenariosMarkup).toContain('md:col-span-2 lg:col-span-1');
  });
});
