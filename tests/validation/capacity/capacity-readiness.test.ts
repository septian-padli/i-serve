import { existsSync } from 'node:fs';
import { describe, expect, test } from 'bun:test';
import {
  CAPACITY_BOUNDS,
  DEFAULT_SCENARIO,
  parseCapacityScenario,
  ScenarioValidationError,
} from '../../../scripts/validation/capacity/scenario';
import {
  ALLOWED_LOCAL_TARGETS,
  assertAllowedLocalTarget,
  TargetRefusedError,
} from '../../../scripts/validation/capacity/targets';
import {
  createSeededRandom,
  redactDiagnostic,
  runCapacitySimulation,
} from '../../../scripts/validation/capacity/simulate';
import {
  assertScenarioWithinBounds,
  CapacityCancellation,
  FixtureRegistry,
  runBoundedRetry,
  sanitizeCapacityReport,
} from '../../../scripts/validation/capacity/runtime';
import { runCli } from '../../../scripts/validation/capacity/run';

const fixedNow = () => 1_764_000_000_000;

describe('A03 / A04 scenario schema and bounds', () => {
  test('parses the default scenario and rejects out-of-bounds values', () => {
    expect(parseCapacityScenario(DEFAULT_SCENARIO).id).toBe('offline-baseline');
    expect(() =>
      parseCapacityScenario({
        ...DEFAULT_SCENARIO,
        maxSessions: CAPACITY_BOUNDS.maxSessions + 1,
      }),
    ).toThrow(ScenarioValidationError);
    expect(() =>
      parseCapacityScenario({ ...DEFAULT_SCENARIO, iterations: 0 }),
    ).toThrow(ScenarioValidationError);
    expect(() =>
      parseCapacityScenario({ ...DEFAULT_SCENARIO, services: ['app', 'app'] }),
    ).toThrow(ScenarioValidationError);
    expect(() =>
      parseCapacityScenario({ ...DEFAULT_SCENARIO, failureRate: 0.9 }),
    ).toThrow(ScenarioValidationError);
    expect(() => assertScenarioWithinBounds(DEFAULT_SCENARIO)).not.toThrow();
  });

  test('accepts configurable synthetic concurrent workloads within bounds', () => {
    const scenario = parseCapacityScenario({
      ...DEFAULT_SCENARIO,
      maxSessions: 12,
      iterations: 20,
      seed: 42,
    });
    const metrics = runCapacitySimulation(scenario, { now: fixedNow });
    expect(metrics.plannedSessions).toBe(12);
    expect(metrics.operations).toBeGreaterThan(0);
    expect(metrics.mode).toBe('simulation');
  });
});

describe('A05 / A06 / J6-11 local-only target allowlist', () => {
  test('permits only explicit loopback or simulation targets', () => {
    for (const target of ALLOWED_LOCAL_TARGETS) {
      expect(assertAllowedLocalTarget(target)).toBe(target);
    }
    expect(assertAllowedLocalTarget('http://127.0.0.1:3000')).toBe(
      'http://127.0.0.1:3000',
    );
  });

  test('refuses external, production, owner-dev and credentialed targets', () => {
    const refused = [
      'http://localhost:3000',
      'http://127.0.0.1:8080',
      'https://i-serve.web.id',
      'https://dev.i-serve.web.id',
      'http://103.178.175.120',
      'postgres://db:5432/iserve',
      'http://user:pass@127.0.0.1:3000',
      'simulation://production',
      'http://127.0.0.1:3000/secret?token=abc',
    ];
    for (const target of refused) {
      expect(() => assertAllowedLocalTarget(target)).toThrow(
        TargetRefusedError,
      );
    }
  });

  test('simulation rejects smoke targets and does no network I/O', async () => {
    const scenario = parseCapacityScenario({
      ...DEFAULT_SCENARIO,
      target: 'http://127.0.0.1:3000',
      smokeEnabled: true,
    });
    expect(() => runCapacitySimulation(scenario)).toThrow(/opt-in/);
    const cli = runCli(['--target', 'https://example.org']);
    expect(cli.exitCode).toBe(2);
    expect(cli.stderr).toContain('Target refused');
  });
});

describe('A07 / A08 / A10 default simulation and measurement separation', () => {
  test('default CLI execution is safe dry-run simulation', () => {
    const result = runCli([
      '--simulate',
      '--sessions',
      '3',
      '--iterations',
      '4',
    ]);
    expect(result.exitCode).toBe(0);
    const parsed = JSON.parse(result.stdout) as {
      mode: string;
      plannedSessions: number;
    };
    expect(parsed.mode).toBe('simulation');
    expect(parsed.plannedSessions).toBe(3);
  });

  test('smoke requires explicit opt-in and stays tiny', () => {
    expect(runCli(['--smoke']).exitCode).toBe(2);
    const smoke = runCli([
      '--simulate',
      '--smoke',
      '--sessions',
      '32',
      '--iterations',
      '200',
    ]);
    expect(smoke.exitCode).toBe(0);
    const parsed = JSON.parse(smoke.stdout) as {
      mode: string;
      plannedSessions: number;
      diagnostics: string[];
    };
    expect(parsed.mode).toBe('smoke');
    expect(parsed.plannedSessions).toBeLessThanOrEqual(2);
    expect(parsed.diagnostics[0]).toContain('without network I/O');
  });
});

describe('A09 / A12 deterministic outcomes, cleanup and bounded termination', () => {
  test('same seed and clock produce identical outputs', () => {
    const a = runCapacitySimulation(DEFAULT_SCENARIO, { now: fixedNow });
    const b = runCapacitySimulation(DEFAULT_SCENARIO, { now: fixedNow });
    expect(a).toEqual(b);
    expect(createSeededRandom(7)()).toBe(createSeededRandom(7)());
  });

  test('bounded duration and explicit cancellation terminate cleanly', () => {
    const scenario = parseCapacityScenario({
      ...DEFAULT_SCENARIO,
      maxSessions: 20,
      iterations: 20,
      maxDurationMs: 300,
    });
    const durationLimited = runCapacitySimulation(scenario, { now: fixedNow });
    expect(durationLimited.sessions.length).toBeLessThan(20);
    expect(
      durationLimited.cancelledSessions +
        durationLimited.completedSessions +
        durationLimited.failedSessions,
    ).toBe(durationLimited.sessions.length);

    const cancelled = runCapacitySimulation(
      { ...scenario, maxDurationMs: 30_000 },
      { now: fixedNow, cancelAfterSessions: 2 },
    );
    expect(cancelled.sessions.length).toBe(2);
    expect(
      cancelled.diagnostics.some((line) =>
        line.includes('cancelled_before_session=2'),
      ),
    ).toBe(true);
  });

  test('fixture registry releases all resources exactly once', () => {
    const registry = new FixtureRegistry();
    const releases: string[] = [];
    registry.register('sim-a', () => releases.push('sim-a'));
    registry.register('sim-b', () => releases.push('sim-b'));
    expect(registry.size).toBe(2);
    expect(registry.releaseAll()).toBe(2);
    expect(registry.releaseAll()).toBe(0);
    expect(releases).toEqual(['sim-a', 'sim-b']);
  });
});

describe('A11 / J6-12 bounded retries and cancellation', () => {
  test('stops at maxRetries and redacts failure text', async () => {
    const result = await runBoundedRetry({
      maxRetries: 2,
      execute: async () => {
        throw new Error('token=supersecret failure');
      },
    });
    expect(result.ok).toBe(false);
    expect(result.attempts).toBe(3);
    expect(result.error).not.toContain('supersecret');
    expect(result.backoffMs).toBeLessThanOrEqual(300);
  });

  test('honours cancellation before and after success', async () => {
    const cancellation = new CapacityCancellation();
    const sessionSignal = cancellation.registerSession();
    cancellation.cancel();
    const aborted = await runBoundedRetry({
      maxRetries: 2,
      signal: sessionSignal,
      execute: async () => 'never',
    });
    expect(aborted.cancelled).toBe(true);
    expect(aborted.attempts).toBe(0);
    cancellation.release();

    const late = new AbortController();
    const lateResult = await runBoundedRetry({
      maxRetries: 1,
      signal: late.signal,
      execute: async () => {
        late.abort();
        return 'late';
      },
    });
    expect(lateResult.cancelled).toBe(true);
    expect(lateResult.error).toBe('cancelled_after_success');
  });
});

describe('J6-13 / J6-14 log and diagnostic redaction plus authorization evidence', () => {
  test('redacts secrets, tokens, cookies, emails and endpoints in reports', () => {
    const text =
      'authorization=Bearer abc123 cookie=sid=xyz token=tok_1 password=pw email=user@example.com host=127.0.0.1:3000';
    const safe = redactDiagnostic(text);
    expect(safe).not.toContain('abc123');
    expect(safe).not.toContain('sid=xyz');
    expect(safe).not.toContain('tok_1');
    expect(safe).not.toContain('pw');
    expect(safe).not.toContain('user@example.com');
    expect(safe).not.toContain('127.0.0.1:3000');

    const report = sanitizeCapacityReport({
      summary: text,
      password: 'hidden',
      nested: { apiKey: 'secret-key', count: 3 },
    });
    expect(JSON.stringify(report)).not.toContain('hidden');
    expect(JSON.stringify(report)).not.toContain('secret-key');
    expect(report.nested.count).toBe(3);
  });

  test('cites existing offline-safe authorization and security configuration tests', () => {
    // References are resolved against the repository; these pure tests require
    // no database, Docker or network and are executed in the targeted run.
    const evidence = [
      'tests/auth/google-oauth-policy.test.ts',
      'tests/infrastructure/auth-client-ip.test.ts',
      'tests/infrastructure/auth-rate-limit.test.ts',
      'tests/integration/observability/logging.test.ts',
      'src/infrastructure/auth/guard.ts',
    ];
    for (const path of evidence) {
      expect(existsSync(path)).toBe(true);
    }
  });
});
