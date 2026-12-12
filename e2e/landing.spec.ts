import { expect, test, type Page } from '@playwright/test';
import {
  LECTURER_EMAIL,
  LECTURER_PASSWORD,
  requireEnv,
} from './support/accounts';
import { registerStudent, signIn, uniqueStudentEmail } from './support/auth';

const EN_HERO = 'Go beyond the menu.';
const ID_HERO = 'Melampaui sekadar menu.';
const ACTIVITY_NAMES = ['AI Conversation', 'AI Activity', 'Vocab Focus'];

const SECTION_ORDER = ['hero', 'activities', 'start'] as const;

const landingSection = (page: Page, id: (typeof SECTION_ORDER)[number]) =>
  page.locator(`[data-landing-section="${id}"]`);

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

function headerLanguageLink(page: Page, locale: 'en' | 'id') {
  return page.locator('header').getByRole('link', {
    name: locale === 'en' ? 'English' : 'Bahasa Indonesia',
    exact: true,
  });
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
        name: 'What will you practise?',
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
        name: 'Start your learning journey.',
      }),
    ).toBeVisible();
    await expect(start.locator('ol > li')).toHaveCount(3);
    await expect(
      start.getByRole('heading', {
        level: 3,
        name: 'Create an account or sign in',
      }),
    ).toBeVisible();

    // The retired chapters and preview machinery must not render.
    for (const removed of [
      '[data-orb-section]',
      '.landing-orb-stage',
      '[data-scene]',
      '[id^="scene-"]',
      'a[href^="#scene-"]',
      '.landing-wave',
      'canvas',
    ]) {
      await expect(page.locator(removed), removed).toHaveCount(0);
    }
    await expect(page.getByText('Illustrative preview')).toHaveCount(0);
    await expect(page.getByText('Pratinjau ilustratif')).toHaveCount(0);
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

  test('switches the interface to Indonesian and back through the segmented links', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/?locale=en');

    await headerLanguageLink(page, 'id').click();
    await expect(page).toHaveURL(/locale=id/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(ID_HERO);
    await expect(page.locator('[lang="id"]').first()).toBeVisible();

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

    await headerLanguageLink(page, 'en').click();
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

    await expect(page.locator('canvas')).toHaveCount(0);
    await expect(page.locator('[data-orb-section]')).toHaveCount(0);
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
