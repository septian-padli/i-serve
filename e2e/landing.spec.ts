import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  LECTURER_EMAIL,
  LECTURER_PASSWORD,
  requireEnv,
} from './support/accounts';
import { registerStudent, signIn, uniqueStudentEmail } from './support/auth';

const EN_HERO = 'Go beyond the menu.';
const ID_HERO = 'Melampaui sekadar menu.';
const ID_ACTIVITIES = 'Dengarkan. Jawab. Dipahami.';
const ACTIVITY_NAMES = ['Meet the Guest', 'Catch the Point', 'Language Boost'];
const EN_START = 'Your journey starts here.';
const EN_STEPS = [
  'Get connected.',
  'Find your path.',
  'Speak with confidence.',
] as const;

const SECTION_ORDER = ['hero', 'activities', 'start'] as const;

const landingSection = (page: Page, id: (typeof SECTION_ORDER)[number]) =>
  page.locator(`[data-landing-section="${id}"]`);

type Rgb = { r: number; g: number; b: number };

const PAPER: Rgb = { r: 250, g: 244, b: 233 };

function relativeLuminance({ r, g, b }: Rgb): number {
  const channel = (value: number) => {
    const normalized = value / 255;
    return normalized <= 0.04045
      ? normalized / 12.92
      : ((normalized + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function contrastRatio(foreground: Rgb, background: Rgb): number {
  const [lighter, darker] = [
    relativeLuminance(foreground),
    relativeLuminance(background),
  ].sort((a, b) => b - a);
  return (lighter + 0.05) / (darker + 0.05);
}

function blend(foreground: Rgb, background: Rgb, alpha: number): Rgb {
  return {
    r: foreground.r * alpha + background.r * (1 - alpha),
    g: foreground.g * alpha + background.g * (1 - alpha),
    b: foreground.b * alpha + background.b * (1 - alpha),
  };
}

function expectColorClose(
  actual: Rgb,
  expected: Rgb,
  label: string,
  tolerance = 2,
): void {
  for (const channel of ['r', 'g', 'b'] as const) {
    expect(
      Math.abs(actual[channel] - expected[channel]),
      `${label} ${channel} channel`,
    ).toBeLessThanOrEqual(tolerance);
  }
}

/** Nearest opaque canvas behind an element, compositing translucent layers. */
async function effectiveBackground(locator: Locator): Promise<Rgb> {
  return locator.evaluate((node) => {
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    const context = canvas.getContext('2d');
    const parse = (value: string) => {
      if (!context || !value || !CSS.supports('color', value)) return null;
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = value;
      context.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
      return { r, g, b, a: a / 255 };
    };

    const layers: { r: number; g: number; b: number; a: number }[] = [];
    let current: Element | null = node;
    while (current) {
      const background = parse(getComputedStyle(current).backgroundColor);
      if (background && background.a > 0) layers.push(background);
      if (background && background.a >= 1) break;
      current = current.parentElement;
    }

    let result = { r: 255, g: 255, b: 255, a: 1 };
    for (let index = layers.length - 1; index >= 0; index -= 1) {
      const layer = layers[index];
      result = {
        r: layer.r * layer.a + result.r * (1 - layer.a),
        g: layer.g * layer.a + result.g * (1 - layer.a),
        b: layer.b * layer.a + result.b * (1 - layer.a),
        a: 1,
      };
    }
    return {
      r: Math.round(result.r),
      g: Math.round(result.g),
      b: Math.round(result.b),
    };
  });
}

/** WCAG contrast of an element's rendered text against its effective canvas. */
async function textContrast(locator: Locator): Promise<number> {
  const sample = await locator.evaluate((node) => {
    const style = getComputedStyle(node);
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    const context = canvas.getContext('2d');
    let color = { r: 0, g: 0, b: 0 };
    let colorAlpha = 1;
    if (context && CSS.supports('color', style.color)) {
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = style.color;
      context.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
      color = { r, g, b };
      colorAlpha = a / 255;
    }
    return {
      color,
      alpha: colorAlpha * Number(style.opacity),
    };
  });
  const background = await effectiveBackground(locator);
  return contrastRatio(
    blend(sample.color, background, sample.alpha),
    background,
  );
}

/**
 * The header cross-fades its background over 240ms while the custom-property
 * text colour flips immediately. Wait for the background transition to settle
 * before measuring contrast, otherwise a transient mid-transition pair can be
 * sampled as an accessibility failure.
 */
async function waitForHeaderTone(
  header: Locator,
  tone: 'light' | 'night',
): Promise<void> {
  const backgroundLuminance = () =>
    header.evaluate((node) => {
      const canvas = document.createElement('canvas');
      canvas.width = 1;
      canvas.height = 1;
      const context = canvas.getContext('2d');
      const value = getComputedStyle(node).backgroundColor;
      let color = { r: 0, g: 0, b: 0 };
      if (context && CSS.supports('color', value)) {
        context.clearRect(0, 0, 1, 1);
        context.fillStyle = value;
        context.fillRect(0, 0, 1, 1);
        const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
        color = { r, g, b };
      }
      const channel = (channelValue: number) => {
        const normalized = channelValue / 255;
        return normalized <= 0.04045
          ? normalized / 12.92
          : ((normalized + 0.055) / 1.055) ** 2.4;
      };
      return (
        0.2126 * channel(color.r) +
        0.7152 * channel(color.g) +
        0.0722 * channel(color.b)
      );
    });

  if (tone === 'night') {
    await expect
      .poll(backgroundLuminance, {
        message: 'header background must settle to the night tone',
        timeout: 3_000,
      })
      .toBeLessThan(0.05);
  } else {
    await expect
      .poll(backgroundLuminance, {
        message: 'header background must settle to the light tone',
        timeout: 3_000,
      })
      .toBeGreaterThan(0.8);
  }
}

async function expectThreeSections(page: Page): Promise<void> {
  const values = await page
    .locator('[data-landing-section]')
    .evaluateAll((sections) =>
      sections.map((section) => section.getAttribute('data-landing-section')),
    );
  expect(values).toEqual([...SECTION_ORDER]);

  for (const id of SECTION_ORDER) {
    await expect(landingSection(page, id)).toBeVisible();
  }
}

async function selectHeaderLanguage(page: Page, locale: 'en' | 'id') {
  const trigger = page
    .locator('header')
    .getByRole('combobox', { name: /Interface language|Bahasa antarmuka/ });
  await trigger.click();
  await page
    .getByRole('option', {
      name: locale === 'en' ? 'English' : 'Bahasa Indonesia',
      exact: true,
    })
    .click();
}

test.describe('public landing and infrastructure health', () => {
  test('renders only the three approved sections with their content model', async ({
    page,
  }) => {
    await page.goto('/');

    await expect(page.getByRole('heading', { level: 1 })).toHaveText(EN_HERO);
    await expectThreeSections(page);

    const hero = landingSection(page, 'hero');
    await expect(hero.locator('h1')).toHaveText(EN_HERO);
    await expect(
      hero.getByRole('heading', { level: 1, name: EN_HERO }),
    ).toBeVisible();

    const activities = landingSection(page, 'activities');
    await expect(
      activities.getByRole('heading', {
        level: 2,
        name: 'Listen. Answer. Be understood.',
      }),
    ).toBeVisible();
    await expect(activities.getByRole('heading', { level: 3 })).toHaveCount(3);
    for (const name of ACTIVITY_NAMES) {
      await expect(
        activities.getByRole('heading', { level: 3, name, exact: true }),
      ).toBeVisible();
    }

    const start = landingSection(page, 'start');
    await expect(
      start.getByRole('heading', {
        level: 2,
        name: 'Your journey starts here.',
      }),
    ).toBeVisible();
    await expect(start.locator('h2 em')).toHaveText('starts here.');
    await expect(start.locator('ol > li')).toHaveCount(3);
    await expect(
      start.getByRole('heading', {
        level: 3,
        name: 'Get connected.',
      }),
    ).toBeVisible();

    // The retired chapters and preview machinery must not render; the one
    // finale orb remains decorative and has no voice-state controls.
    for (const removed of [
      '.landing-orb-stage',
      '[data-scene]',
      '[id^="scene-"]',
      'a[href^="#scene-"]',
      '.landing-wave',
    ]) {
      await expect(page.locator(removed), removed).toHaveCount(0);
    }
    const finaleOrb = page.locator('[data-orb-section="closing"]');
    await expect(finaleOrb).toHaveCount(1);
    await expect(finaleOrb).toHaveAttribute('data-orb-voice-state', 'speaking');
    await expect(finaleOrb.locator('.landing-fallback')).toHaveCount(1);
    await expect(page.locator('[data-orb-section] button')).toHaveCount(0);
    await expect(page.getByText('Illustrative preview')).toHaveCount(0);
    await expect(page.getByText('Pratinjau ilustratif')).toHaveCount(0);
  });

  test('composes the three-step journey and the closing finale inside #start', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/');

    const start = landingSection(page, 'start');
    await expect(
      start.getByRole('heading', { level: 2, name: EN_START }),
    ).toBeVisible();
    await expect(start.locator('h2 em')).toHaveText('starts here.');

    const steps = start.locator('ol > li');
    await expect(steps).toHaveCount(3);
    for (const [index, title] of EN_STEPS.entries()) {
      const step = steps.nth(index);
      await expect(
        step.getByRole('heading', { level: 3, name: title, exact: true }),
      ).toBeVisible();
      const numeral = step.locator('.landing-journey__number');
      await expect(numeral).toHaveText(`0${index + 1}`);
      await expect(numeral).toHaveAttribute('aria-hidden', 'true');
    }

    // Decorative artwork: no accessible name and no raster/runtime semantics.
    const journeyArt = start.locator(
      'img[src$="/assets/images/book-mic-illustration.webp"]',
    );
    await expect(journeyArt).toHaveCount(1);
    await expect(journeyArt).toHaveAttribute('alt', '');
    await expect(journeyArt).toHaveAttribute('aria-hidden', 'true');
    await expect(journeyArt).toHaveAttribute('width', '632');
    await expect(journeyArt).toHaveAttribute('height', '632');
    await expect(journeyArt).toHaveAttribute('loading', 'lazy');

    const finale = start.locator('[data-landing-finale]');
    await expect(finale).toHaveCount(1);
    await expect(finale.getByRole('heading', { level: 3 })).toHaveText(
      'Make your voice heard.',
    );
    await expect(finale.locator('h3 em')).toHaveText('heard.');

    const orb = finale.locator('[data-orb-section="closing"]');
    await expect(orb).toHaveCount(1);
    await expect(orb).toHaveAttribute('data-orb-voice-state', 'speaking');
    await expect(orb).toHaveAttribute('aria-hidden', 'true');
    await expect(orb.locator('.landing-fallback')).toHaveCount(1);
    expect(await orb.getAttribute('aria-label')).toBeNull();
    await expect(finale.locator('[role="img"]')).toHaveCount(0);
    await expect(finale.locator('[aria-live]')).toHaveCount(0);
    await expect(finale.getByRole('button')).toHaveCount(0);
    await expect(finale.locator('audio, [aria-pressed]')).toHaveCount(0);

    // Anonymous state: both public CTAs plus the approved privacy note.
    await expect(
      finale.getByRole('link', { name: 'Register as Student', exact: true }),
    ).toHaveAttribute('href', /\/register/);
    await expect(
      finale.getByRole('link', { name: 'Sign in', exact: true }),
    ).toHaveAttribute('href', /\/login/);
    await expect(finale).toContainText(
      'never kept as a permanent voice recording',
    );

    // The finale follows the steps inside the same night section.
    const lastStep = await steps.last().boundingBox();
    const panel = await finale.boundingBox();
    expect(lastStep, 'last step geometry').not.toBeNull();
    expect(panel, 'finale geometry').not.toBeNull();
    if (lastStep && panel) {
      expect(panel.y).toBeGreaterThan(lastStep.y);
    }

    // 320px keeps the journey and finale inside the viewport.
    await page.setViewportSize({ width: 320, height: 900 });
    await page.goto('/');
    const fitsViewport = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    );
    expect(fitsViewport, 'no horizontal overflow at 320px').toBe(true);

    const mobilePanel = await landingSection(page, 'start')
      .locator('[data-landing-finale]')
      .boundingBox();
    expect(mobilePanel, 'mobile finale geometry').not.toBeNull();
    if (mobilePanel) {
      expect(mobilePanel.x).toBeGreaterThanOrEqual(-0.5);
      expect(mobilePanel.x + mobilePanel.width).toBeLessThanOrEqual(320.5);
    }
  });

  test('mounts the decorative finale orb near the viewport and pauses it offscreen', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/');

    const orb = page.locator('[data-orb-section="closing"]');
    await expect(orb).toHaveCount(1);
    await expect(orb).toHaveAttribute('data-orb-voice-state', 'speaking');
    await expect(orb).toHaveAttribute('aria-hidden', 'true');
    await expect(orb).toHaveAttribute('data-orb-interactive', 'true');

    await orb.scrollIntoViewIfNeeded();
    await expect
      .poll(() => orb.getAttribute('data-orb-webgl'), { timeout: 15_000 })
      .toMatch(/ready|fallback/);
    await expect(orb).toHaveAttribute('data-orb-paused', 'false');

    await page.evaluate(() => window.scrollTo(0, 0));
    await expect
      .poll(() => orb.getAttribute('data-orb-paused'), { timeout: 5_000 })
      .toBe('true');

    await expect(page.locator('[data-orb-section] button')).toHaveCount(0);
  });

  test('keeps the hero light and activities, start and footer one continuous night', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/');

    const hero = await effectiveBackground(landingSection(page, 'hero'));
    expectColorClose(hero, PAPER, 'hero canvas');
    expect(relativeLuminance(hero)).toBeGreaterThan(0.8);

    const activities = await effectiveBackground(
      landingSection(page, 'activities'),
    );
    const start = await effectiveBackground(landingSection(page, 'start'));
    const footer = await effectiveBackground(page.locator('footer'));

    for (const [label, color] of [
      ['activities', activities],
      ['start', start],
      ['footer', footer],
    ] as const) {
      expect(
        relativeLuminance(color),
        `${label} must sit on a dark night canvas`,
      ).toBeLessThan(0.05);
    }

    // One continuous environment: the three surfaces share the same base.
    expect(activities).toEqual(start);
    expect(activities).toEqual(footer);
    expect(activities).not.toEqual(hero);
  });

  test('adapts the sticky header polarity and keeps its text readable', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/');

    const header = page.locator('header.landing-header');
    await expect(header).toHaveAttribute('data-polarity', 'light');
    await expect(header).toHaveCSS('position', 'sticky');
    await waitForHeaderTone(header, 'light');

    const sectionLink = header.locator('a[href="#activities"]').first();
    const brandWordmark = header.getByText('i-serve', { exact: true }).first();
    expect(await textContrast(sectionLink)).toBeGreaterThanOrEqual(4.5);
    expect(await textContrast(brandWordmark)).toBeGreaterThanOrEqual(4.5);

    // An in-page anchor from the top must flip the header to night.
    await header.locator('a[href="#start"]').first().click();
    await expect(page).toHaveURL(/#start$/);
    await expect(header).toHaveAttribute('data-polarity', 'night');
    await waitForHeaderTone(header, 'night');
    expect(await textContrast(sectionLink)).toBeGreaterThanOrEqual(4.5);
    expect(await textContrast(brandWordmark)).toBeGreaterThanOrEqual(4.5);

    // Returning to the hero restores the light polarity.
    await page.evaluate(() => window.scrollTo({ top: 0 }));
    await expect(header).toHaveAttribute('data-polarity', 'light');
    await waitForHeaderTone(header, 'light');
  });

  test('renders three dark tinted activity cards with readable titles and descriptions', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/');

    const section = landingSection(page, 'activities');
    const sectionBackground = await effectiveBackground(section);
    const cards = section.locator('.landing-activity-card');
    await expect(cards).toHaveCount(3);

    const backgrounds: Rgb[] = [];
    for (let index = 0; index < 3; index += 1) {
      const card = cards.nth(index);
      const title = card.getByRole('heading', { level: 3 });
      await expect(title).toBeVisible();

      const background = await effectiveBackground(card);
      expect(relativeLuminance(background)).toBeLessThan(0.05);
      expect(background).not.toEqual({ r: 255, g: 255, b: 255 });
      expect(
        new Set([background.r, background.g, background.b]).size,
        'tinted, not neutral grey',
      ).toBeGreaterThan(1);
      expect(background).not.toEqual(sectionBackground);

      expect(await textContrast(title)).toBeGreaterThanOrEqual(4.5);
      const description = card.locator('p').first();
      await expect(description).toBeVisible();
      expect(await textContrast(description)).toBeGreaterThanOrEqual(4.5);

      backgrounds.push(background);
    }

    expect(backgrounds[0]).not.toEqual(backgrounds[1]);
    expect(backgrounds[1]).not.toEqual(backgrounds[2]);
    expect(backgrounds[0]).not.toEqual(backgrounds[2]);
  });

  test('offers Student registration and a shared sign-in destination', async ({
    page,
  }) => {
    await page.goto('/');

    const main = page.getByRole('main');
    const registerLinks = main.locator('a[href^="/register"]');
    expect(await registerLinks.count()).toBeGreaterThanOrEqual(1);
    for (const link of await registerLinks.all()) {
      await expect(link).toHaveAttribute('href', /\/register/);
    }
    await expect(
      main
        .getByRole('link', { name: 'Register as Student', exact: true })
        .first(),
    ).toBeVisible();
    await expect(
      main.getByRole('link', { name: 'Sign in', exact: true }).first(),
    ).toHaveAttribute('href', /\/login/);

    const primaryNav = page.getByRole('navigation', {
      name: 'Primary navigation',
    });
    const navRegister = primaryNav.locator('a[href^="/register"]');
    await expect(navRegister).toHaveCount(1);
    await expect(navRegister).toBeVisible();
    const navSignIn = primaryNav.locator('a[href^="/login"]');
    await expect(navSignIn).toHaveCount(1);
    await expect(navSignIn).toBeVisible();
  });

  test('switches the interface to Indonesian and back through the header language dropdown', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/?locale=en');

    await selectHeaderLanguage(page, 'id');
    await expect(page).toHaveURL(/locale=id/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(ID_HERO);
    await expect(page.locator('[lang="id"]').first()).toBeVisible();
    await expect(
      landingSection(page, 'activities').getByRole('heading', {
        level: 2,
        name: ID_ACTIVITIES,
      }),
    ).toBeVisible();
    await expect(
      landingSection(page, 'activities').locator('h2 em'),
    ).toHaveText('Dipahami.');
    await expect(
      landingSection(page, 'start').getByRole('heading', {
        level: 2,
        name: 'Perjalanan Anda dimulai di sini.',
      }),
    ).toBeVisible();
    await expect(
      landingSection(page, 'start').locator('[data-landing-finale] h3 em'),
    ).toHaveText('didengar.');

    const main = page.getByRole('main');
    await expect(
      main
        .getByRole('link', { name: 'Daftar sebagai Mahasiswa', exact: true })
        .first(),
    ).toHaveAttribute('href', /\/register\?locale=id/);
    await expect(
      main.getByRole('link', { name: 'Masuk', exact: true }).first(),
    ).toHaveAttribute('href', /\/login\?locale=id/);
    // Exercise names stay English in the Indonesian interface.
    for (const name of ACTIVITY_NAMES) {
      await expect(
        landingSection(page, 'activities')
          .getByText(name, { exact: true })
          .first(),
      ).toBeVisible();
    }

    await selectHeaderLanguage(page, 'en');
    await expect(page).toHaveURL(/locale=en/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(EN_HERO);
  });

  test('keeps header and footer anchors and the skip link functional', async ({
    page,
  }) => {
    await page.goto('/');

    for (const target of ['activities', 'start']) {
      const headerLink = page.locator(`header a[href="#${target}"]`).first();
      await expect(headerLink).toBeVisible();
      await headerLink.click();
      await expect(page).toHaveURL(new RegExp(`#${target}$`));
      await expect(page.locator(`#${target}`)).toBeInViewport();
    }

    for (const target of ['activities', 'start']) {
      const footerLink = page.locator(`footer a[href="#${target}"]`).first();
      await expect(footerLink).toBeVisible();
      await footerLink.click();
      await expect(page).toHaveURL(new RegExp(`#${target}$`));
      await expect(page.locator(`#${target}`)).toBeInViewport();
    }

    // Keyboard users reach the skip link first and land on the main landmark.
    await page.goto('/');
    await page.keyboard.press('Tab');
    const skipLink = page.getByRole('link', {
      name: 'Skip to main content',
      exact: true,
    });
    await expect(skipLink).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/#main-content$/);
    await expect(page.getByRole('main')).toBeFocused();
  });

  test('opens and closes the mobile sheet menu with its anchors intact', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');

    const menuButton = page
      .locator('header')
      .getByRole('button', { name: /open menu|buka menu/i });
    await expect(menuButton).toBeVisible();

    await menuButton.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('a[href="#activities"]')).toBeVisible();
    await expect(dialog.locator('a[href="#start"]')).toBeVisible();
    await expect(dialog.locator('a[href^="/register"]')).toBeVisible();
    await expect(dialog.locator('a[href^="/login"]')).toBeVisible();

    // Escape restores the closed header state.
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();

    // The explicit close control does the same.
    await menuButton.click();
    await expect(dialog).toBeVisible();
    await dialog
      .getByRole('button', { name: /close menu|tutup menu/i })
      .click();
    await expect(dialog).toBeHidden();
  });

  test('reflows without horizontal overflow from 320px to 1920px', async ({
    page,
  }) => {
    for (const width of [320, 390, 768, 1024, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/');
      await expectThreeSections(page);
      const fitsViewport = await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      );
      expect(fitsViewport, `no horizontal overflow at ${width}px`).toBe(true);
    }
  });

  test('keeps every section readable under reduced motion without media or errors', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');

    await expect(page.getByRole('heading', { level: 1 })).toHaveText(EN_HERO);
    await expectThreeSections(page);
    for (const name of ACTIVITY_NAMES) {
      await expect(
        landingSection(page, 'activities').getByRole('heading', {
          level: 3,
          name,
          exact: true,
        }),
      ).toBeVisible();
    }
    await expect(landingSection(page, 'start').locator('ol > li')).toHaveCount(
      3,
    );
    await expect(
      landingSection(page, 'start').locator(
        'img[src$="/assets/images/book-mic-illustration.webp"]',
      ),
    ).toBeVisible();
    const reducedOrb = landingSection(page, 'start').locator(
      '[data-orb-section="closing"]',
    );
    await expect(reducedOrb).toBeVisible();
    await expect(reducedOrb).toHaveAttribute('data-orb-webgl', 'fallback');

    await expect(page.locator('canvas')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('shows the dashboard destination instead of auth calls to action for a signed-in Student', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await registerStudent(page, 'QA Landing Student', uniqueStudentEmail());

    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(EN_HERO);

    const primaryNav = page.getByRole('navigation', {
      name: 'Primary navigation',
    });
    const dashboardLink = primaryNav.locator('a[href^="/app"]');
    await expect(dashboardLink).toHaveCount(1);
    await expect(dashboardLink).toBeVisible();
    await expect(
      primaryNav.locator('a[href^="/register"], a[href^="/login"]'),
    ).toHaveCount(0);

    const main = page.getByRole('main');
    expect(
      await main.locator('a[href^="/app"]').count(),
    ).toBeGreaterThanOrEqual(1);
    await expect(
      main.locator('a[href^="/register"], a[href^="/login"]'),
    ).toHaveCount(0);

    const finale = landingSection(page, 'start').locator(
      '[data-landing-finale]',
    );
    await expect(finale.locator('a[href^="/app"]')).toHaveCount(1);
    await expect(
      finale.locator('a[href^="/register"], a[href^="/login"]'),
    ).toHaveCount(0);
  });

  test('shows the Lecturer dashboard destination instead of public calls to action', async ({
    page,
  }) => {
    const email = requireEnv(LECTURER_EMAIL, 'BOOTSTRAP_LECTURER_EMAIL');
    const password = requireEnv(
      LECTURER_PASSWORD,
      'BOOTSTRAP_LECTURER_PASSWORD',
    );

    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/login');
    await signIn(page, email, password);
    await expect(page).toHaveURL(/\/admin(\?|$)/);

    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(EN_HERO);

    const primaryNav = page.getByRole('navigation', {
      name: 'Primary navigation',
    });
    const navDashboard = primaryNav.locator('a[href^="/admin"]');
    await expect(navDashboard).toHaveCount(1);
    await expect(navDashboard).toBeVisible();
    await expect(
      primaryNav.locator('a[href^="/register"], a[href^="/login"]'),
    ).toHaveCount(0);

    const hero = landingSection(page, 'hero');
    const heroDashboard = hero.locator('a[href^="/admin"]');
    await expect(heroDashboard).toHaveCount(1);
    await expect(heroDashboard).toBeVisible();
    await expect(
      hero.locator('a[href^="/register"], a[href^="/login"]'),
    ).toHaveCount(0);

    const finale = landingSection(page, 'start').locator(
      '[data-landing-finale]',
    );
    await expect(finale.locator('a[href^="/admin"]')).toHaveCount(1);
    await expect(finale.locator('a[href^="/admin"]')).toBeVisible();
    await expect(
      finale.locator('a[href^="/register"], a[href^="/login"]'),
    ).toHaveCount(0);
  });

  test('shares one self-hosted display face with the application foundation', async ({
    page,
  }) => {
    async function collectCss() {
      const hrefs = await page.$$eval('link[rel="stylesheet"]', (links) =>
        links.map((link) => (link as HTMLLinkElement).href),
      );
      const bodies = await Promise.all(
        hrefs.map(async (href) => {
          const response = await page.request.get(href);
          return response.ok() ? response.text() : '';
        }),
      );
      return {
        html: await page.content(),
        css: bodies.join('\n'),
      };
    }

    await page.goto('/login');
    const auth = await collectCss();
    expect(auth.html).not.toContain('Fraunces Landing');
    expect(auth.css).not.toContain('Fraunces Landing');
    // One foundation: normal and italic declarations, no scoped family.
    expect(auth.css.match(/font-family:\s*['"]?Fraunces['"]?/g)?.length).toBe(
      2,
    );

    await page.goto('/');
    const landing = await collectCss();
    expect(landing.css).not.toContain('Fraunces Landing');
    expect(
      landing.css.match(/font-family:\s*['"]?Fraunces['"]?/g)?.length,
      'landing consumes the same shared display face',
    ).toBe(2);
  });

  test('serves canonical liveness and ready payloads', async ({ request }) => {
    const liveness = await request.get('/api/health');
    expect(liveness.status()).toBe(200);
    expect(liveness.headers()['cache-control']).toBe('no-store');
    expect(await liveness.json()).toEqual({ status: 'ok' });

    const ready = await request.get('/api/health/ready');
    expect(ready.status()).toBe(200);
    expect(ready.headers()['cache-control']).toBe('no-store');
    expect(await ready.json()).toEqual({ status: 'ok' });
  });
});
