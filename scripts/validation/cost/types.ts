/**
 * Pure offline types for P15 AI cost and usage accounting.
 * Field names mirror allowlisted `ai_usage_records` / `usage_metrics` concepts
 * in docs/DATABASE.md without importing database or provider code.
 */

export const BILLABLE_UNITS = [
  'inputTokens',
  'outputTokens',
  'audioDurationMs',
  'requests',
  'ttsCharacters',
  'liveInputAudioMs',
  'liveOutputAudioMs',
] as const;
export type BillableUnit = (typeof BILLABLE_UNITS)[number];

export const INTEGER_UNITS: ReadonlySet<BillableUnit> = new Set(BILLABLE_UNITS);

export const USAGE_PROVIDERS = ['google', 'azure', 'mock-tts'] as const;
export type UsageProvider = (typeof USAGE_PROVIDERS)[number];

export const USAGE_CAPABILITIES = [
  'live',
  'evaluator',
  'speech_assessment',
  'tts',
  'vocab_feedback',
] as const;
export type UsageCapability = (typeof USAGE_CAPABILITIES)[number];

export const ACTIVITY_TYPES = [
  'meet_the_guest',
  'catch_the_point',
  'language_boost',
  'learning_tts',
  'speech_assessment',
] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];

export const USAGE_STATUSES = [
  'started',
  'succeeded',
  'failed',
  'uncertain',
] as const;
export type UsageStatus = (typeof USAGE_STATUSES)[number];

export interface RationalRate {
  /** Currency units per one billable unit, expressed as exact rational BigInts. */
  numerator: string;
  denominator: string;
}

export interface PricingEntry {
  provider: UsageProvider;
  capability: UsageCapability;
  model: string;
  /** Only units explicitly listed here are billable for this tuple. */
  units: Partial<Record<BillableUnit, RationalRate>>;
}

export interface PricingFixture {
  fixtureId: string;
  version: number;
  label: string;
  /** Always UNCONFIGURED for the illustrative fixture; never actual pricing. */
  actualPricingStatus: 'UNCONFIGURED';
  currency: string;
  precision: {
    microUnitsPerCurrencyUnit: number;
    rounding: 'HALF_UP';
  };
  rates: PricingEntry[];
}

export interface UsageEvent {
  /** Unique external invocation identity (ai_usage_records.operation_key). */
  operationKey: string;
  /**
   * Stable operation identity shared by retry attempts and failed telemetry.
   * NEVER a dedupe/replay key: distinct billable calls may share it, and each
   * retry attempt is charged independently.
   */
  correlationKey?: string;
  provider: UsageProvider;
  capability: UsageCapability;
  actualModel: string | null;
  status: UsageStatus;
  /**
   * Mirrors usage_metrics.upstreamAttempted. `false` means local rejection
   * before any provider call; `null` means unknown and is billed conservatively.
   */
  upstreamAttempted: boolean | null;
  /**
   * null means usage was not reported: never silently converted to zero.
   * A partial object (missing units declared by the matched pricing entry)
   * is explicitly rejected as incomplete usage.
   */
  usage: Partial<Record<BillableUnit, number>> | null;
  /** Explicit marker that the reporter could not supply complete usage. */
  usageComplete?: boolean;
  activityType?: ActivityType;
  cacheHit?: boolean;
  /** operationKey whose billable usage this event duplicates (e.g. replay). */
  replayOf?: string;
  /** operationKey of the earlier attempt this event retries. */
  retryOf?: string;
  /** Opaque non-personal grouping labels; never email/name/transcript. */
  studentRef?: string;
  classRef?: string;
  cohort?: string;
}

export type CostOutcome =
  | {
      kind: 'PRICED';
      costMicroUnits: bigint;
      currency: string;
      pricingFixtureId: string;
      pricingVersion: number;
      chargeClass:
        'provider_generation' | 'upstream_attempt' | 'uncertain_attempt';
      units: Partial<Record<BillableUnit, number>>;
    }
  | {
      kind: 'UNCONFIGURED';
      reason:
        | 'actual_pricing_unconfigured'
        | 'missing_pricing_for_tuple'
        | 'missing_usage'
        | 'incomplete_usage'
        | 'in_flight_usage';
      currency: string;
      attempted: boolean;
    }
  | {
      kind: 'NOT_CHARGED';
      reason: 'cache_hit' | 'replay' | 'local_rejection';
    };

export interface EventCostResult {
  operationKey: string;
  outcome: CostOutcome;
  cacheHit: boolean;
  replay: boolean;
  blockedByBudget: boolean;
  /** Outcome before the budget block, kept visible for unknown-cost telemetry. */
  blockedOutcome: CostOutcome | null;
  retryOf: string | null;
  activityType: ActivityType | null;
  studentRef: string | null;
  classRef: string | null;
  cohort: string | null;
}

export interface BudgetPolicy {
  currency: string;
  /** Synthetic illustrative ceiling in micro currency units (non-negative). */
  limitMicroUnits: bigint;
  onExceed: 'block' | 'warn';
  /**
   * When true, `block` treats attempted UNCONFIGURED events as over-budget
   * triggers and a warning as exceeded, so unknown-cost traffic is not inert.
   * Defaults to false in policy; explicitly set true to fail closed.
   */
  blockOnUnknownCost?: boolean;
}

export interface SimulationResult {
  events: EventCostResult[];
  totals: {
    pricedMicroUnits: bigint;
    unconfiguredEvents: number;
    notChargedEvents: number;
    cacheHits: number;
    replaysSkipped: number;
    retries: number;
    blockedEvents: number;
    blockedUnconfiguredEvents: number;
    preventedMicroUnits: bigint;
    byActivity: Record<string, bigint>;
    byProvider: Record<string, bigint>;
    byStudent: Record<string, bigint>;
    byClass: Record<string, bigint>;
    byCohort: Record<string, bigint>;
  };
  currency: string;
  pricingFixtureId: string;
  actualPricingStatus: 'UNCONFIGURED';
  budget: {
    limitMicroUnits: string;
    onExceed: 'block' | 'warn';
    exceeded: boolean;
    /** Whether the block policy also treats attempted unknown-cost events as a trigger. */
    blockOnUnknownCost: boolean;
  } | null;
}

export type PricingMode = 'illustrative' | 'actual';
