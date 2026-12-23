import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, test } from 'bun:test';
import {
  oracleEventMicroUnits,
  oracleForEvents,
  oracleSimulate,
  loadOracleFixture,
  type OracleEvent,
} from '../../../scripts/validation/cost/oracle';
import {
  priceUsageEvent,
  validateUsageEvent,
} from '../../../scripts/validation/cost/calculator';
import {
  loadIllustrativeFixture,
  simulateCost,
} from '../../../scripts/validation/cost/simulation';
import { runCli } from '../../../scripts/validation/cost/run';
import { loadJsonFixture } from './helpers/fixtures';

const fixture = loadIllustrativeFixture();
const oracleFixture = loadOracleFixture(
  resolve(import.meta.dir, 'fixtures/pricing.illustrative.v1.json'),
);

function toOracleEvents(rawEvents: unknown[]): OracleEvent[] {
  return rawEvents.map((raw) => {
    const event = validateUsageEvent(raw);
    return {
      operationKey: event.operationKey,
      correlationKey: event.correlationKey,
      provider: event.provider,
      capability: event.capability,
      actualModel: event.actualModel,
      status: event.status,
      upstreamAttempted: event.upstreamAttempted,
      usage: event.usage,
      usageComplete: event.usageComplete,
      cacheHit: event.cacheHit,
      replayOf: event.replayOf,
      retryOf: event.retryOf,
      activityType: event.activityType,
      studentRef: event.studentRef,
      classRef: event.classRef,
      cohort: event.cohort,
    };
  });
}

function assertExactAgreement(
  rawEvents: unknown[],
  budget?: Parameters<typeof simulateCost>[0]['budget'],
) {
  const events = rawEvents.map((raw) => validateUsageEvent(raw));
  const oracleEvents = toOracleEvents(rawEvents);
  const expected = oracleForEvents(oracleFixture, oracleEvents);
  expect(expected.length).toBe(events.length);
  for (let index = 0; index < events.length; index += 1) {
    const actual = priceUsageEvent(events[index], fixture);
    const target = expected[index];
    if (target.status === 'priced' && target.microUnits !== null) {
      expect(actual.outcome).toMatchObject({
        kind: 'PRICED',
        costMicroUnits: target.microUnits,
      });
    } else if (target.status === 'unconfigured') {
      expect(actual.outcome).toMatchObject({
        kind: 'UNCONFIGURED',
        reason: target.reason,
      });
    } else {
      expect(actual.outcome).toMatchObject({
        kind: 'NOT_CHARGED',
        reason: target.reason,
      });
    }
  }
  const simulated = simulateCost({ events, fixture, budget });
  const oracleSim = oracleSimulate(
    oracleFixture,
    oracleEvents,
    budget === null || budget === undefined
      ? null
      : {
          currency: budget.currency,
          limitMicroUnits: budget.limitMicroUnits.toString(),
          onExceed: budget.onExceed,
          blockOnUnknownCost: budget.blockOnUnknownCost,
        },
  );
  expect(simulated.totals.pricedMicroUnits).toBe(oracleSim.pricedMicroUnits);
  expect(simulated.totals.unconfiguredEvents).toBe(
    oracleSim.unconfiguredEvents,
  );
  expect(simulated.totals.notChargedEvents).toBe(oracleSim.notChargedEvents);
  expect(simulated.totals.cacheHits).toBe(oracleSim.cacheHits);
  expect(simulated.totals.replaysSkipped).toBe(oracleSim.replaysSkipped);
  expect(simulated.totals.retries).toBe(oracleSim.retries);
  expect(simulated.totals.blockedEvents).toBe(oracleSim.blockedEvents);
  expect(simulated.totals.blockedUnconfiguredEvents).toBe(
    oracleSim.blockedUnconfiguredEvents,
  );
  expect(simulated.totals.preventedMicroUnits).toBe(
    oracleSim.preventedMicroUnits,
  );
  expect(simulated.budget?.exceeded ?? false).toBe(oracleSim.exceeded);
  expect(simulated.events.map((entry) => entry.outcome.kind)).toEqual(
    oracleSim.events.map((entry) =>
      entry.status === 'priced'
        ? 'PRICED'
        : entry.status === 'unconfigured'
          ? 'UNCONFIGURED'
          : 'NOT_CHARGED',
    ),
  );
  const actualReasons: string[] = simulated.events.map((entry) =>
    entry.outcome.kind === 'PRICED'
      ? 'provider_generation'
      : entry.outcome.reason,
  );
  const oracleReasons: string[] = oracleSim.events.map((entry) => entry.reason);
  expect(actualReasons).toEqual(oracleReasons);
  simulated.events.forEach((entry, index) => {
    const outcome = entry.outcome;
    const target = oracleSim.events[index];
    if (outcome.kind === 'PRICED' && target.status === 'priced') {
      expect(outcome.costMicroUnits).toBe(target.microUnits!);
    }
  });
}

describe('P15-A18 independent expected-cost oracle agreement', () => {
  test('activity suite agrees with independent BigInt rational oracle on exact outcomes and reasons', () => {
    const scenario = loadJsonFixture(
      'scenarios.activities.illustrative.v1.json',
    ) as { events: unknown[] };
    assertExactAgreement(scenario.events);
  });

  test('cohort suite agrees with independent oracle including budget, blocked and missing usage', () => {
    const scenario = loadJsonFixture(
      'scenarios.cohort.illustrative.v1.json',
    ) as {
      events: unknown[];
      budget: {
        currency: string;
        limitMicroUnits: string;
        onExceed: 'block' | 'warn';
      };
    };
    assertExactAgreement(scenario.events, {
      currency: scenario.budget.currency,
      limitMicroUnits: BigInt(scenario.budget.limitMicroUnits),
      onExceed: scenario.budget.onExceed,
    });
  });

  test('oracle computes exact fractional rates with HALF_UP agreement', () => {
    const oracleCost = oracleEventMicroUnits(oracleFixture, {
      operationKey: 'oracle:fraction',
      provider: 'google',
      capability: 'live',
      actualModel: 'synthetic-live-v1',
      status: 'succeeded',
      upstreamAttempted: true,
      usage: {
        liveInputAudioMs: 1,
        liveOutputAudioMs: 1,
        inputTokens: 1,
        outputTokens: 1,
        requests: 1,
      },
    });
    // 1/60000 + 2/60000 + 5/1e6 + 15/1e6 + 1/1000 = 1070 micro-units
    expect(oracleCost).toBe(1070n);
    const priced = priceUsageEvent(
      validateUsageEvent({
        operationKey: 'oracle:fraction',
        provider: 'google',
        capability: 'live',
        actualModel: 'synthetic-live-v1',
        status: 'succeeded',
        upstreamAttempted: true,
        usage: {
          liveInputAudioMs: 1,
          liveOutputAudioMs: 1,
          inputTokens: 1,
          outputTokens: 1,
          requests: 1,
        },
      }),
      fixture,
    );
    expect(priced.outcome).toMatchObject({
      kind: 'PRICED',
      costMicroUnits: 1070n,
    });
  });

  test('randomized differential cases agree on exact PRICED/UNCONFIGURED/NOT_CHARGED reasons', () => {
    // Deterministic LCG over small integer volumes, zero and fractional edge counts.
    let seed = 0x5eed1234;
    const next = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 0x1_0000_0000;
    };
    const pick = <T>(values: readonly T[]): T =>
      values[Math.floor(next() * values.length)] ?? values[0];
    const rawEvents: unknown[] = [];
    for (let index = 0; index < 80; index += 1) {
      const capability = pick([
        'live',
        'evaluator',
        'speech_assessment',
        'tts',
        'vocab_feedback',
      ] as const);
      const modelByCapability = {
        live: 'synthetic-live-v1',
        evaluator: 'synthetic-evaluator-v1',
        speech_assessment: 'synthetic-speech-v1',
        tts: 'synthetic-tts-v1',
        vocab_feedback: 'synthetic-evaluator-v1',
      } as const;
      const provider = capability === 'speech_assessment' ? 'azure' : 'google';
      const usageByCapability = {
        live: {
          liveInputAudioMs: Math.floor(next() * 500),
          liveOutputAudioMs: Math.floor(next() * 500),
          inputTokens: 0,
          outputTokens: 0,
          requests: 1,
        },
        evaluator: {
          inputTokens: Math.floor(next() * 300),
          outputTokens: Math.floor(next() * 100),
          requests: 1,
        },
        speech_assessment: {
          audioDurationMs: Math.floor(next() * 1000),
          requests: 1,
        },
        tts: { ttsCharacters: Math.floor(next() * 60), requests: 1 },
        vocab_feedback: {
          inputTokens: Math.floor(next() * 300),
          outputTokens: Math.floor(next() * 100),
        },
      } as const;
      const status = pick(['succeeded', 'failed', 'uncertain'] as const);
      const upstreamAttempted = pick([true, true, true, false, null] as const);
      const usage = next() < 0.12 ? null : usageByCapability[capability];
      const operationKey = `rnd:op:${index}`;
      const base = {
        operationKey,
        correlationKey: `rnd:corr:${index % 7}`,
        provider,
        capability,
        actualModel:
          next() < 0.1 ? 'unpinned-model' : modelByCapability[capability],
        status,
        upstreamAttempted,
        usage,
        cacheHit: next() < 0.1 ? true : undefined,
        replayOf: index > 0 && next() < 0.1 ? `rnd:op:${index - 1}` : undefined,
        retryOf: index > 0 && next() < 0.1 ? `rnd:op:${index - 1}` : undefined,
        activityType: pick([
          'meet_the_guest',
          'catch_the_point',
          'language_boost',
          'learning_tts',
          'speech_assessment',
        ] as const),
        studentRef: 'STU-001',
        classRef: 'CLS-A',
        cohort: 'PILOT-SYNTHETIC',
      };
      rawEvents.push(
        Object.fromEntries(
          Object.entries(base).filter(([, value]) => value !== undefined),
        ),
      );
    }
    const events = rawEvents.map((raw) => validateUsageEvent(raw));
    const oracleEvents = toOracleEvents(rawEvents);
    const expected = oracleForEvents(oracleFixture, oracleEvents);
    for (let index = 0; index < events.length; index += 1) {
      const actual = priceUsageEvent(events[index], fixture);
      const target = expected[index];
      expect(actual.outcome.kind).toBe(
        target.status === 'priced'
          ? 'PRICED'
          : target.status === 'unconfigured'
            ? 'UNCONFIGURED'
            : 'NOT_CHARGED',
      );
      expect(
        actual.outcome.kind === 'PRICED'
          ? 'provider_generation'
          : actual.outcome.reason,
      ).toBe(target.reason);
      if (actual.outcome.kind === 'PRICED' && target.microUnits !== null) {
        expect(actual.outcome.costMicroUnits).toBe(target.microUnits);
      }
    }
    const simulated = simulateCost({ events, fixture });
    const oracleSim = oracleSimulate(oracleFixture, oracleEvents, null);
    expect(simulated.totals.pricedMicroUnits).toBe(oracleSim.pricedMicroUnits);
    expect(simulated.totals.unconfiguredEvents).toBe(
      oracleSim.unconfiguredEvents,
    );
    expect(simulated.totals.notChargedEvents).toBe(oracleSim.notChargedEvents);
  });
});

describe('P15-A19 full CLI report hygiene with external scenario file', () => {
  test('CLI --scenario rejects injected PII/credential markers from an external JSON file', () => {
    const dir = mkdtempSync(join(tmpdir(), 'h2-hygiene-'));
    try {
      const scenarioPath = join(dir, 'injected.json');
      const scenario = loadJsonFixture(
        'scenarios.activities.illustrative.v1.json',
      ) as Record<string, unknown>;
      writeFileSync(
        scenarioPath,
        JSON.stringify({
          ...scenario,
          description: 'student@example.com api_key=abc',
        }),
      );
      expect(() => runCli(['--json', '--scenario', scenarioPath])).toThrow();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
