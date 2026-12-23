import { describe, expect, test } from 'bun:test';
import { priceUsageEvent, validateUsageEvent } from '../../../scripts/validation/cost/calculator';
import { serializeSimulation, simulateCost } from '../../../scripts/validation/cost/simulation';
import type { UsageEvent } from '../../../scripts/validation/cost/types';

const fixture = {
  fixtureId: 'illustrative-synthetic-rates-v1',
  version: 1,
  label: 'ILLUSTRATIVE SYNTHETIC RATES ONLY',
  actualPricingStatus: 'UNCONFIGURED' as const,
  currency: 'USD',
  precision: { microUnitsPerCurrencyUnit: 1_000_000, rounding: 'HALF_UP' as const },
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
  test('retry after upstream attempt is charged per configured synthetic model', () => {
    const first = usage({ operationKey: 'op:retry:1', status: 'failed' });
    const retry = usage({
      operationKey: 'op:retry:1:attempt:2',
      retryOf: 'op:retry:1',
      usage: { inputTokens: 1000, outputTokens: 0, requests: 1 },
    });
    const result = simulateCost({ events: [first, retry], fixture });
      expect(result.totals.pricedMicroUnits).toBe(8000n);
    expect(result.totals.retries).toBe(1);
    expect(result.events[0].outcome).toMatchObject({ chargeClass: 'upstream_attempt' });
    expect(result.events[1].outcome).toMatchObject({ chargeClass: 'provider_generation' });
  });

  test('local-rejection failure with upstreamAttempted=false is not charged as provider usage', () => {
    const rejected = usage({
      operationKey: 'op:local-reject',
      status: 'failed',
      upstreamAttempted: false,
    });
    const result = simulateCost({ events: [rejected], fixture });
    expect(result.totals.pricedMicroUnits).toBe(0n);
    expect(result.events[0].outcome).toMatchObject({
      kind: 'UNCONFIGURED',
      reason: 'local_rejection',
      attempted: false,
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
      capability: 'tts',
      actualModel: 'synthetic-tts-v1',
      usage: { ttsCharacters: 1000 },
      cacheHit: true,
    });
    const result = simulateCost({ events: [hit], fixture });
    expect(result.totals.pricedMicroUnits).toBe(0n);
    expect(result.totals.cacheHits).toBe(1);
    expect(result.events[0].outcome).toEqual({ kind: 'NOT_CHARGED', reason: 'cache_hit' });
  });

  test('replay with same operationKey or correlationKey is skipped once', () => {
    const base = usage({
      operationKey: 'op:stable',
      correlationKey: 'corr:stable',
    });
    const replayKey = usage({ operationKey: 'op:stable' });
    const replayCorr = usage({ operationKey: 'op:stable:redelivery', correlationKey: 'corr:stable' });
    const explicitReplay = usage({ operationKey: 'op:explicit', replayOf: 'op:stable' });
    const result = simulateCost({ events: [base, replayKey, replayCorr, explicitReplay], fixture });
    expect(result.totals.pricedMicroUnits).toBe(5000n);
    expect(result.totals.replaysSkipped).toBe(3);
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
    expect(result.events[2].outcome).toEqual({ kind: 'NOT_CHARGED', reason: 'local_rejection' });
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

  test('incompatible budget currency is rejected', () => {
    expect(() =>
      simulateCost({
        events: [usage()],
        fixture,
        budget: { currency: 'EUR', limitMicroUnits: 1000n, onExceed: 'block' },
      }),
    ).toThrow();
  });
});

describe('P15-A19 report content hygiene', () => {
  test('serialized report has no transcript, raw payload, personal identifier or secret', () => {
    const result = simulateCost({
      events: [usage({ studentRef: 'STU-001', classRef: 'CLS-A', cohort: 'PILOT-SYNTHETIC' })],
      fixture,
    });
    const serialized = JSON.stringify(
      serializeSimulation(result),
      (_key, value) => (typeof value === 'bigint' ? value.toString() : value),
    );
    expect(serialized).not.toMatch(/@|transcript|password|api[_-]?key|Bearer/i);
    expect(serialized).toContain('STU-001');
  });
});
