import { existsSync } from 'node:fs';
import {
  chromium,
  devices,
  expect,
  firefox,
  test,
  webkit,
  type Browser,
  type BrowserContext,
  type BrowserContextOptions,
  type BrowserType,
} from '@playwright/test';

/**
 * P19 emulated browser/viewport compatibility matrix for synthetic media.
 *
 * This suite runs against a self-contained offline HTML/audio harness served
 * through Playwright route interception. It verifies decode, byte-range,
 * MediaError handling and layout on emulated engines; it is NOT physical
 * device validation (see docs/feature/operational-readiness/run-5/physical-device-checklist.md).
 */
const HARNESS_PATH = '/__qa_run5_media_matrix';
const BASE_URL = 'http://127.0.0.1:3100';
const HARNESS_URL = `${BASE_URL}${HARNESS_PATH}`;
const VALID_CLIP = `${HARNESS_URL}/valid.wav`;

function createPcmWav(durationSeconds: number, freqHz = 440): Uint8Array {
  const sampleRate = 16000;
  const numSamples = Math.floor(sampleRate * durationSeconds);
  const dataSize = numSamples * 2;
  const bytes = new Uint8Array(44 + dataSize);
  const view = new DataView(bytes.buffer);
  const ascii = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i += 1) {
      bytes[offset + i] = value.charCodeAt(i);
    }
  };
  ascii(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  ascii(8, 'WAVE');
  ascii(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  ascii(36, 'data');
  view.setUint32(40, dataSize, true);
  for (let i = 0; i < numSamples; i += 1) {
    const sample = Math.sin((2 * Math.PI * freqHz * i) / sampleRate) * 0.08;
    view.setInt16(44 + i * 2, Math.floor(sample * 32767), true);
  }
  return bytes;
}

const VALID_WAV = createPcmWav(1.2);
const CORRUPT_WAV = VALID_WAV.subarray(0, 30);
const HARNESS_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Run 5 media matrix harness</title>
    <style>
      body { margin: 0; padding: 12px; font-family: system-ui, sans-serif; }
      audio { display: block; width: 100%; max-width: 360px; }
    </style>
  </head>
  <body>
    <main>
      <h1>Synthetic media check</h1>
      <audio id="player" preload="metadata" src="${VALID_CLIP}"></audio>
      <p id="state">idle</p>
    </main>
  </body>
</html>`;

const ENGINE_BROWSERS: Record<Target['engine'], BrowserType> = {
  chromium,
  firefox,
  webkit,
};

type Target = {
  name: string;
  engine: 'chromium' | 'firefox' | 'webkit';
  executablePath: () => string;
  launch: () => Promise<Browser>;
  contextOptions: BrowserContextOptions;
};

function target(
  name: string,
  engine: Target['engine'],
  contextOptions: BrowserContextOptions,
): Target {
  const browserType = ENGINE_BROWSERS[engine];
  return {
    name,
    engine,
    executablePath: () => browserType.executablePath(),
    launch: () => browserType.launch(),
    contextOptions,
  };
}

const TARGETS: Target[] = [
  target('desktop-chrome', 'chromium', {
    viewport: { width: 1280, height: 800 },
  }),
  target('android-chrome-pixel-7', 'chromium', { ...devices['Pixel 7'] }),
  target('desktop-firefox', 'firefox', {
    viewport: { width: 1280, height: 800 },
  }),
  target('desktop-webkit', 'webkit', {
    viewport: { width: 1280, height: 800 },
  }),
  target('iphone-safari-webkit', 'webkit', { ...devices['iPhone 14'] }),
  target('ipad-safari-webkit', 'webkit', { ...devices['iPad (gen 7)'] }),
];

for (const target of TARGETS) {
  test(`emulated media matrix: ${target.name}`, async () => {
    test.setTimeout(60_000);
    const installed = existsSync(target.executablePath());
    test.skip(
      !installed,
      `${target.name} (${target.engine}) binary is not installed; ` +
        'NOT_RUN in this environment (install via `bunx playwright install firefox webkit`)',
    );

    const activeBrowser = await target.launch();
    expect(activeBrowser.browserType().name()).toBe(target.engine);
    const rangeRequests: string[] = [];
    const context: BrowserContext = await activeBrowser.newContext(
      target.contextOptions,
    );
    await context.route(`**${HARNESS_PATH}`, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'text/html; charset=utf-8',
        body: HARNESS_HTML,
      }),
    );
    await context.route(`**${HARNESS_PATH}/*`, async (route) => {
      const name = new URL(route.request().url()).pathname.split('/').pop();
      if (name === 'missing.wav') {
        await route.fulfill({ status: 404, body: 'Not found' });
        return;
      }
      const wav = name === 'corrupt.wav' ? CORRUPT_WAV : VALID_WAV;
      const range = route.request().headers()['range'];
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

    const page = await context.newPage();
    try {
      await page.goto(HARNESS_URL, { waitUntil: 'domcontentloaded' });
      const canPlayWav = await page.evaluate(() => {
        const audio = document.createElement('audio');
        return audio.canPlayType('audio/wav; codecs=1');
      });
      expect(canPlayWav, `${target.name} PCM WAV support`).not.toBe('');

      await expect
        .poll(
          () =>
            page.evaluate(() => {
              const audio = document.getElementById(
                'player',
              ) as HTMLAudioElement;
              return {
                readyState: audio.readyState,
                duration: audio.duration,
                error: audio.error?.code ?? null,
              };
            }),
          { timeout: 10_000 },
        )
        .toMatchObject({ duration: 1.2, error: null });

      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      expect(overflow.scrollWidth).toBeLessThanOrEqual(
        overflow.clientWidth + 1,
      );

      await page.evaluate(async () => {
        const audio = document.getElementById('player') as HTMLAudioElement;
        const { promise, resolve } = Promise.withResolvers<void>();
        audio.onended = () => resolve();
        audio.play().catch(() => resolve());
        await promise;
      });

      await page.evaluate(() => {
        const audio = document.getElementById('player') as HTMLAudioElement;
        const { promise, resolve } = Promise.withResolvers<void>();
        audio.onerror = () => resolve();
        audio.src = '/__qa_run5_media_matrix/corrupt.wav';
        audio.load();
        return promise;
      });
      const corruptCode = await page.evaluate(
        () =>
          (document.getElementById('player') as HTMLAudioElement).error?.code ??
          null,
      );
      expect(corruptCode, `${target.name} decode error code`).not.toBeNull();

      await page.evaluate(() => {
        const audio = document.getElementById('player') as HTMLAudioElement;
        const { promise, resolve } = Promise.withResolvers<void>();
        audio.onloadedmetadata = () => resolve();
        audio.src = '/__qa_run5_media_matrix/valid.wav';
        audio.load();
        return promise;
      });
      expect(
        await page.evaluate(
          () =>
            (document.getElementById('player') as HTMLAudioElement).error
              ?.code ?? null,
        ),
      ).toBeNull();

      await page.evaluate(() => {
        const audio = document.getElementById('player') as HTMLAudioElement;
        const { promise, resolve } = Promise.withResolvers<void>();
        audio.onerror = () => resolve();
        audio.src = '/__qa_run5_media_matrix/missing.wav';
        audio.load();
        return promise;
      });
      expect(
        await page.evaluate(
          () =>
            (document.getElementById('player') as HTMLAudioElement).error
              ?.code ?? null,
        ),
      ).toBe(4);
      const rangeProbe = await page.evaluate(async () => {
        const response = await fetch('/__qa_run5_media_matrix/valid.wav', {
          headers: { Range: 'bytes=0-99' },
        });
        return {
          status: response.status,
          contentRange: response.headers.get('content-range'),
          acceptRanges: response.headers.get('accept-ranges'),
          bytes: (await response.arrayBuffer()).byteLength,
        };
      });
      expect(rangeProbe.status, `${target.name} range status`).toBe(206);
      expect(rangeProbe.bytes).toBe(100);
      expect(rangeProbe.acceptRanges).toBe('bytes');
      expect(rangeProbe.contentRange).toMatch(/^bytes 0-99\/\d+$/);
      expect(
        rangeRequests.some((entry) => entry.startsWith('valid.wav:bytes=')),
      ).toBe(true);
    } finally {
      await context.close().catch(() => {});
      await activeBrowser.close().catch(() => {});
    }
  });
}
