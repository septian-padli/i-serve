import {
  AiConfigurationError,
  resolveAiProviderConfig,
  type AiCapability,
  type AiProviderConfiguration,
  type AiProviderMode,
} from '../../../src/infrastructure/ai/config';
import { parseServerEnvironment } from '../../../src/infrastructure/config/env';

export const SENSITIVE_ENV_PREFIXES = [
  'GEMINI_',
  'AZURE_',
  'GOOGLE_',
  'SMTP_',
  'S3_',
  'GARAGE_',
  'POSTGRES_',
  'PG',
  'AWS_',
  'DATABASE_',
  'BETTER_AUTH_',
  'HEALTH_INTERNAL_',
  'REALTIME_',
  'REDIS_',
  'ISE_MOCK_',
] as const;

export const SENSITIVE_ENV_KEYS = [
  'DATABASE_URL',
  'TEST_DATABASE_URL',
  'E2E_DATABASE_URL',
  'TEST_DB_ALLOWED_HOSTS',
  'ALLOW_REMOTE_TEST_DB',
  'BETTER_AUTH_SECRET',
  'BETTER_AUTH_URL',
  'BETTER_AUTH_COOKIE_PREFIX',
  'HEALTH_INTERNAL_TOKEN',
  'REALTIME_PUBLIC_URL',
  'ISERVE_TEST_SMTP_OWNER',
  'BUN_OPTIONS',
  'NODE_OPTIONS',
] as const;

export const OFFLINE_AI_ENV: Readonly<Record<string, string>> = {
  NODE_ENV: 'test',
  AI_PROVIDER_MODE: 'mock',
  AI_LIVE_MODE: 'mock',
  AI_EVALUATOR_MODE: 'mock',
  AI_SPEECH_MODE: 'mock',
  AI_TTS_MODE: 'mock',
  AI_ALLOW_SYNTHETIC_IN_PRODUCTION: 'false',
  ASSET_STORAGE_DRIVER: 'mock',
};

/**
 * Synthetic non-secret server fields required by the env schema so pure
 * configuration checks can run without infrastructure or credentials.
 */
export const OFFLINE_SERVER_BASE_ENV: Readonly<Record<string, string>> = {
  DATABASE_URL: 'postgres://offline:offline@127.0.0.1:5432/offline_validation',
  BETTER_AUTH_SECRET: 'offline-validation-only-synthetic-secret-0000',
  BETTER_AUTH_URL: 'http://127.0.0.1:3000',
};

export type EnvironmentSource = Record<string, string | undefined>;

export function syntheticServerEnv(
  overrides: EnvironmentSource = {},
): NodeJS.ProcessEnv {
  return {
    ...OFFLINE_SERVER_BASE_ENV,
    ...OFFLINE_AI_ENV,
    ...overrides,
  } as NodeJS.ProcessEnv;
}

function isSensitiveKey(key: string): boolean {
  return (
    SENSITIVE_ENV_PREFIXES.some((prefix) => key.startsWith(prefix)) ||
    (SENSITIVE_ENV_KEYS as readonly string[]).includes(key)
  );
}

/**
 * Produce an isolated environment for offline validation: no provider or
 * infrastructure credentials survive and every AI capability is pinned to mock.
 * Values are never logged.
 */
export function sanitizeOfflineEnvironment(
  source: EnvironmentSource,
): NodeJS.ProcessEnv {
  const isolated: EnvironmentSource = {};
  for (const [key, value] of Object.entries(source)) {
    if (value === undefined || isSensitiveKey(key)) continue;
    isolated[key] = value;
  }
  return { ...isolated, ...OFFLINE_AI_ENV } as NodeJS.ProcessEnv;
}

export interface OfflineIsolationReport {
  rawSensitiveKeyCount: number;
  sanitizedSensitiveKeyCount: number;
  providerModes: Record<AiCapability, AiProviderMode>;
  credentialsLoaded: boolean;
  realModeWithoutCredentialsFailsClosed: boolean;
  defaultModesWithoutOverrides: Record<AiCapability, AiProviderMode>;
  productionMockRefusedByDefault: boolean;
}

function modesOf(
  configuration: AiProviderConfiguration,
): Record<AiCapability, AiProviderMode> {
  return {
    live: configuration.live.mode,
    evaluator: configuration.evaluator.mode,
    speech: configuration.speech.mode,
    tts: configuration.tts.mode,
  };
}

function hasCredentials(configuration: AiProviderConfiguration): boolean {
  return (
    configuration.live.apiKey !== null ||
    configuration.evaluator.apiKey !== null ||
    configuration.speech.key !== null ||
    configuration.tts.apiKey !== null
  );
}

function realWithoutCredentialsFailsClosed(): boolean {
  const capabilities: Array<{
    modeKey: string;
    configKey: AiCapability;
  }> = [
    { modeKey: 'AI_LIVE_MODE', configKey: 'live' },
    { modeKey: 'AI_EVALUATOR_MODE', configKey: 'evaluator' },
    { modeKey: 'AI_SPEECH_MODE', configKey: 'speech' },
    { modeKey: 'AI_TTS_MODE', configKey: 'tts' },
  ];
  for (const { modeKey } of capabilities) {
    const source: NodeJS.ProcessEnv = syntheticServerEnv({
      AI_PROVIDER_MODE: 'mock',
      [modeKey]: 'real',
      GEMINI_API_KEY: '',
      GEMINI_LIVE_MODEL: '',
      GEMINI_EVALUATOR_MODEL: '',
      GEMINI_TTS_MODEL: '',
      AZURE_SPEECH_KEY: '',
      AZURE_SPEECH_REGION: '',
    });
    try {
      resolveAiProviderConfig(parseServerEnvironment(source), 'test');
      return false;
    } catch (error) {
      if (!(error instanceof AiConfigurationError)) return false;
    }
  }
  return true;
}

function productionMockRefused(): boolean {
  const source = syntheticServerEnv();
  try {
    resolveAiProviderConfig(parseServerEnvironment(source), 'production');
    return false;
  } catch {
    return true;
  }
}

export function inspectOfflineIsolation(
  rawEnvironment: EnvironmentSource = process.env,
): OfflineIsolationReport {
  const sanitized = sanitizeOfflineEnvironment(rawEnvironment);
  const configuration = resolveAiProviderConfig(
    parseServerEnvironment(syntheticServerEnv()),
    'test',
  );
  const defaultConfiguration = resolveAiProviderConfig(
    parseServerEnvironment({
      NODE_ENV: 'test',
      DATABASE_URL: OFFLINE_SERVER_BASE_ENV.DATABASE_URL,
      BETTER_AUTH_SECRET: OFFLINE_SERVER_BASE_ENV.BETTER_AUTH_SECRET,
      BETTER_AUTH_URL: OFFLINE_SERVER_BASE_ENV.BETTER_AUTH_URL,
    } as NodeJS.ProcessEnv),
    'test',
  );
  return {
    rawSensitiveKeyCount:
      Object.keys(rawEnvironment).filter(isSensitiveKey).length,
    sanitizedSensitiveKeyCount:
      Object.keys(sanitized).filter(isSensitiveKey).length,
    providerModes: modesOf(configuration),
    credentialsLoaded: hasCredentials(configuration),
    realModeWithoutCredentialsFailsClosed: realWithoutCredentialsFailsClosed(),
    defaultModesWithoutOverrides: modesOf(defaultConfiguration),
    productionMockRefusedByDefault: productionMockRefused(),
  };
}

export function isOfflineIsolationSafe(
  report: OfflineIsolationReport,
): boolean {
  return (
    report.sanitizedSensitiveKeyCount === 0 &&
    report.credentialsLoaded === false &&
    report.realModeWithoutCredentialsFailsClosed === true &&
    report.productionMockRefusedByDefault === true &&
    Object.values(report.providerModes).every((mode) => mode === 'mock') &&
    Object.values(report.defaultModesWithoutOverrides).every(
      (mode) => mode === 'mock',
    )
  );
}

if (import.meta.main) {
  const report = inspectOfflineIsolation();
  console.log(JSON.stringify(report, null, 2));
  process.exit(isOfflineIsolationSafe(report) ? 0 : 1);
}
