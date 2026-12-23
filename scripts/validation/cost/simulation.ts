import { resolve } from 'node:path';
import {
  assertPricingCurrencies,
  priceUsageEvent,
  UsageValidationError,
} from './calculator';
import { loadPricingFixture } from './pricing';
import type {
  BudgetPolicy,
  EventCostResult,
  PricingFixture,
  UsageEvent,
} from './types';

export interface SimulationInput {
  events: UsageEvent[];
  fixture: PricingFixture;
  budget?: BudgetPolicy | null;
  mode?: 'illustrative' | 'actual';
}

function addMicroUnits(
  target: Record<string, bigint>,
  key: string | null,
  amount: bigint,
): void {
  if (key === null || amount === 0n) return;
  target[key] = (target[key] ?? 0n) + amount;
}

function emptyTotals() {
  return {
    pricedMicroUnits: 0n,
    unconfiguredEvents: 0,
    notChargedEvents: 0,
    cacheHits: 0,
    replaysSkipped: 0,
    retries: 0,
    blockedEvents: 0,
    blockedUnconfiguredEvents: 0,
    preventedMicroUnits: 0n,
    byActivity: {} as Record<string, bigint>,
    byProvider: {} as Record<string, bigint>,
    byStudent: {} as Record<string, bigint>,
    byClass: {} as Record<string, bigint>,
    byCohort: {} as Record<string, bigint>,
  };
}

/**
 * Runs a deterministic simulation over usage events. A `block` budget stops
 * subsequent potentially chargeable events before they are priced, so excess
 * simulated usage is prevented rather than merely reported.
 */
export function simulateCost(input: SimulationInput) {
  const { events, fixture, budget = null, mode = 'illustrative' } = input;
  if (budget !== null) {
    assertPricingCurrencies(fixture, budget.currency);
    if (budget.limitMicroUnits < 0n) {
      throw new UsageValidationError(
        'budget.limitMicroUnits must be non-negative',
      );
    }
  }
  const blockOnUnknownCost = budget?.blockOnUnknownCost === true;

  const totals = emptyTotals();
  const results: EventCostResult[] = [];
  // Replay identity is operationKey only (plus explicit replayOf); never correlationKey.
  const seenOperationKeys = new Set<string>();
  let budgetExceeded = false;
  let blocked = false;

  for (const rawEvent of events) {
    const event = rawEvent;
    const priced = priceUsageEvent(event, fixture, {
      mode,
      knownReplays: seenOperationKeys,
    });
    const finalResult: EventCostResult = priced;
    if (!priced.replay) {
      seenOperationKeys.add(event.operationKey);
    }
    if (finalResult.retryOf !== null) totals.retries += 1;

    const unknownCost =
      finalResult.outcome.kind === 'UNCONFIGURED' &&
      finalResult.outcome.attempted;
    const isChargeable =
      finalResult.outcome.kind === 'PRICED' ||
      (unknownCost && blockOnUnknownCost);
    const unknownCostAtLimit =
      budget !== null &&
      blockOnUnknownCost &&
      unknownCost &&
      totals.pricedMicroUnits >= budget.limitMicroUnits;

    if (
      budget !== null &&
      budget.onExceed === 'block' &&
      !priced.replay &&
      finalResult.outcome.kind !== 'NOT_CHARGED' &&
      isChargeable &&
      (blocked || budgetExceeded || unknownCostAtLimit)
    ) {
      blocked = true;
      totals.blockedEvents += 1;
      if (unknownCost) totals.blockedUnconfiguredEvents += 1;
      if (finalResult.outcome.kind === 'PRICED') {
        totals.preventedMicroUnits += finalResult.outcome.costMicroUnits;
      }
      results.push({
        ...finalResult,
        blockedByBudget: true,
        blockedOutcome: finalResult.outcome,
        outcome: { kind: 'NOT_CHARGED', reason: 'local_rejection' },
      });
      continue;
    }

    results.push(finalResult);
    if (finalResult.outcome.kind === 'PRICED') {
      const amount = finalResult.outcome.costMicroUnits;
      totals.pricedMicroUnits += amount;
      addMicroUnits(totals.byActivity, finalResult.activityType, amount);
      addMicroUnits(totals.byProvider, event.provider, amount);
      addMicroUnits(totals.byStudent, finalResult.studentRef, amount);
      addMicroUnits(totals.byClass, finalResult.classRef, amount);
      addMicroUnits(totals.byCohort, finalResult.cohort, amount);
    } else if (finalResult.outcome.kind === 'UNCONFIGURED') {
      totals.unconfiguredEvents += 1;
    } else {
      totals.notChargedEvents += 1;
      if (finalResult.outcome.reason === 'cache_hit') totals.cacheHits += 1;
      if (finalResult.outcome.reason === 'replay') {
        totals.replaysSkipped += 1;
      }
    }
    if (budget !== null && !budgetExceeded) {
      if (totals.pricedMicroUnits > budget.limitMicroUnits) {
        budgetExceeded = true;
      } else if (
        blockOnUnknownCost &&
        unknownCost &&
        totals.pricedMicroUnits >= budget.limitMicroUnits
      ) {
        // When cost is unknown, block/warn conservatively as soon as the known
        // spend reaches the ceiling so unknown-cost calls cannot run unbounded.
        budgetExceeded = true;
      }
    }
  }

  return {
    events: results,
    totals,
    currency: fixture.currency,
    pricingFixtureId: fixture.fixtureId,
    actualPricingStatus: 'UNCONFIGURED' as const,
    budget:
      budget === null
        ? null
        : {
            limitMicroUnits: budget.limitMicroUnits.toString(),
            onExceed: budget.onExceed,
            exceeded: budgetExceeded,
            blockOnUnknownCost,
          },
  };
}

export interface SerializedTotals {
  pricedMicroUnits: string;
  unconfiguredEvents: number;
  notChargedEvents: number;
  cacheHits: number;
  replaysSkipped: number;
  retries: number;
  blockedEvents: number;
  blockedUnconfiguredEvents: number;
  preventedMicroUnits: string;
  byActivity: Record<string, string>;
  byProvider: Record<string, string>;
  byStudent: Record<string, string>;
  byClass: Record<string, string>;
  byCohort: Record<string, string>;
}

export interface SerializedSimulation {
  events: EventCostResult[];
  totals: SerializedTotals;
  currency: string;
  pricingFixtureId: string;
  actualPricingStatus: 'UNCONFIGURED';
  budget: {
    limitMicroUnits: string;
    onExceed: 'block' | 'warn';
    exceeded: boolean;
    blockOnUnknownCost: boolean;
  } | null;
}

export function serializeSimulation(
  result: ReturnType<typeof simulateCost>,
): SerializedSimulation {
  const totals = result.totals;
  const serializeMap = (map: Record<string, bigint>): Record<string, string> =>
    Object.fromEntries(
      Object.entries(map).map(([key, value]) => [key, value.toString()]),
    );
  return {
    ...result,
    totals: {
      pricedMicroUnits: totals.pricedMicroUnits.toString(),
      unconfiguredEvents: totals.unconfiguredEvents,
      notChargedEvents: totals.notChargedEvents,
      cacheHits: totals.cacheHits,
      replaysSkipped: totals.replaysSkipped,
      retries: totals.retries,
      blockedEvents: totals.blockedEvents,
      blockedUnconfiguredEvents: totals.blockedUnconfiguredEvents,
      preventedMicroUnits: totals.preventedMicroUnits.toString(),
      byActivity: serializeMap(totals.byActivity),
      byProvider: serializeMap(totals.byProvider),
      byStudent: serializeMap(totals.byStudent),
      byClass: serializeMap(totals.byClass),
      byCohort: serializeMap(totals.byCohort),
    },
  };
}

export const ILLUSTRATIVE_FIXTURE_PATH = resolve(
  import.meta.dir,
  '../../../tests/validation/cost/fixtures/pricing.illustrative.v1.json',
);

export function loadIllustrativeFixture() {
  return loadPricingFixture(ILLUSTRATIVE_FIXTURE_PATH);
}
