import { createHash } from 'node:crypto';

export const R04_COHORT_PROTOCOL_VERSION = 'r04-measurement-protocol-v1';

const COHORT_PREFIX = 'r04-cohort-v1';

export interface R04CohortSide {
  id: string | null;
  missing: string[];
  conditions: Record<string, unknown>;
}

export interface R04CohortIdentity {
  protocolVersion: string;
  comparable: boolean;
  cohort: string | null;
  before: R04CohortSide;
  after: R04CohortSide;
  mismatchReasons: string[];
}

type UnknownRecord = Record<string, unknown>;

const FIXTURE_FIELDS = [
  'banner',
  'publishedUnits',
  'publishedScenarios',
  'accounts',
  'tables',
  'fixtureSets',
] as const;

const RUNTIME_HOST_FIELDS = [
  'os',
  'cpu',
  'memoryBytes',
  'bun',
  'node',
  'playwrightPackage',
  'nextVersion',
] as const;

const RUNTIME_POSTGRES_FIELDS = [
  'image',
  'serverVersion',
  'sharedPreloadLibraries',
] as const;

const REPETITION_FIELDS = [
  'repetitions',
  'extraColdRepetitions',
  'targetedRepetitions',
] as const;

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (isRecord(value)) {
    const result: UnknownRecord = {};
    for (const key of Object.keys(value).sort()) {
      result[key] = canonicalize(value[key]);
    }
    return result;
  }
  return value;
}

function canonicalJson(value: unknown): string {
  return JSON.stringify(canonicalize(value));
}

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function pick(
  source: UnknownRecord,
  fields: readonly string[],
  prefix: string,
  missing: string[],
): UnknownRecord {
  const picked: UnknownRecord = {};
  for (const field of fields) {
    if (
      !Object.prototype.hasOwnProperty.call(source, field) ||
      source[field] === undefined ||
      source[field] === null
    ) {
      missing.push(`${prefix}.${field}`);
      continue;
    }
    picked[field] = source[field];
  }
  return picked;
}

function fixtureConditions(fixture: unknown, missing: string[]): UnknownRecord {
  if (!isRecord(fixture)) {
    for (const field of FIXTURE_FIELDS) missing.push(`fixture.${field}`);
    return {};
  }
  return pick(fixture, FIXTURE_FIELDS, 'fixture', missing);
}

function runtimeConditions(
  environment: unknown,
  missing: string[],
): UnknownRecord | null {
  if (environment === undefined) return null;
  if (!isRecord(environment)) {
    missing.push('runtime');
    return null;
  }
  const runtime: UnknownRecord = {};
  const host = environment.host;
  if (isRecord(host)) {
    runtime.host = pick(host, RUNTIME_HOST_FIELDS, 'runtime.host', missing);
  } else {
    for (const field of RUNTIME_HOST_FIELDS) {
      missing.push(`runtime.host.${field}`);
    }
  }
  const postgres = environment.postgres;
  if (isRecord(postgres)) {
    runtime.postgres = pick(
      postgres,
      RUNTIME_POSTGRES_FIELDS,
      'runtime.postgres',
      missing,
    );
  } else {
    for (const field of RUNTIME_POSTGRES_FIELDS) {
      missing.push(`runtime.postgres.${field}`);
    }
  }
  if (!Object.prototype.hasOwnProperty.call(environment, 'safeMocks')) {
    missing.push('runtime.safeMocks');
  } else {
    runtime.safeMocks = environment.safeMocks;
  }
  return runtime;
}

function sideConditions(
  run: unknown,
  fixture: unknown,
  environment: unknown,
): R04CohortSide {
  const missing: string[] = [];
  const conditions: UnknownRecord = {
    protocolVersion: R04_COHORT_PROTOCOL_VERSION,
  };
  const runRecord = isRecord(run) ? run : {};

  if (isRecord(runRecord.protocol)) {
    conditions.measurementProtocol = runRecord.protocol;
  } else {
    missing.push('measurementProtocol');
  }

  for (const field of REPETITION_FIELDS) {
    const value = runRecord[field];
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
      conditions[field] = value;
    } else {
      missing.push(field);
    }
  }

  const browserVersion = runRecord.browserVersion;
  if (typeof browserVersion === 'string' && browserVersion.length > 0) {
    conditions.browserVersion = browserVersion;
  } else {
    missing.push('browserVersion');
  }

  conditions.fixture = fixtureConditions(fixture, missing);
  conditions.runtime = runtimeConditions(environment, missing);

  const canonical = canonicalJson(conditions);
  return {
    id: missing.length === 0 ? `${COHORT_PREFIX}:${sha256(canonical)}` : null,
    missing,
    conditions,
  };
}

function compareConditions(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  mismatchReasons: string[],
): void {
  const keys = [
    ...new Set([...Object.keys(before), ...Object.keys(after)]),
  ].sort();
  for (const key of keys) {
    if (canonicalJson(before[key]) !== canonicalJson(after[key])) {
      mismatchReasons.push(key);
    }
  }
}

export function deriveR04CohortIdentity(input: {
  beforeRun: unknown;
  afterRun: unknown;
  beforeFixture: unknown;
  afterFixture: unknown;
  environment?: unknown;
}): R04CohortIdentity {
  const before = sideConditions(
    input.beforeRun,
    input.beforeFixture,
    input.environment,
  );
  const after = sideConditions(
    input.afterRun,
    input.afterFixture,
    input.environment,
  );
  const mismatchReasons: string[] = [];
  compareConditions(before.conditions, after.conditions, mismatchReasons);
  const comparable =
    before.missing.length === 0 &&
    after.missing.length === 0 &&
    mismatchReasons.length === 0;
  const cohort =
    comparable && before.id !== null
      ? `${COHORT_PREFIX}:${sha256(canonicalJson(before.conditions))}`
      : null;
  return {
    protocolVersion: R04_COHORT_PROTOCOL_VERSION,
    comparable,
    cohort,
    before,
    after,
    mismatchReasons,
  };
}

export function buildR04AggregateCohortMetadata(identity: R04CohortIdentity): {
  cohort: string | null;
  cohortIdentity: R04CohortIdentity;
} {
  return { cohort: identity.cohort, cohortIdentity: identity };
}

export function validateR04CohortMetadata(metadata: unknown): {
  ok: boolean;
  reasons: string[];
} {
  const reasons: string[] = [];
  if (!isRecord(metadata)) {
    return { ok: false, reasons: ['metadata'] };
  }
  const cohort = metadata.cohort;
  if (typeof cohort !== 'string' || cohort.length === 0) {
    reasons.push('cohort');
  }
  const identity = metadata.cohortIdentity;
  if (!isRecord(identity)) {
    reasons.push('cohortIdentity');
    return { ok: false, reasons };
  }
  if (identity.protocolVersion !== R04_COHORT_PROTOCOL_VERSION) {
    reasons.push('protocolVersion');
  }
  if (identity.comparable !== true) {
    reasons.push('comparable');
  }
  if (typeof cohort === 'string' && cohort.length > 0) {
    const before = identity.before;
    const after = identity.after;
    if (!isRecord(before) || before.id !== cohort) {
      reasons.push('before.id');
    }
    if (!isRecord(after) || after.id !== cohort) {
      reasons.push('after.id');
    }
    if (identity.cohort !== cohort) {
      reasons.push('cohortIdentity.cohort');
    }
  }
  if (
    !Array.isArray(identity.mismatchReasons) ||
    identity.mismatchReasons.length > 0
  ) {
    reasons.push('mismatchReasons');
  }
  return { ok: reasons.length === 0, reasons };
}
