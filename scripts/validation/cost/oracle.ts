import { readFileSync } from 'node:fs';

/**
 * Independent expected-cost oracle for P15-A18.
 * Deliberately does not import calculator.ts or pricing.ts: it reads the raw
 * versioned fixture JSON and computes exact rational micro-units from scratch
 * using a fraction reduction and integer HALF_UP rounding helper.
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
  provider: string;
  capability: string;
  actualModel: string | null;
  status: 'succeeded' | 'failed' | 'uncertain';
  upstreamAttempted: boolean | null;
  usage: Record<string, number> | null;
  cacheHit?: boolean;
  replayOf?: string;
}

export interface OracleResult {
  operationKey: string;
  microUnits: bigint | null;
  status: 'priced' | 'unconfigured' | 'not_charged';
}

function gcd(a: bigint, b: bigint): bigint {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y !== 0n) {
    const remainder = x % y;
    x = y;
    y = remainder;
  }
  return x;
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
  if (event.status === 'failed' && event.upstreamAttempted === false) return null;
  if (event.usage === null) return null;

  const entry = fixture.rates.find(
    (rate) =>
      rate.provider === event.provider &&
      rate.capability === event.capability &&
      rate.model === event.actualModel,
  );
  if (entry === undefined) return null;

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
    return {
      operationKey: event.operationKey,
      microUnits,
      status:
        microUnits !== null
          ? 'priced'
          : event.cacheHit === true || event.replayOf !== undefined
            ? 'not_charged'
            : 'unconfigured',
    };
  });
}
