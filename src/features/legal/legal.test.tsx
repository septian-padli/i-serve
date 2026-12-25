import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import type { RichTextDocument } from '@/components/patterns/rich-text-types';
import type { LegalDocumentLocaleAdmin } from '@/contracts/dto/legal';
import { RegisterForm } from '@/features/auth-ui/register-form';
import { LegalPage } from './legal-page';
import { getLegalCopy } from './legal-copy';
import {
  collectRichTextHeadings,
  containsImageNode,
  isRichTextDocumentEmpty,
  resolveLegalDocumentContent,
} from './legal-content';

const routerStub = {
  push: () => {},
  replace: () => {},
  refresh: () => {},
  back: () => {},
  forward: () => {},
  prefetch: () => {},
} as never;

const sampleContent: RichTextDocument = {
  type: 'doc',
  content: [
    {
      type: 'heading',
      attrs: { level: 2 },
      content: [{ type: 'text', text: 'About this platform' }],
    },
    {
      type: 'paragraph',
      content: [{ type: 'text', text: 'Body copy for the legal document.' }],
    },
    {
      type: 'heading',
      attrs: { level: 2 },
      content: [{ type: 'text', text: 'About this platform' }],
    },
  ],
};

const emptyContent: RichTextDocument = {
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text: '' }] }],
};

function localeRecord(
  locale: 'en' | 'id',
  content: RichTextDocument,
): LegalDocumentLocaleAdmin {
  return {
    documentId: 'privacy',
    locale,
    content,
    updatedBy: '019b1c2d-3e4f-7a8b-9c0d-1e2f3a4b5c6',
    updatedAt: '2026-12-20T10:00:00.000Z',
  };
}

describe('legal pages', () => {
  for (const locale of ['en', 'id'] as const) {
    for (const document of ['privacy', 'terms'] as const) {
      test(`renders ${document} in ${locale} with TOC anchors and localized links`, () => {
        const copy = getLegalCopy(locale, document);
        const markup = renderToStaticMarkup(
          <AppRouterContext.Provider value={routerStub}>
            <LegalPage
              document={document}
              locale={locale}
              content={sampleContent}
              updatedAt="2026-12-20T10:00:00.000Z"
            />
          </AppRouterContext.Provider>,
        );

        expect(markup).toContain(`lang="${locale}"`);
        expect(markup).toContain('<h1');
        expect(markup).toContain(
          `<em class="italic font-normal">${copy.titleAccent}</em>`,
        );
        expect(markup).toContain(copy.updatedLabel);
        expect(markup).toContain('dateTime="2026-12-20T10:00:00.000Z"');
        expect(markup).toContain(copy.tocLabel);
        expect(markup).toContain('href="#about-this-platform"');
        expect(markup).toContain('id="about-this-platform"');
        expect(markup).toContain('href="#about-this-platform-2"');
        expect(markup).toContain('id="about-this-platform-2"');
        expect(markup).toContain('Body copy for the legal document.');
        expect(markup).not.toContain('Draft template');
        expect(markup).not.toContain('Draf template');
        expect(markup).toContain(`href="${copy.relatedHref}?locale=${locale}"`);
        expect(markup).toContain(`href="/?locale=${locale}"`);
        // PublicShell footer includes both legal routes for cross-navigation.
        expect(markup).toContain(`href="/privacy?locale=${locale}"`);
        expect(markup).toContain(`href="/terms?locale=${locale}"`);
      });
    }
  }

  test('renders the illustrated empty state when both locales are empty', () => {
    const copy = getLegalCopy('en', 'privacy');
    const markup = renderToStaticMarkup(
      <AppRouterContext.Provider value={routerStub}>
        <LegalPage
          document="privacy"
          locale="en"
          content={null}
          updatedAt={null}
        />
      </AppRouterContext.Provider>,
    );

    expect(markup).toContain(copy.emptyTitle);
    expect(markup).toContain(copy.emptyDescription);
    expect(markup).toContain('<svg');
    expect(markup).not.toContain('id="about-this-platform"');
    expect(markup).not.toContain('Last updated');
  });

  test('treats an editor document with only empty paragraphs as empty', () => {
    expect(isRichTextDocumentEmpty(emptyContent)).toBe(true);
    expect(isRichTextDocumentEmpty(sampleContent)).toBe(false);
  });
});

describe('legal document content helpers', () => {
  test('prefers the active locale and falls back to the other locale', () => {
    const en = localeRecord('en', sampleContent);
    const id = localeRecord('id', sampleContent);
    expect(resolveLegalDocumentContent({ en, id }, 'id')?.locale).toBe('id');
    expect(resolveLegalDocumentContent({ en, id: null }, 'id')?.locale).toBe(
      'en',
    );
    expect(
      resolveLegalDocumentContent(
        { en: null, id: localeRecord('id', emptyContent) },
        'en',
      ),
    ).toBeNull();
  });

  test('collects deduplicated heading ids in render order', () => {
    expect(
      collectRichTextHeadings(sampleContent).map((heading) => heading.id),
    ).toEqual(['about-this-platform', 'about-this-platform-2']);
  });

  test('avoids collisions with suffixed headings and shell ids', () => {
    const heading = (text: string) => ({
      type: 'heading' as const,
      attrs: { level: 2 },
      content: [{ type: 'text' as const, text }],
    });
    const content: RichTextDocument = {
      type: 'doc',
      content: [
        heading('Overview'),
        heading('Overview'),
        heading('Overview 2'),
        heading('Main content'),
      ],
    };
    expect(collectRichTextHeadings(content).map((item) => item.id)).toEqual([
      'overview',
      'overview-2',
      'overview-2-2',
      'main-content-2',
    ]);
  });

  test('detects image nodes anywhere in the rich text tree', () => {
    const withImage: RichTextDocument = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            {
              type: 'image',
              attrs: {
                assetId: '019b1c2d-3e4f-7a8b-9c0d-1e2f3a4b5c6',
                alt: 'Evidence',
              },
            },
          ],
        },
      ],
    };
    expect(containsImageNode(withImage)).toBe(true);
    expect(containsImageNode(sampleContent)).toBe(false);
  });
});

describe('registration notice', () => {
  test('links to the Privacy Policy without a checkbox in both locales', () => {
    for (const [locale, label] of [
      ['en', 'Privacy Policy'],
      ['id', 'Kebijakan Privasi'],
    ] as const) {
      const html = renderToStaticMarkup(
        <AppRouterContext.Provider value={routerStub}>
          <RegisterForm
            locale={locale}
            onSubmit={async () => ({ ok: true }) as never}
          />
        </AppRouterContext.Provider>,
      );
      expect(html).toContain(`href="/privacy?locale=${locale}"`);
      expect(html).toContain(label);
      expect(html).not.toContain('type="checkbox"');
    }
  });
});
