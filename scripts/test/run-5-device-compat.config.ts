import { defineConfig } from '@playwright/test';
/**
 * Standalone offline config for the Run 5 P19 emulated media matrix.
 * The spec serves its own route-intercepted harness and never starts the
 * application server, database, realtime gateway or external network.
 */
export default defineConfig({
  testDir: '../verification',
  testMatch: 'run-5-device-compat.pw.ts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  reporter: [['list', { colors: false }]],
  outputDir: '.playwright-cli/run-5-device-compat',
  use: {
    headless: true,
    trace: 'off',
    screenshot: 'off',
    video: 'off',
  },
});
