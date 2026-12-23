import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { getUiCopy } from '@/lib/ui/i18n';
import { getStudentUiCopy } from '@/features/student/student-copy';
import { ErrorState } from '@/components/ui/state-feedback';
import { Dialog } from '@/components/ui/dialog';
import { Sheet } from '@/components/ui/sheet';
import { LanguageSwitcher } from '@/components/layout/language-switcher';

const MOCK_APP_ROUTER = {
  back: () => {},
  forward: () => {},
  refresh: () => {},
  push: () => {},
  replace: () => {},
  prefetch: () => {},
  bfcacheId: 'test-bfcache',
};

function renderWithRouter(node: React.ReactNode): string {
  return renderToStaticMarkup(
    <AppRouterContext.Provider value={MOCK_APP_ROUTER}>
      {node}
    </AppRouterContext.Provider>,
  );
}

function deepKeys(value: unknown, prefix = ''): string[] {
  if (value === null || typeof value !== 'object') return [prefix];
  if (Array.isArray(value)) {
    return value.flatMap((item, index) =>
      deepKeys(item, `${prefix}[${index}]`),
    );
  }
  return Object.entries(value as Record<string, unknown>).flatMap(
    ([key, item]) => deepKeys(item, prefix ? `${prefix}.${key}` : key),
  );
}

function leafStrings(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(leafStrings);
  if (value && typeof value === 'object') {
    return Object.values(value as Record<string, unknown>).flatMap(leafStrings);
  }
  return [];
}

describe('P22 localization parity', () => {
  test('UI dictionary has identical keys and non-empty strings for en and id', () => {
    const en = getUiCopy('en');
    const id = getUiCopy('id');
    expect(deepKeys(id)).toEqual(deepKeys(en));
    for (const text of leafStrings(en)) {
      expect(text.trim().length).toBeGreaterThan(0);
    }
    for (const text of leafStrings(id)) {
      expect(text.trim().length).toBeGreaterThan(0);
    }
  });

  test('student UI copy has identical keys and non-empty strings for en and id', () => {
    const en = getStudentUiCopy('en');
    const id = getStudentUiCopy('id');
    expect(deepKeys(id)).toEqual(deepKeys(en));
    for (const text of leafStrings(en)) {
      expect(text.trim().length).toBeGreaterThan(0);
    }
    for (const text of leafStrings(id)) {
      expect(text.trim().length).toBeGreaterThan(0);
    }
  });

  test('locale switcher marks active locale and labels both options in Indonesian', () => {
    const id = getUiCopy('id');
    const markup = renderWithRouter(
      <LanguageSwitcher
        locale="id"
        onLocaleChange={() => {}}
        labelStyle="short"
      />,
    );
    expect(markup).toContain(`aria-label="${id.locale.label}"`);
    expect(markup).toContain('aria-pressed="true"');
    expect(markup).toContain('Bahasa Indonesia');
    expect(markup).toContain('English');
    expect(markup).not.toContain('aria-pressed="true" aria-label="English"');
  });

  test('ErrorState defaults to localized retry copy', () => {
    expect(
      renderToStaticMarkup(
        <ErrorState
          title="Gagal"
          description="Coba lagi"
          onRetry={() => {}}
          locale="id"
        />,
      ),
    ).toContain(getUiCopy('id').actions.retry);
    expect(
      renderToStaticMarkup(
        <ErrorState title="Failed" description="Retry" onRetry={() => {}} />,
      ),
    ).toContain(getUiCopy('en').actions.retry);
  });
});

describe('P22 accessible markup', () => {
  test('Dialog and Sheet close controls carry accessible labels', () => {
    const dialog = renderToStaticMarkup(
      <Dialog open onOpenChange={() => {}} title="Confirm">
        <p>Body</p>
      </Dialog>,
    );
    expect(dialog).toContain(
      `aria-label="${getUiCopy('en').actions.dismissDialog}"`,
    );

    const sheet = renderToStaticMarkup(
      <Sheet open onOpenChange={() => {}} title="Objectives">
        <p>Body</p>
      </Sheet>,
    );
    expect(sheet).toContain(
      `aria-label="${getUiCopy('en').actions.dismissDialog}"`,
    );
    expect(sheet).toContain('aria-labelledby=');
  });

  test('shared controls use icon-only accessible names and >=44px touch targets', () => {
    const source = readFileSync(
      'src/features/student/conversation-live-view.tsx',
      'utf8',
    );
    expect(source).toContain('min-h-11 w-11 shrink-0');
    expect(source).toContain('aria-pressed={captionsEnabled}');
    expect(source).toContain('aria-pressed={micMuted}');
  });

  test('live status and error regions announce politely and assertively', () => {
    const source = readFileSync(
      'src/features/student/conversation-live-view.tsx',
      'utf8',
    );
    expect(source).toContain('aria-live="polite"');
    expect(source).toContain('role="alert"');
    expect(source).toContain('SkipLink');
  });
});

describe('P22 C09 objective progress presentation', () => {
  test('listed public objectives do not claim full session completion', () => {
    const en = getStudentUiCopy('en');
    const id = getStudentUiCopy('id');
    expect(en.conversation.live.objectivesAwaitingClosingNote).toContain(
      'pending',
    );
    expect(id.conversation.live.objectivesAwaitingClosingNote).toContain(
      'menunggu',
    );
    const source = readFileSync(
      'src/features/student/conversation-live-view.tsx',
      'utf8',
    );
    expect(source).toContain('allListedObjectivesMet');
    expect(source).toContain('awaitingClosing');
    expect(source).toContain('objectivesAwaitingClosingNote');
    expect(source).toContain('objectivesListedLabel');
  });
});
