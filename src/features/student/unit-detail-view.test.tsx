import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import {
  PathnameContext,
  SearchParamsContext,
} from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import type { Profile, UnitPublic } from '@/contracts/dto';
import { StudentProtectedDashboard } from '@/features/application/student-protected-dashboard';
import { getStudentUiCopy } from './student-copy';
import {
  UnitDetailView,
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
});
