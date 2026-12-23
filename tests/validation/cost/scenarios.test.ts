import { describe, expect, test } from 'bun:test';
import {
  loadJsonFixture,
} from './helpers/fixtures';
import { runScenario } from '../../../scripts/validation/cost/scenarios';
import { serializeSimulation, simulateCost } from '../../../scripts/validation/cost/simulation';
import { validateUsageEvent } from '../../../scripts/validation/cost/calculator';
import { loadIllustrativeFixture } from '../../../scripts/validation/cost/simulation';

const fixture = loadIllustrativeFixture();

describe('P15-A14, A15 scenario simulations', () => {
  test('per-activity scenario produces deterministic illustrative micro-unit totals', () => {
    const scenario = loadJsonFixture('scenarios.activities.illustrative.v1.json');
    const first = runScenario(scenario);
    const second = runScenario(scenario);
    expect(serializeSimulation(second)).toEqual(serializeSimulation(first));
    expect(first.actualPricingStatus).toBe('UNCONFIGURED');
    expect(first.pricingFixtureId).toBe('illustrative-synthetic-rates-v1');
    expect(first.totals.cacheHits).toBe(1);
    expect(BigInt(first.totals.pricedMicroUnits)).toBeGreaterThan(0n);
    expect(Object.keys(first.totals.byActivity).sort()).toEqual([
      'catch_the_point',
      'language_boost',
      'learning_tts',
      'meet_the_guest',
    ]);
  });

  test('per-student, per-class and cohort scenario enforces budget cap and marks missing usage', () => {
    const scenario = loadJsonFixture('scenarios.cohort.illustrative.v1.json');
    const result = runScenario(scenario);
    expect(result.budget?.exceeded).toBe(true);
    expect(result.totals.blockedEvents).toBeGreaterThan(0);
    expect(result.totals.cacheHits).toBe(1);
    expect(result.totals.replaysSkipped).toBe(1);
    expect(result.totals.retries).toBe(1);
    expect(result.totals.unconfiguredEvents).toBe(0);
    expect(Object.keys(result.totals.byStudent)).toEqual([
      'STU-001',
      'STU-002',
      'STU-003',
      'STU-004',
    ]);
    expect(Object.keys(result.totals.byClass)).toEqual(['CLS-A', 'CLS-B']);
    expect(result.totals.byCohort['PILOT-SYNTHETIC']).toBe(
      result.totals.pricedMicroUnits,
    );
    expect(result.totals.blockedEvents).toBe(2);
    expect(BigInt(result.totals.preventedMicroUnits)).toBeGreaterThan(0n);
  });

  test('cross-domain J6-05..J6-10: deterministic synthetic conversation -> cost, cache, cap, hygiene, oracle', () => {
    const events = [
      validateUsageEvent({
        operationKey: 'j6:conversation:live',
        provider: 'google',
        capability: 'live',
        actualModel: 'synthetic-live-v1',
        status: 'succeeded',
        upstreamAttempted: true,
        usage: { liveInputAudioMs: 60000, liveOutputAudioMs: 30000, inputTokens: 500, outputTokens: 250, requests: 1 },
        activityType: 'meet_the_guest',
        studentRef: 'STU-SYNTH',
        classRef: 'CLS-SYNTH',
        cohort: 'PILOT-SYNTHETIC',
      }),
      validateUsageEvent({
        operationKey: 'j6:conversation:speech',
        provider: 'azure',
        capability: 'speech_assessment',
        actualModel: 'synthetic-speech-v1',
        status: 'succeeded',
        upstreamAttempted: true,
        usage: { audioDurationMs: 60000, requests: 1 },
        activityType: 'meet_the_guest',
        studentRef: 'STU-SYNTH',
      }),
      validateUsageEvent({
        operationKey: 'j6:conversation:evaluator',
        provider: 'google',
        capability: 'evaluator',
        actualModel: 'synthetic-evaluator-v1',
        status: 'succeeded',
        upstreamAttempted: true,
        usage: { inputTokens: 2000, outputTokens: 400, requests: 1 },
        activityType: 'meet_the_guest',
        studentRef: 'STU-SYNTH',
      }),
    ];
    const result = simulateCost({
      events,
      fixture,
      budget: { currency: 'USD', limitMicroUnits: 50_000_000n, onExceed: 'block' },
    });
    const serialized = JSON.stringify(
      serializeSimulation(result),
      (_key, value) => (typeof value === 'bigint' ? value.toString() : value),
    );
    expect(serialized).not.toMatch(/@|transcript|api[_-]?key|Bearer/i);
    expect(result.totals.unconfiguredEvents).toBe(0);
    expect(result.totals.pricedMicroUnits).toBeGreaterThan(0n);
    expect(BigInt(result.budget?.limitMicroUnits ?? '0')).toBeGreaterThanOrEqual(
      result.totals.pricedMicroUnits,
    );
    const liveAndEvaluator = result.events.filter(
      (entry) => entry.operationKey.includes('live') || entry.operationKey.includes('evaluator'),
    );
    expect(liveAndEvaluator.every((entry) => entry.outcome.kind === 'PRICED')).toBe(true);
  });
});
