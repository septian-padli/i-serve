import { expect, test, type Page } from '@playwright/test';

const EN_HERO = 'Go beyond the menu.';
const ID_HERO = 'Melampaui sekadar menu.';

export async function switchToIndonesian(page: Page): Promise<void> {
  await page.goto('/?locale=id');
  await expect(
    page.getByRole('link', { name: 'Bahasa Indonesia', exact: true }).first(),
  ).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(ID_HERO);
}

test.describe('public landing and infrastructure health', () => {
  test('renders the real scope with Student and Lecturer entry points', async ({
    page,
  }) => {
    await page.goto('/');

    const main = page.getByRole('main');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(EN_HERO);
    await expect(
      main.getByRole('link', { name: 'Register as Student', exact: true }),
    ).toHaveAttribute('href', /\/register/);
    await expect(
      main.getByRole('link', { name: 'Sign in', exact: true }),
    ).toHaveAttribute('href', /\/login/);
    await expect(
      main.getByRole('link', { name: 'Create Student account', exact: true }),
    ).toHaveAttribute('href', /\/register/);
    await expect(
      main.getByRole('link', { name: 'Lecturer sign in', exact: true }),
    ).toHaveAttribute('href', /\/login/);

    // Every chapter landmark is present in server-rendered HTML.
    for (const scene of [
      'arrival',
      'enter',
      'conversation',
      'activity',
      'vocab',
      'journey',
      'roles',
      'closing',
    ]) {
      await expect(page.locator(`[data-scene="${scene}"]`)).toBeVisible();
    }
    await expect(page.getByText('Illustrative preview').first()).toBeVisible();
  });

  test('switches interface copy to Indonesian without changing routes', async ({
    page,
  }) => {
    await switchToIndonesian(page);

    const main = page.getByRole('main');
    await expect(
      main.getByRole('link', { name: 'Masuk', exact: true }),
    ).toHaveAttribute('href', /\/login/);
    await expect(
      main.getByRole('link', { name: 'Daftar sebagai Mahasiswa', exact: true }),
    ).toHaveAttribute('href', /\/register/);
  });

  test('supports the three activity previews, pause control and keyboard navigation', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto('/');

    // Pause / resume ambient motion toggle
    const pauseButton = page.getByRole('button', {
      name: 'Pause motion',
      exact: true,
    });
    await expect(pauseButton).toHaveAttribute('aria-pressed', 'false');
    await pauseButton.click();
    await expect(
      page.getByRole('button', { name: 'Resume motion', exact: true }),
    ).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.landing-root')).toHaveAttribute(
      'data-motion-paused',
      'true',
    );
    await page
      .getByRole('button', { name: 'Resume motion', exact: true })
      .click();

    // Chapter 02 voice-state control drives the orb state label
    const enterScene = page.locator('[data-scene="enter"]');
    const speakingChip = enterScene.getByRole('button', {
      name: 'Speaking',
      exact: true,
    });
    await speakingChip.scrollIntoViewIfNeeded();
    await speakingChip.click();
    await expect(speakingChip).toHaveAttribute('aria-pressed', 'true');
    await expect(enterScene.locator('[data-orb-state]')).toHaveAttribute(
      'data-orb-state',
      'speaking',
    );

    // Conversation voice-state controls
    const conversation = page.locator('[data-scene="conversation"]');
    const listenButton = conversation.getByRole('button', {
      name: 'Listening',
      exact: true,
    });
    await listenButton.click();
    await expect(listenButton).toHaveAttribute('aria-pressed', 'true');
    await expect(conversation.getByText(/gathers inward/)).toBeVisible();

    // Five-question activity tabs
    const activity = page.locator('[data-scene="activity"]');
    const activityTab = activity.getByRole('tab', { name: /03/ });
    await activityTab.click();
    await expect(activityTab).toHaveAttribute('aria-selected', 'true');
    await expect(
      activity.getByText(/Two guests ordered the grilled salmon/),
    ).toBeVisible();

    // Vocab Focus tier switching
    const vocab = page.locator('[data-scene="vocab"]');
    const sentenceTab = vocab.getByRole('tab', {
      name: 'Sentence',
      exact: true,
    });
    await sentenceTab.click();
    await expect(sentenceTab).toHaveAttribute('aria-selected', 'true');
    await expect(
      vocab.getByText(
        'May I confirm your dietary preferences before I place the order?',
      ),
    ).toBeVisible();

    expect(errors).toEqual([]);
  });

  test('pausing motion actually freezes scroll-linked decoration', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');

    const parallax = page.locator('[data-scene="vocab"] [data-parallax]');
    await parallax.scrollIntoViewIfNeeded();
    await page.waitForTimeout(900);

    const root = page.locator('.landing-root');
    await page
      .getByRole('button', { name: 'Pause motion', exact: true })
      .click();
    await expect(root).toHaveAttribute('data-motion-paused', 'true');
    await page.waitForTimeout(500);

    const before = await parallax.evaluate(
      (element) => getComputedStyle(element).transform,
    );

    await page.evaluate(() => window.scrollBy(0, 260));
    await page.waitForTimeout(600);

    const after = await parallax.evaluate(
      (element) => getComputedStyle(element).transform,
    );
    expect(after).toBe(before);
  });

  test('slow upward scroll restores the light environment cleanly', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');

    const root = page.locator('.landing-root');
    await expect(root).toHaveAttribute('data-theme-polarity', 'light');

    await page.locator('[data-scene="enter"]').scrollIntoViewIfNeeded();
    await page.waitForTimeout(600);
    await expect(root).toHaveAttribute('data-theme-polarity', 'dark');

    // Reverse scrolling back to a light chapter
    await page.locator('[data-scene="conversation"]').scrollIntoViewIfNeeded();
    await page.waitForTimeout(600);
    await expect(root).toHaveAttribute('data-theme-polarity', 'light');
    await expect(root).toHaveAttribute('data-active-chapter', 'conversation');

    // And a full upward pass to the hero
    for (let i = 0; i < 40; i += 1) {
      const y = await page.evaluate(() => {
        window.scrollBy(0, -180);
        return window.scrollY;
      });
      await page.waitForTimeout(30);
      if (y <= 0) break;
    }
    await page.waitForTimeout(700);
    await expect(root).toHaveAttribute('data-theme-polarity', 'light');
    await expect(root).toHaveAttribute('data-active-chapter', 'arrival');
  });

  test('honors reduced motion and WebGL fallback without broken layout', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function getContext(
        this: HTMLCanvasElement,
        contextId: string,
        options?: unknown,
      ) {
        if (contextId === 'webgl' || contextId === 'webgl2') {
          return null;
        }
        return original.call(this, contextId as '2d', options as never);
      } as typeof original;
    });

    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(EN_HERO);
    await expect(
      page.getByRole('link', { name: 'Register as Student', exact: true }),
    ).toBeVisible();
    await expect(page.locator('.landing-fallback__body')).toBeAttached();
    await expect(
      page.getByRole('button', { name: 'Pause motion', exact: true }),
    ).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('mobile landing supports the menu, skip link and reflow to 320px', async ({
    page,
  }) => {
    for (const width of [320, 360, 390, 430, 768, 1024, 1280, 1440, 1920]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto('/');
      const fitsViewport = await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      );
      expect(fitsViewport, `no horizontal overflow at ${width}px`).toBe(true);
    }

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');

    const skipLink = page.getByRole('link', {
      name: 'Skip to main content',
      exact: true,
    });
    await page.keyboard.press('Tab');
    await expect(skipLink).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/#main-content$/);

    const main = page.getByRole('main');
    await expect(
      main.getByRole('link', { name: 'Register as Student', exact: true }),
    ).toBeVisible();

    // The composed mobile menu carries navigation, language and both entries.
    await page.getByLabel('Open menu').click();
    await expect(
      page.getByRole('link', { name: 'The practice', exact: true }).last(),
    ).toBeVisible();
    await expect(
      page.getByRole('link', { name: 'Sign in', exact: true }).last(),
    ).toBeVisible();
    await page
      .getByRole('link', { name: 'Student registration', exact: true })
      .last()
      .click();
    await expect(page).toHaveURL(/\/register/);
  });

  test('keeps the landing display font off authentication routes', async ({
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
    expect(auth.css).not.toContain('Fraunces');

    await page.goto('/');
    const landing = await collectCss();
    expect(
      `${landing.html}\n${landing.css}`.includes('Fraunces Landing'),
      'landing should load its scoped display font',
    ).toBe(true);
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
