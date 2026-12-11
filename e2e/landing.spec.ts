import { expect, test, type Page } from '@playwright/test';

const EN_HERO = 'Go beyond the menu.';
const ID_HERO = 'Melampaui sekadar menu.';

export async function switchToIndonesian(page: Page): Promise<void> {
  await page.goto('/?locale=id');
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
    await page.goto('/');
    await page.getByRole('combobox').click();
    await page
      .getByRole('option', { name: 'Bahasa Indonesia', exact: true })
      .click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(ID_HERO);

    const main = page.getByRole('main');
    await expect(
      main.getByRole('link', { name: 'Masuk', exact: true }),
    ).toHaveAttribute('href', /\/login/);
    await expect(
      main.getByRole('link', { name: 'Daftar sebagai Mahasiswa', exact: true }),
    ).toHaveAttribute('href', /\/register/);
  });

  test('keeps preview controls, anchors and footer destinations functional', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');

    const conversation = page.locator('[data-scene="conversation"]');
    for (const state of ['Ready', 'Listening', 'Processing', 'Speaking']) {
      const control = conversation.getByRole('button', {
        name: state,
        exact: true,
      });
      await control.click();
      await expect(control).toHaveAttribute('aria-pressed', 'true');
      await expect(conversation.locator('.landing-wave')).toHaveAttribute(
        'data-active',
        state === 'Ready' ? 'idle' : state.toLowerCase(),
      );
    }

    const activity = page.locator('[data-scene="activity"]');
    const questions = activity.getByRole('tab');
    for (let index = 0; index < 5; index += 1) {
      await questions.nth(index).click();
      await expect(questions.nth(index)).toHaveAttribute(
        'aria-selected',
        'true',
      );
      await expect(activity.getByRole('tabpanel')).toHaveAttribute(
        'aria-labelledby',
        (await questions.nth(index).getAttribute('id')) as string,
      );
      await expect(
        activity.locator('.landing-activity__prompt'),
      ).not.toBeEmpty();
    }
    await questions.first().focus();
    await page.keyboard.press('End');
    await expect(questions.last()).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('Home');
    await expect(questions.first()).toHaveAttribute('aria-selected', 'true');

    const vocab = page.locator('[data-scene="vocab"]');
    const references = new Set<string>();
    for (const tab of await vocab.getByRole('tab').all()) {
      await tab.click();
      await expect(tab).toHaveAttribute('aria-selected', 'true');
      await expect(vocab.getByRole('tabpanel')).toHaveAttribute(
        'aria-labelledby',
        (await tab.getAttribute('id')) as string,
      );
      references.add(await vocab.locator('.landing-vocab__word').innerText());
    }
    expect(references.size).toBe(3);

    for (const link of await page.locator('.landing-footer a').all()) {
      const href = await link.getAttribute('href');
      expect(href).toMatch(/^#scene-/);
      await link.click();
      await expect(page).toHaveURL(new RegExp(`${href}$`));
      await expect(page.locator(href as string)).toBeInViewport();
    }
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
    await expect(page.getByRole('combobox')).toHaveCSS(
      'color',
      'rgb(248, 242, 232)',
    );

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
    await expect(page.getByRole('combobox')).toHaveCSS(
      'color',
      'rgb(33, 23, 48)',
    );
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
    await expect(page.locator('.landing-fallback__body')).toHaveCount(2);
    await expect(page.locator('[data-orb-section]')).toHaveCount(2);
    await expect(page.locator('[data-orb-section] canvas')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('keeps exactly two section-local orbs that never migrate', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');

    const enterOrb = page.locator('[data-orb-section="enter"]');
    const closingOrb = page.locator('[data-orb-section="closing"]');
    await expect(page.locator('[data-orb-section]')).toHaveCount(2);
    await expect(
      page.locator('[data-scene="enter"] [data-orb-section="enter"]'),
    ).toHaveCount(1);
    await expect(
      page.locator('[data-scene="closing"] [data-orb-section="closing"]'),
    ).toHaveCount(1);
    await expect(
      page.locator('[data-scene="arrival"] [data-orb-section]'),
    ).toHaveCount(0);
    for (const scene of [
      'conversation',
      'activity',
      'vocab',
      'journey',
      'roles',
    ]) {
      await expect(
        page.locator(`[data-scene="${scene}"] [data-orb-section]`),
      ).toHaveCount(0);
    }
    await expect(
      page.locator('.landing-footer [data-orb-section]'),
    ).toHaveCount(0);
    await expect(page.locator('.landing-orb-stage')).toHaveCount(0);
    // Global CSS order changed when the display face moved to the shared
    // foundation; measure only after the section is laid out.
    await expect(enterOrb).toBeVisible();
    await page.waitForTimeout(200);

    const measure = (locator: typeof enterOrb) =>
      locator.evaluate((element) => {
        const rect = element.getBoundingClientRect();
        return {
          left: rect.left + window.scrollX,
          top: rect.top + window.scrollY,
          width: rect.width,
          height: rect.height,
          position: getComputedStyle(element).position,
        };
      });

    const before = await measure(enterOrb);
    expect(before.position).toBe('relative');
    await page.locator('[data-scene="enter"]').scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);
    const atEnter = await measure(enterOrb);

    // Rapid scrolling in both directions must not move the local orb.
    for (let i = 0; i < 6; i += 1) {
      await page.mouse.wheel(0, 900);
      await page.waitForTimeout(60);
    }
    await page.locator('[data-scene="closing"]').scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);
    await page.mouse.wheel(0, -3200);
    await page.waitForTimeout(500);
    const afterScroll = await measure(enterOrb);

    await page.mouse.move(1200, 200);
    await page.mouse.move(200, 700);
    await page.waitForTimeout(300);
    const afterPointer = await measure(enterOrb);

    for (const sample of [atEnter, afterScroll, afterPointer]) {
      expect(Math.abs(sample.left - before.left)).toBeLessThan(1);
      expect(Math.abs(sample.top - before.top)).toBeLessThan(1);
      expect(Math.abs(sample.width - before.width)).toBeLessThan(1);
      expect(Math.abs(sample.height - before.height)).toBeLessThan(1);
    }

    // Section 02 controls drive only the enter orb.
    await page.locator('[data-scene="enter"]').scrollIntoViewIfNeeded();
    await expect(enterOrb).toHaveAttribute('data-orb-voice-state', 'listening');
    await expect(closingOrb).toHaveAttribute('data-orb-voice-state', 'idle');
    await page
      .locator('[data-scene="enter"]')
      .getByRole('button', { name: 'Speaking', exact: true })
      .click();
    await expect(enterOrb).toHaveAttribute('data-orb-voice-state', 'speaking');
    await expect(closingOrb).toHaveAttribute('data-orb-voice-state', 'idle');

    // Conversation preview controls stay local to the preview.
    const conversation = page.locator('[data-scene="conversation"]');
    await conversation.scrollIntoViewIfNeeded();
    await conversation
      .getByRole('button', { name: 'Listening', exact: true })
      .click();
    await expect(enterOrb).toHaveAttribute('data-orb-voice-state', 'speaking');
    await expect(closingOrb).toHaveAttribute('data-orb-voice-state', 'idle');

    // Offscreen orbs pause their render loop instead of animating globally.
    await page.locator('[data-scene="closing"]').scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    await expect(closingOrb).toHaveAttribute('data-orb-paused', 'false');
    await expect(enterOrb).toHaveAttribute('data-orb-paused', 'true');
    await expect(page.locator('[data-orb-section] canvas')).toHaveCount(2);
  });

  test('keeps local orbs inside their sections across viewports', async ({
    page,
  }) => {
    for (const width of [320, 390, 768, 1024, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/');
      await expect(page.locator('[data-orb-section]')).toHaveCount(2);

      const overflow = await page.evaluate(() => {
        const stage = document.querySelectorAll('[data-orb-section]');
        return Array.from(stage).flatMap((element) => {
          const object = element.getBoundingClientRect();
          const section = element
            .closest('[data-scene]')
            ?.getBoundingClientRect();
          if (!section) return [true];
          return [
            object.left < section.left - 1 ||
              object.right > section.right + 1 ||
              object.top < section.top - 1 ||
              object.bottom > section.bottom + 1,
          ];
        });
      });
      expect(overflow, `orbs stay inside their sections at ${width}px`).toEqual(
        [false, false],
      );
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
        `no horizontal overflow at ${width}px`,
      ).toBe(true);
    }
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
