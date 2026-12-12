import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import type { UiLocale } from '@/lib/ui/types';
import { getLandingCopy, type LandingCopy } from './landing-copy';
import { LandingPage, type LandingPageProps } from './landing-page';

const ACTIVITY_IDS = ['conversation', 'activity', 'vocab_focus'] as const;
const ACTIVITY_NAMES = ['AI Conversation', 'AI Activity', 'Vocab Focus'];
const RETIRED_COPY_KEYS = [
  'orb',
  'enter',
  'conversation',
  'activity',
  'vocab',
  'journey',
  'roles',
  'closing',
];

const routerStub = {
  push: () => {},
  replace: () => {},
  refresh: () => {},
  back: () => {},
  forward: () => {},
  prefetch: () => {},
} as never;

function renderLanding(
  locale: UiLocale,
  overrides: Partial<LandingPageProps> = {},
): string {
  return renderToStaticMarkup(
    <AppRouterContext.Provider value={routerStub}>
      <LandingPage
        locale={locale}
        loginHref={`/login?locale=${locale}`}
        registerHref={`/register?locale=${locale}`}
        enHref="/?locale=en"
        idHref="/?locale=id"
        {...overrides}
      />
    </AppRouterContext.Provider>,
  );
}

/** Server-rendered text without tags, for assertions that span inline markup. */
function visibleText(markup: string): string {
  return markup
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function landingSections(markup: string): string[] {
  return [...markup.matchAll(/data-landing-section="([a-z]+)"/g)].map(
    (match) => match[1] ?? '',
  );
}

describe('landing copy and localization invariants', () => {
  test('keeps the exact bilingual headline and the three-activity, three-step model', () => {
    const en = getLandingCopy('en');
    const id = getLandingCopy('id');

    expect(`${en.hero.titleLead} ${en.hero.titleAccent}`).toBe(
      'Go beyond the menu.',
    );
    expect(`${id.hero.titleLead} ${id.hero.titleAccent}`).toBe(
      'Melampaui sekadar menu.',
    );

    expect(en.activities.title).toBe('What will you practise?');
    expect(en.start.title).toBe('Start your learning journey.');
    expect(en.activities.items.map((item) => item.id)).toEqual([
      ...ACTIVITY_IDS,
    ]);
    expect(id.activities.items.map((item) => item.id)).toEqual([
      ...ACTIVITY_IDS,
    ]);
    expect(en.activities.items.map((item) => item.name)).toEqual(
      ACTIVITY_NAMES,
    );

    // Exercise names stay in English in both locales; UI prose localizes.
    expect(id.activities.items.map((item) => item.name)).toEqual(
      ACTIVITY_NAMES,
    );
    for (const item of [...en.activities.items, ...id.activities.items]) {
      expect(item.description.trim().length).toBeGreaterThan(0);
    }

    expect(en.start.steps).toHaveLength(3);
    expect(id.start.steps).toHaveLength(3);
    for (const step of [...en.start.steps, ...id.start.steps]) {
      expect(step.step.trim().length).toBeGreaterThan(0);
      expect(step.title.trim().length).toBeGreaterThan(0);
      expect(step.detail.trim().length).toBeGreaterThan(0);
    }

    // Navigation and footer reuse the same two in-page anchors.
    for (const copy of [en, id]) {
      expect(copy.nav.links.activities.trim().length).toBeGreaterThan(0);
      expect(copy.nav.links.start.trim().length).toBeGreaterThan(0);
      expect(copy.footer.links.map((link) => link.href)).toEqual(
        expect.arrayContaining(['#activities', '#start']),
      );
    }
  });

  test('drops the retired chapter, orb, preview and role copy entirely', () => {
    for (const locale of ['en', 'id'] as const) {
      const copy = getLandingCopy(locale) as LandingCopy &
        Record<string, unknown>;

      for (const key of RETIRED_COPY_KEYS) {
        expect(
          copy,
          `${locale} copy must not keep "${key}"`,
        ).not.toHaveProperty(key);
      }
      expect(copy.nav).not.toHaveProperty('sceneLinks');

      const serialized = JSON.stringify(copy);
      for (const removed of ['Illustrative preview', 'Pratinjau ilustratif']) {
        expect(serialized).not.toContain(removed);
      }
    }
  });
});

describe('landing server-rendered information architecture', () => {
  test('renders exactly hero, activities and start in English', () => {
    const markup = renderLanding('en');

    expect(landingSections(markup)).toEqual(['hero', 'activities', 'start']);
    expect(markup.match(/data-landing-section="/g)).toHaveLength(3);
    expect(markup).toContain('id="landing-hero-title"');
    expect(markup).toContain('id="landing-activities-title"');
    expect(markup).toContain('id="landing-start-title"');

    const text = visibleText(markup);
    expect(text).toContain('Go beyond the menu.');
    expect(text).toContain('What will you practise?');
    expect(text).toContain('Start your learning journey.');
    for (const name of ACTIVITY_NAMES) {
      expect(text).toContain(name);
    }

    expect(markup).toContain('href="/register?locale=en"');
    expect(markup).toContain('href="/login?locale=en"');
    expect(markup).toContain('id="main-content"');
    expect(markup).toContain('id="activities"');
    expect(markup).toContain('id="start"');
    expect(markup).toContain('lang="en"');
  });

  test('renders localized Indonesian chrome while exercise names stay English', () => {
    const markup = renderLanding('id');

    expect(landingSections(markup)).toEqual(['hero', 'activities', 'start']);

    const text = visibleText(markup);
    expect(text).toContain('Melampaui sekadar menu.');
    for (const name of ACTIVITY_NAMES) {
      expect(text).toContain(name);
    }

    expect(markup).toContain('lang="id"');
    expect(markup).toContain('href="/register?locale=id"');
    expect(markup).toContain('href="/login?locale=id"');
    expect(markup).toContain('id="main-content"');
  });

  test('prefers the dashboard destination over the auth calls to action', () => {
    const markup = renderLanding('en', { dashboardHref: '/app?locale=en' });

    expect(markup).toContain('href="/app?locale=en"');
    expect(markup).not.toContain('href="/register?locale=en"');
    expect(markup).not.toContain('href="/login?locale=en"');
  });

  test('leaves no orb, scene, preview or choreography markup behind', () => {
    for (const locale of ['en', 'id'] as const) {
      const markup = renderLanding(locale);

      for (const removed of [
        'data-orb-section',
        'landing-orb-stage',
        'data-scene',
        'scene-',
        'landing-wave',
        'landing-fallback',
        'data-theme-polarity',
        'Illustrative preview',
        'Pratinjau ilustratif',
      ]) {
        expect(
          markup,
          `${locale} markup must not contain "${removed}"`,
        ).not.toContain(removed);
      }
      expect(markup).not.toContain('<canvas');
    }
  });
});
