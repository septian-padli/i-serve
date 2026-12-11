import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env.E2E_PORT ?? 3100);
const REALTIME_PORT = Number(process.env.E2E_REALTIME_PORT ?? 3101);
const BASE_URL = process.env.E2E_BASE_URL ?? `http://127.0.0.1:${PORT}`;
const E2E_DATABASE_URL = process.env.E2E_DATABASE_URL ?? '';

/**
 * Browser checks run against the real application server and a real isolated
 * PostgreSQL database. There are no API or auth mocks; each account is created
 * through the actual registration or bootstrap path.
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: [['list', { colors: false }]],
  globalSetup: './e2e/global-setup.ts',
  use: {
    baseURL: BASE_URL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : [
        {
          command:
            process.env.E2E_WEB_SERVER_COMMAND ??
            `bun --bun ./node_modules/.bin/next start --port ${PORT}`,
          url: `${BASE_URL}/api/health`,
          reuseExistingServer: !process.env.CI,
          timeout: 120_000,
          env: {
            ...(process.env as Record<string, string>),
            NODE_ENV: 'production',
            DATABASE_URL: E2E_DATABASE_URL,
            BETTER_AUTH_URL: BASE_URL,
            BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET ?? '',
            ISERVE_PRIVACY_APPROVED: 'true',
            REALTIME_PUBLIC_URL: `http://127.0.0.1:${REALTIME_PORT}`,
            LOG_LEVEL: 'silent',
          },
        },
        {
          command: 'bun scripts/runtime/start-realtime.ts',
          port: REALTIME_PORT,
          reuseExistingServer: !process.env.CI,
          timeout: 60_000,
          env: {
            ...(process.env as Record<string, string>),
            NODE_ENV: 'production',
            DATABASE_URL: E2E_DATABASE_URL,
            BETTER_AUTH_URL: BASE_URL,
            BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET ?? '',
            REALTIME_HOST: '127.0.0.1',
            REALTIME_PORT: String(REALTIME_PORT),
            ENABLE_QUEUE_DISPATCH: 'false',
            LOG_LEVEL: 'silent',
          },
        },
      ],
});
