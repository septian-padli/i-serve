import { describe, expect, test } from 'bun:test';
import { loadJsonFixture } from './helpers/fixtures';
import {
  parseScenarioFile,
  runScenario,
} from '../../../scripts/validation/cost/scenarios';
import {
  serializeSimulation,
  simulateCost,
} from '../../../scripts/validation/cost/simulation';
import { validateUsageEvent } from '../../../scripts/validation/cost/calculator';
import { loadIllustrativeFixture } from '../../../scripts/validation/cost/simulation';
import { assertReportHygiene } from '../../../scripts/validation/cost/run';

const fixture = loadIllustrativeFixture();

describe('P15-A14, A15 scenario simulations', () => {
  test('per-activity scenario covers all five activity types deterministically', () => {
    const scenario = loadJsonFixture(
      'scenarios.activities.illustrative.v1.json',
    );
    const first = runScenario(scenario);
    const second = runScenario(scenario);
    expect(serializeSimulation(second)).toEqual(serializeSimulation(first));
    expect(first.actualPricingStatus).toBe('UNCONFIGURED');
    expect(first.pricingFixtureId).toBe('illustrative-synthetic-rates-v1');
    expect(first.totals.cacheHits).toBe(1);
    expect(first.totals.replaysSkipped).toBe(0);
    expect(BigInt(first.totals.pricedMicroUnits)).toBe(39066200n);
    expect(Object.keys(first.totals.byActivity).sort()).toEqual([
      'catch_the_point',
      'language_boost',
      'learning_tts',
      'meet_the_guest',
      'speech_assessment',
    ]);
    // Shared correlationKey on meet_the_guest live/speech/evaluator does not suppress charges.
    const parsed = parseScenarioFile(scenario);
    const sharedCorr = parsed.events.filter(
      (entry) => entry.correlationKey === 'act:meet_the_guest:session:1',
    );
    expect(sharedCorr.length).toBe(3);
    expect(first.totals.byActivity.meet_the_guest).toBe(24035000n);
  });

  test('per-student, per-class and cohort scenario enforces budget cap and keeps missing usage visible', () => {
    const scenario = loadJsonFixture('scenarios.cohort.illustrative.v1.json');
    const result = runScenario(scenario);
    expect(result.budget?.exceeded).toBe(true);
    expect(result.totals.blockedEvents).toBe(1);
    expect(result.totals.blockedUnconfiguredEvents).toBe(0);
    expect(result.totals.cacheHits).toBe(1);
    expect(result.totals.replaysSkipped).toBe(1);
    expect(result.totals.retries).toBe(1);
    expect(result.totals.unconfiguredEvents).toBe(1);
    expect(result.totals.pricedMicroUnits).toBe(92280117n);
    expect(result.totals.preventedMicroUnits).toBe(15000n);
    expect(
      result.events.find(
        (entry) => entry.operationKey === 'pilot:s4:unreported',
      )?.outcome,
    ).toMatchObject({
      kind: 'UNCONFIGURED',
      reason: 'missing_usage',
    });
    expect(
      result.events.find(
        (entry) => entry.operationKey === 'pilot:s3:evaluator:retry1',
      )?.outcome,
    ).toMatchObject({
      kind: 'PRICED',
      costMicroUnits: 8200n,
      chargeClass: 'upstream_attempt',
    });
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
    expect(result.assumptions.join(' ')).toContain('80000000');
    expect(result.assumptions.join(' ')).not.toContain('400000');
  });

  test('scenario schema is strict and rejects unknown fields, negative limits and PII markers', () => {
    const scenario = loadJsonFixture(
      'scenarios.cohort.illustrative.v1.json',
    ) as Record<string, unknown>;
    expect(() =>
      parseScenarioFile({ ...scenario, extra: 'unexpected' }),
    ).toThrow();
    expect(() =>
      parseScenarioFile({
        ...scenario,
        budget: { currency: 'USD', limitMicroUnits: '-1', onExceed: 'block' },
      }),
    ).toThrow();
    expect(() =>
      parseScenarioFile({ ...scenario, description: 'email user@example.com' }),
    ).toThrow();
    expect(() =>
      parseScenarioFile({ ...scenario, assumptions: ['password=secret'] }),
    ).toThrow();
    expect(() =>
      parseScenarioFile({
        ...scenario,
        assumptions: ['Bearer secret-token=xyz'],
      }),
    ).toThrow();
  });

  test('cross-domain J6-05..J6-10: deterministic synthetic conversation -> cost, cache, cap, hygiene, oracle', () => {
    const events = [
      validateUsageEvent({
        operationKey: 'conv:live:1',
        correlationKey: 'corr:conv:1',
        provider: 'google',
        capability: 'live',
        actualModel: 'synthetic-live-v1',
        status: 'succeeded',
        upstreamAttempted: true,
        usage: {
          liveInputAudioMs: 1000,
          liveOutputAudioMs: 500,
          inputTokens: 100,
          outputTokens: 50,
          requests: 1,
        },
        activityType: 'meet_the_guest',
        studentRef: 'STU-001',
        classRef: 'CLS-A',
        cohort: 'PILOT-SYNTHETIC',
      }),
      validateUsageEvent({
        operationKey: 'conv:speech:1',
        correlationKey: 'corr:conv:1',
        provider: 'azure',
        capability: 'speech_assessment',
        actualModel: 'synthetic-speech-v1',
        status: 'succeeded',
        upstreamAttempted: true,
        usage: { audioDurationMs: 15000, requests: 1 },
        activityType: 'meet_the_guest',
        studentRef: 'STU-001',
        classRef: 'CLS-A',
        cohort: 'PILOT-SYNTHETIC',
      }),
      validateUsageEvent({
        operationKey: 'conv:evaluator:1',
        correlationKey: 'corr:conv:1',
        provider: 'google',
        capability: 'evaluator',
        actualModel: 'synthetic-evaluator-v1',
        status: 'succeeded',
        upstreamAttempted: true,
        usage: { inputTokens: 1000, outputTokens: 200, requests: 1 },
        activityType: 'meet_the_guest',
        studentRef: 'STU-001',
        classRef: 'CLS-A',
        cohort: 'PILOT-SYNTHETIC',
      }),
    ];
    const result = simulateCost({
      events,
      fixture,
      budget: { currency: 'USD', limitMicroUnits: 1000000n, onExceed: 'block' },
    });
    const serialized = JSON.stringify(
      serializeSimulation(result),
      (_key, value) => (typeof value === 'bigint' ? value.toString() : value),
    );
    assertReportHygiene(serialized);
    expect(result.totals.unconfiguredEvents).toBe(0);
    expect(result.totals.replaysSkipped).toBe(0);
    expect(result.totals.pricedMicroUnits).toBeGreaterThan(0n);
    expect(
      result.events.every(
        (entry) =>
          entry.outcome.kind === 'PRICED' ||
          (entry.outcome.kind === 'NOT_CHARGED' &&
            entry.outcome.reason === 'local_rejection' &&
            entry.blockedByBudget),
      ),
    ).toBe(true);
  });
});
