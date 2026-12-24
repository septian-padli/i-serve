import { describe, expect, test } from 'bun:test';
import {
  priceUsageEvent,
  assertPricingCurrencies,
  validateUsageEvent,
} from '../../../scripts/validation/cost/calculator';
import {
  assertReportHygiene,
  runCli,
} from '../../../scripts/validation/cost/run';
import { parseScenarioFile } from '../../../scripts/validation/cost/scenarios';
import {
  serializeSimulation,
  simulateCost,
} from '../../../scripts/validation/cost/simulation';
import { loadJsonFixture } from './helpers/fixtures';
import type { UsageEvent } from '../../../scripts/validation/cost/types';

const fixture = {
  fixtureId: 'illustrative-synthetic-rates-v1',
  version: 1,
  label: 'ILLUSTRATIVE SYNTHETIC RATES ONLY',
  actualPricingStatus: 'UNCONFIGURED' as const,
  currency: 'USD',
  precision: {
    microUnitsPerCurrencyUnit: 1_000_000,
    rounding: 'HALF_UP' as const,
  },
  rates: [
    {
      provider: 'google' as const,
      capability: 'evaluator' as const,
      model: 'synthetic-evaluator-v1',
      units: {
        inputTokens: { numerator: '2', denominator: '1000000' },
        outputTokens: { numerator: '10', denominator: '1000000' },
        requests: { numerator: '1', denominator: '1000' },
      },
    },
    {
      provider: 'google' as const,
      capability: 'tts' as const,
      model: 'synthetic-tts-v1',
      units: {
        ttsCharacters: { numerator: '4', denominator: '1000000' },
      },
    },
  ],
};

function usage(overrides: Partial<UsageEvent> = {}): UsageEvent {
  return validateUsageEvent({
    operationKey: 'op:1',
    provider: 'google',
    capability: 'evaluator',
    actualModel: 'synthetic-evaluator-v1',
    status: 'succeeded',
    upstreamAttempted: true,
    usage: { inputTokens: 1000, outputTokens: 200, requests: 1 },
    ...overrides,
  });
}

describe('P15-A10..A13 retries, cache, replay and failed upstream attempts', () => {
  test('retry sharing correlationKey is charged per attempt (never deduped)', () => {
    const correlationKey = 'corr:stable-attempt';
    const first = usage({
      operationKey: 'op:retry:1',
      correlationKey,
      status: 'failed',
    });
    const retry = usage({
      operationKey: 'op:retry:1:attempt:2',
      correlationKey,
      retryOf: 'op:retry:1',
      usage: { inputTokens: 1000, outputTokens: 0, requests: 1 },
    });
    const result = simulateCost({ events: [first, retry], fixture });
    expect(result.totals.pricedMicroUnits).toBe(8000n);
    expect(result.totals.retries).toBe(1);
    expect(result.totals.replaysSkipped).toBe(0);
    expect(result.events[0].outcome).toMatchObject({
      chargeClass: 'upstream_attempt',
    });
    expect(result.events[1].outcome).toMatchObject({
      chargeClass: 'provider_generation',
    });
  });

  test('distinct billable calls sharing correlationKey are all charged', () => {
    const correlationKey = 'corr:shared-request';
    const events = [
      usage({ operationKey: 'op:live', correlationKey }),
      usage({ operationKey: 'op:evaluator', correlationKey }),
    ];
    const result = simulateCost({ events, fixture });
    expect(result.totals.pricedMicroUnits).toBe(10000n);
    expect(result.totals.replaysSkipped).toBe(0);
  });

  test('local-rejection failure with upstreamAttempted=false is NOT_CHARGED, not UNCONFIGURED', () => {
    const rejected = usage({
      operationKey: 'op:local-reject',
      status: 'failed',
      upstreamAttempted: false,
    });
    const result = simulateCost({ events: [rejected], fixture });
    expect(result.totals.pricedMicroUnits).toBe(0n);
    expect(result.totals.unconfiguredEvents).toBe(0);
    expect(result.totals.notChargedEvents).toBe(1);
    expect(result.events[0].outcome).toEqual({
      kind: 'NOT_CHARGED',
      reason: 'local_rejection',
    });
  });

  test('upstreamAttempted=false never prices, regardless of terminal status', () => {
    const result = priceUsageEvent(
      usage({
        operationKey: 'op:no-upstream',
        status: 'succeeded',
        upstreamAttempted: false,
      }),
      fixture,
    );
    expect(result.outcome).toEqual({
      kind: 'NOT_CHARGED',
      reason: 'local_rejection',
    });
  });

  test('uncertain status or upstreamAttempted=null is billed conservatively', () => {
    const uncertain = usage({
      operationKey: 'op:uncertain',
      status: 'uncertain',
      upstreamAttempted: null,
    });
    expect(priceUsageEvent(uncertain, fixture).outcome).toMatchObject({
      kind: 'PRICED',
      chargeClass: 'uncertain_attempt',
    });
  });

  test('cache hit is distinguished from provider generation and not double-charged', () => {
    const hit = usage({
      operationKey: 'op:tts-hit',
      correlationKey: 'corr:tts-hit',
      capability: 'tts',
      actualModel: 'synthetic-tts-v1',
      usage: { ttsCharacters: 1000 },
      cacheHit: true,
    });
    const secondHit = usage({
      operationKey: 'op:tts-hit:2',
      correlationKey: 'corr:tts-hit',
      capability: 'tts',
      actualModel: 'synthetic-tts-v1',
      usage: { ttsCharacters: 1000 },
      cacheHit: true,
    });
    const result = simulateCost({ events: [hit, secondHit], fixture });
    expect(result.totals.pricedMicroUnits).toBe(0n);
    expect(result.totals.cacheHits).toBe(2);
    expect(result.totals.replaysSkipped).toBe(0);
    expect(result.events[0].outcome).toEqual({
      kind: 'NOT_CHARGED',
      reason: 'cache_hit',
    });
    expect(result.events[1].outcome).toEqual({
      kind: 'NOT_CHARGED',
      reason: 'cache_hit',
    });
  });

  test('replay dedupe uses identical operationKey or explicit replayOf only', () => {
    const base = usage({
      operationKey: 'op:stable',
      correlationKey: 'corr:stable',
    });
    const replayKey = usage({ operationKey: 'op:stable' });
    const distinctWithSameCorr = usage({
      operationKey: 'op:stable:distinct',
      correlationKey: 'corr:stable',
    });
    const explicitReplay = usage({
      operationKey: 'op:explicit',
      replayOf: 'op:stable',
    });
    const result = simulateCost({
      events: [base, replayKey, distinctWithSameCorr, explicitReplay],
      fixture,
    });
    expect(result.totals.pricedMicroUnits).toBe(10000n);
    expect(result.totals.replaysSkipped).toBe(2);
    expect(result.events[1].outcome).toEqual({
      kind: 'NOT_CHARGED',
      reason: 'replay',
    });
    expect(result.events[2].outcome).toMatchObject({ kind: 'PRICED' });
    expect(result.events[3].outcome).toEqual({
      kind: 'NOT_CHARGED',
      reason: 'replay',
    });
  });
});

describe('P15-A16 budget cap simulation', () => {
  test('block policy prevents excess simulated usage', () => {
    const events = Array.from({ length: 4 }, (_, index) =>
      usage({ operationKey: `op:budget:${index}` }),
    );
    const result = simulateCost({
      events,
      fixture,
      budget: { currency: 'USD', limitMicroUnits: 8000n, onExceed: 'block' },
    });
    expect(result.totals.pricedMicroUnits).toBe(10000n);
    expect(result.totals.blockedEvents).toBe(2);
    expect(result.totals.preventedMicroUnits).toBe(10000n);
    expect(result.budget?.exceeded).toBe(true);
    expect(result.events[2].outcome).toEqual({
      kind: 'NOT_CHARGED',
      reason: 'local_rejection',
    });
    expect(result.events[2].blockedByBudget).toBe(true);
    expect(result.events[2].blockedOutcome).toMatchObject({
      kind: 'PRICED',
      costMicroUnits: 5000n,
    });
  });

  test('warn policy records overage without blocking', () => {
    const events = Array.from({ length: 3 }, (_, index) =>
      usage({ operationKey: `op:warn:${index}` }),
    );
    const result = simulateCost({
      events,
      fixture,
      budget: { currency: 'USD', limitMicroUnits: 8000n, onExceed: 'warn' },
    });
    expect(result.totals.pricedMicroUnits).toBe(15000n);
    expect(result.totals.blockedEvents).toBe(0);
    expect(result.budget?.exceeded).toBe(true);
  });

  test('incompatible budget currency and negative limit are rejected', () => {
    expect(() => assertPricingCurrencies(fixture, 'EUR')).toThrow(Error);
    expect(() =>
      simulateCost({
        events: [usage()],
        fixture,
        budget: { currency: 'USD', limitMicroUnits: -1n, onExceed: 'block' },
      }),
    ).toThrow(Error);
  });

  test('blockOnUnknownCost keeps attempted UNCONFIGURED events visible and blocks on known overage', () => {
    const events = [
      usage({ operationKey: 'op:known:1' }),
      usage({ operationKey: 'op:known:2' }),
      usage({ operationKey: 'op:unknown:1', usage: null }),
    ];
    const budget = {
      currency: 'USD',
      limitMicroUnits: 5000n,
      onExceed: 'block' as const,
      blockOnUnknownCost: true,
    };
    const result = simulateCost({ events, fixture, budget });
    expect(result.budget?.exceeded).toBe(true);
    expect(result.totals.unconfiguredEvents).toBe(0);
    expect(result.totals.blockedEvents).toBe(1);
    expect(result.totals.blockedUnconfiguredEvents).toBe(1);
    expect(result.events[2].blockedByBudget).toBe(true);
    expect(result.events[2].blockedOutcome).toMatchObject({
      kind: 'UNCONFIGURED',
      reason: 'missing_usage',
    });
  });
});

describe('P15-A19 report content hygiene', () => {
  test('serialized report has no transcript, raw payload, personal identifier or secret', () => {
    const result = simulateCost({
      events: [
        usage({
          studentRef: 'STU-001',
          classRef: 'CLS-A',
          cohort: 'PILOT-SYNTHETIC',
        }),
      ],
      fixture,
    });
    const serialized = JSON.stringify(
      serializeSimulation(result),
      (_key, value) => (typeof value === 'bigint' ? value.toString() : value),
    );
    expect(serialized).not.toMatch(/@|transcript|password|api[_-]?key|Bearer/i);
    expect(serialized).toContain('STU-001');
  });

  test('full CLI --json and --scenario reports enforce hygiene and reject PII/credential markers', () => {
    const jsonReport = runCli(['--json']);
    expect(jsonReport).not.toMatch(
      /@|transcript|password|api[_-]?key|Bearer|secret|token=/i,
    );
    expect(jsonReport).toContain('UNCONFIGURED');
    const textReport = runCli([]);
    expect(textReport).not.toMatch(
      /@|transcript|password|api[_-]?key|Bearer|secret|token=/i,
    );

    expect(() =>
      assertReportHygiene('{"description":"student@example.com"}'),
    ).toThrow();
    expect(() =>
      assertReportHygiene('{"assumptions":["api_key=abc"]}'),
    ).toThrow();

    const base = loadJsonFixture(
      'scenarios.activities.illustrative.v1.json',
    ) as Record<string, unknown>;
    expect(() =>
      parseScenarioFile({
        ...base,
        description: 'Contact student@example.com for api_key=abc123',
      }),
    ).toThrow();
    expect(() =>
      parseScenarioFile({ ...base, assumptions: ['Bearer secret-token=xyz'] }),
    ).toThrow();
    expect(() =>
      parseScenarioFile({
        ...base,
        description: 'Synthetic description; password=123',
      }),
    ).toThrow();
  });
});

describe('single-event budget ceiling and unknown-cost-first policy', () => {
  test('single event above limit is admitted, marks exceeded and blocks later events', () => {
    const events = [
      usage({ operationKey: 'op:first:over' }),
      usage({ operationKey: 'op:second:blocked' }),
    ];
    const result = simulateCost({
      events,
      fixture,
      budget: {
        currency: 'USD',
        limitMicroUnits: 1n,
        onExceed: 'block',
      },
    });
    expect(result.events[0].outcome.kind).toBe('PRICED');
    expect(result.budget?.exceeded).toBe(true);
    expect(result.events[1].blockedByBudget).toBe(true);
    expect(result.totals.blockedEvents).toBe(1);
  });
  test('blockOnUnknownCost with unknown-cost first event at ceiling blocks it explicitly', () => {
    const events = [
      usage({
        operationKey: 'op:unknown:first',
        usage: null,
        upstreamAttempted: true,
      }),
      usage({ operationKey: 'op:known:later' }),
    ];
    const result = simulateCost({
      events,
      fixture,
      budget: {
        currency: 'USD',
        limitMicroUnits: 0n,
        onExceed: 'block',
        blockOnUnknownCost: true,
      },
    });
    expect(result.events[0].blockedByBudget).toBe(true);
    expect(result.events[0].blockedOutcome).toMatchObject({
      kind: 'UNCONFIGURED',
      reason: 'missing_usage',
    });
    expect(result.totals.blockedUnconfiguredEvents).toBe(1);
    expect(result.events[1].blockedByBudget).toBe(true);
  });
});
