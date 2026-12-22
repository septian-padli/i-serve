import { parseSlot, resolveConfig } from '../test-env/config';
import { acquireRunnerContext } from '../test-env/lifecycle';
import {
  TEST_ENV_SLOTS,
  TestEnvError,
  type EnvRecord as Env,
  type SlotId,
  type TestEnvConfig,
} from '../test-env/types';

/**
 * The context held for the lifetime of one suite invocation. The lease keeps
 * the dedicated environment from being stopped underneath the run; release it
 * only after the ephemeral database and child process are gone.
 */
export interface RunnerContext {
  /** Connection URL for the dedicated environment's PostgreSQL server. */
  templateUrl: string;
  /** Token identifying the held runner lease in persisted run records. */
  leaseToken: string;
  /** Environment generation verified when the runner lease was acquired. */
  generation: string;
  /** Releases the runner lease. Safe to call once, after cleanup. */
  release(): boolean | void | Promise<boolean | void>;
}

export interface RunnerIntegration {
  config: TestEnvConfig;
  context: RunnerContext;
}

const SCRUBBED_PREFIXES = [
  'S3_',
  'GARAGE_',
  'AWS_',
  'SMTP_',
  'POSTGRES_',
  'PG',
  'GEMINI_',
  'AZURE_',
  'GOOGLE_',
] as const;

const SCRUBBED_KEYS = [
  'DATABASE_URL',
  'TEST_DATABASE_URL',
  'E2E_DATABASE_URL',
  'TEST_DB_ALLOWED_HOSTS',
  'ALLOW_REMOTE_TEST_DB',
  'ISERVE_TEST_SMTP_OWNER',
  'BETTER_AUTH_COOKIE_PREFIX',
  'REALTIME_PUBLIC_URL',
  'E2E_BASE_URL',
  'E2E_WEB_SERVER_COMMAND',
  'E2E_REALTIME_COMMAND',
  'E2E_REUSE_EXISTING_SERVER',
  'E2E_REALTIME_PUBLIC_URL',
  'ENABLE_QUEUE_DISPATCH',
] as const;

const MOCKED_KEYS = {
  ASSET_STORAGE_DRIVER: 'mock',
  AI_PROVIDER_MODE: 'mock',
  AI_LIVE_MODE: 'mock',
  AI_EVALUATOR_MODE: 'mock',
  AI_SPEECH_MODE: 'mock',
  AI_TTS_MODE: 'mock',
} as const;

/** Trimmed `ISE_TEST_ENV` when non-empty, otherwise undefined. */
export function selectedTestEnv(env: Env): string | undefined {
  const value = env.ISE_TEST_ENV;
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
}

/**
 * Resolves the selected slot. An unknown or malformed value fails closed with
 * an actionable error instead of falling back to the ambient development
 * environment.
 */
export function resolveSelectedSlot(env: Env): SlotId | undefined {
  const selected = selectedTestEnv(env);
  if (selected === undefined) return undefined;
  const supported = TEST_ENV_SLOTS.join(', ');
  try {
    const slot = parseSlot(selected);
    if (!(TEST_ENV_SLOTS as readonly string[]).includes(slot)) {
      throw new TestEnvError(`unsupported slot "${slot}"`, 2);
    }
    return slot;
  } catch (error) {
    if (error instanceof TestEnvError) {
      throw new TestEnvError(
        `ISE_TEST_ENV="${selected}" is not a supported test environment: ${error.message}. Supported: ${supported}.`,
        2,
      );
    }
    const message = error instanceof Error ? error.message : String(error);
    throw new TestEnvError(
      `ISE_TEST_ENV="${selected}" is not a supported test environment: ${message}. Supported: ${supported}.`,
      2,
    );
  }
}

/**
 * Synthetic development URL used for preflight and isolation comparison in
 * opt-in mode. It is loopback-only and points at a closed port, so no code can
 * connect to it by accident.
 */
export function runnerPlaceholderDatabaseUrl(): string {
  return 'postgresql://iserve:iserve@127.0.0.1:1/iserve_placeholder';
}

function isScrubbed(key: string): boolean {
  return (
    (SCRUBBED_KEYS as readonly string[]).includes(key) ||
    SCRUBBED_PREFIXES.some((prefix) => key.startsWith(prefix))
  );
}

/**
 * Copies only defined string environment entries, removing ambient service and
 * provider configuration, then pins mock storage/AI. Authentication values and
 * unrelated test variables pass through.
 */
export function scrubAmbientServiceEnvironment(
  env: Env,
): Record<string, string> {
  const next: Record<string, string> = {};
  for (const [key, value] of Object.entries(env)) {
    if (value === undefined || isScrubbed(key)) continue;
    next[key] = value;
  }
  Object.assign(next, MOCKED_KEYS);
  return next;
}

/**
 * Resolves the opt-in runner integration. Returns null when `ISE_TEST_ENV` is
 * unset, rejects E2E, and fails closed when the slot, configuration or lease
 * cannot be resolved. Never falls back to the development environment.
 */
export async function prepareRunnerIntegration(
  env: Env,
  mode: string,
  root?: string,
): Promise<RunnerIntegration | null> {
  if (selectedTestEnv(env) === undefined) return null;
  resolveSelectedSlot(env);
  try {
    const config = resolveConfig(root, env);
    const context = await acquireRunnerContext(config);
    return { config, context };
  } catch (error) {
    if (error instanceof TestEnvError) {
      throw new TestEnvError(error.message, error.exitCode);
    }
    const message = error instanceof Error ? error.message : String(error);
    throw new TestEnvError(
      `cannot prepare dedicated test environment: ${message}`,
      1,
    );
  }
}
