import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import {
  PathnameContext,
  SearchParamsContext,
} from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import type { Role } from '@/infrastructure/auth/guard';
import type { UiLocale } from '@/lib/ui/types';
import { ProtectedAccessDenied } from './protected-access-denied';

const MOCK_APP_ROUTER = {
  back: () => {},
  forward: () => {},
  refresh: () => {},
  push: () => {},
  replace: () => {},
  prefetch: () => {},
  bfcacheId: 'test-bfcache',
};

function renderDenial({
  fallbackLocale,
  search,
  status = 403,
  actualRole,
}: {
  fallbackLocale: UiLocale;
  search: string;
  status?: 403 | 503;
  actualRole?: Role;
}): string {
  return renderToStaticMarkup(
    <AppRouterContext.Provider value={MOCK_APP_ROUTER}>
      <PathnameContext.Provider value="/admin">
        <SearchParamsContext.Provider value={new URLSearchParams(search)}>
          <ProtectedAccessDenied
            locale={fallbackLocale}
            status={status}
            actualRole={actualRole}
          />
        </SearchParamsContext.Provider>
      </PathnameContext.Provider>
    </AppRouterContext.Provider>,
  );
}

describe('localized protected-access denial', () => {
  test('student denied from /admin?locale=id gets Indonesian and own workspace links', () => {
    const markup = renderDenial({
      fallbackLocale: 'en',
      search: '?locale=id',
      actualRole: 'student',
    });
    expect(markup).toContain('lang="id"');
    expect(markup).toContain('Akses ditolak');
    expect(markup).toContain('href="/app?locale=id"');
    expect(markup).toContain('href="/login?locale=id"');
    expect(markup).not.toContain('Access denied');
  });

  test('lecturer denied from /app?locale=id returns to /admin?locale=id', () => {
    const markup = renderDenial({
      fallbackLocale: 'en',
      search: '?locale=id',
      actualRole: 'lecturer',
    });
    expect(markup).toContain('lang="id"');
    expect(markup).toContain('Akses ditolak');
    expect(markup).toContain('href="/admin?locale=id"');
    expect(markup).toContain('href="/login?locale=id"');
  });

  test('absent locale keeps the English fallback', () => {
    const markup = renderDenial({
      fallbackLocale: 'en',
      search: '',
      actualRole: 'student',
    });
    expect(markup).toContain('lang="en"');
    expect(markup).toContain('Access denied');
    expect(markup).toContain('href="/app?locale=en"');
    expect(markup).toContain('href="/login?locale=en"');
  });

  test('invalid locale keeps the English fallback', () => {
    const markup = renderDenial({
      fallbackLocale: 'en',
      search: '?locale=fr',
      actualRole: 'student',
    });
    expect(markup).toContain('lang="en"');
    expect(markup).toContain('Access denied');
    expect(markup).toContain('href="/app?locale=en"');
    expect(markup).not.toContain('locale=fr');
  });

  test('explicit URL locale wins over the persisted fallback', () => {
    const markup = renderDenial({
      fallbackLocale: 'id',
      search: '?locale=en',
      actualRole: 'student',
    });
    expect(markup).toContain('lang="en"');
    expect(markup).toContain('Access denied');
    expect(markup).toContain('href="/app?locale=en"');
  });

  test('unavailable status is localized and has no workspace return', () => {
    const markup = renderDenial({
      fallbackLocale: 'en',
      search: '?locale=id',
      status: 503,
    });
    expect(markup).toContain('lang="id"');
    expect(markup).toContain('Layanan belum tersedia');
    expect(markup).not.toContain('Kembali ke ruang kerja');
    expect(markup).toContain('href="/login?locale=id"');
  });

  test('denial without a known role exposes no workspace target', () => {
    const markup = renderDenial({
      fallbackLocale: 'en',
      search: '?locale=id',
    });
    expect(markup).not.toContain('Kembali ke ruang kerja');
    expect(markup).not.toContain('href="/app');
    expect(markup).not.toContain('href="/admin');
    expect(markup).toContain('href="/login?locale=id"');
  });

  test('denial renders the main landmark and skip link', () => {
    const markup = renderDenial({
      fallbackLocale: 'en',
      search: '?locale=id',
      actualRole: 'student',
    });
    expect(markup).toContain('id="main-content"');
    expect(markup).toContain('href="#main-content"');
  });
});
