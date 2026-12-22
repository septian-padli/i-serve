import { createHash } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import {
  TEST_ENV_LABELS,
  TEST_ENV_SLOTS,
  TestEnvError,
  type EnvRecord,
  type SlotId,
  type TestEnvConfig,
  type TestEnvMetadata,
} from './types';

export const TEST_ENV_STATE_ROOT_ENV = 'ISE_TEST_ENV_STATE_ROOT';
export const TEST_ENV_RUNNER_ENV = 'ISE_TEST_ENV';

const REPO_ROOT = resolve(import.meta.dir, '../..');
const DEFAULT_STATE_ROOT_DIRS = [
  '.local',
  'state',
  'i-serve-test-env',
] as const;
const SLOT_PORT_RANGES: Record<SlotId, { start: number; end: number }> = {
  t1: { start: 5600, end: 5699 },
  t2: { start: 5700, end: 5799 },
};
const DEVELOPMENT_PORTS = [
  3000, 3001, 3003, 3100, 3101, 3900, 3903, 3910, 3913, 5432, 5433, 5434, 5533,
  5534,
] as const;

function canonicalRoot(rootDir: string): string {
  const absolute = resolve(rootDir);
  try {
    return realpathSync(absolute);
  } catch {
    return absolute;
  }
}

function envValue(env: EnvRecord, key: string): string | undefined {
  const value = env[key];
  return value === undefined || value.trim() === '' ? undefined : value.trim();
}

export function parseSlot(value: string): SlotId {
  const slot = TEST_ENV_SLOTS.find((candidate) => candidate === value);
  if (!slot) {
    throw new TestEnvError(
      `Unsupported test environment slot "${value}". Expected one of: ${TEST_ENV_SLOTS.join(', ')}`,
    );
  }
  return slot;
}

export function resolveConfig(
  rootDir?: string,
  env: EnvRecord = process.env,
): TestEnvConfig {
  const slot = parseSlot(
    envValue(env, TEST_ENV_RUNNER_ENV) ?? TEST_ENV_SLOTS[0],
  );
  const root = canonicalRoot(rootDir ?? REPO_ROOT);
  const worktreeHash = createHash('sha256')
    .update(root)
    .digest('hex')
    .slice(0, 12);
  const stateRoot =
    envValue(env, TEST_ENV_STATE_ROOT_ENV) ??
    join(homedir(), ...DEFAULT_STATE_ROOT_DIRS);

  return {
    slot,
    rootDir: root,
    worktreeHash,
    composeProject: `iserve-testenv-${slot}-${worktreeHash.slice(0, 8)}`,
    composeFile: resolve(root, 'compose.test-env.yaml'),
    stateRoot: resolve(stateRoot),
    portRange: { ...SLOT_PORT_RANGES[slot] },
    developmentPorts: [...DEVELOPMENT_PORTS],
  };
}

export function expectedLabels(
  config: TestEnvConfig,
  metadata: Pick<TestEnvMetadata, 'generation' | 'environmentId'>,
): Record<string, string> {
  return {
    [TEST_ENV_LABELS.owner]: '1',
    [TEST_ENV_LABELS.slot]: config.slot,
    [TEST_ENV_LABELS.worktree]: config.worktreeHash,
    [TEST_ENV_LABELS.generation]: metadata.generation,
    [TEST_ENV_LABELS.environment]: metadata.environmentId,
  };
}

export function redactSecrets(
  text: string,
  values: Record<string, string | undefined>,
): string {
  const secrets = Object.values(values)
    .filter((value): value is string => value !== undefined && value !== '')
    .sort((a, b) => b.length - a.length);

  let redacted = text;
  for (const secret of secrets) {
    redacted = redacted.split(secret).join('***');
  }
  return redacted;
}
