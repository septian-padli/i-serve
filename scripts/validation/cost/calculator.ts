import { z } from 'zod';
import { billableUnitsForEntry, type PricingEntry } from './pricing';
import {
  ACTIVITY_TYPES,
  BILLABLE_UNITS,
  USAGE_CAPABILITIES,
  USAGE_PROVIDERS,
  USAGE_STATUSES,
  type ActivityType,
  type BillableUnit,
  type EventCostResult,
  type PricingFixture,
  type UsageEvent,
} from './types';

/**
 * Opaque grouping labels only. Strict prefixes exclude real names, emails,
 * whitespace and quotes so transcripts and personal identifiers cannot enter reports.
 */
const OPAQUE_STUDENT_REF = /^STU-[0-9]{1,6}$/;
const OPAQUE_CLASS_REF = /^CLS-[A-Za-z0-9]{1,8}$/;
const OPAQUE_COHORT_REF = /^PILOT-[A-Za-z0-9_-]{1,24}$/;

const UsageEventSchema = z
  .strictObject({
    operationKey: z.string().regex(/^[A-Za-z0-9_.:-]{1,128}$/),
    correlationKey: z
      .string()
      .regex(/^[A-Za-z0-9_.:-]{1,128}$/)
      .optional(),
    provider: z.enum(USAGE_PROVIDERS),
    capability: z.enum(USAGE_CAPABILITIES),
    actualModel: z
      .string()
      .regex(/^[A-Za-z0-9_.:-]{1,128}$/)
      .nullable(),
    status: z.enum(USAGE_STATUSES),
    upstreamAttempted: z.boolean().nullable(),
    usage: z
      .strictObject(
        Object.fromEntries(
          BILLABLE_UNITS.map((unit) => [
            unit,
            z.number().int().nonnegative().finite().optional(),
          ]),
        ) as Record<BillableUnit, z.ZodOptional<z.ZodNumber>>,
      )
      .nullable(),
    usageComplete: z.boolean().optional(),
    activityType: z.enum(ACTIVITY_TYPES).optional(),
    cacheHit: z.boolean().optional(),
    replayOf: z
      .string()
      .regex(/^[A-Za-z0-9_.:-]{1,128}$/)
      .optional(),
    retryOf: z
      .string()
      .regex(/^[A-Za-z0-9_.:-]{1,128}$/)
      .optional(),
    studentRef: z.string().regex(OPAQUE_STUDENT_REF).optional(),
    classRef: z.string().regex(OPAQUE_CLASS_REF).optional(),
    cohort: z.string().regex(OPAQUE_COHORT_REF).optional(),
  })
  .superRefine((event, ctx) => {
    if (event.usage !== null && Object.keys(event.usage).length === 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['usage'],
        message:
          'usage object must not be empty; use null when usage is missing',
      });
    }
    if (event.usageComplete === false && event.usage !== null) {
      ctx.addIssue({
        code: 'custom',
        path: ['usageComplete'],
        message:
          'usageComplete=false events must report usage: null; partial usage is never priced',
      });
    }
    if (event.replayOf !== undefined && event.replayOf === event.operationKey) {
      ctx.addIssue({
        code: 'custom',
        path: ['replayOf'],
        message: 'an event cannot replay itself',
      });
    }
    if (event.retryOf !== undefined && event.retryOf === event.operationKey) {
      ctx.addIssue({
        code: 'custom',
        path: ['retryOf'],
        message: 'an event cannot retry itself',
      });
    }
  });

export class UsageValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UsageValidationError';
  }
}

/** Parses untrusted usage input and rejects negative, malformed or non-allowlisted values. */
export function validateUsageEvent(raw: unknown): UsageEvent {
  const parsed = UsageEventSchema.safeParse(raw);
  if (!parsed.success) {
    throw new UsageValidationError(
      `invalid usage event: ${parsed.error.issues
        .map((issue) => `${issue.path.join('.') || '<root>'}: ${issue.message}`)
        .join('; ')}`,
    );
  }
  return parsed.data as UsageEvent;
}

export function roundHalfUpMicroUnits(
  numerator: bigint,
  denominator: bigint,
  microUnitsPerCurrencyUnit: bigint = 1_000_000n,
): bigint {
  if (denominator <= 0n) {
    throw new UsageValidationError('rate denominator must be positive');
  }
  const scaled = numerator * microUnitsPerCurrencyUnit;
  return (2n * scaled + denominator) / (2n * denominator);
}

/**
 * Accumulates exact rational rates for the declared units of one event using
 * BigInt micro-unit precision with a single HALF_UP rounding at the end.
 */
export function computeEventCostMicroUnits(
  event: UsageEvent,
  fixture: PricingFixture,
  entry: PricingEntry,
): bigint {
  if (event.usage === null) {
    throw new UsageValidationError('missing usage cannot be priced as zero');
  }
  let numerator = 0n;
  let denominator = 1n;
  for (const [unitKey, amount] of Object.entries(event.usage)) {
    const unit = unitKey as BillableUnit;
    const rate = entry.units[unit];
    if (rate === undefined) {
      throw new UsageValidationError(
        `incompatible unit "${unit}" for ${entry.provider}/${entry.capability}/${entry.model}`,
      );
    }
    const termNum = BigInt(amount) * BigInt(rate.numerator);
    const termDen = BigInt(rate.denominator);
    // BigInt rejects fractional unit amounts; integers are required by UsageEventSchema.
    numerator = numerator * termDen + termNum * denominator;
    denominator *= termDen;
  }
  return roundHalfUpMicroUnits(
    numerator,
    denominator,
    BigInt(fixture.precision.microUnitsPerCurrencyUnit),
  );
}

/**
 * Deterministic per-event accounting. Missing usage and missing pricing never
 * collapse to zero cost; both return an explicit UNCONFIGURED outcome.
 */
export function priceUsageEvent(
  event: UsageEvent,
  fixture: PricingFixture,
  options: {
    mode?: 'illustrative' | 'actual';
    knownReplays?: Set<string>;
  } = {},
): EventCostResult {
  const mode = options.mode ?? 'illustrative';
  const base: EventCostResult = {
    operationKey: event.operationKey,
    outcome: { kind: 'NOT_CHARGED', reason: 'local_rejection' },
    cacheHit: event.cacheHit === true,
    replay: false,
    blockedByBudget: false,
    blockedOutcome: null,
    retryOf: event.retryOf ?? null,
    activityType: event.activityType ?? null,
    studentRef: event.studentRef ?? null,
    classRef: event.classRef ?? null,
    cohort: event.cohort ?? null,
  };

  // Dedupe replays only by explicit replayOf or an identical operationKey.
  // correlationKey is operation identity shared by retries/distinct billable calls.
  if (
    event.replayOf !== undefined ||
    options.knownReplays?.has(event.operationKey)
  ) {
    return {
      ...base,
      replay: true,
      outcome: { kind: 'NOT_CHARGED', reason: 'replay' },
    };
  }
  if (event.cacheHit === true) {
    return { ...base, outcome: { kind: 'NOT_CHARGED', reason: 'cache_hit' } };
  }
  // upstreamAttempted=false means no provider call regardless of terminal status.
  if (event.upstreamAttempted === false) {
    return {
      ...base,
      outcome: { kind: 'NOT_CHARGED', reason: 'local_rejection' },
    };
  }

  const unconfigured = (
    reason:
      | 'actual_pricing_unconfigured'
      | 'missing_pricing_for_tuple'
      | 'missing_usage'
      | 'incomplete_usage'
      | 'in_flight_usage',
  ): EventCostResult => ({
    ...base,
    outcome: {
      kind: 'UNCONFIGURED',
      reason,
      currency: fixture.currency,
      attempted: true,
    },
  });

  if (mode === 'actual' && fixture.actualPricingStatus === 'UNCONFIGURED') {
    return unconfigured('actual_pricing_unconfigured');
  }
  if (event.status === 'started') {
    return unconfigured('in_flight_usage');
  }
  if (event.usageComplete === false || event.usage === null) {
    return unconfigured('missing_usage');
  }

  const entry =
    fixture.rates.find(
      (candidate) =>
        candidate.provider === event.provider &&
        candidate.capability === event.capability &&
        candidate.model === event.actualModel,
    ) ?? null;
  if (entry === null) {
    return unconfigured('missing_pricing_for_tuple');
  }

  // Explicitly validate that every reported unit is supported by the pinned tuple.
  for (const unit of Object.keys(event.usage)) {
    if (entry.units[unit as BillableUnit] === undefined) {
      throw new UsageValidationError(
        `incompatible unit "${unit}" for ${event.provider}/${event.capability}/${event.actualModel}`,
      );
    }
  }
  // Every unit declared by the matched tuple must be reported: partial usage
  // would silently treat omitted units as zero.
  const missingUnits = billableUnitsForEntry(entry).filter(
    (unit) => event.usage?.[unit] === undefined,
  );
  if (missingUnits.length > 0) {
    return unconfigured('incomplete_usage');
  }

  const costMicroUnits = computeEventCostMicroUnits(event, fixture, entry);
  const chargeClass =
    event.status === 'uncertain' || event.upstreamAttempted === null
      ? 'uncertain_attempt'
      : event.status === 'failed'
        ? 'upstream_attempt'
        : 'provider_generation';

  return {
    ...base,
    outcome: {
      kind: 'PRICED',
      costMicroUnits,
      currency: fixture.currency,
      pricingFixtureId: fixture.fixtureId,
      pricingVersion: fixture.version,
      chargeClass,
      units: event.usage,
    },
  };
}

export function assertPricingCurrencies(
  fixture: PricingFixture,
  budgetCurrency: string,
): void {
  if (
    !/^[A-Z]{3}$/.test(budgetCurrency) ||
    budgetCurrency !== fixture.currency
  ) {
    throw new UsageValidationError(
      `budget currency ${budgetCurrency} incompatible with fixture currency ${fixture.currency}`,
    );
  }
}

export type { ActivityType };
