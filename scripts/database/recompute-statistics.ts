import { eq, inArray } from 'drizzle-orm';
import { uuidV7Schema } from '../../src/contracts/dto/session';
import { recomputeStatisticsForSession } from '../../src/features/statistics/statistics-service';
import {
  createDatabaseClient,
  type DatabaseClient,
} from '../../src/infrastructure/database/client';
import { practiceSessions } from '../../src/infrastructure/database/schema';
import {
  assertStagingTarget,
  isLoopbackTarget,
  isTestDatabaseName,
  parseDatabaseTarget,
} from './guard';

export const TERMINAL_INTERACTION_STATUSES = [
  'finished',
  'failed',
  'cancelled',
] as const;

export type RecomputeStatisticsMode = 'development' | 'staging';

export type RecomputeScope =
  { kind: 'all-terminal' } | { kind: 'session'; sessionId: string };

export interface RecomputeStatisticsArgs {
  mode: RecomputeStatisticsMode;
  dryRun: boolean;
  scope: RecomputeScope;
}

export interface RecomputeSummary {
  selected: number;
  recomputed: number;
  skipped: number;
}

export interface RecomputeStore {
  listTerminalSessionIds(): Promise<string[]>;
  getSessionStatus(sessionId: string): Promise<string | null>;
  recompute(sessionId: string): Promise<boolean>;
}

export function isTerminalInteractionStatus(status: string): boolean {
  return (TERMINAL_INTERACTION_STATUSES as readonly string[]).includes(status);
}

export function classifySessionForRecompute(
  status: string | null,
): 'missing' | 'not_terminal' | 'terminal' {
  if (status === null) return 'missing';
  return isTerminalInteractionStatus(status) ? 'terminal' : 'not_terminal';
}

/**
 * Rejects an unsafe recompute target before any connection or write runs.
 * `development` stays loopback-only; `staging` requires `NODE_ENV=production`
 * and the exact staging Compose database, matching the database reset guard.
 * Error messages name only the host or reason, never credentials.
 */
export function assertRecomputeTarget(
  databaseUrl: string | undefined,
  mode: RecomputeStatisticsMode,
  nodeEnv: string | undefined = process.env.NODE_ENV,
): void {
  if (mode === 'staging') {
    try {
      assertStagingTarget(databaseUrl, nodeEnv);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(`staging statistics recompute refused: ${reason}`);
    }
    return;
  }

  if (nodeEnv === 'production') {
    throw new Error(
      'statistics recompute refuses to run with NODE_ENV=production without --staging',
    );
  }
  if (!databaseUrl) throw new Error('DATABASE_URL is required');
  const target = parseDatabaseTarget(databaseUrl, 'DATABASE_URL');
  if (!isLoopbackTarget(target)) {
    throw new Error(
      `statistics recompute targets a loopback development database only; got host "${target.host}"`,
    );
  }
  if (isTestDatabaseName(target.database)) {
    throw new Error(
      `statistics recompute refuses test-named database "${target.database}"; use the test harness`,
    );
  }
}

export function parseRecomputeStatisticsArgs(
  args: readonly string[],
): RecomputeStatisticsArgs {
  let mode: RecomputeStatisticsMode = 'development';
  let dryRun = false;
  let allTerminal = false;
  let sessionId: string | null = null;
  const queue = [...args];
  while (queue.length > 0) {
    const arg = queue.shift()!;
    if (arg === '--staging') {
      mode = 'staging';
      continue;
    }
    if (arg === '--dry-run') {
      dryRun = true;
      continue;
    }
    if (arg === '--all-terminal') {
      allTerminal = true;
      continue;
    }
    if (arg === '--session') {
      const value = queue.shift();
      if (!value) throw new Error('--session requires a session UUID');
      sessionId = parseSessionId(value);
      continue;
    }
    if (arg.startsWith('--session=')) {
      const value = arg.slice('--session='.length);
      if (!value) throw new Error('--session requires a session UUID');
      sessionId = parseSessionId(value);
      continue;
    }
    throw new Error(`unknown argument ${arg}`);
  }
  if (allTerminal && sessionId !== null) {
    throw new Error('--session and --all-terminal are mutually exclusive');
  }
  return {
    mode,
    dryRun,
    scope:
      sessionId === null
        ? { kind: 'all-terminal' }
        : { kind: 'session', sessionId },
  };
}

function parseSessionId(value: string): string {
  const parsed = uuidV7Schema.safeParse(value);
  if (!parsed.success) {
    throw new Error('--session must be a session UUID');
  }
  return parsed.data;
}

export async function listTerminalSessionIds(
  db: DatabaseClient['db'],
): Promise<string[]> {
  const rows = await db
    .select({ id: practiceSessions.id })
    .from(practiceSessions)
    .where(
      inArray(practiceSessions.interactionStatus, [
        ...TERMINAL_INTERACTION_STATUSES,
      ]),
    )
    .orderBy(practiceSessions.createdAt, practiceSessions.id);
  return rows.map((row) => row.id);
}

export async function loadSessionStatus(
  db: DatabaseClient['db'],
  sessionId: string,
): Promise<string | null> {
  const [row] = await db
    .select({ interactionStatus: practiceSessions.interactionStatus })
    .from(practiceSessions)
    .where(eq(practiceSessions.id, sessionId))
    .limit(1);
  return row?.interactionStatus ?? null;
}

/**
 * Runs selection and recomputation against an injected store. Pure control
 * flow keeps dry-run and refusal rules testable without a database.
 */
export async function runRecomputePlan(
  args: RecomputeStatisticsArgs,
  store: RecomputeStore,
): Promise<RecomputeSummary> {
  let sessionIds: string[];
  if (args.scope.kind === 'session') {
    const status = await store.getSessionStatus(args.scope.sessionId);
    const classification = classifySessionForRecompute(status);
    if (classification === 'missing') {
      throw new Error('statistics recompute refused: session was not found');
    }
    if (classification === 'not_terminal') {
      throw new Error('statistics recompute refused: session is not terminal');
    }
    sessionIds = [args.scope.sessionId];
  } else {
    sessionIds = await store.listTerminalSessionIds();
  }

  if (args.dryRun) {
    return { selected: sessionIds.length, recomputed: 0, skipped: 0 };
  }

  let recomputed = 0;
  let skipped = 0;
  for (const sessionId of sessionIds) {
    if (await store.recompute(sessionId)) recomputed += 1;
    else skipped += 1;
  }
  return { selected: sessionIds.length, recomputed, skipped };
}

export function formatRecomputeSummary(
  args: RecomputeStatisticsArgs,
  summary: RecomputeSummary,
): string {
  if (args.dryRun) {
    return `Statistics recompute dry-run (${args.mode}): ${summary.selected} terminal session(s) selected; no rows changed.`;
  }
  return `Statistics recompute complete (${args.mode}): ${summary.selected} selected, ${summary.recomputed} recomputed, ${summary.skipped} skipped.`;
}

export async function runRecomputeStatistics(
  databaseUrl: string | undefined,
  args: RecomputeStatisticsArgs,
  nodeEnv: string | undefined = process.env.NODE_ENV,
): Promise<RecomputeSummary> {
  assertRecomputeTarget(databaseUrl, args.mode, nodeEnv);
  const client = createDatabaseClient(databaseUrl!, { max: 1 });
  try {
    const store: RecomputeStore = {
      listTerminalSessionIds: () => listTerminalSessionIds(client.db),
      getSessionStatus: (sessionId) => loadSessionStatus(client.db, sessionId),
      recompute: (sessionId) =>
        recomputeStatisticsForSession(client.db, sessionId),
    };
    return await runRecomputePlan(args, store);
  } finally {
    await client.close();
  }
}

if (import.meta.main) {
  let args: RecomputeStatisticsArgs;
  try {
    args = parseRecomputeStatisticsArgs(Bun.argv.slice(2));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`Statistics recompute usage error: ${message}`);
    console.error(
      'Usage: bun scripts/database/recompute-statistics.ts [--session <uuid> | --all-terminal] [--dry-run] [--staging]',
    );
    process.exit(1);
  }
  try {
    const summary = await runRecomputeStatistics(
      process.env.DATABASE_URL,
      args,
    );
    console.log(formatRecomputeSummary(args, summary));
  } catch (error) {
    console.error(
      error instanceof Error ? error.message : 'Statistics recompute failed',
    );
    process.exit(1);
  }
}
