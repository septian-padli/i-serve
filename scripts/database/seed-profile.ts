import { verifyPassword } from 'better-auth/crypto';
import { and, eq, inArray, sql as drizzleSql } from 'drizzle-orm';
import { bootstrapFirstLecturer } from '../../src/features/identity/lecturer-bootstrap';
import { closeAuth } from '../../src/infrastructure/auth';
import {
  createDatabaseClient,
  type DatabaseClient,
} from '../../src/infrastructure/database/client';
import {
  accounts,
  banners,
  legalDocuments,
  learningUnits,
  userProfiles,
  users,
} from '../../src/infrastructure/database/schema';
import { getAssetStorage } from '../../src/infrastructure/storage';
import type { AssetStoragePort } from '../../src/infrastructure/storage/asset-storage';
import { LOCAL_FIXTURE_ACCOUNTS } from './fixtures/accounts';
import { SEED_FIXTURE_KEY_PREFIX } from './fixtures/practice-sessions';
import { assertLocalComposeTargets } from './local-compose-guard';
import {
  LOCAL_SEED_ACCOUNT_PASSWORD_ENV,
  resolveSeedAccountPassword,
} from './qa-accounts';
import { preflightFullLocalSeed } from './preflight-full-seed';
import { SEED_BANNERS } from './seed-banners';
import { seedFullLocalDatabase } from './seed-full';
import { seedLegalDocuments } from './seed-legal-documents';
import {
  assertLiveSeedEnvironment,
  assertMockSeedEnvironment,
  buildSeedProfileReport,
  formatDatabaseOwnershipMarker,
  formatStorageOwnershipMarker,
  inspectSeedProfile,
  resolveBootstrapLecturerInput,
  SEED_OWNER_OBJECT_KEY,
  SeedProfileRefusal,
  type BootstrapLecturerInput,
  type LiveBootstrapDecision,
  type SeedEnvironment,
  type SeedProfile,
  type SeedProfileBucket,
  type SeedProfilePlan,
  type SeedProfileReport,
  type SeedProfileSnapshot,
  type SeedProfileStore,
} from './seed-profile-guard';

export interface SeedProfilePreflight {
  byteSize: number;
  sha256: string;
  durationMs: number;
}

function emptySnapshot(databaseComment: string | null): SeedProfileSnapshot {
  return {
    databaseComment,
    schemaReady: false,
    fixtureAccountEmails: [],
    fixtureAccountConflicts: [],
    nonFixtureUserCount: 0,
    consentRowCount: 0,
    fixturePracticeSessionCount: 0,
    nonFixturePracticeSessionCount: 0,
    syntheticProvenanceCount: 0,
    syntheticUnitVersionCount: 0,
    syntheticAiConfigCount: 0,
    syntheticRubricCount: 0,
    syntheticBannerIds: [],
    bannerCount: 0,
    legalDocuments: [],
    lecturers: [],
    unitSlugs: [],
    bootstrapAccount: null,
  };
}

/**
 * Read-only snapshot used by preview and execution guards, plus the pg database
 * comment writer that records namespace ownership only during execution.
 */
export function createSeedProfileStore(
  client: DatabaseClient,
): SeedProfileStore {
  return {
    async readSnapshot(input) {
      const [commentRow] = await client.sql<
        { comment: string | null }[]
      >`SELECT shobj_description(oid, 'pg_database') AS comment
          FROM pg_database
         WHERE datname = current_database()`;
      const databaseComment = commentRow?.comment ?? null;
      const [schemaRow] = await client.sql<{ ready: boolean }[]>`
        SELECT to_regclass('app.users') IS NOT NULL AS ready
      `;
      if (!schemaRow?.ready) {
        return emptySnapshot(databaseComment);
      }
      const db = client.db;
      const fixtureEmails = LOCAL_FIXTURE_ACCOUNTS.map(
        (fixture) => fixture.email,
      );
      const fixtureUsers = await db
        .select({
          id: users.id,
          email: users.email,
          name: users.name,
          emailVerified: users.emailVerified,
        })
        .from(users)
        .where(inArray(users.email, fixtureEmails));
      const fixtureIds = fixtureUsers.map((row) => row.id);
      const credentialRows =
        fixtureIds.length > 0
          ? await db
              .select({
                userId: accounts.userId,
                password: accounts.password,
              })
              .from(accounts)
              .where(
                and(
                  inArray(accounts.userId, fixtureIds),
                  eq(accounts.providerId, 'credential'),
                ),
              )
          : [];
      const profileRows =
        fixtureIds.length > 0
          ? await db
              .select({
                authUserId: userProfiles.authUserId,
                role: userProfiles.role,
                status: userProfiles.status,
                preferredLocale: userProfiles.preferredLocale,
                preferredTheme: userProfiles.preferredTheme,
              })
              .from(userProfiles)
              .where(inArray(userProfiles.authUserId, fixtureIds))
          : [];
      const fixtureByEmail = new Map(
        LOCAL_FIXTURE_ACCOUNTS.map((fixture) => [fixture.email, fixture]),
      );
      const credentialByUser = new Map(
        credentialRows.map((row) => [row.userId, row.password]),
      );
      const profileByUser = new Map(
        profileRows.map((row) => [row.authUserId, row]),
      );
      const fixtureAccountConflicts: string[] = [];
      for (const row of fixtureUsers) {
        const fixture = fixtureByEmail.get(row.email);
        if (!fixture) continue;
        const credential = credentialByUser.get(row.id) ?? null;
        const profile = profileByUser.get(row.id);
        const passwordMatches =
          credential !== null &&
          input.fixturePassword !== undefined &&
          (await verifyPassword({
            hash: credential,
            password: input.fixturePassword,
          }).catch(() => false));
        if (
          row.name !== fixture.name ||
          row.emailVerified !== fixture.emailVerified ||
          !profile ||
          profile.role !== fixture.role ||
          profile.status !== fixture.status ||
          profile.preferredLocale !== fixture.preferredLocale ||
          profile.preferredTheme !== fixture.preferredTheme ||
          !passwordMatches
        ) {
          fixtureAccountConflicts.push(row.email);
        }
      }
      const [userCountRow] = await client.sql<{ count: number }[]>`
        SELECT count(*)::int AS count FROM app.users
      `;
      const [consentRow] = await client.sql<{ count: number }[]>`
        SELECT count(*)::int AS count FROM app.research_consents
      `;
      const [provenanceRow] = await client.sql<{ count: number }[]>`
        SELECT count(*)::int AS count FROM app.synthetic_provenance
      `;
      const [syntheticUnitRow] = await client.sql<{ count: number }[]>`
        SELECT count(*)::int AS count
          FROM app.learning_unit_versions
         WHERE title LIKE ${'[SYNTHETIC]%'}
      `;
      const [syntheticConfigRow] = await client.sql<{ count: number }[]>`
        SELECT count(*)::int AS count
          FROM app.ai_configuration_versions
         WHERE source_revision = ${'synthetic-m02-default'}
            OR configuration_key LIKE ${'synthetic-default-%'}
      `;
      const [syntheticRubricRow] = await client.sql<{ count: number }[]>`
        SELECT count(*)::int AS count
          FROM app.rubric_versions
         WHERE rubric_key LIKE ${'synthetic-default-%'}
      `;
      const [fixturePracticeRow] = await client.sql<{ count: number }[]>`
        SELECT count(*)::int AS count
          FROM app.practice_sessions
         WHERE creation_key LIKE ${`${SEED_FIXTURE_KEY_PREFIX}%`}
      `;
      const [practiceRow] = await client.sql<{ count: number }[]>`
        SELECT count(*)::int AS count FROM app.practice_sessions
      `;
      const [bannerRow] = await client.sql<{ count: number }[]>`
        SELECT count(*)::int AS count FROM app.banners
      `;
      const legalRows = await db
        .select({
          documentId: legalDocuments.documentId,
          locale: legalDocuments.locale,
          content: legalDocuments.content,
        })
        .from(legalDocuments);
      const lecturerRows = await db
        .select({
          id: userProfiles.id,
          email: users.email,
          status: userProfiles.status,
        })
        .from(userProfiles)
        .innerJoin(users, eq(users.id, userProfiles.authUserId))
        .where(eq(userProfiles.role, 'lecturer'));
      const unitRows = await db
        .select({ slug: learningUnits.slug })
        .from(learningUnits);
      const seedBannerIds = SEED_BANNERS.map((banner) => banner.bannerId);
      const seedBannerRows =
        seedBannerIds.length > 0
          ? await db
              .select({ id: banners.id })
              .from(banners)
              .where(inArray(banners.id, seedBannerIds))
          : [];
      let bootstrapAccount: SeedProfileSnapshot['bootstrapAccount'] = null;
      if (input.bootstrapEmail) {
        const [accountRow] = await db
          .select({
            email: users.email,
            role: userProfiles.role,
            status: userProfiles.status,
          })
          .from(users)
          .leftJoin(userProfiles, eq(userProfiles.authUserId, users.id))
          .where(
            drizzleSql`lower(${users.email}) = ${input.bootstrapEmail.toLowerCase()}`,
          )
          .limit(1);
        if (accountRow) {
          bootstrapAccount = {
            email: accountRow.email,
            role: accountRow.role ?? null,
            status: accountRow.status ?? null,
          };
        }
      }
      const fixtureCount = fixtureUsers.length;
      const totalUsers = Number(userCountRow?.count ?? 0);
      const fixturePractice = Number(fixturePracticeRow?.count ?? 0);
      const totalPractice = Number(practiceRow?.count ?? 0);
      return {
        databaseComment,
        schemaReady: true,
        fixtureAccountEmails: fixtureUsers.map((row) => row.email),
        fixtureAccountConflicts,
        nonFixtureUserCount: Math.max(0, totalUsers - fixtureCount),
        consentRowCount: Number(consentRow?.count ?? 0),
        fixturePracticeSessionCount: fixturePractice,
        nonFixturePracticeSessionCount: Math.max(
          0,
          totalPractice - fixturePractice,
        ),
        syntheticProvenanceCount: Number(provenanceRow?.count ?? 0),
        syntheticUnitVersionCount: Number(syntheticUnitRow?.count ?? 0),
        syntheticAiConfigCount: Number(syntheticConfigRow?.count ?? 0),
        syntheticRubricCount: Number(syntheticRubricRow?.count ?? 0),
        syntheticBannerIds: seedBannerRows.map((row) => row.id),
        bannerCount: Number(bannerRow?.count ?? 0),
        legalDocuments: legalRows,
        lecturers: lecturerRows.map((row) => ({
          id: row.id,
          email: row.email,
          status: row.status,
        })),
        unitSlugs: unitRows.map((row) => row.slug),
        bootstrapAccount,
      };
    },
    async writeDatabaseMarker(marker) {
      await client.sql.begin(async (tx) => {
        await tx`SELECT set_config('iserve.seed_marker', ${marker}, true)`;
        await tx`DO $$
        BEGIN
          EXECUTE format(
            'COMMENT ON DATABASE %I IS %L',
            current_database(),
            current_setting('iserve.seed_marker')
          );
        END $$`;
      });
    },
  };
}

export function createAssetStorageMarkerBucket(
  storage: AssetStoragePort,
): SeedProfileBucket & { deleteMarker(): Promise<void> } {
  return {
    async readMarker() {
      const object = await storage.getStoredObject(SEED_OWNER_OBJECT_KEY);
      if (!object) return null;
      return new TextDecoder().decode(object.bytes);
    },
    async writeMarker(marker) {
      await storage.putGeneratedObject({
        objectKey: SEED_OWNER_OBJECT_KEY,
        bytes: new TextEncoder().encode(marker),
        contentType: 'application/json',
      });
    },
    async deleteMarker() {
      await storage.deleteObject(SEED_OWNER_OBJECT_KEY);
    },
  };
}

export interface MockSeedExecutionInput {
  client: DatabaseClient | null;
  db: DatabaseClient['db'] | null;
  storage?: AssetStoragePort;
  preflight: SeedProfilePreflight;
  env: SeedEnvironment;
  plan: SeedProfilePlan;
  /** Runtime-injected fixture password resolved from LOCAL_SEED_ACCOUNT_PASSWORD. */
  fixturePassword: string;
}

export interface LiveSeedExecutionInput {
  client: DatabaseClient | null;
  db: DatabaseClient['db'] | null;
  env: SeedEnvironment;
  bootstrap: BootstrapLecturerInput | null;
  decision: LiveBootstrapDecision;
  snapshot: SeedProfileSnapshot;
  plan: SeedProfilePlan;
}

export interface SeedProfileDeps {
  env?: SeedEnvironment;
  client?: DatabaseClient;
  store?: SeedProfileStore;
  bucket: SeedProfileBucket;
  storage?: AssetStoragePort;
  verifyEnvironment?: (profile: SeedProfile, env: SeedEnvironment) => void;
  verifyMockLocalTargets?: () => void;
  preflightMock?: () => Promise<SeedProfilePreflight>;
  executeMockSeed?: (
    input: MockSeedExecutionInput,
  ) => Promise<Record<string, unknown>>;
  executeLiveSeed?: (
    input: LiveSeedExecutionInput,
  ) => Promise<Record<string, unknown>>;
}

async function resolveLecturerIdByEmail(
  db: DatabaseClient['db'],
  email: string,
): Promise<string> {
  const [row] = await db
    .select({ id: userProfiles.id })
    .from(userProfiles)
    .innerJoin(users, eq(users.id, userProfiles.authUserId))
    .where(
      and(
        eq(userProfiles.role, 'lecturer'),
        drizzleSql`lower(${users.email}) = ${email.toLowerCase()}`,
      ),
    )
    .limit(1);
  if (!row) {
    throw new Error('Bootstrap Lecturer profile was not created');
  }
  return row.id;
}

async function executeLiveSeedDefault(
  input: LiveSeedExecutionInput,
): Promise<Record<string, unknown>> {
  const db = input.db;
  if (!db) throw new Error('Database client is required for live seeding');
  let lecturerId = input.decision.lecturerId;
  let bootstrapLecturer: Record<string, unknown> | null = null;
  try {
    if (input.decision.action === 'create' && input.bootstrap) {
      await bootstrapFirstLecturer({
        email: input.bootstrap.email,
        password: input.bootstrap.password,
        name: input.bootstrap.name,
      });
      lecturerId = await resolveLecturerIdByEmail(db, input.bootstrap.email);
      bootstrapLecturer = {
        status: 'created',
        email: input.bootstrap.email,
      };
    } else if (input.decision.action === 'existing' && input.bootstrap) {
      bootstrapLecturer = {
        status: 'existing',
        email: input.bootstrap.email,
      };
    }
  } finally {
    await closeAuth();
  }
  if (!lecturerId) {
    throw new Error(
      'Live seeding requires an active Lecturer for legal document ownership',
    );
  }
  const legalDocumentsResult = await seedLegalDocuments(db, lecturerId);
  return { bootstrapLecturer, legalDocuments: legalDocumentsResult };
}

async function executeMockSeedDefault(
  input: MockSeedExecutionInput,
): Promise<Record<string, unknown>> {
  const db = input.db;
  if (!db) throw new Error('Database client is required for mock seeding');
  return seedFullLocalDatabase(db, {
    storage: input.storage,
    accountPassword: input.fixturePassword,
    tolerateExistingAccountDrift: true,
  });
}

export interface RunSeedProfileInput {
  profile: SeedProfile;
  execute: boolean;
  bootstrapLecturer?: boolean;
  confirmFingerprint?: string;
  deps: SeedProfileDeps;
}

export async function runSeedProfile(
  input: RunSeedProfileInput,
): Promise<SeedProfileReport> {
  const { profile, execute } = input;
  const env = input.deps.env ?? process.env;
  if (input.deps.verifyEnvironment) {
    input.deps.verifyEnvironment(profile, env);
  } else if (profile === 'mock') {
    assertMockSeedEnvironment(env);
  } else {
    assertLiveSeedEnvironment(env);
  }
  const bootstrap =
    profile === 'live'
      ? resolveBootstrapLecturerInput(env, Boolean(input.bootstrapLecturer))
      : null;
  let fixturePassword: string | undefined;
  if (profile === 'mock') {
    try {
      fixturePassword = resolveSeedAccountPassword(
        env,
        LOCAL_SEED_ACCOUNT_PASSWORD_ENV,
      );
    } catch (error) {
      throw new SeedProfileRefusal(
        error instanceof Error ? error.message : String(error),
      );
    }
  }
  let preflight: SeedProfilePreflight;
  if (profile === 'mock') {
    if (input.deps.verifyMockLocalTargets) {
      input.deps.verifyMockLocalTargets();
    } else {
      assertLocalComposeTargets();
    }
    preflight = await (
      input.deps.preflightMock ??
      (() => preflightFullLocalSeed({ checkGarageWrite: false }))
    )();
  } else {
    preflight = { byteSize: 0, sha256: '', durationMs: 0 };
  }
  let store = input.deps.store;
  if (!store) {
    if (!input.deps.client) {
      throw new Error('Database client or store is required');
    }
    store = createSeedProfileStore(input.deps.client);
  }
  const snapshot = await store.readSnapshot({
    bootstrapEmail: bootstrap?.email,
    ...(fixturePassword ? { fixturePassword } : {}),
  });
  const bucketMarker = await input.deps.bucket.readMarker();
  const inspection = inspectSeedProfile({
    profile,
    env,
    snapshot,
    bucketMarker,
    bootstrap,
    confirmFingerprint: input.confirmFingerprint,
  });
  if (!execute) {
    return buildSeedProfileReport({
      mode: 'preview',
      profile,
      inspection,
    });
  }
  if (!inspection.plan.executable) {
    throw new SeedProfileRefusal(
      `Seed profile plan has blocking conflicts: ${inspection.plan.conflicts.join('; ')}`,
    );
  }
  const markers: NonNullable<SeedProfileReport['markers']> = {
    database: 'preserved',
    storage: 'preserved',
  };
  if (inspection.ownership.status === 'unowned') {
    await input.deps.bucket.writeMarker(formatStorageOwnershipMarker(profile));
    markers.storage = 'set';
    await store.writeDatabaseMarker(formatDatabaseOwnershipMarker(profile));
    markers.database = 'set';
  }
  const client = input.deps.client ?? null;
  const db = client?.db ?? null;
  let execution: Record<string, unknown>;
  if (profile === 'mock') {
    if (!fixturePassword) {
      throw new SeedProfileRefusal(
        `${LOCAL_SEED_ACCOUNT_PASSWORD_ENV} is required for mock seeding`,
      );
    }
    if (input.deps.executeMockSeed) {
      execution = await input.deps.executeMockSeed({
        client,
        db,
        storage: input.deps.storage,
        preflight,
        env,
        plan: inspection.plan,
        fixturePassword,
      });
    } else {
      execution = await executeMockSeedDefault({
        client,
        db,
        storage: input.deps.storage,
        preflight,
        env,
        plan: inspection.plan,
        fixturePassword,
      });
    }
  } else if (input.deps.executeLiveSeed) {
    execution = await input.deps.executeLiveSeed({
      client,
      db,
      env,
      bootstrap,
      decision: inspection.liveDecision ?? {
        action: 'none',
        lecturerId: null,
        bootstrapEmail: null,
      },
      snapshot,
      plan: inspection.plan,
    });
  } else {
    execution = await executeLiveSeedDefault({
      client,
      db,
      env,
      bootstrap,
      decision: inspection.liveDecision ?? {
        action: 'none',
        lecturerId: null,
        bootstrapEmail: null,
      },
      snapshot,
      plan: inspection.plan,
    });
  }
  return buildSeedProfileReport({
    mode: 'execute',
    profile,
    inspection,
    markers,
    execution,
  });
}

export interface SeedProfileCliOptions {
  profile: SeedProfile;
  execute: boolean;
  bootstrapLecturer: boolean;
  confirmFingerprint?: string;
}

const USAGE =
  'Usage: bun scripts/database/seed-profile.ts --profile mock|live [--execute] [--bootstrap-lecturer] [--confirm-fingerprint <fingerprint>]';

export function parseSeedProfileArgs(
  argv: readonly string[],
): SeedProfileCliOptions {
  let profile: SeedProfile | undefined;
  let execute = false;
  let bootstrapLecturer = false;
  let confirmFingerprint: string | undefined;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]!;
    if (arg === '--profile' || arg.startsWith('--profile=')) {
      const value =
        arg === '--profile' ? argv[++index] : arg.slice('--profile='.length);
      if (value !== 'mock' && value !== 'live') {
        throw new Error(USAGE);
      }
      if (profile) throw new Error(`Duplicate --profile\n${USAGE}`);
      profile = value;
    } else if (arg === '--execute') {
      execute = true;
    } else if (arg === '--bootstrap-lecturer') {
      bootstrapLecturer = true;
    } else if (
      arg === '--confirm-fingerprint' ||
      arg.startsWith('--confirm-fingerprint=')
    ) {
      const value =
        arg === '--confirm-fingerprint'
          ? argv[++index]
          : arg.slice('--confirm-fingerprint='.length);
      if (!value)
        throw new Error(`Missing --confirm-fingerprint value\n${USAGE}`);
      confirmFingerprint = value;
    } else if (arg === '--help' || arg === '-h') {
      throw new Error(USAGE);
    } else {
      throw new Error(`Unknown argument: ${arg}\n${USAGE}`);
    }
  }
  if (!profile) throw new Error(USAGE);
  return { profile, execute, bootstrapLecturer, confirmFingerprint };
}

if (import.meta.main) {
  let client: DatabaseClient | null = null;
  try {
    const options = parseSeedProfileArgs(Bun.argv.slice(2));
    const env = process.env;
    if (options.profile === 'mock') {
      assertMockSeedEnvironment(env);
    } else {
      assertLiveSeedEnvironment(env);
    }
    client = createDatabaseClient(env.DATABASE_URL!);
    const storage = getAssetStorage();
    const store = createSeedProfileStore(client);
    const bucket = createAssetStorageMarkerBucket(storage);
    const report = await runSeedProfile({
      profile: options.profile,
      execute: options.execute,
      bootstrapLecturer: options.bootstrapLecturer,
      confirmFingerprint: options.confirmFingerprint,
      deps: {
        env,
        client,
        store,
        bucket,
        storage,
      },
    });
    console.log(JSON.stringify(report, null, 2));
  } catch (error) {
    console.error(
      error instanceof Error ? error.message : 'Seed profile failed',
    );
    process.exitCode = 1;
  } finally {
    if (client) await client.close();
  }
}
