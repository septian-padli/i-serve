import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import {
  PathnameContext,
  SearchParamsContext,
} from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import type { LecturerResultDetail } from '@/contracts/dto';
import type { Profile } from '@/contracts/dto/profile';
import { LecturerProtectedDashboard } from '@/features/application/lecturer-protected-dashboard';
import {
  PROTOTYPE_FIXTURES,
  toLecturerResultDetail,
} from '@/features/prototype';
import { ResultDetail, useFreshLecturerResultDetail } from './result-detail';
import { getLecturerCopy } from './copy';

const SYNTHETIC_LECTURER_PROFILE: Profile = {
  slug: 'usr-demo-lecturer-test',
  name: 'Lecturer Test',
  email: 'lecturer-test@example.test',
  image: null,
  role: 'lecturer',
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
  bfcacheId: 'test-lecturer-bfcache',
};

function renderWithLecturerShell(
  node: React.ReactNode,
  locale: 'en' | 'id' = 'en',
) {
  return renderToStaticMarkup(
    <AppRouterContext.Provider value={MOCK_APP_ROUTER}>
      <PathnameContext.Provider value="/admin/results">
        <SearchParamsContext.Provider value={new URLSearchParams()}>
          <LecturerProtectedDashboard
            profile={SYNTHETIC_LECTURER_PROFILE}
            preferredLocale={locale}
          >
            {node}
          </LecturerProtectedDashboard>
        </SearchParamsContext.Provider>
      </PathnameContext.Provider>
    </AppRouterContext.Provider>,
  );
}

function CacheProbe({ detail }: { detail: LecturerResultDetail }) {
  const state = useFreshLecturerResultDetail({
    sessionSlug: detail.result.session.status.sessionSlug,
    initialDetail: detail,
  });
  return <span>{state.loadState}</span>;
}

describe('lecturer ResultDetail cache safety', () => {
  test('the full sensitive detail DTO never enters the QueryClient cache', () => {
    const client = new QueryClient();
    const detail = toLecturerResultDetail(PROTOTYPE_FIXTURES.results[0]!);
    const html = renderToStaticMarkup(
      <QueryClientProvider client={client}>
        <CacheProbe detail={detail} />
      </QueryClientProvider>,
    );

    expect(html).toContain('ready');
    expect(client.getQueryCache().getAll()).toHaveLength(0);
    expect(JSON.stringify(client.getQueryCache().getAll())).not.toContain(
      detail.studentSlug,
    );
  });
});

describe('lecturer ResultDetail SSR rendering', () => {
  test('renders student-aligned score ring, radar chart, WIB timestamps, outline CTA, and collapsed versions', () => {
    const base = toLecturerResultDetail(PROTOTYPE_FIXTURES.results[0]!);
    const enriched = {
      ...base,
      result: {
        ...base.result,
        session: {
          ...base.result.session,
          finalScore: '60.833333333333',
          status: {
            ...base.result.session.status,
            startedAt: '2026-12-18T08:40:00Z',
            endedAt: '2026-12-18T08:43:00Z',
            endReason: 'manual_finish' as const,
          },
        },
        assessment: {
          status: 'completed' as const,
          feedbackStatus: 'completed' as const,
          finalScore: '60.833333333333',
          weightedMean: '3.65',
          cefrLevel: 'B2' as const,
          feedback: 'Clear task completion with moderate fluency pauses.',
          feedbackLanguage: 'en' as const,
          assessedAt: '2026-12-18T08:43:00Z',
          dimensions: [
            {
              criterionKey: 'coherence',
              label: 'Overall Oral Production and Coherence',
              evidenceStatus: 'rated' as const,
              rating: '4',
              weightedScore: '1.33',
              feedback: 'Coherent hospitality greeting.',
            },
            {
              criterionKey: 'fluency',
              label: 'Fluency and Spontaneity',
              evidenceStatus: 'rated' as const,
              rating: '3',
              weightedScore: '1.00',
              feedback: 'Moderate pauses.',
            },
            {
              criterionKey: 'pronunciation',
              label: 'Pronunciation and Intelligibility',
              evidenceStatus: 'rated' as const,
              rating: '5',
              weightedScore: '1.32',
              feedback: 'Clear articulation.',
            },
          ],
        },
      },
    };

    const html = renderWithLecturerShell(
      <ResultDetail
        sessionSlug={enriched.result.session.status.sessionSlug}
        initialDetail={enriched}
      />,
      'id',
    );
    const copy = getLecturerCopy('id');

    expect(html).toContain(`<h1`);
    expect(html).toContain(enriched.result.session.scenarioTitle);
    expect(html).toContain('60.833');
    expect(html).not.toContain('60.833333333333');
    expect(html).toContain('WIB');
    expect(html).not.toContain('UTC');
    expect(html).toContain(copy.resultDetail.radarChartLabel);
    expect(html).toContain(copy.resultDetail.strongestCriterion);
    expect(html).toContain(copy.resultDetail.focusCriterion);
    expect(html).toContain(copy.resultDetail.endReasons.manual_finish);
    expect(html).toContain('3 mnt');
    expect(html).toContain(`/admin/users/${enriched.studentSlug}?locale=id`);
    expect(html).toContain(copy.resultDetail.inspectStudentAction);
    expect(html).toContain('<details');
    expect(html).toContain(copy.resultDetail.versionsTitle);
    expect(html).toContain(copy.xlsxExport.downloadReportLabel);
    expect(html).toContain('aria-haspopup="menu"');
    expect(html).not.toContain('Unduh Excel (.xlsx)');
  });

  test('shows friendly rubric provenance and strips fixture title markers without UUID pins in both locales', () => {
    const base = toLecturerResultDetail(PROTOTYPE_FIXTURES.results[0]!);
    const withProvenance = {
      ...base,
      result: {
        ...base.result,
        versions: {
          ...base.result.versions,
          rubricVersionId: '11111111-1111-7111-8111-111111111111',
          aiConfigurationVersionId: '22222222-2222-7222-8222-222222222222',
        },
        provenance: {
          rubricLabel: 'Guest service conversation rubric',
          rubricVersion: 2,
          aiConfigurationVersion: 3,
        },
        session: {
          ...base.result.session,
          unitTitle: '[SYNTHETIC] Telephone Courtesy',
          scenarioTitle: '[SYNTHETIC] Taking a Reservation',
        },
      },
    };
    for (const locale of ['en', 'id'] as const) {
      const html = renderWithLecturerShell(
        <ResultDetail
          sessionSlug={withProvenance.result.session.status.sessionSlug}
          initialDetail={withProvenance}
        />,
        locale,
      );
      const copy = getLecturerCopy(locale);
      expect(html).toContain(copy.resultDetail.provenanceLabel);
      expect(html).toContain('Guest service conversation rubric');
      expect(html).toContain('Taking a Reservation');
      expect(html).not.toContain('[SYNTHETIC]');
      expect(html).not.toContain('11111111-1111-7111-8111-111111111111');
      expect(html).not.toContain('22222222-2222-7222-8222-222222222222');
      expect(html).not.toContain('Active workspace');
      expect(html).not.toContain('Ruang kerja aktif');
      expect(html).not.toContain('Synthetic');
      expect(html).not.toContain('Sintetis');
    }
  });
  test('preserves No score recorded, Final score, Finished, and Withheld labels for key E2E states', () => {
    const base = toLecturerResultDetail(PROTOTYPE_FIXTURES.results[0]!);
    const withheldDetail = {
      ...base,
      result: {
        ...base.result,
        session: {
          ...base.result.session,
          finalScore: null,
          status: {
            ...base.result.session.status,
            interactionStatus: 'finished' as const,
            assessmentStatus: 'withheld' as const,
          },
        },
        assessment: null,
      },
    };

    const html = renderWithLecturerShell(
      <ResultDetail
        sessionSlug={withheldDetail.result.session.status.sessionSlug}
        initialDetail={withheldDetail}
      />,
      'en',
    );

    expect(html).toContain('Final score');
    expect(html).toContain('No score recorded');
    expect(html).toContain('Finished');
    expect(html).toContain('Withheld');
    expect(html).not.toContain('>null<');
  });
});
