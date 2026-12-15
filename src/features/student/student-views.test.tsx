import { describe, expect, test } from 'bun:test';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderToStaticMarkup } from 'react-dom/server';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import {
  PathnameContext,
  SearchParamsContext,
} from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { StudentProtectedDashboard } from '@/features/application/student-protected-dashboard';
import { StudentDashboard } from '@/features/dashboard';
import {
  PROTOTYPE_FIXTURES,
  PROTOTYPE_SLUGS,
  toHistoryPage,
  toResultDetail,
  toSessionSummary,
  toUnitPublic,
} from '@/features/prototype';
import { buildStudentDashboardData } from './student-data';
import type { ScenarioPublic } from '@/contracts/dto';
import type { Profile } from '@/contracts/dto/profile';
import {
  ActivityPractice,
  ConversationPractice,
  HistoryList,
  LearningCatalog,
  ResultDetailView,
  StudentSettingsView,
  UnitDetailView,
  VocabFocusPractice,
} from './index';
import { getStudentUiCopy } from './student-copy';
import {
  findOwnResult,
  findOwnSession,
  findPublishedScenarioInUnit,
  findPublishedUnit,
  getOwnSessions,
  summarizeSessions,
} from '../../../tests/student/student-fixture-helpers';

const sourceDir = dirname(fileURLToPath(import.meta.url));

const SYNTHETIC_PROFILE: Profile = {
  slug: 'usr-demo-student-synthetic-1',
  name: 'Student Test',
  email: 'student-test@example.test',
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

function renderWithStudentShell(
  node: React.ReactNode,
  locale: 'en' | 'id' = 'en',
) {
  return renderToStaticMarkup(
    <AppRouterContext.Provider value={MOCK_APP_ROUTER}>
      <PathnameContext.Provider value="/app">
        <SearchParamsContext.Provider value={new URLSearchParams()}>
          <StudentProtectedDashboard
            profile={SYNTHETIC_PROFILE}
            preferredLocale={locale}
          >
            {node}
          </StudentProtectedDashboard>
        </SearchParamsContext.Provider>
      </PathnameContext.Provider>
    </AppRouterContext.Provider>,
  );
}

describe('student helpers and slug boundaries', () => {
  test('only published units and matching published scenarios resolve', () => {
    const unit = findPublishedUnit(
      PROTOTYPE_FIXTURES.units,
      PROTOTYPE_SLUGS.units.telephoneCourtesy,
    );
    expect(unit?.slug).toBe('telephone-courtesy');
    expect(
      findPublishedUnit(PROTOTYPE_FIXTURES.units, PROTOTYPE_SLUGS.invalid.unit),
    ).toBeUndefined();

    // Valid published parent + scenario
    expect(
      findPublishedScenarioInUnit(
        PROTOTYPE_FIXTURES.units,
        PROTOTYPE_FIXTURES.scenarios,
        PROTOTYPE_SLUGS.units.telephoneCourtesy,
        PROTOTYPE_SLUGS.scenarios.reservationCall,
      )?.scenario.slug,
    ).toBe('reservation-call');

    // Mismatched parent unit rejects valid scenario slug
    expect(
      findPublishedScenarioInUnit(
        PROTOTYPE_FIXTURES.units,
        PROTOTYPE_FIXTURES.scenarios,
        PROTOTYPE_SLUGS.units.menuTalk,
        PROTOTYPE_SLUGS.scenarios.reservationCall,
      ),
    ).toBeNull();

    // Draft and disabled scenarios are hidden from student routes
    expect(
      findPublishedScenarioInUnit(
        PROTOTYPE_FIXTURES.units,
        PROTOTYPE_FIXTURES.scenarios,
        PROTOTYPE_SLUGS.units.menuTalk,
        PROTOTYPE_SLUGS.scenarios.orderTaking,
      ),
    ).toBeNull();
    expect(
      findPublishedScenarioInUnit(
        PROTOTYPE_FIXTURES.units,
        PROTOTYPE_FIXTURES.scenarios,
        PROTOTYPE_SLUGS.units.menuTalk,
        PROTOTYPE_SLUGS.scenarios.roomService,
      ),
    ).toBeNull();
  });

  test('session ownership and statistics keep zero distinct from null', () => {
    const own = getOwnSessions(
      PROTOTYPE_FIXTURES.sessions,
      PROTOTYPE_SLUGS.users.student,
    );
    expect(own).toHaveLength(7);
    expect(
      getOwnSessions(
        PROTOTYPE_FIXTURES.sessions,
        PROTOTYPE_SLUGS.users.student2,
      ),
    ).toHaveLength(0);

    expect(
      findOwnSession(
        PROTOTYPE_FIXTURES.sessions,
        PROTOTYPE_SLUGS.users.student,
        PROTOTYPE_SLUGS.sessions.zero,
      )?.finalScore,
    ).toBe('0');
    expect(
      findOwnResult(
        PROTOTYPE_FIXTURES.results,
        PROTOTYPE_SLUGS.users.student2,
        PROTOTYPE_SLUGS.sessions.conversation,
      ),
    ).toBeUndefined();

    const summary = summarizeSessions(own);
    expect(summary).toEqual({
      total: 7,
      scored: 3,
      pendingOrWithheld: 2,
      failedOrCancelled: 2,
      pending: 1,
      withheld: 1,
      withoutScore: 4,
    });
  });
});

describe('student routes SSR rendering and boundaries', () => {
  test('renders S01-S09 valid and invalid slug views in EN and ID', () => {
    for (const locale of ['en', 'id'] as const) {
      const dashboardUnits = PROTOTYPE_FIXTURES.units
        .filter((u) => u.status === 'published')
        .map((u) => toUnitPublic(u, PROTOTYPE_FIXTURES.scenarios));
      const dashboardSessions = PROTOTYPE_FIXTURES.sessions
        .filter(
          (session) => session.ownerSlug === PROTOTYPE_SLUGS.users.student,
        )
        .map(toSessionSummary);
      const dashboardData = buildStudentDashboardData({
        locale,
        units: dashboardUnits,
        sessions: dashboardSessions,
        activityStatistics: [],
        states: {
          learning: 'ready',
          history: 'ready',
          statistics: 'ready',
        },
      });
      const home = renderWithStudentShell(
        <StudentDashboard
          profile={SYNTHETIC_PROFILE}
          locale={locale}
          data={dashboardData}
        />,
        locale,
      );
      expect(home).toContain('Student Test');
      expect(home).toContain('Telephone Courtesy');

      const publishedUnits = PROTOTYPE_FIXTURES.units
        .filter((u) => u.status === 'published')
        .map((u) => toUnitPublic(u, PROTOTYPE_FIXTURES.scenarios));
      const reservationScenarioFixture = PROTOTYPE_FIXTURES.scenarios.find(
        (s) => s.slug === PROTOTYPE_SLUGS.scenarios.reservationCall,
      )!;
      const reservationUnitFixture = publishedUnits.find(
        (u) => u.slug === PROTOTYPE_SLUGS.units.telephoneCourtesy,
      )!;
      const reservationScenarioPublic: ScenarioPublic = {
        slug: reservationScenarioFixture.slug,
        unitSlug: reservationUnitFixture.slug,
        title: reservationScenarioFixture.title,
        summary: null,
        objectives: reservationUnitFixture.objectives,
        context: {
          brief: reservationScenarioFixture.context,
        },
        materials: null,
        version: 1,
        activities: reservationScenarioFixture.activities.map((a) => ({
          activityType: a.activityType,
          available: a.available,
        })),
      };

      const catalog = renderWithStudentShell(
        <LearningCatalog initialUnits={publishedUnits} />,
        locale,
      );
      expect(catalog).toContain('Telephone Courtesy');
      expect(catalog).toContain('Menu Talk');
      expect(catalog).not.toContain(
        getStudentUiCopy(locale).learning.statsTitle,
      );
      expect(catalog).not.toContain(
        getStudentUiCopy(locale).learning.unitVersionPrefix,
      );
      expect(catalog).toContain('aria-pressed="true"');
      expect(catalog).not.toContain('Page 1 of 1');

      const unitOk = renderWithStudentShell(
        <UnitDetailView
          unitSlug={PROTOTYPE_SLUGS.units.telephoneCourtesy}
          initialUnit={publishedUnits.find(
            (u) => u.slug === PROTOTYPE_SLUGS.units.telephoneCourtesy,
          )}
        />,
        locale,
      );
      expect(unitOk).toContain('Taking a Reservation by Phone');
      expect(unitOk).not.toContain(
        getStudentUiCopy(locale).learning.unitVersionPrefix,
      );
      expect(unitOk).not.toContain(
        getStudentUiCopy(locale).common.unavailableActivity,
      );
      expect(unitOk).toContain(
        getStudentUiCopy(locale).unitDetail.startActivity.conversation,
      );
      expect(unitOk).toContain(
        getStudentUiCopy(locale).unitDetail.startActivity.activity,
      );

      const unitMenu = renderWithStudentShell(
        <UnitDetailView
          unitSlug={PROTOTYPE_SLUGS.units.menuTalk}
          initialUnit={publishedUnits.find(
            (u) => u.slug === PROTOTYPE_SLUGS.units.menuTalk,
          )}
        />,
        locale,
      );
      expect(unitMenu).not.toContain('Taking a Food Order');
      expect(unitMenu).not.toContain('Room Service Requests');

      const unitMissing = renderWithStudentShell(
        <UnitDetailView
          unitSlug={PROTOTYPE_SLUGS.invalid.unit}
          initialUnit={null}
        />,
        locale,
      );
      expect(unitMissing).toContain(
        getStudentUiCopy(locale).unitDetail.notFoundTitle,
      );

      const conv = renderWithStudentShell(
        <ConversationPractice
          unitSlug={PROTOTYPE_SLUGS.units.telephoneCourtesy}
          scenarioSlug={PROTOTYPE_SLUGS.scenarios.reservationCall}
          initialUnit={reservationUnitFixture}
          initialScenario={reservationScenarioPublic}
        />,
        locale,
      );
      expect(conv).toContain('<h1');
      expect(conv).toContain(getStudentUiCopy(locale).conversation.startAction);

      const act = renderWithStudentShell(
        <ActivityPractice
          unitSlug={PROTOTYPE_SLUGS.units.telephoneCourtesy}
          scenarioSlug={PROTOTYPE_SLUGS.scenarios.reservationCall}
          initialUnit={reservationUnitFixture}
          initialScenario={reservationScenarioPublic}
        />,
        locale,
      );
      expect(act).toContain('<h1');
      expect(act).toContain(getStudentUiCopy(locale).activity.startAction);

      const vocabUnavailable = renderWithStudentShell(
        <VocabFocusPractice
          unitSlug={PROTOTYPE_SLUGS.units.telephoneCourtesy}
          scenarioSlug={PROTOTYPE_SLUGS.scenarios.reservationCall}
          initialUnit={reservationUnitFixture}
          initialScenario={reservationScenarioPublic}
        />,
        locale,
      );
      expect(vocabUnavailable).toContain('<h1');
      expect(vocabUnavailable).toContain(
        getStudentUiCopy(locale).practice.unavailableTitle,
      );

      const vocabAvailable = renderWithStudentShell(
        <VocabFocusPractice
          unitSlug={PROTOTYPE_SLUGS.units.telephoneCourtesy}
          scenarioSlug={PROTOTYPE_SLUGS.scenarios.reservationCall}
          initialUnit={reservationUnitFixture}
          initialScenario={{
            ...reservationScenarioPublic,
            activities: reservationScenarioPublic.activities.map((a) =>
              a.activityType === 'vocab_focus' ? { ...a, available: true } : a,
            ),
          }}
        />,
        locale,
      );
      expect(vocabAvailable).toContain('<h1');
      expect(vocabAvailable).toContain(
        getStudentUiCopy(locale).vocab.startAction,
      );

      const ownSessions = getOwnSessions(
        PROTOTYPE_FIXTURES.sessions,
        PROTOTYPE_SLUGS.users.student,
      );
      const historyPageFixture = toHistoryPage(ownSessions, {
        nextCursor: null,
      });
      const history = renderWithStudentShell(
        <HistoryList initialPage={historyPageFixture} />,
        locale,
      );
      expect(history).toContain('Taking a Reservation by Phone');
      const historyCopy = getStudentUiCopy(locale);
      expect(history).toContain(`>${historyCopy.history.columns.action}</th>`);
      expect(history).toContain(
        `aria-label="${historyCopy.common.viewResult}"`,
      );
      const allLoadedLabel =
        locale === 'id' ? 'Semua item ditampilkan' : 'All items shown';
      expect(history.split(allLoadedLabel).length - 1).toBe(1);

      const zeroResultFixture = findOwnResult(
        PROTOTYPE_FIXTURES.results,
        PROTOTYPE_SLUGS.users.student,
        PROTOTYPE_SLUGS.sessions.zero,
      )!;
      const resultZero = renderWithStudentShell(
        <ResultDetailView
          sessionSlug={PROTOTYPE_SLUGS.sessions.zero}
          initialDetail={toResultDetail(zeroResultFixture)}
        />,
        locale,
      );
      expect(resultZero).toContain(
        getStudentUiCopy(locale).resultDetail.zeroScoreNote,
      );

      const createdDetail = {
        ...toResultDetail(zeroResultFixture),
        session: {
          ...toResultDetail(zeroResultFixture).session,
          finalScore: null,
          status: {
            ...toResultDetail(zeroResultFixture).session.status,
            interactionStatus: 'created' as const,
            assessmentStatus: null,
            endReason: null,
            startedAt: null,
            endedAt: null,
          },
        },
        assessment: null,
      };
      const resultCreated = renderWithStudentShell(
        <ResultDetailView
          sessionSlug={createdDetail.session.status.sessionSlug}
          initialDetail={createdDetail}
        />,
        locale,
      );
      const detailCopy = getStudentUiCopy(locale).resultDetail;
      expect(resultCreated).toContain(detailCopy.createdNotice);
      expect(resultCreated).toContain(detailCopy.endReasonPending);
      expect(resultCreated).not.toContain(detailCopy.feedbackUnavailable);
      expect(resultCreated).not.toContain(detailCopy.dimensionsEmpty);

      const resultMissing = renderWithStudentShell(
        <ResultDetailView
          sessionSlug={PROTOTYPE_SLUGS.invalid.session}
          initialDetail={null}
        />,
        locale,
      );
      expect(resultMissing).toContain(
        getStudentUiCopy(locale).resultDetail.notFoundTitle,
      );

      const settings = renderWithStudentShell(<StudentSettingsView />, locale);
      const settingsCopy = getStudentUiCopy(locale).settings;
      expect(settings).toContain('Student Test');
      expect(settings).toContain('student-test@example.test');
      expect(settings).toContain(settingsCopy.audioPrivacyTitle);
      expect(settings).toContain(settingsCopy.audioPrivacyDetail);
      expect(settings).not.toContain('Better Auth');
      expect(settings).not.toContain('UTC');
    }
  });

  test('student components only use storage where session resume is owned and contain no em dashes', () => {
    const forbidden = [
      /localStorage/,
      /indexedDB/,
      /document\.cookie/,
      /new WebSocket/,
      /getUserMedia/,
      /AudioContext/,
      /navigator\.mediaDevices/,
      /\/api\/v1\//,
    ];
    const files = readdirSync(sourceDir).filter(
      (name) =>
        (name.endsWith('.ts') || name.endsWith('.tsx')) &&
        !name.endsWith('.test.ts') &&
        !name.endsWith('.test.tsx'),
    );
    const m02WiredFiles = new Set([
      'learning-catalog.tsx',
      'unit-detail-view.tsx',
    ]);
    const resumeWiredFiles = new Set([
      'activity-practice.tsx',
      'vocab-focus-practice.tsx',
    ]);
    for (const file of files) {
      const source = readFileSync(join(sourceDir, file), 'utf8');
      for (const pattern of forbidden) {
        if (m02WiredFiles.has(file) && pattern.source === '\\/api\\/v1\\/') {
          continue;
        }
        expect(
          pattern.test(source),
          `${file} matched forbidden pattern ${String(pattern)}`,
        ).toBe(false);
      }
      if (!resumeWiredFiles.has(file)) {
        expect(
          /sessionStorage/.test(source),
          `${file} used sessionStorage`,
        ).toBe(false);
      }
      expect(source.includes('\u2014')).toBe(false);
    }
  });
});
