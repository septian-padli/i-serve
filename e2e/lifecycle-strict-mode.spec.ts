import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';

const HARNESS_URL = '/__qa_lifecycle?strict=1';

declare global {
  interface Window {
    __qa_audio?: Element | null;
  }
}

function createSilentWav(durationSeconds = 0.2): Uint8Array {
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
  return new Uint8Array(buffer);
}

let cachedHarness: { html: string; js: string } | null = null;

async function buildHarness(): Promise<{ html: string; js: string }> {
  if (cachedHarness) return cachedHarness;
  const built = await Bun.build({
    entrypoints: [
      resolve(process.cwd(), 'e2e/support/lifecycle-harness.tsx'),
    ],
    minify: false,
    target: 'browser',
    format: 'esm',
    define: {
      'process.env.NODE_ENV': '"development"',
      'process.env': '{}',
    },
    plugins: [
      {
        name: 'mock-next-navigation',
        setup(build) {
          build.onResolve({ filter: /^next\/navigation$/ }, () => ({
            path: 'next/navigation',
            namespace: 'qa-mock',
          }));
          build.onLoad(
            { filter: /.*/, namespace: 'qa-mock' },
            () => ({
              contents: `
                export function usePathname() {
                  return '/app/learning/unit/scenario/activity';
                }
                export function useSearchParams() {
                  return new URLSearchParams();
                }
                export function useRouter() {
                  return { push() {}, replace() {}, refresh() {}, back() {}, prefetch() {} };
                }
              `,
              loader: 'js',
            }),
          );
        },
      },
    ],
  });
  if (!built.success) {
    throw new Error(
      `Failed to bundle lifecycle harness: ${built.logs.map((log) => log.message).join('; ')}`,
    );
  }
  const js = await built.outputs.find((output) => output.path.endsWith('.js'))?.text();
  if (!js) throw new Error('Lifecycle harness bundle missing');
  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>i-serve Lifecycle QA Harness</title>
    <script>window.process = window.process || { env: { NODE_ENV: 'development' } };</script>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/__qa_lifecycle.js"></script>
  </body>
</html>`;
  cachedHarness = { html, js };
  return cachedHarness;
}

test('React Strict Mode replay keeps audio and cache; real teardown clears both', async ({
  browser,
}) => {
  const { html, js } = await buildHarness();
  const context = await browser.newContext();
  await context.route('**/__qa_lifecycle*', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/__qa_lifecycle.js') {
      await route.fulfill({
        status: 200,
        headers: { 'content-type': 'text/javascript; charset=utf-8' },
        body: js,
      });
      return;
    }
    if (url.pathname === '/__qa_lifecycle_clip.wav') {
      const bytes = createSilentWav();
      await route.fulfill({
        status: 200,
        headers: {
          'content-type': 'audio/wav',
          'content-length': String(bytes.byteLength),
        },
        body: Buffer.from(bytes),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      headers: { 'content-type': 'text/html; charset=utf-8' },
      body: html,
    });
  });
  const page = await context.newPage();
  await page.goto(HARNESS_URL);
  await expect(page.getByTestId('probe-marker')).toContainText(
    'marker-usr-aaaaaaaaaaaaaaaaaaaaaa',
  );
  await expect
    .poll(() =>
      page.evaluate(() => window.__qa_lifecycle?.renderCount ?? 0),
    )
    .toBeGreaterThanOrEqual(1);
  // Allow Strict Mode cleanup microtasks to settle before sampling replay.
  await page.waitForTimeout(50);
  const afterReplay = await page.evaluate(() => ({
    provider: window.__qa_lifecycle?.read(),
    strict: window.__qa_lifecycle?.strict,
    audio: document
      .querySelector('[data-testid="lifecycle-audio"]')
      ?.getAttribute('src'),
  }));
  expect(afterReplay.strict).toBe(true);
  expect(afterReplay.provider?.disposed).toBe(false);
  expect(afterReplay.provider?.data).toBe(
    'marker-usr-aaaaaaaaaaaaaaaaaaaaaa',
  );
  expect(afterReplay.provider?.queryCount).toBeGreaterThan(0);
  expect(afterReplay.audio).toBe('/__qa_lifecycle_clip.wav');

  await page.evaluate(() => {
    window.__qa_audio = document.querySelector(
      '[data-testid="lifecycle-audio"]',
    );
  });

  await page.getByTestId('clear-cache').click();
  await expect
    .poll(() => page.evaluate(() => window.__qa_lifecycle?.read()))
    .toEqual({ disposed: false, data: undefined, queryCount: 0 });
  expect(
    await page.evaluate(() =>
      window.__qa_audio?.getAttribute('src'),
    ),
  ).toBe('/__qa_lifecycle_clip.wav');

  await page.getByTestId('switch-account').click();
  await expect(page.getByTestId('probe-marker')).toContainText(
    'marker-usr-bbbbbbbbbbbbbbbbbbbbbb',
  );
  await expect
    .poll(() => page.evaluate(() => window.__qa_lifecycle?.readPrevious()))
    .toMatchObject({ disposed: true, data: undefined, queryCount: 0 });
  const afterSwitch = await page.evaluate(() => ({
    provider: window.__qa_lifecycle?.read(),
    audio: document
      .querySelector('[data-testid="lifecycle-audio"]')
      ?.getAttribute('src'),
  }));
  expect(afterSwitch.provider?.disposed).toBe(false);
  expect(afterSwitch.provider?.data).toBe(
    'marker-usr-bbbbbbbbbbbbbbbbbbbbbb',
  );
  expect(afterSwitch.audio).toBe('/__qa_lifecycle_clip.wav');

  await page.getByTestId('unmount-audio').click();
  await expect(page.getByTestId('lifecycle-audio')).toHaveCount(0);
  await expect
    .poll(() =>
      page.evaluate(() => window.__qa_audio?.getAttribute('src') ?? null),
    )
    .toBeNull();

  await page.getByTestId('remount-audio').click();
  await expect(page.getByTestId('lifecycle-audio')).toHaveAttribute(
    'src',
    '/__qa_lifecycle_clip.wav',
  );

  await page.getByTestId('unmount-dashboard').click();
  await expect
    .poll(() => page.evaluate(() => window.__qa_lifecycle?.read()))
    .toEqual({ disposed: true, data: undefined, queryCount: 0 });

  await context.close();
});
