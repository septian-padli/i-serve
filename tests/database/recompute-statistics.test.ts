import { describe, expect, test } from 'bun:test';
import {
  assertRecomputeTarget,
  classifySessionForRecompute,
  formatRecomputeSummary,
  isTerminalInteractionStatus,
  parseRecomputeStatisticsArgs,
  runRecomputePlan,
  runRecomputeStatistics,
  type RecomputeStore,
  type RecomputeSummary,
} from '../../scripts/database/recompute-statistics';

const SESSION_A = '0192f0a0-0000-7000-8000-000000000001';
const SESSION_B = '0192f0a0-0000-7000-8000-000000000002';
const SESSION_C = '0192f0a0-0000-7000-8000-000000000003';

function fakeStore(options: {
  terminalIds?: string[];
  statuses?: Record<string, string | null>;
  recomputed?: Set<string>;
}): RecomputeStore & { recomputeCalls: string[] } {
  const recomputeCalls: string[] = [];
  return {
    recomputeCalls,
    async listTerminalSessionIds() {
      return [...(options.terminalIds ?? [])];
    },
    async getSessionStatus(sessionId) {
      return options.statuses?.[sessionId] ?? null;
    },
    async recompute(sessionId) {
      recomputeCalls.push(sessionId);
      return options.recomputed?.has(sessionId) ?? true;
    },
  };
}

describe('parseRecomputeStatisticsArgs', () => {
  test('defaults to all terminal sessions in development mode', () => {
    expect(parseRecomputeStatisticsArgs([])).toEqual({
      mode: 'development',
      dryRun: false,
      scope: { kind: 'all-terminal' },
    });
    expect(parseRecomputeStatisticsArgs(['--all-terminal'])).toEqual({
      mode: 'development',
      dryRun: false,
      scope: { kind: 'all-terminal' },
    });
  });

  test('supports staging, dry-run and a single session target', () => {
    expect(
      parseRecomputeStatisticsArgs([
        '--staging',
        '--dry-run',
        '--all-terminal',
      ]),
    ).toEqual({
      mode: 'staging',
      dryRun: true,
      scope: { kind: 'all-terminal' },
    });
    expect(
      parseRecomputeStatisticsArgs(['--session', SESSION_A, '--dry-run']),
    ).toEqual({
      mode: 'development',
      dryRun: true,
      scope: { kind: 'session', sessionId: SESSION_A },
    });
    expect(parseRecomputeStatisticsArgs([`--session=${SESSION_B}`])).toEqual({
      mode: 'development',
      dryRun: false,
      scope: { kind: 'session', sessionId: SESSION_B },
    });
  });

  test('refuses conflicting, malformed and unknown arguments', () => {
    expect(() =>
      parseRecomputeStatisticsArgs(['--session', SESSION_A, '--all-terminal']),
    ).toThrow('--session and --all-terminal are mutually exclusive');
    expect(() => parseRecomputeStatisticsArgs(['--session'])).toThrow(
      '--session requires a session UUID',
    );
    expect(() =>
      parseRecomputeStatisticsArgs(['--session', 'not-a-uuid']),
    ).toThrow('--session must be a session UUID');
    expect(() => parseRecomputeStatisticsArgs(['--unknown'])).toThrow(
      'unknown argument --unknown',
    );
  });
});

describe('assertRecomputeTarget', () => {
  test('allows loopback development databases only', () => {
    for (const host of ['localhost', '127.0.0.1', '[::1]']) {
      expect(() =>
        assertRecomputeTarget(
          `postgresql://user:secret@${host}:5432/iserve`,
          'development',
          'development',
        ),
      ).not.toThrow();
    }
  });

  test('refuses production without --staging, non-loopback hosts and test databases', () => {
    expect(() =>
      assertRecomputeTarget(
        'postgresql://user:secret@127.0.0.1:5432/iserve',
        'development',
        'production',
      ),
    ).toThrow(
      'statistics recompute refuses to run with NODE_ENV=production without --staging',
    );

    const secret = 'do-not-print-this-password';
    let remoteError = '';
    try {
      assertRecomputeTarget(
        `postgresql://user:${secret}@db.internal.example:5432/iserve`,
        'development',
        'development',
      );
    } catch (error) {
      remoteError = error instanceof Error ? error.message : String(error);
    }
    expect(remoteError).toContain('loopback development database only');
    expect(remoteError).toContain('db.internal.example');
    expect(remoteError).not.toContain(secret);
    expect(remoteError).not.toContain('user');

    expect(() =>
      assertRecomputeTarget(
        'postgresql://user:secret@127.0.0.1:5432/iserve_test',
        'development',
        'development',
      ),
    ).toThrow('refuses test-named database "iserve_test"');
    expect(() =>
      assertRecomputeTarget(undefined, 'development', 'development'),
    ).toThrow('DATABASE_URL is required');
  });

  test('staging requires production mode and the exact staging target', () => {
    const stagingUrl = 'postgresql://unused:unused@db:5432/iserve_staging';
    expect(() =>
      assertRecomputeTarget(stagingUrl, 'staging', 'development'),
    ).toThrow(
      'staging statistics recompute refused: Staging operations require NODE_ENV=production',
    );
    expect(() =>
      assertRecomputeTarget(stagingUrl, 'staging', 'production'),
    ).not.toThrow();
    for (const url of [
      'postgresql://unused:unused@other:5432/iserve_staging',
      'postgresql://unused:unused@db:5433/iserve_staging',
      'postgresql://unused:unused@db:5432/iserve',
      'postgresql://unused:unused@db:5432/iserve_production',
    ]) {
      expect(() => assertRecomputeTarget(url, 'staging', 'production')).toThrow(
        'staging statistics recompute refused: Staging operations refuse target',
      );
    }
  });

  test('runRecomputeStatistics refuses an unsafe target before connecting', async () => {
    await expect(
      runRecomputeStatistics(
        'postgresql://user:secret@remote.example:5432/iserve',
        parseRecomputeStatisticsArgs(['--dry-run']),
        'development',
      ),
    ).rejects.toThrow('loopback development database only');
  });
});

describe('terminal session selection', () => {
  test('classifies terminal, non-terminal and missing sessions', () => {
    for (const status of ['finished', 'failed', 'cancelled']) {
      expect(isTerminalInteractionStatus(status)).toBe(true);
      expect(classifySessionForRecompute(status)).toBe('terminal');
    }
    for (const status of ['created', 'active', 'interrupted']) {
      expect(isTerminalInteractionStatus(status)).toBe(false);
      expect(classifySessionForRecompute(status)).toBe('not_terminal');
    }
    expect(classifySessionForRecompute(null)).toBe('missing');
  });

  test('dry-run lists terminal sessions without recomputing', async () => {
    const store = fakeStore({ terminalIds: [SESSION_A, SESSION_B] });
    const summary = await runRecomputePlan(
      parseRecomputeStatisticsArgs(['--dry-run']),
      store,
    );
    expect(summary).toEqual({ selected: 2, recomputed: 0, skipped: 0 });
    expect(store.recomputeCalls).toEqual([]);
  });

  test('all-terminal scope recomputes each selected session and counts skips', async () => {
    const store = fakeStore({
      terminalIds: [SESSION_A, SESSION_B],
      recomputed: new Set([SESSION_A]),
    });
    const summary = await runRecomputePlan(
      parseRecomputeStatisticsArgs(['--all-terminal']),
      store,
    );
    expect(summary).toEqual({ selected: 2, recomputed: 1, skipped: 1 });
    expect(store.recomputeCalls).toEqual([SESSION_A, SESSION_B]);
  });

  test('single-session scope refuses missing and non-terminal sessions', async () => {
    const activeStore = fakeStore({
      statuses: { [SESSION_A]: 'active' },
    });
    await expect(
      runRecomputePlan(
        parseRecomputeStatisticsArgs(['--session', SESSION_A]),
        activeStore,
      ),
    ).rejects.toThrow('statistics recompute refused: session is not terminal');
    expect(activeStore.recomputeCalls).toEqual([]);

    const missingStore = fakeStore({});
    await expect(
      runRecomputePlan(
        parseRecomputeStatisticsArgs(['--session', SESSION_C]),
        missingStore,
      ),
    ).rejects.toThrow('statistics recompute refused: session was not found');
    expect(missingStore.recomputeCalls).toEqual([]);
  });

  test('single terminal session recomputes only that session', async () => {
    const store = fakeStore({
      terminalIds: [SESSION_A, SESSION_B],
      statuses: { [SESSION_B]: 'finished' },
    });
    const summary = await runRecomputePlan(
      parseRecomputeStatisticsArgs(['--session', SESSION_B]),
      store,
    );
    expect(summary).toEqual({ selected: 1, recomputed: 1, skipped: 0 });
    expect(store.recomputeCalls).toEqual([SESSION_B]);
  });
});

describe('formatRecomputeSummary', () => {
  test('reports only counts and mode without secrets or session identifiers', () => {
    const args = parseRecomputeStatisticsArgs(['--dry-run']);
    const summary: RecomputeSummary = {
      selected: 3,
      recomputed: 0,
      skipped: 0,
    };
    const output = formatRecomputeSummary(args, summary);
    expect(output).toBe(
      'Statistics recompute dry-run (development): 3 terminal session(s) selected; no rows changed.',
    );
    expect(output).not.toContain(SESSION_A);
    expect(output).not.toContain('postgres');

    const actual = formatRecomputeSummary(
      parseRecomputeStatisticsArgs(['--staging']),
      { selected: 3, recomputed: 2, skipped: 1 },
    );
    expect(actual).toBe(
      'Statistics recompute complete (staging): 3 selected, 2 recomputed, 1 skipped.',
    );
  });
});
