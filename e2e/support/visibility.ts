import type { Page } from '@playwright/test';

/**
 * Simulates an in-place visible resume without a physical tab switch.
 * Dispatches the same visibilitychange event the browser emits when a visible
 * page resumes; tests must not claim physical-device coverage from this.
 */
export async function simulateVisibleResume(page: Page): Promise<void> {
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    });
    Object.defineProperty(document, 'hidden', {
      configurable: true,
      get: () => false,
    });
    document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
  });
}
