import { readFileSync } from 'node:fs';
import { z } from 'zod';
import {
  BILLABLE_UNITS,
  USAGE_CAPABILITIES,
  USAGE_PROVIDERS,
  type BillableUnit,
  type PricingFixture,
  type PricingMode,
  type PricingEntry,
} from './types';

export type { PricingEntry };

const CURRENCY_PATTERN = /^[A-Z]{3}$/;
const POSITIVE_INT_STRING = /^[1-9][0-9]*$/;

const OPAQUE_LABEL = /^[A-Za-z0-9_ .:,-]{1,160}$/;

const RationalRateSchema = z.strictObject({
  numerator: z.string().regex(POSITIVE_INT_STRING),
  denominator: z.string().regex(POSITIVE_INT_STRING),
});

const PricingEntrySchema = z.strictObject({
  provider: z.enum(USAGE_PROVIDERS),
  capability: z.enum(USAGE_CAPABILITIES),
  model: z.string().regex(/^[A-Za-z0-9_.:-]{1,128}$/),
  units: z
    .strictObject(
      Object.fromEntries(
        BILLABLE_UNITS.map((unit) => [unit, RationalRateSchema.optional()]),
      ) as unknown as Record<string, typeof RationalRateSchema | undefined>,
    )
    .refine(
      (units) => Object.values(units).some((rate) => rate !== undefined),
      {
        message: 'units must declare at least one billable dimension',
      },
    ),
});

const PricingFixtureSchema = z
  .strictObject({
    fixtureId: z.string().regex(/^[A-Za-z0-9_.:-]{1,128}$/),
    version: z.number().int().positive(),
    label: z.string().regex(OPAQUE_LABEL),
    actualPricingStatus: z.literal('UNCONFIGURED'),
    currency: z.string().regex(CURRENCY_PATTERN),
    precision: z.strictObject({
      microUnitsPerCurrencyUnit: z.literal(1_000_000),
      rounding: z.literal('HALF_UP'),
    }),
    rates: z.array(PricingEntrySchema).min(1),
  })
  .superRefine((fixture, ctx) => {
    const seen = new Set<string>();
    for (const [index, entry] of fixture.rates.entries()) {
      const tuple = `${entry.provider}|${entry.capability}|${entry.model}`;
      if (seen.has(tuple)) {
        ctx.addIssue({
          code: 'custom',
          path: ['rates', index],
          message: `duplicate pricing tuple ${tuple}`,
        });
      }
      seen.add(tuple);
    }
  });

export class PricingValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PricingValidationError';
  }
}

/**
 * Validates a pricing fixture at the external boundary before any arithmetic.
 * Rejects malformed currencies, unknown units, non-positive rates, duplicate
 * tuples, and any fixture claiming to be actual provider pricing.
 */
export function validatePricingFixture(
  raw: unknown,
  mode: PricingMode = 'illustrative',
): PricingFixture {
  const parsed = PricingFixtureSchema.safeParse(raw);
  if (!parsed.success) {
    throw new PricingValidationError(
      `invalid pricing fixture: ${parsed.error.issues
        .map((issue) => `${issue.path.join('.') || '<root>'}: ${issue.message}`)
        .join('; ')}`,
    );
  }
  if (mode === 'illustrative' && !parsed.data.label.includes('ILLUSTRATIVE')) {
    throw new PricingValidationError(
      'illustrative fixture label must explicitly state ILLUSTRATIVE',
    );
  }
  return parsed.data as PricingFixture;
}

/** Loads and validates a fixture from disk; pure relative to fixture content. */
export function loadPricingFixture(
  path: string,
  mode: PricingMode = 'illustrative',
): PricingFixture {
  return validatePricingFixture(JSON.parse(readFileSync(path, 'utf8')), mode);
}

export function findPricingEntry(
  fixture: PricingFixture,
  provider: string,
  capability: string,
  model: string | null,
): PricingEntry | null {
  if (model === null) return null;
  return (
    fixture.rates.find(
      (entry) =>
        entry.provider === provider &&
        entry.capability === capability &&
        entry.model === model,
    ) ?? null
  );
}

export function currencyMatchesFixture(
  currency: string,
  fixture: PricingFixture,
): boolean {
  return CURRENCY_PATTERN.test(currency) && currency === fixture.currency;
}

export function billableUnitsForEntry(entry: PricingEntry): BillableUnit[] {
  return Object.keys(entry.units) as BillableUnit[];
}
