import { inArray, like } from 'drizzle-orm';
import type { DatabaseClient } from '../../src/infrastructure/database/client';
import {
  practiceSessions,
  users,
} from '../../src/infrastructure/database/schema';
import { LOCAL_FIXTURE_ACCOUNTS } from './fixtures/accounts';
import {
  parsePracticeFixtureCreationKey,
  parseSeedDatasetAnchorEnv,
  practiceFixtureOffsetMs,
  practiceFixtureScheduledAt,
  SEED_FIXTURE_KEY_PREFIX,
} from './fixtures/practice-sessions';

type DbReader = Pick<DatabaseClient['db'], 'select'>;

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

export const SEED_ACCOUNT_MINIMUM_AGE_DAYS = 97;
export const SEED_DATASET_ANCHOR_ENV = 'SEED_DATASET_ANCHOR';

export interface SeedAnchorCandidate {
  source: string;
  anchorAt: Date;
}

export interface ResolveSeedDatasetAnchorOptions {
  anchorAt?: Date;
}

export { parseSeedDatasetAnchorEnv };

function assertValidAnchorDate(date: Date, label: string): Date {
  if (!(date instanceof Date) || !Number.isFinite(date.getTime())) {
    throw new Error(`${label} must be a valid Date`);
  }
  return date;
}

function accountAgeOffsetMs(accountIndex: number): number {
  if (!Number.isInteger(accountIndex) || accountIndex < 0) {
    throw new Error(
      `Fixture account index must be a non-negative integer, got ${accountIndex}`,
    );
  }
  const days = SEED_ACCOUNT_MINIMUM_AGE_DAYS + ((accountIndex * 23) % 173);
  const hours = (accountIndex * 7) % 24;
  const minutes = (accountIndex * 13) % 60;
  return days * DAY_MS + hours * HOUR_MS + minutes * MINUTE_MS;
}

/** Deterministic fixture account creation time, always older than the 90-day history window. */
export function seedAccountCreatedAt(
  anchorAt: Date,
  accountIndex: number,
): Date {
  return new Date(
    assertValidAnchorDate(anchorAt, 'Dataset anchor').getTime() -
      accountAgeOffsetMs(accountIndex),
  );
}

export function seedAnchorFromAccountCreatedAt(
  createdAt: Date,
  accountIndex: number,
): Date {
  return new Date(
    assertValidAnchorDate(createdAt, 'Fixture account createdAt').getTime() +
      accountAgeOffsetMs(accountIndex),
  );
}

export function seedAnchorFromPracticeRow(row: {
  creationKey: string;
  activityType: string;
  createdAt: Date;
}): Date {
  const parsed = parsePracticeFixtureCreationKey(row.creationKey);
  if (!parsed) {
    throw new Error(
      `Unrecognized fixture practice creation key: ${row.creationKey}`,
    );
  }
  if (parsed.activityType !== row.activityType) {
    throw new Error(
      `Fixture practice row conflict: ${row.creationKey} is stored as ${row.activityType}, expected ${parsed.activityType}`,
    );
  }
  const createdAt = assertValidAnchorDate(
    row.createdAt,
    `Fixture practice createdAt (${row.creationKey})`,
  );
  const anchor = new Date(
    createdAt.getTime() -
      practiceFixtureOffsetMs(parsed.activityType, parsed.index),
  );
  const roundTrip = practiceFixtureScheduledAt(
    anchor,
    parsed.activityType,
    parsed.index,
  );
  if (roundTrip.getTime() !== createdAt.getTime()) {
    throw new Error(
      `Fixture practice row conflict: ${row.creationKey} does not match the deterministic schedule`,
    );
  }
  return anchor;
}

function summarizeCandidates(
  candidates: readonly SeedAnchorCandidate[],
): string {
  const shown = candidates
    .slice(0, 5)
    .map(
      (candidate) => `${candidate.source}=${candidate.anchorAt.toISOString()}`,
    )
    .join('; ');
  return candidates.length > 5
    ? `${shown}; and ${candidates.length - 5} more`
    : shown;
}

/**
 * Pure conflict policy for explicit overrides and anchor recovery. Existing
 * fixture accounts or practice rows are sources of truth and are never
 * rewritten to fit a different anchor.
 */
export function reconcileSeedAnchorCandidates(input: {
  override?: { source: string; anchorAt: Date };
  candidates: readonly SeedAnchorCandidate[];
}): Date | null {
  if (input.override) {
    const overrideAnchor = assertValidAnchorDate(
      input.override.anchorAt,
      `Anchor override (${input.override.source})`,
    );
    for (const candidate of input.candidates) {
      assertValidAnchorDate(candidate.anchorAt, candidate.source);
    }
    const mismatched = input.candidates.filter(
      (candidate) => candidate.anchorAt.getTime() !== overrideAnchor.getTime(),
    );
    if (mismatched.length > 0) {
      throw new Error(
        `Seed dataset anchor conflict: ${input.override.source}=${overrideAnchor.toISOString()} does not match existing fixture records (${summarizeCandidates(mismatched)}). The seeder never rewrites incompatible accounts or practice history; use the recovered anchor ${mismatched[0]!.anchorAt.toISOString()} or reset the local fixture dataset.`,
      );
    }
    return overrideAnchor;
  }

  const uniqueAnchors = new Map<number, SeedAnchorCandidate>();
  for (const candidate of input.candidates) {
    const anchor = assertValidAnchorDate(candidate.anchorAt, candidate.source);
    const existing = uniqueAnchors.get(anchor.getTime());
    if (!existing) {
      uniqueAnchors.set(anchor.getTime(), {
        source: candidate.source,
        anchorAt: anchor,
      });
    }
  }
  if (uniqueAnchors.size === 0) return null;
  if (uniqueAnchors.size > 1) {
    throw new Error(
      `Seed dataset anchor recovery conflict: existing fixture records imply different anchors (${summarizeCandidates([...uniqueAnchors.values()])}). The seeder never rewrites incompatible accounts or practice history; align the local fixture dataset or reset it before re-seeding.`,
    );
  }
  return [...uniqueAnchors.values()][0]!.anchorAt;
}

function resolveOverride(
  options: ResolveSeedDatasetAnchorOptions,
  env: NodeJS.ProcessEnv,
): { source: string; anchorAt: Date } | undefined {
  const explicit =
    options.anchorAt === undefined
      ? undefined
      : assertValidAnchorDate(options.anchorAt, 'anchorAt option');
  const envAnchor = parseSeedDatasetAnchorEnv(
    env[SEED_DATASET_ANCHOR_ENV],
    SEED_DATASET_ANCHOR_ENV,
  );
  if (explicit && envAnchor && explicit.getTime() !== envAnchor.getTime()) {
    throw new Error(
      `Seed dataset anchor conflict: anchorAt option ${explicit.toISOString()} does not match ${SEED_DATASET_ANCHOR_ENV}=${envAnchor.toISOString()}. Pass the same value or unset the environment override.`,
    );
  }
  if (explicit) return { source: 'anchorAt option', anchorAt: explicit };
  if (envAnchor) {
    return { source: SEED_DATASET_ANCHOR_ENV, anchorAt: envAnchor };
  }
  return undefined;
}

/**
 * Resolves one dataset anchor for a local seed execution. Explicit override or
 * SEED_DATASET_ANCHOR wins only when existing fixture rows agree; otherwise
 * the anchor is recovered from fixture account offsets and v1 practice rows.
 * A fresh anchor is created once when no fixture evidence exists. Results are
 * intentionally not cached across calls or database clients.
 */
export async function resolveSeedDatasetAnchor(
  db: DbReader,
  options: ResolveSeedDatasetAnchorOptions = {},
): Promise<Date> {
  const override = resolveOverride(options, process.env);
  const candidates: SeedAnchorCandidate[] = [];

  const accountRows = await db
    .select({
      email: users.email,
      createdAt: users.createdAt,
    })
    .from(users)
    .where(
      inArray(
        users.email,
        LOCAL_FIXTURE_ACCOUNTS.map((fixture) => fixture.email),
      ),
    );
  const accountIndexByEmail = new Map(
    LOCAL_FIXTURE_ACCOUNTS.map((fixture, index) => [fixture.email, index]),
  );
  for (const row of accountRows) {
    const index = accountIndexByEmail.get(row.email);
    if (index === undefined) continue;
    candidates.push({
      source: `fixture account ${row.email}`,
      anchorAt: seedAnchorFromAccountCreatedAt(row.createdAt, index),
    });
  }

  const practiceRows = await db
    .select({
      creationKey: practiceSessions.creationKey,
      activityType: practiceSessions.activityType,
      createdAt: practiceSessions.createdAt,
    })
    .from(practiceSessions)
    .where(like(practiceSessions.creationKey, `${SEED_FIXTURE_KEY_PREFIX}%`));
  for (const row of practiceRows) {
    candidates.push({
      source: `practice fixture ${row.creationKey}`,
      anchorAt: seedAnchorFromPracticeRow(row),
    });
  }

  const resolved = reconcileSeedAnchorCandidates({
    override,
    candidates,
  });
  return resolved ?? new Date();
}
