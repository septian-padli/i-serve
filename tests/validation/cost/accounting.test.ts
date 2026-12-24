import { describe, expect, test } from 'bun:test';
import {
  assertPricingCurrencies,
  computeEventCostMicroUnits,
  priceUsageEvent,
  roundHalfUpMicroUnits,
  UsageValidationError,
  validateUsageEvent,
} from '../../../scripts/validation/cost/calculator';
import {
  billableUnitsForEntry,
  currencyMatchesFixture,
  findPricingEntry,
  loadPricingFixture,
  PricingValidationError,
  validatePricingFixture,
} from '../../../scripts/validation/cost/pricing';
import { ILLUSTRATIVE_FIXTURE_PATH } from '../../../scripts/validation/cost/simulation';
import type { UsageEvent } from '../../../scripts/validation/cost/types';

const fixture = loadPricingFixture(ILLUSTRATIVE_FIXTURE_PATH);

function event(overrides: Partial<UsageEvent> = {}): UsageEvent {
  return validateUsageEvent({
    operationKey: 'evt:conversation:1',
    provider: 'google',
    capability: 'evaluator',
    actualModel: 'synthetic-evaluator-v1',
    status: 'succeeded',
    upstreamAttempted: true,
    usage: { inputTokens: 1000, outputTokens: 200, requests: 1 },
    activityType: 'meet_the_guest',
    ...overrides,
  });
}

describe('P15-A01..A03 usage inventory and billable dimensions', () => {
  test('fixture declares all provider-independent billable dimensions from local contracts', () => {
    const units = new Set(
      fixture.rates.flatMap((entry) => billableUnitsForEntry(entry)),
    );
    expect(units.has('inputTokens')).toBe(true);
    expect(units.has('outputTokens')).toBe(true);
    expect(units.has('audioDurationMs')).toBe(true);
    expect(units.has('requests')).toBe(true);
    expect(units.has('ttsCharacters')).toBe(true);
    expect(units.has('liveInputAudioMs')).toBe(true);
    expect(units.has('liveOutputAudioMs')).toBe(true);
  });

  test('separates token, audio-duration and request dimensions with exact rational arithmetic', () => {
    const evaluator = event();
    const speech = event({
      operationKey: 'evt:speech:1',
      provider: 'azure',
      capability: 'speech_assessment',
      actualModel: 'synthetic-speech-v1',
      usage: { audioDurationMs: 15000, requests: 2 },
    });
    const entry = findPricingEntry(
      fixture,
      'google',
      'evaluator',
      'synthetic-evaluator-v1',
    );
    if (entry === null) throw new Error('missing evaluator entry');
    // 1000*2/1e6 + 200*10/1e6 + 1/1000 = 0.005 USD = 5000 micro-units
    expect(computeEventCostMicroUnits(evaluator, fixture, entry)).toBe(5000n);
    const pricedSpeech = priceUsageEvent(speech, fixture);
    expect(pricedSpeech.outcome.kind).toBe('PRICED');
    if (pricedSpeech.outcome.kind !== 'PRICED')
      throw new Error('expected PRICED');
    // 15000/15000 + 2/1000 = 1.002 USD = 1002000 micro-units
    expect(pricedSpeech.outcome.costMicroUnits).toBe(1_002_000n);
  });
});

describe('P15-A04..A07 versioned illustrative pricing, precision and currency validation', () => {
  test('loads versioned illustrative fixture with actual pricing UNCONFIGURED', () => {
    expect(fixture.fixtureId).toBe('illustrative-synthetic-rates-v1');
    expect(fixture.version).toBe(1);
    expect(fixture.actualPricingStatus).toBe('UNCONFIGURED');
    expect(fixture.label).toContain('ILLUSTRATIVE');
    expect(fixture.currency).toBe('USD');
    expect(currencyMatchesFixture('USD', fixture)).toBe(true);
    expect(currencyMatchesFixture('usd', fixture)).toBe(false);
  });

  test('rejects invalid currency, unit, negative rate and mislabeled actual pricing', () => {
    expect(() =>
      validatePricingFixture({ ...fixture, currency: 'usd' }),
    ).toThrow(PricingValidationError);
    expect(() =>
      validatePricingFixture({ ...fixture, actualPricingStatus: 'ACTUAL' }),
    ).toThrow(PricingValidationError);
    expect(() =>
      validatePricingFixture({ ...fixture, label: 'Actual provider rates' }),
    ).toThrow(PricingValidationError);
    expect(() =>
      validatePricingFixture({
        ...fixture,
        rates: [
          {
            ...fixture.rates[0],
            units: { bogusUnit: { numerator: '1', denominator: '2' } },
          },
        ],
      }),
    ).toThrow(PricingValidationError);
    expect(() =>
      validatePricingFixture({
        ...fixture,
        rates: [
          {
            ...fixture.rates[0],
            units: { inputTokens: { numerator: '-1', denominator: '2' } },
          },
        ],
      }),
    ).toThrow(PricingValidationError);
    expect(() =>
      validatePricingFixture({ ...fixture, unexpectedField: 'leak' }),
    ).toThrow(PricingValidationError);
    expect(() =>
      validatePricingFixture({
        ...fixture,
        rates: [
          {
            ...fixture.rates[0],
            units: {
              inputTokens: { numerator: '1', denominator: '2', extra: 1 },
            },
          },
        ],
      }),
    ).toThrow(PricingValidationError);
    expect(() =>
      validatePricingFixture({
        ...fixture,
        rates: [fixture.rates[0], fixture.rates[0]],
      }),
    ).toThrow(PricingValidationError);
    expect(() => assertPricingCurrencies(fixture, 'EUR')).toThrow(
      UsageValidationError,
    );
  });

  test('HALF_UP rounding is deterministic at micro-unit boundary', () => {
    const entry = findPricingEntry(
      fixture,
      'google',
      'tts',
      'synthetic-tts-v1',
    );
    if (entry === null) throw new Error('missing tts entry');
    // 1 char * 4/1e6 USD = 4 micro-units; 125 chars = 500 micro-units
    const single = computeEventCostMicroUnits(
      event({
        provider: 'google',
        capability: 'tts',
        actualModel: 'synthetic-tts-v1',
        usage: { ttsCharacters: 1 },
      }),
      fixture,
      entry,
    );
    expect(single).toBe(4n);
    // Round half-up on a 1e-6 micro-unit boundary: numerator/denominator in currency units.
    expect(roundHalfUpMicroUnits(1n, 2_000_000n)).toBe(1n);
    expect(roundHalfUpMicroUnits(3n, 2_000_000n)).toBe(2n);
    expect(roundHalfUpMicroUnits(5n, 2_000_000n)).toBe(3n);
    expect(roundHalfUpMicroUnits(1n, 3_000_000n)).toBe(0n);
    expect(roundHalfUpMicroUnits(2n, 3_000_000n)).toBe(1n);
    expect(() => roundHalfUpMicroUnits(1n, 0n)).toThrow(UsageValidationError);
  });
});

describe('P15-A05, A08, A09 pricing/usage safety', () => {
  test('actual mode is refused while actual pricing is UNCONFIGURED (no silent zero)', () => {
    const result = priceUsageEvent(event(), fixture, { mode: 'actual' });
    expect(result.outcome).toEqual({
      kind: 'UNCONFIGURED',
      reason: 'actual_pricing_unconfigured',
      currency: 'USD',
      attempted: true,
    });
  });

  test('missing, incomplete and in-flight usage never become zero cost', () => {
    expect(
      priceUsageEvent(event({ usage: null }), fixture).outcome,
    ).toMatchObject({
      kind: 'UNCONFIGURED',
      reason: 'missing_usage',
    });
    expect(
      priceUsageEvent(
        validateUsageEvent({
          ...event(),
          usage: null,
          usageComplete: false,
        }),
        fixture,
      ).outcome,
    ).toMatchObject({ kind: 'UNCONFIGURED', reason: 'missing_usage' });
    expect(
      priceUsageEvent(event({ status: 'started' }), fixture).outcome,
    ).toMatchObject({
      kind: 'UNCONFIGURED',
      reason: 'in_flight_usage',
    });
    expect(
      priceUsageEvent(event({ actualModel: 'unpinned-model' }), fixture)
        .outcome,
    ).toMatchObject({
      kind: 'UNCONFIGURED',
      reason: 'missing_pricing_for_tuple',
    });
    // Partial usage omits requests (priced by the evaluator tuple): UNCONFIGURED, not zero.
    expect(
      priceUsageEvent(
        event({ usage: { inputTokens: 1000, outputTokens: 200 } }),
        fixture,
      ).outcome,
    ).toMatchObject({ kind: 'UNCONFIGURED', reason: 'incomplete_usage' });
    expect(() =>
      priceUsageEvent(event({ usage: { liveInputAudioMs: 1000 } }), fixture),
    ).toThrow(UsageValidationError);
  });

  test('rejects negative, fractional, NaN, Infinity and personal identifiers', () => {
    expect(() =>
      validateUsageEvent({ ...event(), usage: { inputTokens: -1 } }),
    ).toThrow(UsageValidationError);
    expect(() =>
      validateUsageEvent({ ...event(), usage: { inputTokens: 1.5 } }),
    ).toThrow(UsageValidationError);
    expect(() =>
      validateUsageEvent({ ...event(), usage: { inputTokens: Number.NaN } }),
    ).toThrow(UsageValidationError);
    expect(() =>
      validateUsageEvent({
        ...event(),
        usage: { inputTokens: Number.POSITIVE_INFINITY },
      }),
    ).toThrow(UsageValidationError);
    expect(() =>
      validateUsageEvent({ ...event(), studentRef: 'student@example.com' }),
    ).toThrow(UsageValidationError);
    expect(() =>
      validateUsageEvent({ ...event(), studentRef: 'JohnDoe' }),
    ).toThrow(UsageValidationError);
    expect(() =>
      validateUsageEvent({ ...event(), classRef: 'RealClass' }),
    ).toThrow(UsageValidationError);
    expect(() =>
      validateUsageEvent({ ...event(), operationKey: 'key with spaces' }),
    ).toThrow(UsageValidationError);
  });
});
