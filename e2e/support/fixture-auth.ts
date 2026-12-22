import { closeAuth } from '../../src/infrastructure/auth';
import { resetClientIpConfigForTests } from '../../src/infrastructure/auth/client-ip';
import { handleAuthRequest } from '../../src/infrastructure/auth/http';
import { resetMailerForTests } from '../../src/infrastructure/email';

type FixtureAuthEndpoint = '/sign-up/email' | '/sign-in/email';

/**
 * In-process auth environment mirroring `serverEnv` in playwright.config.ts.
 * Sign-up and sign-in therefore run under the same production auth, rate-limit,
 * cookie and SMTP configuration as the E2E server, with offline AI providers
 * and the dummy local SMTP relay that keeps sign-up's email gate healthy.
 */
function fixtureAuthEnvironment(
  databaseUrl: string,
  baseUrl: string,
): Record<string, string> {
  return {
    NODE_ENV: 'production',
    DATABASE_URL: databaseUrl,
    BETTER_AUTH_URL: baseUrl,
    BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET ?? '',
    BETTER_AUTH_COOKIE_PREFIX:
      process.env.BETTER_AUTH_COOKIE_PREFIX ?? 'better-auth',
    TRUSTED_CLIENT_IP_HEADER: process.env.TRUSTED_CLIENT_IP_HEADER ?? '',
    LOG_LEVEL: 'silent',
    ASSET_STORAGE_DRIVER: 'mock',
    ISERVE_E2E_SPEECH_FIXTURES: 'true',
    ENABLE_QUEUE_DISPATCH: 'false',
    SMTP_HOST: process.env.SMTP_HOST || '127.0.0.1',
    SMTP_PORT: process.env.SMTP_PORT || '1',
    SMTP_SECURE: process.env.SMTP_SECURE || 'false',
    SMTP_USER: process.env.SMTP_USER || 'e2e',
    SMTP_PASSWORD: process.env.SMTP_PASSWORD || 'e2e',
    EMAIL_FROM_NAME: process.env.EMAIL_FROM_NAME || 'i-serve e2e',
    EMAIL_FROM_ADDRESS:
      process.env.EMAIL_FROM_ADDRESS || 'noreply@example.test',
    AI_ALLOW_SYNTHETIC_IN_PRODUCTION: 'true',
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
  };
}

/**
 * Runs fixture auth against a scoped production-equivalent environment and
 * releases every process-wide cache/pool bound to that environment.
 */
export async function withFixtureAuthEnvironment<T>(
  databaseUrl: string,
  baseUrl: string,
  run: () => Promise<T>,
): Promise<T> {
  await closeAuth();
  resetMailerForTests();
  resetClientIpConfigForTests();

  const scoped = fixtureAuthEnvironment(databaseUrl, baseUrl);
  const previous = new Map<string, string | undefined>();
  for (const key of Object.keys(scoped)) {
    previous.set(key, process.env[key]);
    process.env[key] = scoped[key];
  }

  try {
    return await run();
  } finally {
    try {
      await closeAuth();
    } finally {
      try {
        resetMailerForTests();
        resetClientIpConfigForTests();
      } finally {
        for (const [key, value] of previous) {
          if (value === undefined) delete process.env[key];
          else process.env[key] = value;
        }
      }
    }
  }
}

export function assertRunCookiePrefix(cookie: string, label: string): void {
  const prefix = process.env.BETTER_AUTH_COOKIE_PREFIX?.trim();
  if (!prefix) return;
  const expected = `${prefix}.session_token=`;
  const matches = cookie
    .split(';')
    .some((part) => part.trim().startsWith(expected));
  if (!matches) {
    throw new Error(
      `${label} session cookie does not match the run cookie prefix`,
    );
  }
}

/**
 * Fixture auth goes through the same allowlist, body limit, validation, origin
 * checks and email-capability gate as the real auth route. Rate limiting is
 * never relaxed or retried; a 429 fails immediately with a clear error.
 */
export async function fixtureAuthRequest(
  baseUrl: string,
  endpoint: FixtureAuthEndpoint,
  body: unknown,
): Promise<Response> {
  const response = await handleAuthRequest(
    new Request(`${baseUrl}/api/auth${endpoint}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: baseUrl,
      },
      body: JSON.stringify(body),
      redirect: 'manual',
    }),
  );
  if (response.status === 429) {
    const retryAfter =
      response.headers.get('x-retry-after') ??
      response.headers.get('retry-after') ??
      'none';
    throw new Error(
      `Fixture auth ${endpoint} was rate limited (429, retry-after=${retryAfter}); fixture auth must stay within the production per-path limit and never sleeps or retries`,
    );
  }
  return response;
}
