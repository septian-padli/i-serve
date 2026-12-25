import { createHash } from 'node:crypto';
import {
  isLoopbackTarget,
  isTestDatabaseName,
  parseDatabaseTarget,
  type DatabaseTarget,
} from './guard';
import { assertFullLocalSeedEnvironment } from './seed-full-guard';
import { LOCAL_FIXTURE_ACCOUNTS } from './fixtures/accounts';
import {
  OUTCOME_COUNTS,
  PRACTICE_ACTIVITIES,
} from './fixtures/practice-sessions';
import { SEED_BANNERS } from './seed-banners';
import { SEED_UNITS } from './seed-content';
import { SEED_LEGAL_DOCUMENTS } from './seed-legal-documents';

export type SeedProfile = 'mock' | 'live';
export type SeedEnvironment = Record<string, string | undefined>;

export const SEED_OWNER_MARKER_SCHEMA = 'iserve.seed-owner/v1';
export const SEED_OWNER_OBJECT_KEY = '.iserve/seed-owner.json';
export const SEED_FINGERPRINT_LENGTH = 24;

export const EXPECTED_MOCK_PRACTICE_SESSIONS =
  PRACTICE_ACTIVITIES.length *
  Object.values(OUTCOME_COUNTS).reduce((total, count) => total + count, 0);

export class SeedProfileRefusal extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SeedProfileRefusal';
  }
}

export interface BlockedApproval {
  id: 'O-03' | 'O-05' | 'O-07';
  reason: string;
}

export const LIVE_UNRESOLVED_APPROVALS: readonly BlockedApproval[] = [
  {
    id: 'O-03',
    reason:
      'Rubric weight, cut-score and human-rated calibration approval is unresolved; no approved rubric or academic content is seeded.',
  },
  {
    id: 'O-05',
    reason:
      'Activity replay, re-record and response-time policy is unresolved; no practice policy is seeded.',
  },
  {
    id: 'O-07',
    reason:
      'Consent, retention and transcript approval is unresolved; no consent or participant data is seeded.',
  },
];

export interface SeedTargetStorage {
  driver: string;
  endpoint: string | null;
  bucket: string | null;
  loopback: boolean;
}

export interface SeedProfileTarget {
  display: string;
  fingerprint: string;
  isolated: boolean;
  database: DatabaseTarget;
  storage: SeedTargetStorage;
}

export interface MarkerParse {
  state: 'none' | 'mock' | 'live' | 'invalid';
  profile: SeedProfile | null;
}

export interface OwnershipResolution {
  status: 'unowned' | 'owned';
  profile: SeedProfile | null;
  database: 'none' | SeedProfile;
  storage: 'none' | SeedProfile;
}

export interface SeedProfileSnapshot {
  databaseComment: string | null;
  schemaReady: boolean;
  fixtureAccountEmails: string[];
  fixtureAccountConflicts: string[];
  nonFixtureUserCount: number;
  consentRowCount: number;
  fixturePracticeSessionCount: number;
  nonFixturePracticeSessionCount: number;
  syntheticProvenanceCount: number;
  syntheticUnitVersionCount: number;
  syntheticAiConfigCount: number;
  syntheticRubricCount: number;
  syntheticBannerIds: string[];
  bannerCount: number;
  legalDocuments: Array<{
    documentId: string;
    locale: string;
    content: unknown;
  }>;
  lecturers: Array<{ id: string; email: string; status: string }>;
  unitSlugs: string[];
  bootstrapAccount: {
    email: string;
    role: string | null;
    status: string | null;
  } | null;
}

export interface SeedProfileStore {
  readSnapshot(input: {
    bootstrapEmail?: string;
    /**
     * Runtime-injected local fixture password (`LOCAL_SEED_ACCOUNT_PASSWORD`)
     * used only to detect edited fixture credentials without rewriting them.
     */
    fixturePassword?: string;
  }): Promise<SeedProfileSnapshot>;
  writeDatabaseMarker(marker: string): Promise<void>;
}

export interface SeedProfileBucket {
  readMarker(): Promise<string | null>;
  writeMarker(marker: string): Promise<void>;
}

export interface BootstrapLecturerInput {
  email: string;
  password: string;
  name: string;
}

export interface LiveBootstrapDecision {
  action: 'none' | 'create' | 'existing';
  lecturerId: string | null;
  bootstrapEmail: string | null;
}

export interface SeedProfilePlan {
  inserts: Record<string, number>;
  updates: Record<string, number>;
  preserved: Record<string, number>;
  conflicts: string[];
  executable: boolean;
}

export interface SeedProfileInspection {
  target: SeedProfileTarget;
  ownership: OwnershipResolution;
  bootstrap: BootstrapLecturerInput | null;
  plan: SeedProfilePlan;
  liveDecision: LiveBootstrapDecision | null;
}

export interface SeedProfileReport {
  mode: 'preview' | 'execute';
  status: 'preview' | 'executed';
  profile: SeedProfile;
  target: SeedProfileTarget;
  ownership: OwnershipResolution;
  bootstrapLecturer: {
    requested: boolean;
    email?: string;
    name?: string;
  };
  planned: {
    inserts: Record<string, number>;
    updates: Record<string, number>;
    preserved: Record<string, number>;
    conflicts: string[];
  };
  validation: {
    passed: boolean;
    environment: 'passed';
    ownership: 'matched' | 'unowned';
    contamination: 'clean';
    approvals: {
      status: 'blocked' | 'not_applicable';
      items: readonly BlockedApproval[];
    };
  };
  blocked: string[];
  executable: boolean;
  markers?: {
    database: 'set' | 'preserved';
    storage: 'set' | 'preserved';
  };
  execution?: Record<string, unknown>;
}

const LOOPBACK_HOSTS: Record<string, true> = {
  localhost: true,
  '127.0.0.1': true,
  '::1': true,
};

const FORBIDDEN_BOOTSTRAP_PASSWORDS: Record<string, true> = {
  password: true,
  password123: true,
  changeme: true,
  'change-me': true,
  admin: true,
  admin123: true,
  '12345678': true,
  letmein: true,
  qwerty123: true,
};
export const KNOWN_WEAK_PASSWORDS: readonly string[] = Object.freeze(
  Object.keys(FORBIDDEN_BOOTSTRAP_PASSWORDS),
);
export function isKnownWeakPassword(value: string): boolean {
  return FORBIDDEN_BOOTSTRAP_PASSWORDS[value.trim().toLowerCase()] === true;
}

function refusalMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Fail closed unless the mock profile targets this checkout's local Compose database. */
export function assertMockSeedEnvironment(
  env: SeedEnvironment = process.env,
): void {
  try {
    assertFullLocalSeedEnvironment(env);
  } catch (error) {
    throw new SeedProfileRefusal(refusalMessage(error));
  }
}

/** Validates a live target has an explicable PostgreSQL URL and persistent S3 namespace. */
export function assertLiveSeedEnvironment(
  env: SeedEnvironment = process.env,
): void {
  if (!env.DATABASE_URL) {
    throw new SeedProfileRefusal('DATABASE_URL is required');
  }
  try {
    parseDatabaseTarget(env.DATABASE_URL, 'DATABASE_URL');
  } catch (error) {
    throw new SeedProfileRefusal(refusalMessage(error));
  }
  if ((env.ASSET_STORAGE_DRIVER || 'mock') !== 's3') {
    throw new SeedProfileRefusal(
      'Live seeding requires persistent s3 asset storage for the namespace ownership marker',
    );
  }
  if (!env.S3_ENDPOINT) {
    throw new SeedProfileRefusal('S3_ENDPOINT is required for live seeding');
  }
  let endpoint: URL;
  try {
    endpoint = new URL(env.S3_ENDPOINT);
  } catch {
    throw new SeedProfileRefusal('S3_ENDPOINT must be a valid URL');
  }
  if (!['http:', 'https:'].includes(endpoint.protocol)) {
    throw new SeedProfileRefusal('S3_ENDPOINT must use HTTP or HTTPS');
  }
  if (!env.S3_BUCKET?.trim()) {
    throw new SeedProfileRefusal('S3_BUCKET is required for live seeding');
  }
  if (!env.S3_ACCESS_KEY_ID?.trim()) {
    throw new SeedProfileRefusal(
      'S3_ACCESS_KEY_ID is required for live seeding',
    );
  }
  if (!env.S3_SECRET_ACCESS_KEY?.trim()) {
    throw new SeedProfileRefusal(
      'S3_SECRET_ACCESS_KEY is required for live seeding',
    );
  }
}

function resolveStorageTarget(env: SeedEnvironment): SeedTargetStorage {
  const driver = env.ASSET_STORAGE_DRIVER?.trim() || 'mock';
  if (driver !== 's3') {
    return { driver, endpoint: null, bucket: null, loopback: false };
  }
  const rawEndpoint = env.S3_ENDPOINT?.trim();
  let endpoint: string | null = null;
  let loopback = false;
  if (rawEndpoint) {
    try {
      const parsed = new URL(rawEndpoint);
      const hostname = parsed.hostname.toLowerCase();
      endpoint = `${parsed.protocol}//${parsed.host}`;
      loopback = LOOPBACK_HOSTS[hostname] === true;
    } catch {
      endpoint = null;
    }
  }
  return {
    driver,
    endpoint,
    bucket: env.S3_BUCKET?.trim() || null,
    loopback,
  };
}

/** Builds a credential-free target summary and a deterministic fingerprint. */
export function buildSeedTarget(
  env: SeedEnvironment = process.env,
): SeedProfileTarget {
  const databaseUrl = env.DATABASE_URL;
  if (!databaseUrl) {
    throw new SeedProfileRefusal('DATABASE_URL is required');
  }
  let database: DatabaseTarget;
  try {
    database = parseDatabaseTarget(databaseUrl, 'DATABASE_URL');
  } catch (error) {
    throw new SeedProfileRefusal(refusalMessage(error));
  }
  const storage = resolveStorageTarget(env);
  const isolated =
    isLoopbackTarget(database) &&
    isTestDatabaseName(database.database) &&
    storage.driver === 's3' &&
    storage.loopback;
  const fingerprintPayload = JSON.stringify({
    version: 1,
    database: {
      host: database.host,
      port: database.port,
      database: database.database,
    },
    storage: {
      driver: storage.driver,
      endpoint: storage.endpoint,
      bucket: storage.bucket,
    },
  });
  const fingerprint = createHash('sha256')
    .update(fingerprintPayload)
    .digest('hex')
    .slice(0, SEED_FINGERPRINT_LENGTH);
  const storageDisplay = `${storage.driver}${storage.endpoint ? ` ${storage.endpoint}` : ''}${storage.bucket ? ` bucket=${storage.bucket}` : ''}`;
  return {
    display: `database=${database.host}:${database.port}/${database.database}; storage=${storageDisplay}`,
    fingerprint,
    isolated,
    database,
    storage,
  };
}

export function formatDatabaseOwnershipMarker(profile: SeedProfile): string {
  return `${SEED_OWNER_MARKER_SCHEMA}:${profile}`;
}

export function parseDatabaseOwnershipMarker(
  comment: string | null | undefined,
): MarkerParse {
  if (!comment || comment.trim() === '') {
    return { state: 'none', profile: null };
  }
  const trimmed = comment.trim();
  const prefix = `${SEED_OWNER_MARKER_SCHEMA}:`;
  if (!trimmed.startsWith(prefix)) {
    if (trimmed.startsWith('iserve.seed-owner/')) {
      return { state: 'invalid', profile: null };
    }
    return { state: 'none', profile: null };
  }
  const value = trimmed.slice(prefix.length);
  if (value === 'mock' || value === 'live') {
    return { state: value, profile: value };
  }
  return { state: 'invalid', profile: null };
}

export function formatStorageOwnershipMarker(profile: SeedProfile): string {
  return JSON.stringify({
    schema: SEED_OWNER_MARKER_SCHEMA,
    profile,
  });
}

export function parseStorageOwnershipMarker(
  text: string | null | undefined,
): MarkerParse {
  if (!text || text.trim() === '') {
    return { state: 'none', profile: null };
  }
  try {
    const parsed = JSON.parse(text) as {
      schema?: unknown;
      profile?: unknown;
    };
    if (
      parsed &&
      typeof parsed === 'object' &&
      parsed.schema === SEED_OWNER_MARKER_SCHEMA &&
      (parsed.profile === 'mock' || parsed.profile === 'live')
    ) {
      return { state: parsed.profile, profile: parsed.profile };
    }
  } catch {
    // Invalid JSON falls through to the refusal below.
  }
  return { state: 'invalid', profile: null };
}

/**
 * Requires the database and asset namespace to agree on the requested profile.
 * A single marker or a mismatched pair is refused before any writes.
 */
export function resolveOwnership(
  databaseComment: string | null | undefined,
  storageMarker: string | null | undefined,
  requested: SeedProfile,
): OwnershipResolution {
  const database = parseDatabaseOwnershipMarker(databaseComment);
  const storage = parseStorageOwnershipMarker(storageMarker);
  if (database.state === 'invalid') {
    throw new SeedProfileRefusal(
      'Database ownership marker is unrecognized; refusing to overwrite target',
    );
  }
  if (storage.state === 'invalid') {
    throw new SeedProfileRefusal(
      'Asset namespace ownership marker is unrecognized; refusing to overwrite target',
    );
  }
  if (database.state === 'none' && storage.state === 'none') {
    return {
      status: 'unowned',
      profile: null,
      database: 'none',
      storage: 'none',
    };
  }
  if (database.state === 'none' || storage.state === 'none') {
    throw new SeedProfileRefusal(
      `Incomplete ownership markers: database=${database.state}, storage=${storage.state}; refusing before writes`,
    );
  }
  if (database.state !== storage.state) {
    throw new SeedProfileRefusal(
      `Ownership marker mismatch: database=${database.state}, storage=${storage.state}; refusing before writes`,
    );
  }
  const owner = database.state;
  if (owner !== requested) {
    throw new SeedProfileRefusal(
      requested === 'mock'
        ? 'Mock profile refuses a target owned by the live profile'
        : 'Live profile refuses a contaminated target with the mock ownership marker',
    );
  }
  return {
    status: 'owned',
    profile: owner,
    database: owner,
    storage: owner,
  };
}

function assertNoMockContamination(snapshot: SeedProfileSnapshot): void {
  const reasons: string[] = [];
  if (snapshot.consentRowCount > 0) {
    reasons.push(`research consent rows present (${snapshot.consentRowCount})`);
  }
  if (snapshot.nonFixtureUserCount > 0) {
    reasons.push(
      `non-fixture user accounts present (${snapshot.nonFixtureUserCount})`,
    );
  }
  if (snapshot.nonFixturePracticeSessionCount > 0) {
    reasons.push(
      `non-fixture practice sessions present (${snapshot.nonFixturePracticeSessionCount})`,
    );
  }
  if (reasons.length > 0) {
    throw new SeedProfileRefusal(
      `Mock profile refuses participant or retained target before writes: ${reasons.join('; ')}`,
    );
  }
}

function assertNoLiveContamination(snapshot: SeedProfileSnapshot): void {
  const reasons: string[] = [];
  if (snapshot.fixtureAccountEmails.length > 0) {
    reasons.push(
      `seed fixture accounts present (${snapshot.fixtureAccountEmails.length})`,
    );
  }
  if (snapshot.fixturePracticeSessionCount > 0) {
    reasons.push(
      `synthetic practice fixtures present (${snapshot.fixturePracticeSessionCount})`,
    );
  }
  if (snapshot.syntheticProvenanceCount > 0) {
    reasons.push(
      `synthetic provenance rows present (${snapshot.syntheticProvenanceCount})`,
    );
  }
  if (snapshot.syntheticUnitVersionCount > 0) {
    reasons.push(
      `synthetic unit versions present (${snapshot.syntheticUnitVersionCount})`,
    );
  }
  if (snapshot.syntheticAiConfigCount > 0) {
    reasons.push(
      `synthetic AI configurations present (${snapshot.syntheticAiConfigCount})`,
    );
  }
  if (snapshot.syntheticRubricCount > 0) {
    reasons.push(
      `synthetic rubrics present (${snapshot.syntheticRubricCount})`,
    );
  }
  if (snapshot.syntheticBannerIds.length > 0) {
    reasons.push(
      `seed fixture banners present (${snapshot.syntheticBannerIds.length})`,
    );
  }
  if (reasons.length > 0) {
    throw new SeedProfileRefusal(
      `Live profile refuses contaminated target before writes: ${reasons.join('; ')}`,
    );
  }
}

/** Validates the explicit bootstrap Lecturer environment without printing secrets. */
export function resolveBootstrapLecturerInput(
  env: SeedEnvironment,
  requested: boolean,
): BootstrapLecturerInput | null {
  if (!requested) return null;
  const email = env.BOOTSTRAP_LECTURER_EMAIL?.trim() ?? '';
  const password = env.BOOTSTRAP_LECTURER_PASSWORD ?? '';
  const name = env.BOOTSTRAP_LECTURER_NAME?.trim() ?? '';
  if (!email || !password || !name) {
    throw new SeedProfileRefusal(
      'Live bootstrap requires BOOTSTRAP_LECTURER_EMAIL, BOOTSTRAP_LECTURER_PASSWORD and BOOTSTRAP_LECTURER_NAME',
    );
  }
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new SeedProfileRefusal(
      'BOOTSTRAP_LECTURER_EMAIL must be a valid email address',
    );
  }
  if (
    LOCAL_FIXTURE_ACCOUNTS.some(
      (fixture) => fixture.email.toLowerCase() === email.toLowerCase(),
    )
  ) {
    throw new SeedProfileRefusal(
      'BOOTSTRAP_LECTURER_EMAIL must not reuse a local seed fixture account',
    );
  }
  if (name.length > 100) {
    throw new SeedProfileRefusal(
      'BOOTSTRAP_LECTURER_NAME must be at most 100 characters',
    );
  }
  if (password.length < 8 || password.length > 128) {
    throw new SeedProfileRefusal(
      'BOOTSTRAP_LECTURER_PASSWORD must be 8 to 128 characters',
    );
  }
  if (password.trim().length === 0) {
    throw new SeedProfileRefusal(
      'BOOTSTRAP_LECTURER_PASSWORD must not be blank',
    );
  }
  if (FORBIDDEN_BOOTSTRAP_PASSWORDS[password.toLowerCase()]) {
    throw new SeedProfileRefusal(
      'BOOTSTRAP_LECTURER_PASSWORD must not be a default or fixture password',
    );
  }
  if (password.toLowerCase() === email.toLowerCase()) {
    throw new SeedProfileRefusal(
      'BOOTSTRAP_LECTURER_PASSWORD must not equal the bootstrap email',
    );
  }
  return { email, password, name };
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(',')}]`;
  }
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

function baselineLegalDocuments(): Map<
  string,
  { documentId: string; locale: string; content: unknown; canonical: string }
> {
  return new Map(
    SEED_LEGAL_DOCUMENTS.map((spec) => [
      `${spec.documentId}:${spec.locale}`,
      {
        documentId: spec.documentId,
        locale: spec.locale,
        content: spec.content,
        canonical: canonicalJson(spec.content),
      },
    ]),
  );
}

function buildMockPlan(snapshot: SeedProfileSnapshot): SeedProfilePlan {
  const existingAccounts = new Set(snapshot.fixtureAccountEmails);
  const existingUnits = new Set(snapshot.unitSlugs);
  const baselineLegal = baselineLegalDocuments();
  const existingLegal = new Map(
    snapshot.legalDocuments.map((row) => [
      `${row.documentId}:${row.locale}`,
      row.content,
    ]),
  );
  const existingSeedBanners = new Set(snapshot.syntheticBannerIds);
  const conflicts = [
    ...snapshot.fixtureAccountConflicts.map(
      (email) => `fixture_accounts:${email}:modified-preserved`,
    ),
  ];
  for (const [key, baseline] of baselineLegal) {
    if (existingLegal.has(key)) {
      const stored = existingLegal.get(key);
      if (canonicalJson(stored) !== baseline.canonical) {
        conflicts.push(
          `legal_documents:${baseline.documentId}:${baseline.locale}:edited-preserved`,
        );
      }
    }
  }
  const missingAccounts = LOCAL_FIXTURE_ACCOUNTS.filter(
    (account) => !existingAccounts.has(account.email),
  ).length;
  const presentAccounts = LOCAL_FIXTURE_ACCOUNTS.length - missingAccounts;
  const missingUnits = SEED_UNITS.filter(
    (unit) => !existingUnits.has(unit.slug),
  ).length;
  const presentUnits = SEED_UNITS.length - missingUnits;
  const missingLegal = [...baselineLegal.keys()].filter(
    (key) => !existingLegal.has(key),
  ).length;
  const presentLegal = baselineLegal.size - missingLegal;
  const missingBanners =
    snapshot.bannerCount > 0
      ? 0
      : SEED_BANNERS.filter(
          (banner) => !existingSeedBanners.has(banner.bannerId),
        ).length;
  const presentBanners =
    snapshot.bannerCount > 0
      ? snapshot.syntheticBannerIds.length
      : SEED_BANNERS.length - missingBanners;
  const expectedPractice = EXPECTED_MOCK_PRACTICE_SESSIONS;
  const presentPractice = Math.min(
    expectedPractice,
    snapshot.fixturePracticeSessionCount,
  );
  return {
    inserts: {
      fixture_accounts: missingAccounts,
      learning_units: missingUnits,
      legal_documents: missingLegal,
      banners: missingBanners,
      practice_sessions: Math.max(0, expectedPractice - presentPractice),
    },
    updates: {},
    preserved: {
      fixture_accounts: presentAccounts,
      learning_units: presentUnits,
      legal_documents: presentLegal,
      banners: presentBanners,
      practice_sessions: presentPractice,
    },
    conflicts,
    executable: true,
  };
}

function buildLivePlan(
  snapshot: SeedProfileSnapshot,
  bootstrap: BootstrapLecturerInput | null,
): { plan: SeedProfilePlan; decision: LiveBootstrapDecision } {
  const inserts: Record<string, number> = {};
  const updates: Record<string, number> = {};
  const preserved: Record<string, number> = {};
  const conflicts: string[] = [];
  const blocking: string[] = [];
  const decision: LiveBootstrapDecision = {
    action: 'none',
    lecturerId: null,
    bootstrapEmail: null,
  };
  let lecturerId: string | null = null;

  if (bootstrap) {
    decision.bootstrapEmail = bootstrap.email;
    const matching = snapshot.lecturers.find(
      (lecturer) =>
        lecturer.email.toLowerCase() === bootstrap.email.toLowerCase(),
    );
    if (matching) {
      if (matching.status === 'active') {
        decision.action = 'existing';
        decision.lecturerId = matching.id;
        lecturerId = matching.id;
        preserved.bootstrap_lecturer = 1;
      } else {
        blocking.push(
          `bootstrap_lecturer:existing lecturer ${bootstrap.email} is inactive`,
        );
      }
    } else if (snapshot.bootstrapAccount) {
      blocking.push(
        `bootstrap_lecturer:email ${bootstrap.email} already belongs to a non-lecturer account`,
      );
    } else if (snapshot.lecturers.length > 0) {
      blocking.push(
        'bootstrap_lecturer:a Lecturer already exists; use invitation flow instead of bootstrap',
      );
    } else {
      decision.action = 'create';
      inserts.bootstrap_lecturer = 1;
    }
  } else {
    const active = snapshot.lecturers.filter(
      (lecturer) => lecturer.status === 'active',
    );
    if (active.length > 0) {
      lecturerId = active[0]!.id;
    } else {
      blocking.push(
        'legal_documents:requires an existing active Lecturer or --bootstrap-lecturer',
      );
    }
  }
  decision.lecturerId = lecturerId;

  const baselineLegal = baselineLegalDocuments();
  const existingLegal = new Map(
    snapshot.legalDocuments.map((row) => [
      `${row.documentId}:${row.locale}`,
      row.content,
    ]),
  );
  let missingLegal = 0;
  let presentLegal = 0;
  for (const [key, baseline] of baselineLegal) {
    if (!existingLegal.has(key)) {
      missingLegal += 1;
      continue;
    }
    presentLegal += 1;
    if (canonicalJson(existingLegal.get(key)) !== baseline.canonical) {
      conflicts.push(
        `legal_documents:${baseline.documentId}:${baseline.locale}:edited-preserved`,
      );
    }
  }
  if (missingLegal > 0) inserts.legal_documents = missingLegal;
  if (presentLegal > 0) preserved.legal_documents = presentLegal;

  conflicts.push(...blocking);
  return {
    plan: {
      inserts,
      updates,
      preserved,
      conflicts,
      executable: blocking.length === 0,
    },
    decision,
  };
}

/**
 * Applies profile ownership, contamination and fingerprint guards, then builds
 * a deterministic preview/execution plan without writing anything.
 */
export function inspectSeedProfile(input: {
  profile: SeedProfile;
  env: SeedEnvironment;
  snapshot: SeedProfileSnapshot;
  bucketMarker: string | null;
  bootstrap: BootstrapLecturerInput | null;
  confirmFingerprint?: string;
}): SeedProfileInspection {
  const {
    profile,
    env,
    snapshot,
    bucketMarker,
    bootstrap,
    confirmFingerprint,
  } = input;
  if (profile === 'mock' && bootstrap) {
    throw new SeedProfileRefusal(
      'Bootstrap Lecturer is only available for the live profile',
    );
  }
  if (!snapshot.schemaReady) {
    throw new SeedProfileRefusal(
      'Database schema is not initialized; apply migrations before seeding',
    );
  }
  const target = buildSeedTarget(env);
  if (profile === 'live' && !target.isolated) {
    if (
      !confirmFingerprint ||
      confirmFingerprint.trim() !== target.fingerprint
    ) {
      throw new SeedProfileRefusal(
        `Live profile targets a non-isolated database/storage namespace; confirm fingerprint ${target.fingerprint} with --confirm-fingerprint ${target.fingerprint}`,
      );
    }
  }
  const ownership = resolveOwnership(
    snapshot.databaseComment,
    bucketMarker,
    profile,
  );
  let plan: SeedProfilePlan;
  let liveDecision: LiveBootstrapDecision | null = null;
  if (profile === 'mock') {
    assertNoMockContamination(snapshot);
    plan = buildMockPlan(snapshot);
  } else {
    assertNoLiveContamination(snapshot);
    const built = buildLivePlan(snapshot, bootstrap);
    plan = built.plan;
    liveDecision = built.decision;
  }
  return { target, ownership, bootstrap, plan, liveDecision };
}

export function buildSeedProfileReport(input: {
  mode: 'preview' | 'execute';
  profile: SeedProfile;
  inspection: SeedProfileInspection;
  markers?: SeedProfileReport['markers'];
  execution?: Record<string, unknown>;
}): SeedProfileReport {
  const { mode, profile, inspection, markers, execution } = input;
  const blocked = LIVE_UNRESOLVED_APPROVALS.map(
    (item) => `${item.id}: ${item.reason}`,
  );
  const approvals =
    profile === 'live'
      ? {
          status: 'blocked' as const,
          items: LIVE_UNRESOLVED_APPROVALS,
        }
      : { status: 'not_applicable' as const, items: [] };
  return {
    mode,
    status: mode === 'preview' ? 'preview' : 'executed',
    profile,
    target: inspection.target,
    ownership: inspection.ownership,
    bootstrapLecturer: inspection.bootstrap
      ? {
          requested: true,
          email: inspection.bootstrap.email,
          name: inspection.bootstrap.name,
        }
      : { requested: false },
    planned: {
      inserts: inspection.plan.inserts,
      updates: inspection.plan.updates,
      preserved: inspection.plan.preserved,
      conflicts: inspection.plan.conflicts,
    },
    validation: {
      passed: inspection.plan.executable,
      environment: 'passed',
      ownership:
        inspection.ownership.status === 'owned' ? 'matched' : 'unowned',
      contamination: 'clean',
      approvals,
    },
    blocked,
    executable: inspection.plan.executable,
    ...(markers ? { markers } : {}),
    ...(execution ? { execution } : {}),
  };
}
