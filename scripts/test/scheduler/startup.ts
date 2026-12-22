import { resolveConfig } from '../../test-env/config';
import { upEnvironment } from '../../test-env/lifecycle';
import { getLeaseState } from '../../test-env/locking';
import {
  assertMetadataMatchesConfig,
  readMetadata,
} from '../../test-env/metadata';
import { assertSafeComposeProject } from '../../test-env/ownership';
import {
  inspectRunRecord,
  type RunRecordInspection,
} from '../../test-env/run-record';
import type {
  LeaseState,
  TestEnvConfig,
  TestEnvMetadata,
} from '../../test-env/types';
import { REPO_ROOT } from '../fast-suite';
import type { Slot } from './types';

export const MAX_AUTO_START_SLOTS = 2;

export type SlotInspection =
  | { slot: Slot; state: 'ready'; busy: boolean }
  | { slot: Slot; state: 'missing' }
  | { slot: Slot; state: 'refused'; reason: string };

export interface RequestedSlotInspection {
  ready: Slot[];
  missing: Slot[];
  refused: Array<{ slot: Slot; reason: string }>;
}

export type SlotStarter = (
  slot: Slot,
  env: Record<string, string | undefined>,
) => Promise<void>;

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function configForSlot(
  slot: Slot,
  env: Record<string, string | undefined>,
): TestEnvConfig {
  return resolveConfig(REPO_ROOT, { ...env, ISE_TEST_ENV: slot });
}

function refused(slot: Slot, reason: string): SlotInspection {
  return { slot, state: 'refused', reason };
}

/**
 * Read-only slot inspection. A ready slot remains usable while it is busy; its
 * active lease is handled by scheduler admission waiting. Foreign, stale,
 * degraded, malformed or ambiguous state is refused and never auto-started.
 */
export function inspectSlot(
  slot: Slot,
  env: Record<string, string | undefined>,
): SlotInspection {
  const config = configForSlot(slot, env);
  let metadata: TestEnvMetadata | null;
  try {
    metadata = readMetadata(config);
  } catch (error) {
    return refused(
      slot,
      `metadata is malformed or unreadable (${errorMessage(error)})`,
    );
  }
  if (metadata) {
    try {
      assertMetadataMatchesConfig(config, metadata);
      assertSafeComposeProject(metadata.composeProject);
    } catch (error) {
      return refused(slot, errorMessage(error));
    }
    if (metadata.status !== 'ready' && metadata.status !== 'stopped') {
      return refused(
        slot,
        `cannot start or use a slot in state ${metadata.status}`,
      );
    }
  }
  const ready = metadata?.status === 'ready';
  let leaseState: LeaseState;
  try {
    leaseState = getLeaseState(config);
  } catch (error) {
    return refused(slot, `lease state is unreadable (${errorMessage(error)})`);
  }
  if (leaseState.status === 'stale') {
    return refused(
      slot,
      `has a stale lease from pid ${leaseState.lease.pid}; it must be cleared explicitly`,
    );
  }
  if (leaseState.status === 'active') {
    if (!ready)
      return refused(slot, 'active lease on a slot that is not ready');
    return { slot, state: 'ready', busy: true };
  }
  let runner: RunRecordInspection;
  try {
    runner = inspectRunRecord(config, 'none');
  } catch (error) {
    return refused(
      slot,
      `run record state is unreadable (${errorMessage(error)})`,
    );
  }
  if (runner.malformed || runner.record !== null) {
    return refused(
      slot,
      'has an orphan or malformed run record; refusing to use or start the slot',
    );
  }
  if (!ready) return { slot, state: 'missing' };
  return { slot, state: 'ready', busy: false };
}

export function inspectRequestedSlots(
  requested: readonly Slot[],
  env: Record<string, string | undefined>,
): RequestedSlotInspection {
  const ordered = (['t1', 't2'] as const).filter((slot) =>
    requested.includes(slot),
  );
  const result: RequestedSlotInspection = {
    ready: [],
    missing: [],
    refused: [],
  };
  for (const slot of ordered) {
    const inspection = inspectSlot(slot, env);
    if (inspection.state === 'ready') result.ready.push(slot);
    else if (inspection.state === 'missing') result.missing.push(slot);
    else result.refused.push({ slot, reason: inspection.reason });
  }
  return result;
}

/**
 * Starts one missing slot through the existing lifecycle command with Garage
 * disabled. It never clears leases, removes state, runs down/reset or repairs
 * an existing slot.
 */
export const startSlotEnvironment: SlotStarter = async (slot, env) => {
  const config = configForSlot(slot, env);
  const { metadata } = await upEnvironment(config, { garage: false });
  if (metadata.slot !== slot) {
    throw new Error(
      `startup returned metadata for slot ${metadata.slot}, expected ${slot}`,
    );
  }
  assertMetadataMatchesConfig(config, metadata);
  if (metadata.status !== 'ready') {
    throw new Error(
      `startup left slot ${slot} in status "${metadata.status}" instead of ready`,
    );
  }
  const after = inspectSlot(slot, env);
  if (after.state !== 'ready') {
    const detail =
      after.state === 'refused' ? after.reason : 'slot metadata is missing';
    throw new Error(`slot ${slot} is not ready after startup (${detail})`);
  }
};

export interface SlotStartupFailure {
  slot: Slot;
  reason: string;
}

/**
 * Performs at most one startup attempt per requested missing slot, bounded to
 * the two supported slots. Failures are returned, never retried.
 */
export async function startMissingSlots(
  missing: readonly Slot[],
  env: Record<string, string | undefined>,
  options: {
    start?: SlotStarter;
    shouldStop?: () => boolean;
  } = {},
): Promise<{ started: Slot[]; failures: SlotStartupFailure[] }> {
  const start = options.start ?? startSlotEnvironment;
  const shouldStop = options.shouldStop ?? (() => false);
  const targets = (['t1', 't2'] as const)
    .filter((slot) => missing.includes(slot))
    .slice(0, MAX_AUTO_START_SLOTS);
  const started: Slot[] = [];
  const failures: SlotStartupFailure[] = [];
  for (const slot of targets) {
    if (shouldStop()) break;
    try {
      await start(slot, env);
      started.push(slot);
    } catch (error) {
      failures.push({ slot, reason: errorMessage(error) });
    }
    if (shouldStop()) break;
  }
  return { started, failures };
}
