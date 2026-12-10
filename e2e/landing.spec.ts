import { expect, test, type Page } from '@playwright/test';

const EN_HERO = 'Go beyond the menu.';
const ID_HERO = 'Melampaui sekadar menu.';

export async function switchToIndonesian(page: Page): Promise<void> {
  await page.goto('/?locale=id');
  await expect(
    page.getByRole('link', { name: 'Bahasa Indonesia', exact: true }),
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
    await expect(main).toBeVisible();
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

  test('supports interactive previews, pause control, and keyboard navigation', async ({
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

    // Scene 02 interactive centerpiece orb pulse
    const centerOrbButton = page.getByRole('button', {
      name: /Trigger the voice wave on the 3D Voice Orb/,
    });
    await centerOrbButton.scrollIntoViewIfNeeded();
    await expect(centerOrbButton).toHaveAccessibleName(/Listening/);
    await centerOrbButton.click();
    await expect(centerOrbButton).toHaveAccessibleName(/Speaking/);

    // Scene 03 Voice state controls
    const listenButton = page.getByRole('button', {
      name: 'Listening',
      exact: true,
    });
    await listenButton.click();
    await expect(listenButton).toHaveAttribute('aria-pressed', 'true');

    // Scene 04 five-question tabs
    const q3Tab = page.getByRole('tab', { name: /03/ });
    await q3Tab.click();
    await expect(q3Tab).toHaveAttribute('aria-selected', 'true');
    await expect(
      page.getByText(/Two guests ordered the grilled salmon/),
    ).toBeVisible();

    // Scene 05 Vocab Focus tiers
    const sentenceTab = page.getByRole('tab', {
      name: 'Sentence',
      exact: true,
    });
    await sentenceTab.click();
    await expect(sentenceTab).toHaveAttribute('aria-selected', 'true');
    await expect(
      page.getByText(
        'May I confirm your dietary preferences before I place the order?',
      ),
    ).toBeVisible();

    expect(errors).toEqual([]);
  });

  test('slow upward scroll restores light mode cleanly from dark scenes', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');

    const root = page.locator('.landing-root');
    await expect(root).toHaveAttribute('data-theme-polarity', 'light');

    // Scroll down into Scene 03 (dark)
    await page.locator('[data-scene="conversation"]').scrollIntoViewIfNeeded();
    await expect(root).toHaveAttribute('data-theme-polarity', 'dark');

    // Scroll slowly upwards in small steps all the way to the top
    for (let i = 0; i < 30; i += 1) {
      const y = await page.evaluate(() => {
        window.scrollBy(0, -140);
        return window.scrollY;
      });
      await page.waitForTimeout(35);
      if (y <= 0) break;
    }
    await page.waitForTimeout(750);
    await expect(root).toHaveAttribute('data-theme-polarity', 'light');

    // Scroll down to Scene 06 (light), then slowly upward into Scene 05 (dark) and back to top (light)
    await page.locator('[data-scene="journey"]').scrollIntoViewIfNeeded();
    await expect(root).toHaveAttribute('data-theme-polarity', 'light');

    await page.locator('[data-scene="vocab"]').scrollIntoViewIfNeeded();
    await expect(root).toHaveAttribute('data-theme-polarity', 'dark');

    await page.evaluate(() => window.scrollTo(0, 1200));
    await page.waitForTimeout(100);
    for (let i = 0; i < 15; i += 1) {
      const y = await page.evaluate(() => {
        window.scrollBy(0, -120);
        return window.scrollY;
      });
      await page.waitForTimeout(45);
      if (y <= 0) break;
    }
    await page.waitForTimeout(750);
    await expect(root).toHaveAttribute('data-theme-polarity', 'light');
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
    await expect(page.locator('.landing-fallback-orb')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('mobile landing supports keyboard skip and fits across viewports', async ({
    page,
  }) => {
    for (const width of [360, 390, 768, 1024, 1440, 1920]) {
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
    await expect(
      main.getByRole('link', { name: 'Sign in', exact: true }),
    ).toBeVisible();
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
