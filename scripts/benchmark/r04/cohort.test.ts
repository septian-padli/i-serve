import { describe, expect, test } from 'bun:test';
import {
  R04_COHORT_PROTOCOL_VERSION,
  buildR04AggregateCohortMetadata,
  deriveR04CohortIdentity,
  validateR04CohortMetadata,
} from './cohort';

function fixture(overrides: Record<string, unknown> = {}) {
  return {
    generatedAt: '2026-12-20T00:00:00.000Z',
    label: 'before',
    banner: { title: 'R04 Banner', slug: 'r04-banner' },
    publishedUnits: 6,
    publishedScenarios: 24,
    accounts: [
      { email: 'lecturer@example.test', role: 'lecturer', status: 'active' },
      { email: 'student@example.test', role: 'student', status: 'active' },
    ],
    tables: { learning_units: 6, scenarios: 24, sessions: 12 },
    fixtureSets: {
      browserFixtures: {
        conversationSessionSlug: 'conversation',
        activitySessionSlug: 'activity',
      },
      dashboardFixtures: { studentA: ['a'], studentB: ['b'] },
      pollingSessions: ['poll-1'],
    },
    ...overrides,
  };
}

function run(overrides: Record<string, unknown> = {}) {
  return {
    snapshot: 'before',
    commit: 'before-sha',
    runStartedAt: '2026-12-20T00:00:00.000Z',
    runFinishedAt: '2026-12-20T01:00:00.000Z',
    executionId: 'exec-before',
    sessionId: 'session-before',
    baseUrl: 'http://127.0.0.1:3001',
    database: 'postgres://***@127.0.0.1:5433/iserve_test_e2e',
    browserVersion: 'Chromium 141.0.0',
    repetitions: 20,
    extraColdRepetitions: 5,
    targetedRepetitions: 3,
    protocol: {
      settleIdleMs: 500,
      settleMaxMs: 5000,
      stepTimeoutMs: 30000,
      throttling: { latencyMs: 300 },
    },
    ...overrides,
  };
}

describe('R04 cohort identity (FH-08)', () => {
  test('identical conditions with different timestamps, commits and run IDs share id, comparability and cohort', () => {
    const identity = deriveR04CohortIdentity({
      beforeRun: run(),
      afterRun: run({
        snapshot: 'after',
        commit: 'after-sha',
        runStartedAt: '2026-12-21T00:00:00.000Z',
        runFinishedAt: '2026-12-21T02:00:00.000Z',
        executionId: 'exec-after',
        sessionId: 'session-after',
        baseUrl: 'http://127.0.0.1:3002',
        database: 'postgres://***@127.0.0.1:5434/iserve_test_e2e',
      }),
      beforeFixture: fixture(),
      afterFixture: fixture({
        generatedAt: '2026-12-21T02:00:00.000Z',
        label: 'after',
      }),
    });

    expect(identity.protocolVersion).toBe(R04_COHORT_PROTOCOL_VERSION);
    expect(identity.comparable).toBe(true);
    expect(identity.mismatchReasons).toEqual([]);
    expect(identity.before.missing).toEqual([]);
    expect(identity.after.missing).toEqual([]);
    expect(identity.before.id).toBe(identity.after.id);
    expect(identity.cohort).toBe(identity.before.id);
    expect(identity.cohort).toMatch(/^r04-cohort-v1:[0-9a-f]{64}$/);
  });

  test('different fixture scale is a fixture mismatch with no cohort', () => {
    const identity = deriveR04CohortIdentity({
      beforeRun: run(),
      afterRun: run(),
      beforeFixture: fixture(),
      afterFixture: fixture({
        publishedUnits: 7,
        tables: { learning_units: 7 },
      }),
    });

    expect(identity.comparable).toBe(false);
    expect(identity.mismatchReasons).toContain('fixture');
    expect(identity.cohort).toBeNull();
  });

  test('different journey publishedScenarios is a fixture mismatch', () => {
    const identity = deriveR04CohortIdentity({
      beforeRun: run(),
      afterRun: run(),
      beforeFixture: fixture(),
      afterFixture: fixture({ publishedScenarios: 30 }),
    });

    expect(identity.comparable).toBe(false);
    expect(identity.mismatchReasons).toEqual(['fixture']);
    expect(identity.cohort).toBeNull();
  });

  test('different measurement protocol is a measurementProtocol mismatch', () => {
    const identity = deriveR04CohortIdentity({
      beforeRun: run(),
      afterRun: run({ protocol: { settleIdleMs: 750, settleMaxMs: 5000 } }),
      beforeFixture: fixture(),
      afterFixture: fixture(),
    });

    expect(identity.comparable).toBe(false);
    expect(identity.mismatchReasons).toEqual(['measurementProtocol']);
    expect(identity.cohort).toBeNull();
  });

  test('different repetitions and extra cold repetitions are mismatches', () => {
    const identity = deriveR04CohortIdentity({
      beforeRun: run(),
      afterRun: run({ repetitions: 30, extraColdRepetitions: 10 }),
      beforeFixture: fixture(),
      afterFixture: fixture(),
    });

    expect(identity.comparable).toBe(false);
    expect(identity.mismatchReasons).toEqual([
      'extraColdRepetitions',
      'repetitions',
    ]);
    expect(identity.cohort).toBeNull();
  });

  test('missing fixture metadata is listed exactly without inventing values', () => {
    const identity = deriveR04CohortIdentity({
      beforeRun: run(),
      afterRun: run(),
      beforeFixture: {
        banner: { title: 'R04 Banner' },
        publishedUnits: 6,
      },
      afterFixture: fixture(),
    });

    expect(identity.before.missing).toEqual([
      'fixture.publishedScenarios',
      'fixture.accounts',
      'fixture.tables',
      'fixture.fixtureSets',
    ]);
    expect(identity.before.id).toBeNull();
    expect(identity.comparable).toBe(false);
    expect(identity.cohort).toBeNull();
  });

  test('validate accepts generated metadata and rejects missing, null and mismatched metadata', () => {
    const identity = deriveR04CohortIdentity({
      beforeRun: run(),
      afterRun: run(),
      beforeFixture: fixture(),
      afterFixture: fixture(),
    });
    const metadata = buildR04AggregateCohortMetadata(identity);

    expect(validateR04CohortMetadata(metadata)).toEqual({
      ok: true,
      reasons: [],
    });
    expect(validateR04CohortMetadata(undefined).ok).toBe(false);
    expect(validateR04CohortMetadata({}).ok).toBe(false);
    expect(validateR04CohortMetadata({ ...metadata, cohort: null }).ok).toBe(
      false,
    );
    expect(
      validateR04CohortMetadata({
        ...metadata,
        cohort: 'r04-cohort-v1:different',
      }).ok,
    ).toBe(false);
    expect(
      validateR04CohortMetadata({
        ...metadata,
        cohortIdentity: { ...identity, comparable: false },
      }).ok,
    ).toBe(false);
  });

  test('validate rejects condition mutations that keep the cohort text', () => {
    const identity = deriveR04CohortIdentity({
      beforeRun: run(),
      afterRun: run(),
      beforeFixture: fixture(),
      afterFixture: fixture(),
    });
    const metadata = structuredClone(buildR04AggregateCohortMetadata(identity));
    (
      metadata.cohortIdentity.before.conditions.fixture as Record<
        string,
        unknown
      >
    ).tables = { learning_units: 99 };

    const result = validateR04CohortMetadata(metadata);
    expect(result.ok).toBe(false);
    expect(result.reasons).toContain('conditions');
    expect(result.reasons).toContain('cohort.digest');
  });

  test('validate rejects missing fields, protocol drift and side id drift', () => {
    const identity = deriveR04CohortIdentity({
      beforeRun: run(),
      afterRun: run(),
      beforeFixture: fixture(),
      afterFixture: fixture(),
    });
    const metadata = buildR04AggregateCohortMetadata(identity);

    const missing = structuredClone(metadata);
    missing.cohortIdentity.before.missing = ['fixture.tables'];
    expect(validateR04CohortMetadata(missing).reasons).toContain(
      'before.missingFields',
    );

    const protocol = structuredClone(metadata);
    protocol.cohortIdentity.protocolVersion = 'legacy-protocol';
    expect(validateR04CohortMetadata(protocol).reasons).toContain(
      'protocolVersion',
    );

    const side = structuredClone(metadata);
    side.cohortIdentity.after.id = `r04-cohort-v1:${'0'.repeat(64)}`;
    expect(validateR04CohortMetadata(side).reasons).toContain('after.id');
  });
});
