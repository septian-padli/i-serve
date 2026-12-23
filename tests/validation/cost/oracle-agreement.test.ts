import { resolve } from 'node:path';
import { describe, expect, test } from 'bun:test';
import {
  oracleEventMicroUnits,
  oracleForEvents,
  loadOracleFixture,
  type OracleEvent,
} from '../../../scripts/validation/cost/oracle';
import { priceUsageEvent, validateUsageEvent } from '../../../scripts/validation/cost/calculator';
import { loadIllustrativeFixture } from '../../../scripts/validation/cost/simulation';
import { loadJsonFixture } from './helpers/fixtures';

const fixture = loadIllustrativeFixture();
const oracleFixture = loadOracleFixture(
  resolve(import.meta.dir, 'fixtures/pricing.illustrative.v1.json'),
);

describe('P15-A18 independent expected-cost oracle agreement', () => {
  test('activity suite fixture agrees with independent BigInt rational oracle', () => {
    const scenario = loadJsonFixture('scenarios.activities.illustrative.v1.json') as {
      events: unknown[];
    };
    const events = scenario.events.map((raw) => validateUsageEvent(raw));
    const oracleEvents: OracleEvent[] = events.map((event) => ({
      operationKey: event.operationKey,
      provider: event.provider,
      capability: event.capability,
      actualModel: event.actualModel,
      status: event.status,
      upstreamAttempted: event.upstreamAttempted,
      usage: event.usage,
      cacheHit: event.cacheHit,
      replayOf: event.replayOf,
    }));
    const expected = oracleForEvents(oracleFixture, oracleEvents);
    expect(expected.length).toBe(events.length);
    for (let index = 0; index < events.length; index += 1) {
      const actual = priceUsageEvent(events[index], fixture);
      const expectedMicroUnits = expected[index].microUnits;
      if (expectedMicroUnits === null) {
        expect(actual.outcome.kind).not.toBe('PRICED');
      } else {
        expect(actual.outcome.kind).toBe('PRICED');
        if (actual.outcome.kind === 'PRICED') {
          expect(actual.outcome.costMicroUnits).toBe(expectedMicroUnits);
        }
      }
    }
  });

  test('oracle computes exact fractional rates with HALF_UP agreement', () => {
    const oracleCost = oracleEventMicroUnits(oracleFixture, {
      operationKey: 'oracle:fraction',
      provider: 'google',
      capability: 'live',
      actualModel: 'synthetic-live-v1',
      status: 'succeeded',
      upstreamAttempted: true,
      usage: { liveInputAudioMs: 1, liveOutputAudioMs: 1 },
    });
    // 1/60000 + 2/60000 = 3/60000 USD = 50 micro-units
    expect(oracleCost ?? 0n).toBe(50n);
    const priced = priceUsageEvent(
      validateUsageEvent({
        operationKey: 'oracle:fraction',
        provider: 'google',
        capability: 'live',
        actualModel: 'synthetic-live-v1',
        status: 'succeeded',
        upstreamAttempted: true,
        usage: { liveInputAudioMs: 1, liveOutputAudioMs: 1 },
      }),
      fixture,
    );
    expect(priced.outcome).toMatchObject({ kind: 'PRICED', costMicroUnits: 50n });
  });
});
