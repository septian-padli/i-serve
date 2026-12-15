import { z } from 'zod';
import {
  DEFAULT_GEMINI_TTS_MAX_QUEUE_WAIT_MS,
  DEFAULT_GEMINI_TTS_MODEL,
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
  BETTER_AUTH_URL: z.url().refine((value) => {
    return (
      URL.canParse(value) &&
      ['http:', 'https:'].includes(new URL(value).protocol)
    );
  }, 'BETTER_AUTH_URL must use HTTP or HTTPS'),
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
   * Speech synthesis provider. `mock` keeps deterministic synthetic audio for
   * tests, CI and the synthetic demo; `gemini` calls the Google Gemini TTS
   * API. Selection is explicit so a failing provider never degrades silently
   * into mock audio.
   */
  TTS_PROVIDER: z.enum(['mock', 'gemini']).default('mock'),
  GEMINI_API_KEY: z.string().trim().default(''),
  GEMINI_TTS_MODEL: z.string().trim().min(1).default(DEFAULT_GEMINI_TTS_MODEL),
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
});
export type ServerEnvironment = z.infer<typeof serverEnvironmentSchema>;
export function getServerEnvironment(): ServerEnvironment {
  const result = serverEnvironmentSchema.safeParse(process.env);
  if (!result.success) {
    const keys = [
      ...new Set(result.error.issues.map((issue) => issue.path[0])),
    ];
    throw new Error(`Invalid server configuration: ${keys.join(', ')}`);
  }
  return result.data;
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
  const result = assetStorageEnvironmentSchema.safeParse({
    driver: 's3',
    endpoint: process.env.S3_ENDPOINT,
    region: process.env.S3_REGION ?? 'garage',
    bucket: process.env.S3_BUCKET,
    accessKeyId: process.env.S3_ACCESS_KEY_ID,
    secretAccessKey: process.env.S3_SECRET_ACCESS_KEY,
    forcePathStyle,
  });
  if (!result.success) {
    const keys = [
      ...new Set(result.error.issues.map((issue) => issue.path[0])),
    ];
    throw new Error(`Invalid S3 storage configuration: ${keys.join(', ')}`);
  }
  return result.data;
}

export type TtsProviderConfig =
  | { provider: 'mock' }
  | {
      provider: 'gemini';
      apiKey: string;
      model: string;
      voice: string;
      timeoutMs: number;
      requestsPerMinute: number;
      maxQueueWaitMs: number;
    };

/**
 * Resolves the speech synthesis provider. Gemini mode fails closed without
 * `GEMINI_API_KEY`: a misconfigured deployment must report speech synthesis as
 * unavailable rather than publish mock audio as real speech.
 */
export function resolveTtsProviderConfig(
  environment: ServerEnvironment,
): TtsProviderConfig {
  if (environment.TTS_PROVIDER === 'mock') return { provider: 'mock' };
  if (environment.GEMINI_API_KEY === '') {
    throw new Error(
      'Invalid TTS configuration: GEMINI_API_KEY is required when TTS_PROVIDER=gemini',
    );
  }
  return {
    provider: 'gemini',
    apiKey: environment.GEMINI_API_KEY,
    model: environment.GEMINI_TTS_MODEL,
    voice: environment.GEMINI_TTS_VOICE,
    timeoutMs: environment.GEMINI_TTS_TIMEOUT_MS,
    requestsPerMinute: environment.GEMINI_TTS_REQUESTS_PER_MINUTE,
    maxQueueWaitMs: environment.GEMINI_TTS_MAX_QUEUE_WAIT_MS,
  };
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
