import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import {
  PathnameContext,
  SearchParamsContext,
} from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import type { Profile } from '@/contracts/dto/profile';
import { LecturerProtectedDashboard } from '@/features/application/lecturer-protected-dashboard';
import { getLecturerCopy } from './copy';
import { ResultMonitoring } from './result-monitoring';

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

function renderResultsIndex(locale: 'en' | 'id') {
  return renderToStaticMarkup(
    <AppRouterContext.Provider value={MOCK_APP_ROUTER}>
      <PathnameContext.Provider value="/admin/results">
        <SearchParamsContext.Provider
          value={
            new URLSearchParams(
              'student=usr-1&unit=unit-a&activity=activity&sort=studentName&direction=asc',
            )
          }
        >
          <LecturerProtectedDashboard
            profile={SYNTHETIC_LECTURER_PROFILE}
            preferredLocale={locale}
          >
            <ResultMonitoring />
          </LecturerProtectedDashboard>
        </SearchParamsContext.Provider>
      </PathnameContext.Provider>
    </AppRouterContext.Provider>,
  );
}

describe('lecturer results index export surface', () => {
  test('shows one Export Data menu trigger and no duplicate CSV action in both locales', () => {
    for (const locale of ['en', 'id'] as const) {
      const copy = getLecturerCopy(locale);
      const html = renderResultsIndex(locale);
      expect(html).toContain(copy.xlsxExport.exportDataLabel);
      expect(html).toContain('aria-haspopup="menu"');
      expect(html).toContain('aria-expanded="false"');
      expect(html).toContain('type="button"');
      expect(html).not.toContain('Export CSV');
      expect(html).not.toContain('Ekspor CSV');
      expect(html).not.toContain('Synthetic only');
      expect(html).not.toContain('Khusus sintetis');
    }
  });
});
