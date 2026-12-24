import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  devices,
  expect,
  firefox,
  test,
  webkit,
  type Browser,
  type BrowserContext,
  type Page,
} from '@playwright/test';
import {
  LECTURER_EMAIL,
  LECTURER_PASSWORD,
  requireEnv,
} from './support/accounts';
import {
  clearBrowserCookies,
  registerStudent,
  signIn,
  uniqueStudentEmail,
} from './support/auth';
import { captureScreenshot } from './support/screenshots';

const HARNESS_URL = '/__qa_audio_harness';

function createWavBuffer(durationSeconds: number, freqHz = 440): Uint8Array {
  const sampleRate = 16000;
  const numSamples = Math.floor(sampleRate * durationSeconds);
  const dataSize = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeAscii = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i += 1) {
      view.setUint8(offset + i, value.charCodeAt(i));
    }
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(36, 'data');
  view.setUint32(40, dataSize, true);

  for (let i = 0; i < numSamples; i += 1) {
    const sample = Math.sin((2 * Math.PI * freqHz * i) / sampleRate) * 0.08;
    view.setInt16(44 + i * 2, Math.floor(sample * 32767), true);
  }
  return new Uint8Array(buffer);
}

let cachedHarnessParts: { html: string; js: string } | null = null;
const WAV_CLIPS: Record<string, Uint8Array> = {
  'clip-1.wav': createWavBuffer(2.0, 440),
  'clip-2.wav': createWavBuffer(1.6, 520),
  'short.wav': createWavBuffer(0.55, 660),
};

async function buildHarnessAssets(): Promise<{ html: string; js: string }> {
  if (cachedHarnessParts) return cachedHarnessParts;

  const built = await Bun.build({
    entrypoints: [
      resolve(process.cwd(), 'e2e/support/audio-player-harness.tsx'),
    ],
    minify: false,
    target: 'browser',
    format: 'iife',
    define: {
      'process.env.NODE_ENV': '"production"',
      'process.env': '{}',
    },
  });
  if (!built.success) {
    throw new Error(
      `Failed to bundle AudioPlayer harness: ${built.logs.map((l) => l.message).join('; ')}`,
    );
  }
  const bundleJs =
    (await built.outputs.find((o) => o.path.endsWith('.js'))?.text()) ?? '';
  const harnessCss =
    (await built.outputs.find((o) => o.path.endsWith('.css'))?.text()) ?? '';

  const cssDir = resolve(process.cwd(), '.next/static/chunks');
  const cssParts = readdirSync(cssDir)
    .filter((file) => file.endsWith('.css'))
    .map((file) => readFileSync(join(cssDir, file), 'utf8'));

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>i-serve AudioPlayer QA Harness</title>
    <style>${cssParts.join('\n')}\n${harnessCss}</style>
    <script>window.process = window.process || { env: { NODE_ENV: 'production' } };</script>
  </head>
  <body>
    <div id="root"></div>
    <script defer src="/__qa_audio_harness.js"></script>
  </body>
</html>`;

  cachedHarnessParts = { html, js: bundleJs };
  return cachedHarnessParts;
}

async function attachAudioRoutes(
  context: BrowserContext,
  rangeRequests: string[],
): Promise<void> {
  const { html, js } = await buildHarnessAssets();

  await context.route('**/__qa_audio_harness', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'text/html; charset=utf-8',
      body: html,
    });
  });

  await context.route('**/__qa_audio_harness.js', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/javascript; charset=utf-8',
      body: js,
    });
  });
  await context.route('**/__qa_audio/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const name = url.pathname.split('/').pop() ?? '';
    const wav = WAV_CLIPS[name];
    if (!wav) {
      await route.fulfill({ status: 404, body: 'Not found' });
      return;
    }

    const range = request.headers()['range'];
    const total = wav.byteLength;
    if (range) {
      rangeRequests.push(`${name}:${range}`);
      const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
      if (match) {
        const start = match[1] ? Number(match[1]) : 0;
        const end =
          match[2] !== '' ? Math.min(Number(match[2]), total - 1) : total - 1;
        const chunk = wav.subarray(start, end + 1);
        await route.fulfill({
          status: 206,
          headers: {
            'content-type': 'audio/wav',
            'accept-ranges': 'bytes',
            'content-range': `bytes ${start}-${end}/${total}`,
            'content-length': String(chunk.byteLength),
            'cache-control': 'no-store',
          },
          body: Buffer.from(chunk),
        });
        return;
      }
    }

    await route.fulfill({
      status: 200,
      headers: {
        'content-type': 'audio/wav',
        'accept-ranges': 'bytes',
        'content-length': String(total),
        'cache-control': 'no-store',
      },
      body: Buffer.from(wav),
    });
  });
}

async function assertNoHorizontalOverflow(page: Page, contextLabel: string) {
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(
    overflow.scrollWidth,
    `${contextLabel} should not overflow horizontally`,
  ).toBeLessThanOrEqual(overflow.clientWidth + 1);
}
async function waitForMediaChromeReady(page: Page): Promise<void> {
  await page.waitForFunction(() =>
    ['media-controller', 'media-play-button'].every(
      (tag) => customElements.get(tag) !== undefined,
    ),
  );
}
async function releasePageAudio(page: Page) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    page
      .evaluate(() => {
        document.querySelectorAll('audio').forEach((audio) => {
          audio.pause();
          audio.removeAttribute('src');
          audio.load();
        });
      })
      .catch(() => {}),
    new Promise<void>((resolve) => {
      timer = setTimeout(resolve, 2000);
    }),
  ]);
  if (timer) clearTimeout(timer);
}

test.describe('Shared AudioPlayer verification & cross-browser matrix', () => {
  test('variants, DataTable safety, playback coordination, restrictions, themes, localization, and responsive viewports', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    const rangeRequests: string[] = [];
    await attachAudioRoutes(page.context(), rangeRequests);
    await page.goto(HARNESS_URL);
    await waitForMediaChromeReady(page);

    // Wait for Media Chrome web components to upgrade.
    await expect(
      page.locator('[data-audio-player-type="compact"]:visible'),
    ).toHaveCount(2);
    await expect(
      page.locator('[data-audio-player-type="standard"]'),
    ).toHaveCount(4);
    await expect(page.locator('[data-audio-player-type="large"]')).toHaveCount(
      1,
    );
    await expect(page.locator('audio[controls]')).toHaveCount(0);

    // Compact rows start with preload="none" and do not display misleading 0:00 / 0:00.
    const row1Compact = page
      .locator(
        '[data-testid="variant-compact"] [data-audio-player-type="compact"]:visible',
      )
      .first();
    const row2Compact = page
      .locator(
        '[data-testid="variant-compact"] [data-audio-player-type="compact"]:visible',
      )
      .nth(1);

    await expect(row1Compact.locator('audio')).toHaveAttribute(
      'preload',
      'none',
    );
    await expect(row1Compact).toContainText('--:--');

    // Clicking AudioPlayer does NOT trigger row action button clicks.
    await row1Compact.locator('media-play-button').click();
    await expect(page.getByTestId('row-clicks')).toHaveText('Row clicks: 0');

    // Wait until Row 1 actually starts playing, then start Row 2 and verify Row 1 pauses.
    await expect
      .poll(() =>
        row1Compact
          .locator('audio')
          .evaluate((el) => !(el as HTMLAudioElement).paused),
      )
      .toBe(true);

    await row2Compact.locator('media-play-button').click();
    await expect
      .poll(() =>
        row2Compact
          .locator('audio')
          .evaluate((el) => !(el as HTMLAudioElement).paused),
      )
      .toBe(true);
    await expect
      .poll(() =>
        row1Compact
          .locator('audio')
          .evaluate((el) => (el as HTMLAudioElement).paused),
      )
      .toBe(true);

    // Standard unrestricted player supports finite duration and HTTP Range seeking.
    const standardSection = page.getByTestId('variant-standard');
    await expect(standardSection).toContainText('0:02');
    await standardSection.locator('media-play-button').click();
    await expect
      .poll(() =>
        standardSection
          .locator('audio')
          .evaluate((el) => !(el as HTMLAudioElement).paused),
      )
      .toBe(true);
    await standardSection.locator('audio').evaluate((el) => {
      (el as HTMLAudioElement).currentTime = 1.0;
    });
    expect(rangeRequests.length).toBeGreaterThan(0);

    // Pagination / unmount releases playback cleanly.
    await page.getByTestId('toggle-page').click();
    await expect(
      page.locator(
        '[data-testid="variant-compact"] [data-audio-player-type="compact"]:visible',
      ),
    ).toHaveCount(1);

    // Restricted player blocks seeking, playback rate, and replay after ended until new grant.
    const restrictedSection = page.getByTestId('variant-restricted');
    await expect(restrictedSection.locator('media-time-range')).toHaveCount(0);
    await expect(
      restrictedSection.locator('media-playback-rate-button'),
    ).toHaveCount(0);
    await expect(restrictedSection.getByRole('progressbar')).toBeVisible();

    await restrictedSection.locator('media-play-button').click();
    await expect
      .poll(
        () =>
          restrictedSection
            .locator('[data-audio-player-type]')
            .getAttribute('data-audio-player-status'),
        { timeout: 10_000 },
      )
      .toBe('playing');
    // Wait for actual decoded playback, not just the optimistic play event,
    // before injecting a seek tamper into the active media element.
    await expect
      .poll(
        () =>
          restrictedSection.locator('audio').evaluate((el) => {
            const audio = el as HTMLAudioElement;
            return (
              !audio.paused &&
              audio.readyState >= 3 &&
              audio.currentTime > 0.02 &&
              audio.currentTime < 0.18
            );
          }),
        { intervals: [10, 10, 25, 50, 100], timeout: 5_000 },
      )
      .toBe(true);
    // Attempt programmatic seek and playbackRate tamper; hook must snap both back.
    await restrictedSection.locator('audio').evaluate((el) => {
      const audio = el as HTMLAudioElement;
      audio.playbackRate = 2;
      audio.currentTime = 0.45;
    });
    const restrictedGuards = await restrictedSection
      .locator('audio')
      .evaluate((el) => {
        const audio = el as HTMLAudioElement;
        return { rate: audio.playbackRate, time: audio.currentTime };
      });
    expect(restrictedGuards.rate).toBe(1);
    expect(restrictedGuards.time).toBeLessThan(0.35);

    // Wait for short.wav (0.55s) to reach ended, then verify replay is blocked.
    await expect
      .poll(
        () =>
          restrictedSection
            .locator('[data-audio-player-type]')
            .getAttribute('data-audio-player-status'),
        { timeout: 10_000 },
      )
      .toBe('ended');
    await expect(
      restrictedSection.locator('media-play-button'),
    ).toHaveAttribute('disabled', '');
    // Programmatic play() after ended must be paused immediately.
    const pausedAfterTamper = await restrictedSection
      .locator('audio')
      .evaluate(async (el) => {
        const audio = el as HTMLAudioElement;
        await audio.play().catch(() => {});
        return audio.paused;
      });
    expect(pausedAfterTamper).toBe(true);

    // Issuing a fresh server grant unlocks playback again.
    await page.getByTestId('grant-replay').click();
    await expect(
      restrictedSection.locator('media-play-button'),
    ).not.toHaveAttribute('disabled', '');

    // Blob preview plays smoothly.
    const blobSection = page.getByTestId('variant-blob');
    await expect(blobSection.locator('audio')).toHaveAttribute('src', /^blob:/);
    await blobSection.locator('media-play-button').click();
    await expect
      .poll(() =>
        blobSection
          .locator('audio')
          .evaluate((el) => !(el as HTMLAudioElement).paused),
      )
      .toBe(true);

    // Error state renders localized alert for missing/404 audio.
    const errorSection = page.getByTestId('variant-error');
    await errorSection.locator('media-play-button').click();
    await expect(errorSection.getByRole('alert')).toBeVisible({
      timeout: 10_000,
    });

    // Switch to Indonesian and verify localized player labels & error alert.
    await page.getByTestId('toggle-locale').click();
    await expect(errorSection.getByRole('alert')).toContainText(
      /(Audio tidak dapat|Sumber audio|Format audio|Kesalahan)/i,
    );
    await expect(
      page.getByTestId('variant-large').locator('[role="region"]'),
    ).toHaveAttribute('aria-label', 'Dedicated Listening Dialogue');
    await expect(
      page.getByTestId('variant-large').locator('media-controller'),
    ).not.toHaveAttribute('aria-label', 'video player');
    await expect(
      page
        .getByTestId('variant-large')
        .locator('button[aria-label="Putar ulang audio"]'),
    ).toBeVisible();

    // Capture Dark + Light screenshots across representative viewports.
    for (const width of [320, 360, 390, 768, 1024, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await assertNoHorizontalOverflow(page, `chromium-${width}px-dark`);
    }

    await page.setViewportSize({ width: 1280, height: 900 });
    await captureScreenshot(page, 'audio-player-variants-dark.png', {
      fullPage: true,
    });

    await page.getByTestId('toggle-theme').click();
    await page.setViewportSize({ width: 390, height: 844 });
    await assertNoHorizontalOverflow(page, 'chromium-390px-light');
    await captureScreenshot(page, 'audio-player-variants-light-mobile.png', {
      fullPage: true,
    });

    await page.setViewportSize({ width: 1280, height: 900 });
    await captureScreenshot(page, 'audio-player-variants-light.png', {
      fullPage: true,
    });

    // Only the intentional 404 test clip should produce a network console error; no hydration errors.
    const unexpectedErrors = consoleErrors.filter(
      (msg) => !msg.includes('404') && !msg.includes('Not found'),
    );
    expect(unexpectedErrors).toEqual([]);
  });

  let sharedWebkitBrowser: Browser | null = null;
  const getSharedWebkitBrowser = async () => {
    if (!sharedWebkitBrowser || !sharedWebkitBrowser.isConnected()) {
      sharedWebkitBrowser = await webkit.launch({ args: [] });
    }
    return sharedWebkitBrowser;
  };
  test.afterAll(async () => {
    const browser = sharedWebkitBrowser;
    sharedWebkitBrowser = null;
    if (!browser) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([
      browser.close().catch(() => {}),
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, 5000);
      }),
    ]);
    if (timer) clearTimeout(timer);
  });
  /**
   * Cross-browser media matrix.
   *
   * - `android-chrome` runs on the configured Chromium project and is always
   *   available.
   * - `firefox-desktop` and the WebKit targets need extra browser binaries.
   *   They skip with an explicit reason when absent (the CI default, which
   *   installs Chromium only).
   * - Set `E2E_REQUIRE_CROSS_BROWSER=1` for release verification: a missing
   *   binary then fails the test instead of skipping.
   */
  const REQUIRE_CROSS_BROWSER = process.env.E2E_REQUIRE_CROSS_BROWSER === '1';
  const engineTargets: Array<{
    name: string;
    engine: 'chromium' | 'firefox' | 'webkit';
    executablePath?: () => string;
    launch?: () => Promise<Browser>;
    sharedWebkit?: boolean;
    contextOptions: Parameters<Browser['newContext']>[0];
    expectVolumeSlider: boolean;
  }> = [
    {
      name: 'firefox-desktop',
      engine: 'firefox',
      executablePath: () => firefox.executablePath(),
      launch: () => firefox.launch({ args: [] }),
      contextOptions: { viewport: { width: 1280, height: 800 } },
      expectVolumeSlider: true,
    },
    {
      name: 'android-chrome',
      engine: 'chromium',
      contextOptions: { ...devices['Pixel 7'] },
      expectVolumeSlider: true,
    },
    {
      name: 'webkit-desktop',
      engine: 'webkit',
      executablePath: () => webkit.executablePath(),
      sharedWebkit: true,
      contextOptions: { viewport: { width: 1280, height: 800 } },
      expectVolumeSlider: true,
    },
    {
      name: 'iphone-safari-webkit',
      engine: 'webkit',
      executablePath: () => webkit.executablePath(),
      sharedWebkit: true,
      contextOptions: { ...devices['iPhone 14'] },
      expectVolumeSlider: false,
    },
    {
      name: 'ipad-safari-webkit',
      engine: 'webkit',
      executablePath: () => webkit.executablePath(),
      sharedWebkit: true,
      contextOptions: { ...devices['iPad (gen 7)'] },
      expectVolumeSlider: true,
    },
  ];

  for (const target of engineTargets) {
    test(`cross-browser engine check: ${target.name}`, async ({
      baseURL,
      browser: defaultBrowser,
    }) => {
      test.setTimeout(60_000);
      if (target.executablePath) {
        const installed = existsSync(target.executablePath());
        const reason =
          `${target.name} (${target.engine}) browser binary is not installed; ` +
          'install it with `bunx playwright install firefox webkit`';
        if (REQUIRE_CROSS_BROWSER) {
          expect(installed, reason).toBe(true);
        } else {
          test.skip(
            !installed,
            `${reason} (optional target; set E2E_REQUIRE_CROSS_BROWSER=1 to require it)`,
          );
        }
      }
      const standaloneHarnessUrl = `${baseURL ?? 'http://127.0.0.1:3100'}${HARNESS_URL}`;
      const ownBrowser = target.sharedWebkit
        ? await getSharedWebkitBrowser()
        : target.launch
          ? await target.launch()
          : null;
      const activeBrowser = ownBrowser ?? defaultBrowser;
      const rangeRequests: string[] = [];
      const context = await activeBrowser.newContext(target.contextOptions);
      await attachAudioRoutes(context, rangeRequests);
      const page = await context.newPage();
      page.setDefaultTimeout(15_000);

      const hydrationErrors: string[] = [];
      page.on('console', (msg) => {
        if (
          msg.type() === 'error' &&
          msg.text().toLowerCase().includes('hydrat')
        ) {
          hydrationErrors.push(msg.text());
        }
      });

      try {
        await page.goto(standaloneHarnessUrl, {
          waitUntil: 'domcontentloaded',
        });
        await waitForMediaChromeReady(page);
        await expect(
          page.locator('[data-audio-player-type="compact"]:visible').first(),
        ).toBeVisible();
        await expect(
          page.locator('[data-audio-player-type="standard"]:visible').first(),
        ).toBeVisible();
        await expect(
          page.locator('[data-audio-player-type="large"]:visible').first(),
        ).toBeVisible();

        await assertNoHorizontalOverflow(page, target.name);

        const largePlayer = page
          .getByTestId('variant-large')
          .locator('[data-audio-player-type="large"]');
        const playButton = largePlayer.locator('media-play-button');
        const activatePlay = async () => {
          if (target.contextOptions?.hasTouch) {
            await playButton.tap({ force: true });
          } else {
            await playButton.click({ force: true });
          }
        };
        await activatePlay();
        await expect
          .poll(
            () =>
              largePlayer
                .locator('audio')
                .evaluate((el) => !(el as HTMLAudioElement).paused),
            { timeout: 10_000 },
          )
          .toBe(true);
        await activatePlay();
        await expect
          .poll(() =>
            largePlayer
              .locator('audio')
              .evaluate((el) => (el as HTMLAudioElement).paused),
          )
          .toBe(true);

        if (!target.expectVolumeSlider) {
          await expect(largePlayer.locator('media-volume-range')).toBeHidden();
        }

        expect(hydrationErrors).toEqual([]);
        await releasePageAudio(page);
        await captureScreenshot(page, `audio-player-${target.name}.png`);
      } finally {
        // Release WebKit/CoreAudio media decoders before teardown; closing the
        // context releases routes without an unbounded WebKit unroute wait.
        await releasePageAudio(page);
        let closeTimer: ReturnType<typeof setTimeout> | undefined;
        await Promise.race([
          context.close().catch(() => {}),
          new Promise<void>((resolve) => {
            closeTimer = setTimeout(resolve, 5000);
          }),
        ]);
        if (closeTimer) clearTimeout(closeTimer);
        if (ownBrowser && !target.sharedWebkit) {
          let browserTimer: ReturnType<typeof setTimeout> | undefined;
          await Promise.race([
            ownBrowser.close().catch(() => {}),
            new Promise<void>((resolve) => {
              browserTimer = setTimeout(resolve, 5000);
            }),
          ]);
          if (browserTimer) clearTimeout(browserTimer);
        }
      }
    });
  }

  test('live application Lecturer & Student feature integration screenshots and layout check', async ({
    page,
  }) => {
    test.setTimeout(120_000);

    await page.goto('/login');
    await signIn(
      page,
      requireEnv(LECTURER_EMAIL, 'BOOTSTRAP_LECTURER_EMAIL'),
      requireEnv(LECTURER_PASSWORD, 'BOOTSTRAP_LECTURER_PASSWORD'),
    );
    await expect(page).toHaveURL(/\/admin(\?|$)/);

    // Inspect Lecturer Question Bank compact players on seeded telephone-courtesy scenario.
    await page.goto(
      '/admin/learning/telephone-courtesy/scenarios/reservation-call',
    );
    const activityTab = page.getByRole('tab', { name: /Catch the Point/ });
    await expect(activityTab).toBeVisible();
    await activityTab.click();
    const firstQuestionExpand = page
      .getByRole('button', { name: 'Expand row' })
      .first();
    await expect(firstQuestionExpand).toBeVisible();
    await firstQuestionExpand.click();
    const compactPlayers = page.locator('[data-audio-player-type="compact"]');
    await expect(compactPlayers.first()).toBeVisible();
    await waitForMediaChromeReady(page);
    await expect(page.locator('audio[controls]')).toHaveCount(0);
    await assertNoHorizontalOverflow(page, 'lecturer-question-bank');
    await compactPlayers.first().scrollIntoViewIfNeeded();
    await captureScreenshot(page, 'feature-lecturer-question-bank.png');

    // Inspect Lecturer Vocabulary Bank compact players on seeded menu-talk scenario.
    await page.goto('/admin/learning/menu-talk/scenarios/menu-explanation');
    const vocabTab = page.getByRole('tab', { name: /Language Boost/ });
    await expect(vocabTab).toBeVisible();
    await vocabTab.click();
    const firstVocabExpand = page
      .getByRole('button', { name: 'Expand row' })
      .first();
    if ((await firstVocabExpand.count()) > 0) {
      await firstVocabExpand.click();
      const vocabPlayers = page.locator('[data-audio-player-type="compact"]');
      if ((await vocabPlayers.count()) > 0) {
        await expect(vocabPlayers.first()).toBeVisible();
        await waitForMediaChromeReady(page);
        await assertNoHorizontalOverflow(page, 'lecturer-vocab-bank');
        await captureScreenshot(page, 'feature-lecturer-vocab-bank.png');
      }
    }

    // Inspect Student Catch the Point standard AudioPlayer.
    await clearBrowserCookies(page);
    await page.context().grantPermissions(['microphone']);
    await registerStudent(page, 'QA Audio Student', uniqueStudentEmail());
    await page.goto(
      '/app/learning/telephone-courtesy/reservation-call/activity',
    );
    await page.getByRole('button', { name: 'Start Catch the Point' }).click();
    await expect(
      page.getByText('Question 1 of 5', { exact: true }),
    ).toBeVisible();
    await waitForMediaChromeReady(page);
    await page.getByRole('button', { name: 'Play question audio' }).click();
    await expect(
      page.locator('main [data-audio-player-type="standard"]').first(),
    ).toBeVisible();
    await expect(page.locator('audio[controls]')).toHaveCount(0);
    await assertNoHorizontalOverflow(page, 'student-catch-the-point');
    await captureScreenshot(page, 'feature-student-catch-the-point.png');
  });
});
