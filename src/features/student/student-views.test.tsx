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
import type {
  ActivityType,
  ScenarioPublic,
  UnitCard,
  UnitPublic,
} from '@/contracts/dto';
import type { Profile } from '@/contracts/dto/profile';
import {
  ActivityPractice,
  ConversationDetailView,
  ConversationLiveView,
  ConversationPractice,
  HistoryList,
  LearningCatalog,
  ResultDetailView,
  StudentSettingsView,
  UnitDetailView,
  VocabFocusPractice,
} from './index';
import { shouldReconnect } from './conversation-live-view';
import { getUiCopy } from '@/lib/ui/i18n';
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
  preferredTimeZone: 'Asia/Jakarta',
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
  preferredTheme: Profile['preferredTheme'] = 'dark',
) {
  return renderToStaticMarkup(
    <AppRouterContext.Provider value={MOCK_APP_ROUTER}>
      <PathnameContext.Provider value="/app">
        <SearchParamsContext.Provider value={new URLSearchParams()}>
          <StudentProtectedDashboard
            profile={{ ...SYNTHETIC_PROFILE, preferredTheme }}
            preferredLocale={locale}
          >
            {node}
          </StudentProtectedDashboard>
        </SearchParamsContext.Provider>
      </PathnameContext.Provider>
    </AppRouterContext.Provider>,
  );
}

/**
 * Catalog consumes lightweight UnitCard summaries, not UnitPublic detail.
 * Prototype fixtures still describe full units, so tests derive the card
 * projection the server would return for the same content.
 */
function toUnitCard(unit: UnitPublic): UnitCard {
  const activities = new Set<ActivityType>();
  for (const scenario of unit.scenarios) {
    for (const activity of scenario.activities) {
      if (activity.available) activities.add(activity.activityType);
    }
  }
  return {
    slug: unit.slug,
    title: unit.title,
    summary: unit.summary,
    objectives: unit.objectives.slice(0, 2),
    objectiveCount: unit.objectives.length,
    scenarioCount: unit.scenarios.length,
    availableActivities: [...activities],
    version: unit.version,
  };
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
      expect(home).toContain('role="progressbar"');
      expect(home).not.toContain('book-mic-illustration.webp');
      if (locale === 'en') {
        expect(home).toContain('Completed');
        expect(home).toContain('Review unit');
      } else {
        expect(home).toContain('Selesai');
        expect(home).toContain('Tinjau unit');
      }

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
        <LearningCatalog initialCards={publishedUnits.map(toUnitCard)} />,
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
      expect(unitOk).toContain('bg-[color:var(--activity-conversation-ink)]');
      expect(unitOk).toContain('bg-[color:var(--activity-ai-ink)]');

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
      expect(unitMenu).toContain('bg-[color:var(--activity-vocab-ink)]');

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
      const convCopy = getStudentUiCopy(locale).conversation;
      expect(conv).toContain('<h1');
      expect(conv).toContain(convCopy.startAction);
      expect(conv).toContain(convCopy.detail.micCheckTitle);
      expect(conv).toContain(convCopy.detail.micCheckAction);
      expect(conv).toContain('bg-[var(--activity-conversation-soft)]');
      expect(conv).toContain('bg-[var(--activity-conversation)]');
      expect(conv).toContain('border-[var(--activity-conversation-line)]');
      expect(conv).not.toContain('bg-[var(--activity-ai)]');
      expect(conv).not.toContain('bg-[var(--activity-vocab-soft)]/75');
      expect(conv).toContain(convCopy.initiatorStudentShort);
      expect(conv).not.toContain(convCopy.interruptionsLabel);
      expect(conv).not.toContain(convCopy.replay.modeLabel);

      const conversationDetailWithReplay = renderWithStudentShell(
        <ConversationDetailView
          unitSlug={reservationUnitFixture.slug}
          scenarioSlug={reservationScenarioPublic.slug}
          initialUnit={reservationUnitFixture}
          initialScenario={reservationScenarioPublic}
          enableReplay
        />,
        locale,
      );
      expect(conversationDetailWithReplay).toContain(convCopy.replay.modeLabel);
      expect(conversationDetailWithReplay).toContain(convCopy.replay.label);
      expect(conversationDetailWithReplay).not.toContain(
        convCopy.replay.fileLabel,
      );

      const convLiveDark = renderWithStudentShell(
        <ConversationLiveView
          unitSlug={PROTOTYPE_SLUGS.units.telephoneCourtesy}
          scenarioSlug={PROTOTYPE_SLUGS.scenarios.reservationCall}
          initialUnit={reservationUnitFixture}
          initialScenario={reservationScenarioPublic}
          enableTranscript
        />,
        locale,
        'dark',
      );
      expect(convLiveDark).toContain('h-dvh');
      expect(convLiveDark).toContain('overflow-hidden');
      expect(convLiveDark).toContain('data-orb-appearance="dark"');
      expect(convLiveDark).toContain('aria-pressed="false"');
      expect(convLiveDark).toContain(convCopy.live.captionsToggleLabel);
      expect(convLiveDark).toContain(convCopy.live.transcriptLabel);
      expect(convLiveDark).toContain(convCopy.live.exitLabel);
      expect(convLiveDark).not.toContain(convCopy.live.captionsEphemeralNote);
      expect(convLiveDark).toContain(convCopy.live.endCallDialogDescription);
      expect(convLiveDark).toContain(convCopy.live.exitDialogDescription);
      expect(convLiveDark).toContain(
        'bg-[color:var(--activity-conversation-ink)]',
      );
      expect(convLiveDark).toContain('max-w-md');
      expect(convLiveDark).toContain('w-[min(23rem,90vw)]');
      expect(convLiveDark).toContain('min-w-0 flex-1 space-y-2');
      expect(convLiveDark).toContain(
        'bg-destructive text-destructive-foreground',
      );
      expect(convLiveDark).toContain('bg-info-subtle');
      expect(convLiveDark).toContain(
        'bg-[var(--activity-conversation-soft)]/40',
      );
      expect(
        convLiveDark.indexOf(convCopy.live.captionsToggleLabel),
      ).toBeLessThan(
        convLiveDark.indexOf(
          convCopy.live.objectivesButton(
            0,
            reservationScenarioPublic.objectives.length,
          ),
        ),
      );
      expect(convCopy.live.bargeInCompact.split(/\s+/)).toHaveLength(1);
      expect(convCopy.live.endCallCompact.split(/\s+/)).toHaveLength(1);

      const convLiveLight = renderWithStudentShell(
        <ConversationLiveView
          unitSlug={PROTOTYPE_SLUGS.units.telephoneCourtesy}
          scenarioSlug={PROTOTYPE_SLUGS.scenarios.reservationCall}
          initialUnit={reservationUnitFixture}
          initialScenario={reservationScenarioPublic}
        />,
        locale,
        'light',
      );
      expect(convLiveLight).toContain('data-orb-appearance="light"');
      // Transcript toggle is hidden unless the server emits transcript deltas.
      expect(convLiveLight).not.toContain(convCopy.live.captionsToggleLabel);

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
      expect(history).toContain(`>${historyCopy.history.viewAction}</span>`);
      expect(history).toContain(historyCopy.history.compositionTitle);
      expect(history).toContain(
        `aria-label="${historyCopy.history.compositionAriaLabel}"`,
      );
      expect(history).toContain('bg-success-subtle');
      expect(history).toContain('bg-warning-subtle');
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
      expect(resultZero).not.toContain('[SYNTHETIC] ');
      expect(resultZero).toContain(
        getStudentUiCopy(locale).conversation.summary.practiceAgainAction,
      );
      expect(resultZero).toContain(
        getStudentUiCopy(locale).resultDetail.contextTitle,
      );
      expect(resultZero).toContain(
        getStudentUiCopy(locale).common.assessmentStatuses.completed,
      );
      expect(resultZero).not.toContain(
        getStudentUiCopy(locale).common.interactionStatuses.finished,
      );
      expect(resultZero).toContain('aria-expanded="true"');
      expect(resultZero).toContain('aria-expanded="false"');
      expect(resultZero).toContain('hidden lg:block');

      const zeroDetail = toResultDetail(zeroResultFixture);
      const speechDetail = {
        ...zeroDetail,
        speechMetrics: [
          {
            source: { kind: 'conversation' as const, segmentNo: 1 },
            status: 'valid' as const,
            locale: 'en-US',
            assessedAt: '2026-12-18T08:00:00.000Z',
            metrics: {
              accuracyScore: '92',
              fluencyScore: '89',
              completenessScore: '95',
              prosodyScore: null,
              pronunciationScore: '90',
              words: [],
            },
          },
        ],
      };
      const resultWithSpeech = renderWithStudentShell(
        <ResultDetailView
          sessionSlug={speechDetail.session.status.sessionSlug}
          initialDetail={speechDetail}
        />,
        locale,
      );
      const speechTitleIdx = resultWithSpeech.indexOf(
        getStudentUiCopy(locale).resultDetail.speechEvidenceTitle,
      );
      expect(speechTitleIdx).toBeGreaterThan(-1);
      const speechCardSnippet = resultWithSpeech.slice(
        Math.max(0, speechTitleIdx - 220),
        speechTitleIdx + 480,
      );
      expect(speechCardSnippet).not.toContain('lg:hidden');
      expect(speechCardSnippet).toContain('aria-expanded="false"');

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
      expect(settings).toContain('usr-demo-student-synthetic-1');
      expect(settings).toContain('settings-language-label');
      expect(settings).toContain('settings-appearance-label');
      expect(settings).toContain('settings-profile-name');
      expect(settings).toContain('aria-label="English (EN)"');
      expect(settings).toContain('aria-label="Bahasa Indonesia (ID)"');
      expect(settings).toContain(settingsCopy.audioPrivacyTitle);
      expect(settings).toContain(settingsCopy.audioPrivacyDetail);
      expect(settings).not.toContain('Research participation consent');
      expect(settings).not.toContain('Persetujuan partisipasi riset');
      expect(settings).not.toContain('Better Auth');
      expect(settings).not.toContain('UTC');
    }
  });

  test('student dashboard labels practice series, completed units, and in-progress units', () => {
    for (const locale of ['en', 'id'] as const) {
      const html = renderWithStudentShell(
        <StudentDashboard
          profile={SYNTHETIC_PROFILE}
          locale={locale}
          data={{
            progress: {
              status: 'ready',
              completedActivities: 6,
              totalActivities: 9,
              percent: 67,
              byUnit: {
                'handling-complaint': {
                  status: 'ready',
                  completedActivities: 3,
                  totalActivities: 3,
                  percent: 100,
                },
                'menu-talk': {
                  status: 'ready',
                  completedActivities: 3,
                  totalActivities: 6,
                  percent: 50,
                },
                'room-service': {
                  status: 'ready',
                  completedActivities: 0,
                  totalActivities: 3,
                  percent: 0,
                },
              },
            },
            attemptSummary: {
              sessionCount: 6,
              scoredCount: 4,
              withoutScoreCount: 2,
              pendingCount: 1,
              withheldCount: 0,
              pendingOrWithheldCount: 1,
              failedOrCancelledCount: 1,
            },
            learningUnits: [
              {
                unitSlug: 'handling-complaint',
                unitTitle: '[SYNTHETIC] Handling Complaint',
                unitSummary: 'Handle restaurant complaints calmly.',
                scenarioCount: 1,
                objectivesCount: 5,
                enabledActivities: ['conversation', 'activity', 'vocab_focus'],
                href: '/app/learning/handling-complaint',
              },
              {
                unitSlug: 'menu-talk',
                unitTitle: '[SYNTHETIC] Menu Talk and Order Taking',
                unitSummary: 'Recommend dishes and confirm orders.',
                scenarioCount: 2,
                objectivesCount: 4,
                enabledActivities: ['conversation', 'activity', 'vocab_focus'],
                href: '/app/learning/menu-talk',
              },
              {
                unitSlug: 'room-service',
                unitTitle: 'Room Service Basics',
                unitSummary: 'Take in-room dining requests.',
                scenarioCount: 1,
                objectivesCount: 3,
                enabledActivities: ['conversation'],
                href: '/app/learning/room-service',
              },
            ],
            activityStatistics: [
              {
                activityType: 'conversation',
                statistics: {
                  status: 'ready',
                  aggregate: {
                    definitionVersion: 'synthetic-v1',
                    calculatedAt: '2026-12-09T03:00:00Z',
                    sourceSessionCount: '6',
                    scoredSessionCount: '4',
                    statusCounts: {
                      interaction: { finished: '6' },
                      assessment: { completed: '4', pending: '2' },
                    },
                    activityBreakdown: [
                      {
                        activityType: 'conversation',
                        sessionCount: '6',
                        scoredSessionCount: '4',
                      },
                    ],
                    scoreSeries: [
                      {
                        activityType: 'conversation',
                        comparisonKey:
                          'synthetic-default-conversation-rubric:v1:cefr-weighted-v1:0-100:synthetic',
                        scoreScale: { minimum: '0', maximum: '100' },
                        eligibleCount: '4',
                        averageScore: '19.17',
                        synthetic: true,
                      },
                    ],
                  },
                },
              },
              {
                activityType: 'activity',
                statistics: {
                  status: 'pending',
                  aggregate: {
                    definitionVersion: 'synthetic-v1',
                    calculatedAt: '2026-12-09T03:00:00Z',
                    sourceSessionCount: '6',
                    scoredSessionCount: '0',
                    statusCounts: {
                      interaction: { finished: '6' },
                      assessment: { pending: '6' },
                    },
                    activityBreakdown: [
                      {
                        activityType: 'activity',
                        sessionCount: '6',
                        scoredSessionCount: '0',
                      },
                    ],
                    scoreSeries: [],
                  },
                },
              },
              {
                activityType: 'vocab_focus',
                statistics: {
                  status: 'ready',
                  aggregate: null,
                },
              },
            ],
            recentActivities: [],
            sectionStates: {
              learning: 'ready',
              history: 'ready',
              statistics: 'ready',
            },
          }}
        />,
        locale,
      );

      expect(html).not.toContain('[SYNTHETIC] Handling Complaint');
      expect(html).toContain('>Handling Complaint<');
      expect(html).toMatch(
        /<a[^>]*href="\/app\/learning\/handling-complaint"[^>]*>Handling Complaint<\/a>/,
      );
      expect(html).toContain('aria-valuenow="67"');
      expect(html).toContain('aria-valuenow="100"');
      expect(html).toContain('aria-valuenow="50"');
      expect(html).toContain('aria-valuenow="0"');
      expect(html).not.toContain(
        'synthetic-default-conversation-rubric:v1:cefr-weighted-v1:0-100:synthetic',
      );
      expect(html).toContain('19.17');
      expect(html).toContain('rounded-[var(--radius-panel)]');
      expect(html).toContain('sm:grid-cols-2 lg:grid-cols-3');
      expect(html).toContain('/assets/images/meet-the-guest.webp');

      expect(html).not.toContain('Synthetic');
      expect(html).not.toContain('Sintetis');
      expect(html).not.toContain('[SYNTHETIC]');
      if (locale === 'en') {
        expect(html).toContain('Practice series');
        expect(html).toContain('Completed');
        expect(html).toContain('In progress');
        expect(html).toContain('Review unit');
        expect(html).toContain('Continue');
        expect(html).toContain('Open unit');
        expect(html).toContain('>Learning</a>');
        expect(html).toContain('aria-label="Overall session summary"');
        expect(html).toContain('Pending calculation');
        expect(html).not.toContain('>Ready<');
      } else {
        expect(html).toContain('Seri latihan');
        expect(html).toContain('Selesai');
        expect(html).toContain('Sedang berjalan');
        expect(html).toContain('Tinjau unit');
        expect(html).toContain('Lanjutkan');
        expect(html).toContain('Buka unit');
        expect(html).toContain('>Pembelajaran</a>');
        expect(html).toContain('aria-label="Ringkasan sesi keseluruhan"');
        expect(html).toContain('Menunggu perhitungan');
        expect(html).not.toContain('>Siap<');
      }
      expect(html).toContain('w-full sm:w-auto');
      expect(html.indexOf('<h1')).toBeLessThan(html.indexOf('aspect-[4/1]'));
    }
  });

  test('student dashboard caps recent practice attempts at 3 and directs to history when more exist', () => {
    const baseSessions = getOwnSessions(
      PROTOTYPE_FIXTURES.sessions,
      PROTOTYPE_SLUGS.users.student,
    );
    const recentActivities = [0, 1, 2, 3, 4].map((index) => {
      const source = baseSessions[index % baseSessions.length]!;
      const summary = toSessionSummary(source);
      return {
        ...summary,
        scenarioTitle: `Recent Scenario ${index + 1}`,
        status: {
          ...summary.status,
          sessionSlug: `recent-session-${index + 1}`,
        },
      };
    });

    for (const locale of ['en', 'id'] as const) {
      const html = renderWithStudentShell(
        <StudentDashboard
          profile={SYNTHETIC_PROFILE}
          locale={locale}
          data={{
            progress: {
              status: 'ready',
              completedActivities: 1,
              totalActivities: 3,
              percent: 33,
              byUnit: {},
            },
            attemptSummary: {
              sessionCount: 18,
              scoredCount: 10,
              withoutScoreCount: 8,
              pendingCount: 2,
              withheldCount: 1,
              pendingOrWithheldCount: 3,
              failedOrCancelledCount: 0,
            },
            learningUnits: [],
            activityStatistics: [],
            recentActivities,
            sectionStates: {
              learning: 'ready',
              history: 'ready',
              statistics: 'ready',
            },
          }}
        />,
        locale,
      );

      expect(html).toContain('Recent Scenario 1');
      expect(html).toContain('Recent Scenario 2');
      expect(html).toContain('Recent Scenario 3');
      expect(html).not.toContain('Recent Scenario 4');
      expect(html).not.toContain('Recent Scenario 5');

      if (locale === 'en') {
        expect(html).toContain('Showing the latest 3 of 18 practice attempts.');
        expect(html).toContain(
          '15 earlier practice attempts are available on the history page.',
        );
        expect(html).toContain('View full history');
        expect(html).toContain('href="/app/history"');
      } else {
        expect(html).toContain(
          'Menampilkan 3 percobaan terbaru dari 18 percobaan.',
        );
        expect(html).toContain(
          '15 percobaan latihan lainnya tersedia di halaman riwayat.',
        );
        expect(html).toContain('Lihat seluruh riwayat');
        expect(html).toContain('href="/app/history?locale=id"');
      }
    }
  });

  test('LearningCatalog strips the [SYNTHETIC] prefix from titles, caps card objectives at two, and omits header illustration', () => {
    const baseUnit = toUnitPublic(
      PROTOTYPE_FIXTURES.units.filter((u) => u.status === 'published')[0],
      PROTOTYPE_FIXTURES.scenarios,
    );
    const syntheticCards: UnitCard[] = [
      {
        ...toUnitCard(baseUnit),
        slug: 'handling-complaint',
        title: '[SYNTHETIC] Handling Complaint',
        objectives: [
          { key: 'obj-1', text: 'Listen attentively to the guest.' },
          { key: 'obj-2', text: 'Acknowledge concerns with empathy.' },
        ],
        objectiveCount: 3,
        scenarioCount: 1,
        availableActivities: ['conversation'],
      },
    ];

    for (const locale of ['en', 'id'] as const) {
      const html = renderWithStudentShell(
        <LearningCatalog initialCards={syntheticCards} />,
        locale,
      );
      const copy = getStudentUiCopy(locale);

      expect(html).not.toContain('[SYNTHETIC] Handling Complaint');
      expect(html).toContain('>Handling Complaint<');
      expect(html).not.toContain('Synthetic');
      expect(html).not.toContain('Sintetis');
      expect(html).not.toContain('[SYNTHETIC]');
      expect(html).toContain(copy.learning.unitIndexLabel(1));
      expect(html).not.toContain('/assets/images/book-mic-illustration.webp');
      expect(html).toContain('Listen attentively to the guest.');
      expect(html).toContain('Acknowledge concerns with empathy.');
      expect(html).not.toContain('Offer a realistic resolution.');
      expect(html).toContain(copy.learning.moreObjectivesCount(1));
      expect(html).toContain(copy.learning.objectivesCount(3));
      expect(html).toContain(copy.learning.unitScenariosCount(1));
      expect(html).toContain(copy.common.openUnit);
      expect(html).not.toContain(copy.learning.unitVersionPrefix);
      expect(html).toContain(copy.learning.searchPlaceholder);
      expect(html).toContain('aria-haspopup="menu"');
      expect(html).toContain(
        `aria-label="${copy.learning.activityFilterLabel}"`,
      );
      expect(html.indexOf(copy.learning.allActivitiesOption)).toBeLessThan(
        html.indexOf(copy.learning.searchPlaceholder),
      );
    }
  });

  test('result detail preserves withheld, pending, failed, and cancelled notices and hides internal UUID pins in both locales', () => {
    const zeroResult = findOwnResult(
      PROTOTYPE_FIXTURES.results,
      PROTOTYPE_SLUGS.users.student,
      PROTOTYPE_SLUGS.sessions.zero,
    )!;
    const base = toResultDetail(zeroResult);
    for (const locale of ['en', 'id'] as const) {
      const copy = getStudentUiCopy(locale).resultDetail;
      const withProvenance = {
        ...base,
        versions: {
          ...base.versions,
          rubricVersionId: '11111111-1111-7111-8111-111111111111',
          aiConfigurationVersionId: '22222222-2222-7222-8222-222222222222',
        },
        provenance: {
          rubricLabel: 'Guest service conversation rubric',
          rubricVersion: 2,
          aiConfigurationVersion: 3,
        },
      };
      const completed = renderWithStudentShell(
        <ResultDetailView
          sessionSlug={withProvenance.session.status.sessionSlug}
          initialDetail={withProvenance}
        />,
        locale,
      );
      expect(completed).toContain('Guest service conversation rubric');
      expect(completed).toContain(copy.provenanceLabel);
      expect(completed).not.toContain('11111111-1111-7111-8111-111111111111');
      expect(completed).not.toContain('22222222-2222-7222-8222-222222222222');
      expect(completed).not.toContain('[SYNTHETIC]');
      const cases: Array<{
        name: string;
        status: typeof base.session.status;
        notice: string;
      }> = [
        {
          name: 'withheld',
          status: {
            ...base.session.status,
            interactionStatus: 'finished',
            assessmentStatus: 'withheld',
          },
          notice: copy.withheldNotice,
        },
        {
          name: 'pending',
          status: {
            ...base.session.status,
            interactionStatus: 'finished',
            assessmentStatus: 'pending',
          },
          notice: copy.pendingNotice,
        },
        {
          name: 'failed',
          status: {
            ...base.session.status,
            interactionStatus: 'finished',
            assessmentStatus: 'failed',
          },
          notice: copy.failedNotice,
        },
        {
          name: 'cancelled',
          status: {
            ...base.session.status,
            interactionStatus: 'cancelled',
            assessmentStatus: null,
          },
          notice: copy.cancelledNotice,
        },
      ];
      for (const entry of cases) {
        const html = renderWithStudentShell(
          <ResultDetailView
            sessionSlug={base.session.status.sessionSlug}
            initialDetail={{
              ...withProvenance,
              session: { ...withProvenance.session, status: entry.status },
              assessment: null,
            }}
          />,
          locale,
        );
        expect(html, `${locale} ${entry.name}`).toContain(entry.notice);
        expect(html, `${locale} ${entry.name}`).not.toContain(
          copy.zeroScoreNote,
        );
      }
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
describe('student error state retry localization', () => {
  test('StudentDashboard error sections render the active locale retry label', () => {
    for (const locale of ['en', 'id'] as const) {
      const data = buildStudentDashboardData({
        locale,
        units: null,
        sessions: null,
        activityStatistics: [],
        states: {
          learning: 'error',
          history: 'error',
          statistics: 'error',
        },
      });
      const markup = renderWithStudentShell(
        <StudentDashboard
          profile={SYNTHETIC_PROFILE}
          locale={locale}
          data={data}
        />,
        locale,
      );
      const expected = getUiCopy(locale).actions.retry;
      const other = getUiCopy(locale === 'en' ? 'id' : 'en').actions.retry;
      expect(markup).toContain(`>${expected}</button>`);
      expect(markup).not.toContain(`>${other}</button>`);
    }
  });
});

test('live conversation reconnects only closes the server allows retrying', () => {
  expect(shouldReconnect(1006, '')).toBe(true);
  expect(shouldReconnect(1001, 'Server shutting down')).toBe(true);
  expect(shouldReconnect(1011, 'Provider unavailable')).toBe(true);
  expect(shouldReconnect(1008, 'Hello handshake timeout')).toBe(true);
  expect(shouldReconnect(1008, 'Superseded by newer connection epoch')).toBe(
    false,
  );
  expect(shouldReconnect(1008, 'Authorization revoked')).toBe(false);
  // A terminal event stops the controller first, so a bare 1000 reconnects.
  expect(shouldReconnect(1000, '')).toBe(true);
  expect(shouldReconnect(4000, 'Heartbeat timeout')).toBe(true);
  expect(shouldReconnect(1003, 'Unsupported audio format')).toBe(false);
});
