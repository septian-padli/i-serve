import { defineConfig, devices } from '@playwright/test';
import { assertManagedPlaywrightEnvironment } from './scripts/test/e2e-managed';
import {
  E2E_FIXTURE_PROFILE_ENV,
  parseFixtureProfile,
} from './scripts/test/e2e-fixtures';

const MANAGED = process.env.ISE_E2E_MANAGED === '1';
const PORT = Number(process.env.E2E_PORT ?? 3100);
const BASE_URL = process.env.E2E_BASE_URL ?? `http://127.0.0.1:${PORT}`;
const E2E_DATABASE_URL = process.env.E2E_DATABASE_URL ?? '';
const REALTIME_PORT = Number(process.env.E2E_REALTIME_PORT ?? 3101);
const REALTIME_PUBLIC_URL = MANAGED
  ? `ws://127.0.0.1:${REALTIME_PORT}`
  : (process.env.E2E_REALTIME_PUBLIC_URL ?? `ws://127.0.0.1:${REALTIME_PORT}`);
assertManagedPlaywrightEnvironment(process.env, PORT, REALTIME_PORT);
const fixtureProfile =
  process.env.ISE_E2E_MANAGED === '1'
    ? parseFixtureProfile(process.env[E2E_FIXTURE_PROFILE_ENV])
    : 'full';
const realtimeNeeded =
  fixtureProfile === 'full' || fixtureProfile.includes('realtime');

const serverEnv = {
  ...(process.env as Record<string, string>),
  NODE_ENV: 'production',
  DATABASE_URL: E2E_DATABASE_URL,
  BETTER_AUTH_URL: BASE_URL,
  BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET ?? '',
  LOG_LEVEL: 'silent',
  ASSET_STORAGE_DRIVER: 'mock',
  ISERVE_E2E_SPEECH_FIXTURES: 'true',
  ENABLE_QUEUE_DISPATCH: 'false',
  /**
   * The browser suite always forces loopback SMTP configuration. The
   * start-e2e-production wrapper replaces this placeholder with its local
   * capture stub; if it is bypassed, port 1 refuses locally and nothing leaves
   * the host. Ambient developer SMTP values are never inherited.
   */
  SMTP_HOST: '127.0.0.1',
  SMTP_PORT: '1',
  SMTP_SECURE: 'false',
  SMTP_USER: 'e2e',
  SMTP_PASSWORD: 'e2e',
  EMAIL_FROM_NAME: 'i-serve e2e',
  EMAIL_FROM_ADDRESS: 'noreply@example.test',
  /**
   * The E2E server runs with NODE_ENV=production but only exercises synthetic
   * fixtures. Opt into mock AI explicitly here so A01's production guard does
   * not stop startup; no real participant data is processed by these runs.
   */
  AI_ALLOW_SYNTHETIC_IN_PRODUCTION: 'true',
  // Run 4.1 E2E-only synthetic test fixtures (never production approval):
  // the consent policy text is test copy, and unconfigured deployments still
  // fail closed because no consent row exists for real accounts.
  ISERVE_PRIVACY_APPROVED: 'true',
  RESEARCH_CONSENT_POLICY_VERSION: 'r41-browser-consent-v1',
  RESEARCH_CONSENT_POLICY_TEXT_EN:
    '[SYNTHETIC RUN 4.1 TEST POLICY - NOT LEGAL CONSENT TEXT] Used only by isolated offline browser tests to exercise the consent surface.',
  RESEARCH_CONSENT_POLICY_TEXT_ID:
    '[KEBIJAKAN UJI SINTETIS RUN 4.1 - BUKAN TEKS PERSETUJUAN HUKUM] Hanya dipakai pengujian browser offline terisolasi untuk menguji permukaan persetujuan.',
  // Offline provider configuration: never activate live AI from a developer's
  // shell or .env during E2E runs. Every capability is pinned explicitly so
  // ambient per-capability overrides cannot change the matrix.
  AI_PROVIDER_MODE: 'mock',
  AI_LIVE_MODE: 'mock',
  AI_EVALUATOR_MODE: 'mock',
  AI_SPEECH_MODE: 'mock',
  AI_TTS_MODE: 'mock',
  GEMINI_API_KEY: '',
  GEMINI_LIVE_MODEL: '',
  GEMINI_EVALUATOR_MODEL: '',
  GEMINI_TTS_MODEL: '',
  AZURE_SPEECH_KEY: '',
  AZURE_SPEECH_REGION: '',
  AZURE_SPEECH_ENDPOINT: '',
  // Synthetic Google OAuth pair so the offline auth-surface and guided-link
  // browser journeys render and exercise local mocked routes. The managed
  // runner scrubs ambient GOOGLE_* values; no provider call is made.
  GOOGLE_CLIENT_ID: 'e2e-synthetic-google-client-id',
  GOOGLE_CLIENT_SECRET: 'e2e-synthetic-google-client-secret',
  // Deterministic synthetic provider script for P01.1 browser checks. The
  // manual E2E journeys stop before turn 7; the automatic journey runs through
  // invalidation, re-confirmation, closing and real runtime completion.
  ISE_MOCK_LIVE_SCRIPT_JSON: JSON.stringify({
    chunksPerResponse: 2,
    chunkBytes: 320,
    chunkDelayMs: 5,
    framesPerStudentTurn: 2,
    resetTurnCounterOnSilence: true,
    simulationEventsOnTurn: [
      {
        turn: 1,
        eventKey: 'reservation_confirmed',
        outcomeKey: 'details_confirmed',
      },
      {
        turn: 3,
        eventKey: 'reservation_changed',
        outcomeKey: 'details_changed',
      },
      {
        turn: 5,
        eventKey: 'reservation_reconfirmed',
        outcomeKey: 'details_reconfirmed',
      },
    ],
    objectiveSignalsOnTurn: [
      {
        turn: 2,
        objectiveKey: 'capture-details',
        status: 'met',
        evidence: [
          {
            eventKey: 'reservation_confirmed',
            outcomeKey: 'details_confirmed',
          },
        ],
      },
      {
        turn: 4,
        objectiveKey: 'capture-details',
        status: 'met',
        evidence: [
          {
            eventKey: 'reservation_confirmed',
            outcomeKey: 'details_confirmed',
          },
        ],
      },
      {
        turn: 6,
        objectiveKey: 'capture-details',
        status: 'met',
        evidence: [
          {
            eventKey: 'reservation_reconfirmed',
            outcomeKey: 'details_reconfirmed',
          },
        ],
      },
      { turn: 7, objectiveKey: 'close-call', status: 'met' },
    ],
  }),
};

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
  outputDir: process.env.E2E_OUTPUT_DIR ?? 'test-results',
  globalSetup: './e2e/global-setup.ts',
  use: {
    baseURL: BASE_URL,
    // Keep tracing off by default to avoid harness overhead and WebKit trace
    // fixture timeouts; opt in with E2E_TRACE=1 when debugging.
    trace: process.env.E2E_TRACE === '1' ? 'on' : 'off',
    screenshot: 'only-on-failure',
    video: 'off',
  },
  projects: [
    // Browser matrix policy: this Chromium project is the always-available
    // baseline. e2e/audio-player.spec.ts also launches Firefox and WebKit
    // directly; those targets skip with an explicit reason unless their
    // binaries are installed (`bunx playwright install firefox webkit`).
    // CI installs Chromium only. For release verification, install the extra
    // browsers and set E2E_REQUIRE_CROSS_BROWSER=1 so a missing engine fails
    // instead of skipping.
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        launchOptions: {
          args: [
            '--use-fake-device-for-media-stream',
            '--use-fake-ui-for-media-stream',
            '--autoplay-policy=no-user-gesture-required',
          ],
        },
      },
    },
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : [
        {
          command:
            process.env.E2E_WEB_SERVER_COMMAND ??
            `bun scripts/test/start-e2e-production.ts --hostname 127.0.0.1 --port ${PORT}`,
          url: `${BASE_URL}/api/health`,
          reuseExistingServer: false,
          gracefulShutdown: { signal: 'SIGTERM', timeout: 5_000 },
          timeout: 120_000,
          env: {
            ...serverEnv,
            REALTIME_PUBLIC_URL,
          },
        },
        ...(realtimeNeeded
          ? [
              {
                command:
                  process.env.E2E_REALTIME_COMMAND ??
                  'bun scripts/runtime/start-realtime.ts',
                port: REALTIME_PORT,
                reuseExistingServer: false,
                gracefulShutdown: {
                  signal: 'SIGTERM' as const,
                  timeout: 5_000,
                },
                timeout: 120_000,
                env: {
                  ...serverEnv,
                  REALTIME_HOST: '127.0.0.1',
                  REALTIME_PORT: String(REALTIME_PORT),
                  REALTIME_ALLOWED_ORIGINS: BASE_URL,
                  ENABLE_QUEUE_DISPATCH: 'false',
                },
              },
            ]
          : []),
      ],
});
