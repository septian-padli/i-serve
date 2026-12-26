import { describe, expect, test } from 'bun:test';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderToStaticMarkup } from 'react-dom/server';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import type { UiLocale } from '@/lib/ui/types';
import { getLandingCopy, type LandingCopy } from './landing-copy';
import { LandingPage, type LandingPageProps } from './landing-page';
import { resolveQualityProfile } from './orb-director';

const SOURCE_DIR = dirname(fileURLToPath(import.meta.url));

const STEP_ICONS = ['user', 'book', 'microphone'] as const;
const STEP_NUMBERS = ['01', '02', '03'] as const;
const EN_STEP_TITLES = [
  'Get connected.',
  'Find your path.',
  'Speak with confidence.',
] as const;

const ACTIVITY_IDS = ['conversation', 'activity', 'vocab_focus'] as const;
const ACTIVITY_NAMES = ['Meet the Guest', 'Catch the Point', 'Language Boost'];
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

/** Markup of one section, from its opening tag to the start of the footer. */
function sectionMarkup(markup: string, id: 'start' | 'activities'): string {
  const start = markup.indexOf(`id="${id}"`);
  const footer = markup.indexOf('<footer');
  return markup.slice(start, footer === -1 ? undefined : footer);
}

/** Landing implementation sources, excluding this test file. */
function landingSourceFiles(directory = SOURCE_DIR): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...landingSourceFiles(path));
    } else if (
      (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) &&
      !entry.name.endsWith('.test.ts') &&
      !entry.name.endsWith('.test.tsx')
    ) {
      files.push(path);
    }
  }
  return files;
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

    expect(`${en.activities.titleLead} ${en.activities.titleAccent}`).toBe(
      'Listen. Answer. Be understood.',
    );
    expect(`${id.activities.titleLead} ${id.activities.titleAccent}`).toBe(
      'Dengarkan. Jawab. Dipahami.',
    );
    expect(
      en.activities.description.startsWith('What will you practise?'),
    ).toBe(true);
    expect(
      id.activities.description.startsWith('Apa yang akan Anda latih?'),
    ).toBe(true);
    expect(`${en.start.titleLead} ${en.start.titleAccent}`).toBe(
      'Your journey starts here.',
    );
    expect(`${id.start.titleLead} ${id.start.titleAccent}`).toBe(
      'Perjalanan Anda dimulai di sini.',
    );
    expect(
      `${en.start.closing.titleLead} ${en.start.closing.titleAccent}`,
    ).toBe('Make your voice heard.');
    expect(
      `${id.start.closing.titleLead} ${id.start.closing.titleAccent}`,
    ).toBe('Buat suara Anda didengar.');
    expect(en.start.description.trim().length).toBeGreaterThan(0);
    expect(en.start.closing.description.trim().length).toBeGreaterThan(0);
    expect(en.start.privacyNote).toContain(
      'never kept as a permanent voice recording',
    );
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
    expect(en.start.steps.map((step) => step.step)).toEqual([...STEP_NUMBERS]);
    expect(id.start.steps.map((step) => step.step)).toEqual([...STEP_NUMBERS]);
    expect(en.start.steps.map((step) => step.icon)).toEqual([...STEP_ICONS]);
    expect(id.start.steps.map((step) => step.icon)).toEqual([...STEP_ICONS]);
    expect(en.start.steps.map((step) => step.title)).toEqual([
      ...EN_STEP_TITLES,
    ]);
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
      expect(copy.footer.legalLinks.map((link) => link.href)).toEqual([
        '/privacy',
        '/terms',
      ]);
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
    expect(text).toContain('Your journey starts here.');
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
    expect(markup).toContain('href="/privacy?locale=id"');
    expect(markup).toContain('href="/terms?locale=id"');
    expect(markup).toContain('id="main-content"');
    // Activity cards use the supplied WebP illustrations instead of Lucide glyphs.
    for (const asset of [
      '/assets/images/meet-the-guest.webp',
      '/assets/images/catch-the-point.webp',
      '/assets/images/language-boost.webp',
    ]) {
      expect(markup).toContain(encodeURIComponent(asset));
    }
  });

  test('prefers the dashboard destination over the auth calls to action', () => {
    const markup = renderLanding('en', { dashboardHref: '/app?locale=en' });

    expect(markup).toContain('href="/app?locale=en"');
    expect(markup).not.toContain('href="/register?locale=en"');
    expect(markup).not.toContain('href="/login?locale=en"');
  });

  test('wraps activities and start in one continuous night environment', () => {
    for (const locale of ['en', 'id'] as const) {
      const markup = renderLanding(locale);

      const nightStart = markup.indexOf('data-landing-environment="night"');
      const heroStart = markup.indexOf('id="hero"');
      const activitiesStart = markup.indexOf('id="activities"');
      const startStart = markup.indexOf('id="start"');
      const footerStart = markup.indexOf('<footer');

      expect(
        nightStart,
        `${locale} must declare the night wrapper`,
      ).toBeGreaterThan(-1);
      expect(markup).toContain('class="landing-night"');
      expect(heroStart).toBeGreaterThan(-1);
      expect(nightStart).toBeGreaterThan(heroStart);
      expect(activitiesStart).toBeGreaterThan(nightStart);
      expect(startStart).toBeGreaterThan(nightStart);
      expect(footerStart).toBeGreaterThan(startStart);
      expect(markup.slice(nightStart, footerStart)).toContain('id="start"');

      // The footer repeats the night scope, and nothing else joins it.
      expect(markup).toMatch(/<footer[^>]*class="[^"]*\blanding-night\b/);
      expect(markup.match(/\blanding-night\b/g)).toHaveLength(2);
    }
  });

  test('renders the activity phrase with an italic accent in both locales', () => {
    const en = renderLanding('en');
    expect(en).toContain('<em>Be understood.</em>');
    expect(visibleText(en)).toContain('Listen. Answer. Be understood.');

    const id = renderLanding('id');
    expect(id).toContain('<em>Dipahami.</em>');
    expect(visibleText(id)).toContain('Dengarkan. Jawab. Dipahami.');
  });

  test('renders the three-step journey and the closing finale inside the night start section', () => {
    const markup = renderLanding('en');
    const start = sectionMarkup(markup, 'start');

    // Approved heading lockups: lead plus italic accent, no stray copy.
    expect(start).toContain('id="landing-start-title"');
    expect(start).toContain('>Your journey <em>starts here.</em></h2>');
    expect(start).toContain('Make your voice <em>heard.</em>');

    // Three editorial steps with decorative numerals and icons.
    expect(start.match(/<li\b[^>]*data-accent="/g)).toHaveLength(3);
    for (const number of STEP_NUMBERS) {
      expect(start).toContain(`aria-hidden="true">${number}</span>`);
    }
    expect(start.match(/landing-journey__icon/g)).toHaveLength(3);
    const stepText = visibleText(start);
    for (const title of EN_STEP_TITLES) {
      expect(stepText).toContain(title);
    }

    // The closing finale lives inside #start and keeps both anonymous CTAs.
    expect(start).toContain('data-landing-finale');
    expect(start).toContain('href="/register?locale=en"');
    expect(start).toContain('href="/login?locale=en"');
    expect(stepText).toContain(
      'When voice practice is active, student audio is processed temporarily',
    );

    // The journey illustration is the supplied WebP, decorative and sized.
    expect(markup).toContain('src="/assets/images/book-mic-illustration.webp"');
    expect(
      markup.match(/src="\/assets\/images\/book-mic-illustration\.webp"/g),
    ).toHaveLength(1);
    const journeyArtIndex = markup.indexOf(
      'src="/assets/images/book-mic-illustration.webp"',
    );
    const journeyArt = markup.slice(
      journeyArtIndex - 220,
      journeyArtIndex + 320,
    );
    expect(journeyArt).toContain('alt=""');
    expect(journeyArt).toContain('aria-hidden="true"');
    expect(journeyArt).toContain('width="632"');
    expect(journeyArt).toContain('height="632"');
    expect(journeyArt).toContain('loading="lazy"');
    expect(journeyArt).not.toContain('role="img"');

    // The finale orb is one decorative, server-rendered scene with a fixed
    // speaking visual and no voice-state controls or live semantics. Check it
    // per locale inside #start; the document-wide test below owns the global
    // canvas and aria-pressed negatives.
    const finaleStart = {
      en: start,
      id: sectionMarkup(renderLanding('id'), 'start'),
    };
    for (const locale of ['en', 'id'] as const) {
      const localeStart = finaleStart[locale];
      expect(localeStart).toContain('data-orb-section="closing"');
      expect(localeStart).toContain('data-orb-voice-state="speaking"');
      expect(localeStart).toContain('data-orb-interactive="true"');
      expect(localeStart).toContain('landing-fallback');
      expect(localeStart).not.toContain('aria-label="');
      expect(localeStart).not.toContain('aria-live');
      expect(localeStart).not.toContain('role="img"');
    }
    expect(markup).not.toContain('<title>');

    // Authenticated visitors only see their dashboard inside the finale.
    const dashboard = sectionMarkup(
      renderLanding('en', { dashboardHref: '/app?locale=en' }),
      'start',
    );
    expect(dashboard).toContain('data-landing-finale');
    expect(dashboard).toContain('href="/app?locale=en"');
    expect(dashboard).not.toContain('href="/register');
    expect(dashboard).not.toContain('href="/login');
  });

  test('confines the WebGL orb and keeps GSAP and scroll-choreography out', () => {
    const files = landingSourceFiles();
    expect(files.length).toBeGreaterThan(0);

    const orbRenderer = 'voice-orb-canvas.tsx';
    const forbiddenSpecifiers = new Set([
      'gsap',
      'gsap/ScrollTrigger',
      'scrolltrigger',
    ]);

    for (const file of files) {
      const source = readFileSync(file, 'utf8');
      const specifiers = [
        ...source.matchAll(/(?:from\s+|require\s*\(\s*)['"]([^'"]+)['"]/g),
      ].map((match) => match[1] ?? '');
      const isOrbRenderer = file.endsWith(orbRenderer);

      for (const specifier of specifiers) {
        expect(
          forbiddenSpecifiers.has(specifier),
          `${file} must not import ${specifier}`,
        ).toBe(false);
        if (specifier === 'three' || specifier.startsWith('@react-three/')) {
          expect(
            isOrbRenderer,
            `${file} must not import ${specifier}; WebGL stays in ${orbRenderer}`,
          ).toBe(true);
        }
      }

      expect(source, `${file} must not reference ScrollTrigger`).not.toContain(
        'ScrollTrigger',
      );
      if (!isOrbRenderer) {
        expect(
          source,
          `${file} must not reference ShaderMaterial`,
        ).not.toContain('ShaderMaterial');
        expect(
          source,
          `${file} must not reference WebGLRenderer`,
        ).not.toContain('WebGLRenderer');
      }
    }
  });

  test('keeps one decorative finale orb and no retired chapters or preview controls', () => {
    for (const locale of ['en', 'id'] as const) {
      const markup = renderLanding(locale);

      for (const removed of [
        'landing-orb-stage',
        'data-scene',
        'scene-',
        'landing-wave',
        'data-theme-polarity',
        'Illustrative preview',
        'Pratinjau ilustratif',
      ]) {
        expect(
          markup,
          `${locale} markup must not contain "${removed}"`,
        ).not.toContain(removed);
      }

      expect(
        markup.match(/data-orb-section="closing"/g)?.length ?? 0,
        `${locale} keeps exactly one finale orb`,
      ).toBe(1);
      expect(markup).not.toContain('<canvas');
      expect(markup).not.toContain('aria-pressed');
    }
  });
});

describe('finale orb quality profile', () => {
  test('gives weak hardware the lightest profile regardless of width', () => {
    const phone = resolveQualityProfile(390, {});
    expect(resolveQualityProfile(1440, { hardwareConcurrency: 4 })).toEqual(
      phone,
    );
    expect(resolveQualityProfile(1440, { deviceMemory: 4 })).toEqual(phone);
    expect(
      resolveQualityProfile(1440, { hardwareConcurrency: 8, deviceMemory: 8 })
        .particleCount,
    ).toBe(520);
    // Browsers that expose neither hint keep the width-based profile.
    expect(resolveQualityProfile(1440, {}).particleCount).toBe(520);
  });
});
