import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Page } from '@playwright/test';
import { e2eOutputPath } from './output';

/**
 * Manual evidence screenshots are opt-in. Routine E2E runs should not spend
 * time encoding images or create an empty artifact directory. Playwright's own
 * `screenshot: 'only-on-failure'` artifacts and trace opt-in are unaffected.
 *
 * Request evidence capture with:
 *
 *   PLAYWRIGHT_CAPTURE_SCREENSHOTS=1 bun run test:e2e
 *
 * Set `PLAYWRIGHT_SCREENSHOT_DIR` to isolate the output between environments.
 */
export const CAPTURE_SCREENSHOTS =
  process.env.PLAYWRIGHT_CAPTURE_SCREENSHOTS === '1';

export const SCREENSHOT_DIR = resolve(
  process.env.PLAYWRIGHT_SCREENSHOT_DIR ??
    e2eOutputPath('audio-player-screenshots'),
);

/**
 * Writes a named evidence screenshot only when capture is enabled.
 * Returns whether an image was written.
 */
export async function captureScreenshot(
  page: Page,
  fileName: string,
  options: { fullPage?: boolean } = {},
): Promise<boolean> {
  if (!CAPTURE_SCREENSHOTS) return false;
  mkdirSync(SCREENSHOT_DIR, { recursive: true });
  await page.screenshot({
    path: join(SCREENSHOT_DIR, fileName),
    fullPage: options.fullPage ?? false,
  });
  return true;
}
