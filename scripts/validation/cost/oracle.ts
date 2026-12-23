import { readFileSync } from 'node:fs';

/**
 * Independent expected-cost oracle for P15-A18.
 * Deliberately does not import calculator.ts, pricing.ts or simulation.ts:
 * it reads the raw versioned fixture JSON and computes exact rational
 * micro-units from scratch using a fraction reduction and integer HALF_UP
 * rounding helper, then replays dedupe/budget rules independently.
 */
export interface OracleFixture {
  fixtureId: string;
  version: number;
  currency: string;
  rates: Array<{
    provider: string;
    capability: string;
    model: string;
    units: Record<string, { numerator: string; denominator: string }>;
  }>;
}

export interface OracleEvent {
  operationKey: string;
  correlationKey?: string;
  provider: string;
  capability: string;
  actualModel: string | null;
  status: 'started' | 'succeeded' | 'failed' | 'uncertain';
  upstreamAttempted: boolean | null;
  usage: Record<string, number> | null;
  usageComplete?: boolean;
  cacheHit?: boolean;
  replayOf?: string;
  retryOf?: string;
  activityType?: string;
  studentRef?: string;
  classRef?: string;
  cohort?: string;
}

export interface OracleResult {
  operationKey: string;
  microUnits: bigint | null;
  status: 'priced' | 'unconfigured' | 'not_charged';
  reason: string;
}

export interface OracleBudget {
  currency: string;
  limitMicroUnits: string;
  onExceed: 'block' | 'warn';
  blockOnUnknownCost?: boolean;
}

export interface OracleSimulationResult {
  events: OracleResult[];
  pricedMicroUnits: bigint;
  unconfiguredEvents: number;
  notChargedEvents: number;
  cacheHits: number;
  replaysSkipped: number;
  retries: number;
  blockedEvents: number;
  blockedUnconfiguredEvents: number;
  preventedMicroUnits: bigint;
  exceeded: boolean;
}

function gcd(a: bigint, b: bigint): bigint {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y !== 0n) {
    const remainder = x % y;
    x = y;
    y = remainder;
  }
  return x === 0n ? 1n : x;
}

function halfUp(numerator: bigint, denominator: bigint): bigint {
  const divisor = gcd(numerator, denominator);
  const n = numerator / divisor;
  const d = denominator / divisor;
  if (n >= 0n) return (2n * n + d) / (2n * d);
  return -((2n * -n + d) / (2n * d));
}

export function loadOracleFixture(path: string): OracleFixture {
  return JSON.parse(readFileSync(path, 'utf8')) as OracleFixture;
}

/** Sums all unit rates first, then multiplies by 1_000_000 with one HALF_UP rounding. */
export function oracleEventMicroUnits(
  fixture: OracleFixture,
  event: OracleEvent,
): bigint | null {
  if (event.cacheHit === true || event.replayOf !== undefined) return null;
  if (event.upstreamAttempted === false || event.status === 'started')
    return null;
  if (event.usageComplete === false || event.usage === null) return null;

  const entry = fixture.rates.find(
    (rate) =>
      rate.provider === event.provider &&
      rate.capability === event.capability &&
      rate.model === event.actualModel,
  );
  if (entry === undefined) return null;

  const declaredUnits = Object.keys(entry.units);
  if (declaredUnits.some((unit) => event.usage?.[unit] === undefined))
    return null;

  let sumNum = 0n;
  let sumDen = 1n;
  for (const [unit, count] of Object.entries(event.usage)) {
    const rate = entry.units[unit];
    if (rate === undefined) {
      throw new Error(`oracle: unsupported unit ${unit}`);
    }
    // Add (count * rate.numerator / rate.denominator) to the running fraction.
    const addNum = BigInt(count) * BigInt(rate.numerator);
    const addDen = BigInt(rate.denominator);
    sumNum = sumNum * addDen + addNum * sumDen;
    sumDen *= addDen;
  }
  return halfUp(sumNum * 1_000_000n, sumDen);
}

export function oracleForEvents(
  fixture: OracleFixture,
  events: OracleEvent[],
): OracleResult[] {
  return events.map((event) => {
    const microUnits = oracleEventMicroUnits(fixture, event);
    const reason =
      event.replayOf !== undefined
        ? 'replay'
        : event.cacheHit === true
          ? 'cache_hit'
          : event.upstreamAttempted === false
            ? 'local_rejection'
            : event.status === 'started'
              ? 'in_flight_usage'
              : event.usageComplete === false || event.usage === null
                ? 'missing_usage'
                : !fixture.rates.some(
                      (rate) =>
                        rate.provider === event.provider &&
                        rate.capability === event.capability &&
                        rate.model === event.actualModel,
                    )
                  ? 'missing_pricing_for_tuple'
                  : microUnits !== null
                    ? 'provider_generation'
                    : 'incomplete_usage';
    return {
      operationKey: event.operationKey,
      microUnits,
      status:
        microUnits !== null
          ? 'priced'
          : reason === 'replay' ||
              reason === 'cache_hit' ||
              reason === 'local_rejection'
            ? 'not_charged'
            : 'unconfigured',
      reason,
    };
  });
}

/**
 * Independent full-simulation oracle: replays operationKey dedupe, cache hits,
 * local rejection, blocking budget and all totals from raw fixture data.
 */
export function oracleSimulate(
  fixture: OracleFixture,
  events: OracleEvent[],
  budget: OracleBudget | null = null,
): OracleSimulationResult {
  const seen = new Set<string>();
  const out: OracleResult[] = [];
  let pricedMicroUnits = 0n;
  let unconfiguredEvents = 0;
  let notChargedEvents = 0;
  let cacheHits = 0;
  let replaysSkipped = 0;
  let retries = 0;
  let blockedEvents = 0;
  let blockedUnconfiguredEvents = 0;
  let preventedMicroUnits = 0n;
  let exceeded = false;
  let blocked = false;
  const blockOnUnknownCost = budget?.blockOnUnknownCost === true;
  const limit = budget === null ? null : BigInt(budget.limitMicroUnits);

  for (const event of events) {
    if (event.retryOf !== undefined) retries += 1;
    const isReplay =
      event.replayOf !== undefined || seen.has(event.operationKey);
    if (!isReplay) seen.add(event.operationKey);
    const base = oracleForEvents(fixture, [event])[0];
    const attempted = event.upstreamAttempted !== false;
    const unknownCost = base.status === 'unconfigured' && attempted;
    const chargeable =
      base.status === 'priced' || (unknownCost && blockOnUnknownCost);

    if (
      budget !== null &&
      budget.onExceed === 'block' &&
      !isReplay &&
      base.status !== 'not_charged' &&
      chargeable &&
      (blocked || exceeded)
    ) {
      blocked = true;
      blockedEvents += 1;
      if (unknownCost) blockedUnconfiguredEvents += 1;
      if (base.microUnits !== null) preventedMicroUnits += base.microUnits;
      out.push({
        ...base,
        reason: 'local_rejection',
        status: 'not_charged',
        microUnits: null,
      });
      continue;
    }

    out.push(base);
    if (base.status === 'priced' && base.microUnits !== null) {
      pricedMicroUnits += base.microUnits;
    } else if (base.status === 'unconfigured') {
      unconfiguredEvents += 1;
    } else {
      notChargedEvents += 1;
      if (base.reason === 'cache_hit') cacheHits += 1;
      if (base.reason === 'replay') replaysSkipped += 1;
    }
    if (budget !== null && limit !== null && !exceeded) {
      if (pricedMicroUnits > limit) exceeded = true;
      else if (blockOnUnknownCost && unknownCost && pricedMicroUnits >= limit)
        exceeded = true;
    }
  }

  return {
    events: out,
    pricedMicroUnits,
    unconfiguredEvents,
    notChargedEvents,
    cacheHits,
    replaysSkipped,
    retries,
    blockedEvents,
    blockedUnconfiguredEvents,
    preventedMicroUnits,
    exceeded,
  };
}
