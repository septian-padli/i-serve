import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import {
  PathnameContext,
  SearchParamsContext,
} from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { AuthPage } from '@/features/application/auth-page';
import { InternalQaNotice } from '@/features/auth-ui';
import { getUiCopy } from '@/lib/ui/i18n';
import { getStudentUiCopy } from '@/features/student/student-copy';
import { ErrorState } from '@/components/ui/state-feedback';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Sheet } from '@/components/ui/sheet';
import { LanguageSwitcher } from '@/components/layout/language-switcher';
import { ConversationObjectivesStatus } from '@/features/student/conversation-objectives-status';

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
    expect(id.actions.retry).not.toBe(en.actions.retry);
    expect(id.actions.dismissDialog).not.toBe(en.actions.dismissDialog);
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
    expect(id.conversation.live.objectivesAwaitingClosingNote).not.toBe(
      en.conversation.live.objectivesAwaitingClosingNote,
    );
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

  test('ErrorState renders localized retry copy from its locale prop', () => {
    const idMarkup = renderToStaticMarkup(
      <ErrorState
        title="Gagal"
        description="Coba lagi"
        onRetry={() => {}}
        locale="id"
      />,
    );
    expect(idMarkup).toContain(getUiCopy('id').actions.retry);
    expect(idMarkup).not.toContain(getUiCopy('en').actions.retry);
    const enMarkup = renderToStaticMarkup(
      <ErrorState title="Failed" description="Retry" onRetry={() => {}} />,
    );
    expect(enMarkup).toContain(getUiCopy('en').actions.retry);
  });
});

describe('P22 accessible markup', () => {
  test('Dialog and Sheet render localized close labels from locale prop', () => {
    const idDialog = renderToStaticMarkup(
      <Dialog open onOpenChange={() => {}} title="Konfirmasi" locale="id">
        <p>Body</p>
      </Dialog>,
    );
    expect(idDialog).toContain(
      `aria-label="${getUiCopy('id').actions.dismissDialog}"`,
    );
    expect(idDialog).not.toContain(
      `aria-label="${getUiCopy('en').actions.dismissDialog}"`,
    );

    const enDialog = renderToStaticMarkup(
      <Dialog open onOpenChange={() => {}} title="Confirm">
        <p>Body</p>
      </Dialog>,
    );
    expect(enDialog).toContain(
      `aria-label="${getUiCopy('en').actions.dismissDialog}"`,
    );

    const idSheet = renderToStaticMarkup(
      <Sheet open onOpenChange={() => {}} title="Tujuan" locale="id">
        <p>Body</p>
      </Sheet>,
    );
    expect(idSheet).toContain(
      `aria-label="${getUiCopy('id').actions.dismissDialog}"`,
    );
    expect(idSheet).toContain('aria-labelledby=');
  });

  test('shared button primitive preserves pressed state and minimum touch height', () => {
    const markup = renderToStaticMarkup(
      <Button type="button" aria-pressed="true">
        Tekan
      </Button>,
    );
    expect(markup).toContain('aria-pressed="true"');
    expect(markup).toContain('min-h-11');
  });

  test('live header source keeps icon-only names and 44px targets as a supplement', () => {
    const source = readFileSync(
      'src/features/student/conversation-live-view.tsx',
      'utf8',
    );
    expect(source).toContain('min-h-11 w-11 shrink-0');
    expect(source).toContain('aria-pressed={captionsEnabled}');
    expect(source).toContain('aria-pressed={micMuted}');
  });
});

describe('P22 C09 objective progress presentation', () => {
  test('always-mounted live region announces the pending-closing note only when applicable', () => {
    const en = getStudentUiCopy('en');
    const id = getStudentUiCopy('id');
    expect(en.conversation.live.objectivesAwaitingClosingNote).toContain(
      'pending',
    );
    expect(id.conversation.live.objectivesAwaitingClosingNote).toContain(
      'menunggu',
    );

    const shown = renderToStaticMarkup(
      <ConversationObjectivesStatus
        locale="id"
        awaitingClosing
        allListedObjectivesMet
      />,
    );
    expect(shown).toContain('role="status"');
    expect(shown).toContain('aria-live="polite"');
    expect(shown).toContain(id.conversation.live.objectivesAwaitingClosingNote);
    expect(shown).toContain('text-pretty');

    const hidden = renderToStaticMarkup(
      <ConversationObjectivesStatus
        locale="id"
        awaitingClosing={false}
        allListedObjectivesMet={false}
      />,
    );
    expect(hidden).toContain('role="status"');
    expect(hidden).toContain('aria-live="polite"');
    expect(hidden).not.toContain(
      id.conversation.live.objectivesAwaitingClosingNote,
    );

    const notAllMet = renderToStaticMarkup(
      <ConversationObjectivesStatus
        locale="id"
        awaitingClosing
        allListedObjectivesMet={false}
      />,
    );
    expect(notAllMet).not.toContain(
      id.conversation.live.objectivesAwaitingClosingNote,
    );
  });
});
describe('internal QA disclosure at sign-in', () => {
  function renderLogin({
    locale = 'en',
    internalQaDisclosure,
  }: { locale?: 'en' | 'id'; internalQaDisclosure?: boolean } = {}): string {
    return renderToStaticMarkup(
      <AppRouterContext.Provider value={MOCK_APP_ROUTER}>
        <PathnameContext.Provider value="/login">
          <SearchParamsContext.Provider value={new URLSearchParams()}>
            <AuthPage
              mode="login"
              locale={locale}
              internalQaDisclosure={internalQaDisclosure}
            />
          </SearchParamsContext.Provider>
        </PathnameContext.Provider>
      </AppRouterContext.Provider>,
    );
  }
  test('renders the bilingual EN/ID disclosure only when enabled', () => {
    const notice = renderToStaticMarkup(<InternalQaNotice locale="en" />);
    expect(notice).toContain('Internal QA workspace');
    expect(notice).toContain('Ruang kerja QA internal');
    expect(notice).toContain('It is not certified evidence.');
    expect(notice).toContain('Data ini bukan bukti tersertifikasi.');
    const enabledEn = renderLogin({
      locale: 'en',
      internalQaDisclosure: true,
    });
    expect(enabledEn).toContain('data-testid="internal-qa-disclosure"');
    expect(enabledEn).toContain('Internal QA workspace');
    expect(enabledEn).toContain('Data ini bukan bukti tersertifikasi.');
    const enabledId = renderLogin({
      locale: 'id',
      internalQaDisclosure: true,
    });
    expect(enabledId).toContain('Internal QA workspace');
    expect(enabledId).toContain('It is not certified evidence.');
    expect(enabledId).toContain('Ruang kerja QA internal');
    expect(renderLogin({ locale: 'en' })).not.toContain('Internal QA');
    expect(renderLogin({ locale: 'id' })).not.toContain('Internal QA');
  });
});
