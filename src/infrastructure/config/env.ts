import { z } from 'zod';
import {
  DEFAULT_GEMINI_TTS_MAX_QUEUE_WAIT_MS,
  DEFAULT_GEMINI_TTS_REQUESTS_PER_MINUTE,
  DEFAULT_GEMINI_TTS_TIMEOUT_MS,
  DEFAULT_GEMINI_TTS_VOICE,
} from '../ai/tts/types';
/**
 * SMTP delivery is optional at parse time so local development and the test
 * suite run without credentials. A caller that needs to send mail must read the
 * values through `resolveSmtpConfig`, which fails closed when the set is
 * incomplete.
 */
const smtpEnvironmentSchema = z.object({
  SMTP_HOST: z.string().trim().default(''),
  SMTP_PORT: z.coerce.number().int().min(1).max(65_535).default(587),
  SMTP_SECURE: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  SMTP_USER: z.string().trim().default(''),
  SMTP_PASSWORD: z.string().default(''),
  EMAIL_FROM_NAME: z.string().trim().default(''),
  EMAIL_FROM_ADDRESS: z.union([z.email(), z.literal('')]).default(''),
});
const serverEnvironmentSchema = z.object({
  DATABASE_URL: z.url().refine((value) => {
    return (
      URL.canParse(value) &&
      ['postgres:', 'postgresql:'].includes(new URL(value).protocol)
    );
  }, 'DATABASE_URL must use PostgreSQL'),
  BETTER_AUTH_SECRET: z.string().min(32),
  BETTER_AUTH_COOKIE_PREFIX: z
    .string()
    .min(1)
    .max(64)
    .regex(/^[A-Za-z0-9_-]+$/)
    .default('better-auth'),
  BETTER_AUTH_URL: z.url().refine((value) => {
    return (
      URL.canParse(value) &&
      ['http:', 'https:'].includes(new URL(value).protocol)
    );
  }, 'BETTER_AUTH_URL must use HTTP or HTTPS'),
  /**
   * Forwarded client address used for auth rate limiting. Empty ignores every
   * forwarded header and keeps the coarse shared limiter. `cf-connecting-ip`
   * is only safe when the application port is reachable exclusively through
   * the Cloudflare -> Caddy ingress; the value is validated as an IP address.
   */
  TRUSTED_CLIENT_IP_HEADER: z.enum(['', 'cf-connecting-ip']).default(''),
  ...smtpEnvironmentSchema.shape,
  /**
   * Google OAuth is optional. Both values absent keeps email/password
   * authentication and hides the provider; a partially configured pair is
   * rejected by `resolveGoogleOAuthConfig` rather than silently disabling it.
   */
  GOOGLE_CLIENT_ID: z.string().trim().default(''),
  GOOGLE_CLIENT_SECRET: z.string().trim().default(''),
  /**
   * Secret for the internal capability report at
   * `/api/health/capabilities`. Unset hides the endpoint entirely, so an
   * environment that does not need operator diagnostics exposes nothing new.
   */
  HEALTH_INTERNAL_TOKEN: z.string().trim().default(''),
  /**
   * Capabilities whose failure must fail `/api/health/ready`. Comma separated
   * subset of `database,storage,email`; `database` is always required. Storage
   * is also required whenever `ASSET_STORAGE_DRIVER=s3`, because then the
   * application claims a real object store.
   */
  ISERVE_REQUIRED_CAPABILITIES: z.string().trim().default(''),
  /**
   * Scheduled orphan reconciliation is disabled by default in every process.
   * Enable it explicitly per environment with a positive interval; destructive
   * maintenance never starts merely because the worker booted.
   */
  AUDIO_ORPHAN_RECONCILE_INTERVAL_MS: z.coerce
    .number()
    .int()
    .min(0)
    .max(86_400_000)
    .default(0),
  AUDIO_ORPHAN_RECONCILE_GRACE_MS: z.coerce
    .number()
    .int()
    .min(0)
    .max(86_400_000)
    .default(15 * 60_000),
  AUDIO_ORPHAN_RECONCILE_BATCH_LIMIT: z.coerce
    .number()
    .int()
    .min(1)
    .max(500)
    .default(100),
  /**
   * Hard budget for pg-boss schema bootstrap and queue registration. A hung
   * migration or advisory-lock wait must terminate startup instead of serving
   * traffic without a usable queue.
   */
  QUEUE_BOSS_STARTUP_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .min(1_000)
    .max(300_000)
    .default(15_000),
  /**
   * Worker reconciliation interval for missed conversation assessment
   * dispatches and stale statistics. Defaults to one minute; zero disables.
   */
  ASSESSMENT_RECONCILE_INTERVAL_MS: z.coerce
    .number()
    .int()
    .min(0)
    .max(86_400_000)
    .default(60_000),
  /**
   * Deployment profile separates local/CI/test from demo and client targets.
   * A `client` deployment profile rejects every synthetic AI capability even
   * when `AI_ALLOW_SYNTHETIC_IN_PRODUCTION` is set, so staging demo opt-ins
   * cannot be copied into a client environment. `local` keeps backward
   * compatible behaviour for development, isolated CI and tests.
   */
  ISERVE_DEPLOYMENT_PROFILE: z
    .enum(['local', 'ci', 'demo', 'client'])
    .default('local'),
  /**
   * Internal QA disclosure for seeded demo/staging environments. Shows a
   * bilingual notice at sign-in/entry when true; ordinary screens never carry
   * per-record technical fixture labels.
   */
  ISERVE_INTERNAL_QA_DISCLOSURE: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  /**
   * AI provider selection. `mock` is the deterministic synthetic implementation
   * used by tests, CI and the staging demo; `real` requires the matching
   * provider credentials and model IDs. Per-capability overrides
   * (`AI_<CAPABILITY>_MODE`) fall back to `AI_PROVIDER_MODE`.
   */
  /**
   * Server-owned access policy for paid AI capabilities. `open` preserves the
   * existing behavior; `internal_qa_only` limits AI session creation to opaque
   * profile slugs listed in `ISERVE_INTERNAL_QA_PROFILE_SLUGS`. An empty value
   * is treated fail-closed as `internal_qa_only` for `client` deployments and
   * as `open` only for local/ci/demo profiles. Deployment preflight requires an
   * explicit value for client/production targets.
   */
  ISERVE_AI_ACCESS_POLICY: z.enum(['', 'open', 'internal_qa_only']).default(''),
  /**
   * Comma-separated opaque `usr-...` profile slugs allowed to create AI-backed
   * sessions when the access policy is `internal_qa_only`. Slugs are resolved
   * server-side from the database; client flags, email patterns, model choices
   * and lesson identity never grant access.
   */
  ISERVE_INTERNAL_QA_PROFILE_SLUGS: z
    .string()
    .trim()
    .default('')
    .refine(
      (value) =>
        value === '' ||
        value
          .split(',')
          .map((slug) => slug.trim())
          .filter((slug) => slug.length > 0)
          .every((slug) => /^usr-[A-Za-z0-9_-]{22,}$/.test(slug)),
      'ISERVE_INTERNAL_QA_PROFILE_SLUGS must contain comma-separated usr-... profile slugs',
    ),
  AI_PROVIDER_MODE: z.enum(['mock', 'real']).default('mock'),
  AI_LIVE_MODE: z.union([z.enum(['mock', 'real']), z.literal('')]).default(''),
  AI_EVALUATOR_MODE: z
    .union([z.enum(['mock', 'real']), z.literal('')])
    .default(''),
  AI_SPEECH_MODE: z
    .union([z.enum(['mock', 'real']), z.literal('')])
    .default(''),
  AI_TTS_MODE: z.union([z.enum(['mock', 'real']), z.literal('')]).default(''),
  /**
   * Refuses synthetic AI in production unless this is set explicitly. Only the
   * public staging demo may opt in; a deployment that processes real
   * participant data must keep it unset so mock results can never be recorded
   * as participant performance.
   */
  AI_ALLOW_SYNTHETIC_IN_PRODUCTION: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  GEMINI_API_KEY: z.string().trim().default(''),
  GEMINI_LIVE_MODEL: z.string().trim().default(''),
  GEMINI_EVALUATOR_MODEL: z.string().trim().default(''),
  GEMINI_TTS_MODEL: z.string().trim().default(''),
  /**
   * Speech synthesis tuning for the Gemini TTS adapter. The model ID stays
   * empty by default so a real deployment must pin it explicitly; `AI_TTS_MODE`
   * selects the provider and falls back to `AI_PROVIDER_MODE`.
   */
  GEMINI_TTS_VOICE: z
    .string()
    .trim()
    .regex(
      /^[A-Za-z][A-Za-z0-9 _-]{0,63}$/,
      'GEMINI_TTS_VOICE must be a prebuilt voice name',
    )
    .default(DEFAULT_GEMINI_TTS_VOICE),
  GEMINI_TTS_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .min(1_000)
    .max(60_000)
    .default(DEFAULT_GEMINI_TTS_TIMEOUT_MS),
  GEMINI_TTS_REQUESTS_PER_MINUTE: z.coerce
    .number()
    .int()
    .min(1)
    .max(60)
    .default(DEFAULT_GEMINI_TTS_REQUESTS_PER_MINUTE),
  GEMINI_TTS_MAX_QUEUE_WAIT_MS: z.coerce
    .number()
    .int()
    .min(0)
    .max(15_000)
    .default(DEFAULT_GEMINI_TTS_MAX_QUEUE_WAIT_MS),
  AZURE_SPEECH_KEY: z.string().trim().default(''),
  AZURE_SPEECH_REGION: z.string().trim().default(''),
  AZURE_SPEECH_ENDPOINT: z.union([z.url(), z.literal('')]).default(''),
  AZURE_SPEECH_LOCALE: z.string().trim().default('en-US'),
});
export type ServerEnvironment = z.infer<typeof serverEnvironmentSchema>;
/** Parses a complete server environment; used by tests with an isolated map. */
export function parseServerEnvironment(
  source: NodeJS.ProcessEnv = process.env,
): ServerEnvironment {
  const result = serverEnvironmentSchema.safeParse(source);
  if (!result.success) {
    const keys = [
      ...new Set(result.error.issues.map((issue) => issue.path[0])),
    ];
    throw new Error(`Invalid server configuration: ${keys.join(', ')}`);
  }
  return result.data;
}
export function getServerEnvironment(): ServerEnvironment {
  return parseServerEnvironment();
}

export interface GoogleOAuthConfig {
  clientId: string;
  clientSecret: string;
}

/**
 * Resolves the Google OAuth credential pair, or `null` when neither value is
 * set. A partially configured pair throws: sending users to a provider that
 * cannot complete the exchange would misreport sign-in availability.
 */
export function resolveGoogleOAuthConfig(
  environment: ServerEnvironment,
): GoogleOAuthConfig | null {
  const clientId = environment.GOOGLE_CLIENT_ID;
  const clientSecret = environment.GOOGLE_CLIENT_SECRET;
  if (clientId === '' && clientSecret === '') return null;
  if (clientId === '' || clientSecret === '') {
    throw new Error(
      'Incomplete Google OAuth configuration: GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET must both be set',
    );
  }
  return { clientId, clientSecret };
}

const assetStorageEnvironmentSchema = z.discriminatedUnion('driver', [
  z.object({ driver: z.literal('mock') }),
  z.object({
    driver: z.literal('s3'),
    endpoint: z.url().refine((value) => {
      return (
        URL.canParse(value) &&
        ['http:', 'https:'].includes(new URL(value).protocol)
      );
    }, 'S3_ENDPOINT must use HTTP or HTTPS'),
    region: z.string().min(1),
    bucket: z.string().min(1),
    accessKeyId: z.string().min(1),
    secretAccessKey: z.string().min(1),
    forcePathStyle: z.boolean(),
    accessMode: z.enum(['presigned', 'proxy']),
  }),
]);

export type AssetStorageEnvironment = z.infer<
  typeof assetStorageEnvironmentSchema
>;

/** Selects the persistent asset backend. Tests and CI default to the mock. */
export function getAssetStorageEnvironment(): AssetStorageEnvironment {
  const driver = process.env.ASSET_STORAGE_DRIVER?.trim() || 'mock';
  if (driver === 'mock') return { driver: 'mock' };
  if (driver !== 's3') {
    throw new Error(
      `Invalid ASSET_STORAGE_DRIVER: expected "mock" or "s3", received "${driver}"`,
    );
  }

  const forcePathStyle = process.env.S3_FORCE_PATH_STYLE?.trim() !== 'false';
  const accessMode = process.env.S3_ACCESS_MODE?.trim() || 'presigned';
  const result = assetStorageEnvironmentSchema.safeParse({
    driver: 's3',
    endpoint: process.env.S3_ENDPOINT,
    region: process.env.S3_REGION ?? 'garage',
    bucket: process.env.S3_BUCKET,
    accessKeyId: process.env.S3_ACCESS_KEY_ID,
    secretAccessKey: process.env.S3_SECRET_ACCESS_KEY,
    forcePathStyle,
    accessMode,
  });
  if (!result.success) {
    const keys = [
      ...new Set(result.error.issues.map((issue) => issue.path[0])),
    ];
    throw new Error(`Invalid S3 storage configuration: ${keys.join(', ')}`);
  }
  return result.data;
}

export interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  password: string;
  fromName: string;
  fromAddress: string;
}
/**
 * Resolves complete SMTP configuration, or `null` when the environment holds no
 * email capability at all. A partially configured set throws, because sending
 * mail with guessed defaults would misreport delivery.
 */
export function resolveSmtpConfig(
  environment: ServerEnvironment,
): SmtpConfig | null {
  const values = [
    environment.SMTP_HOST,
    environment.SMTP_USER,
    environment.SMTP_PASSWORD,
    environment.EMAIL_FROM_NAME,
    environment.EMAIL_FROM_ADDRESS,
  ];
  const configured = values.filter((value) => value !== '').length;
  if (configured === 0) return null;
  if (configured !== values.length) {
    throw new Error(
      'Incomplete email configuration: SMTP_HOST, SMTP_USER, SMTP_PASSWORD, EMAIL_FROM_NAME and EMAIL_FROM_ADDRESS must all be set',
    );
  }
  return {
    host: environment.SMTP_HOST,
    port: environment.SMTP_PORT,
    secure: environment.SMTP_SECURE,
    user: environment.SMTP_USER,
    password: environment.SMTP_PASSWORD,
    fromName: environment.EMAIL_FROM_NAME,
    fromAddress: environment.EMAIL_FROM_ADDRESS,
  };
}
