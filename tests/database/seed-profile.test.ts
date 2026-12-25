import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from 'bun:test';
import type { SQL } from 'bun';
import { hashPassword, verifyPassword } from 'better-auth/crypto';
import {
  createDatabaseClient,
  type DatabaseClient,
} from '../../src/infrastructure/database/client';
import { LocalMockAssetStorage } from '../../src/infrastructure/storage/mock-asset-storage';
import { inspectDummyAudio } from '../../scripts/database/preflight-full-seed';
import { seedFullLocalDatabase } from '../../scripts/database/seed-full';
import {
  createAssetStorageMarkerBucket,
  createSeedProfileStore,
  runSeedProfile,
} from '../../scripts/database/seed-profile';
import {
  formatDatabaseOwnershipMarker,
  formatStorageOwnershipMarker,
  parseDatabaseOwnershipMarker,
  parseStorageOwnershipMarker,
  SEED_OWNER_OBJECT_KEY,
  SeedProfileRefusal,
  type SeedEnvironment,
  type SeedProfileStore,
} from '../../scripts/database/seed-profile-guard';
import {
  createProfile,
  createSql,
  databaseUrl,
  resetAndMigrate,
} from './helpers';

let sql: SQL;
let client: DatabaseClient;
const storage = new LocalMockAssetStorage();
const bucket = createAssetStorageMarkerBucket(storage);
let store: SeedProfileStore;

const LIVE_BOOTSTRAP = {
  email: 'bootstrap.lecturer@example.test',
  password: 'Strong-Bootstrap-Pass-42',
  name: 'Bootstrap Lecturer',
};
const FIXTURE_PASSWORD = 'Fixture-Local-Rehearsal-42';

beforeAll(async () => {
  sql = createSql();
  await resetAndMigrate(sql);
  client = createDatabaseClient(databaseUrl());
  store = createSeedProfileStore(client);
});

async function clearDatabaseMarker(): Promise<void> {
  await sql`
    DO $$
    BEGIN
      EXECUTE format(
        'COMMENT ON DATABASE %I IS NULL',
        current_database()
      );
    END
    $$
  `;
}
beforeEach(async () => {
  await resetAndMigrate(sql);
  await clearDatabaseMarker();
  await storage.deleteObject(SEED_OWNER_OBJECT_KEY);
});
afterAll(async () => {
  await storage.deleteObject(SEED_OWNER_OBJECT_KEY);
  await clearDatabaseMarker();
  await resetAndMigrate(sql);
  await client.close();
  await sql.close();
});

function testEnv(
  extra: Record<string, string | undefined> = {},
): SeedEnvironment {
  return {
    DATABASE_URL: databaseUrl(),
    ASSET_STORAGE_DRIVER: 's3',
    S3_ENDPOINT: 'http://127.0.0.1:3900',
    S3_BUCKET: 'iserve-test-assets',
    S3_ACCESS_KEY_ID: 'test-access-key',
    S3_SECRET_ACCESS_KEY: 'test-secret-key',
    LOCAL_SEED_ACCOUNT_PASSWORD: FIXTURE_PASSWORD,
    ...extra,
  };
}

async function runMock(execute: boolean) {
  const preflight = await inspectDummyAudio();
  return runSeedProfile({
    profile: 'mock',
    execute,
    deps: {
      env: testEnv(),
      client,
      store,
      bucket,
      storage,
      verifyEnvironment: () => {},
      verifyMockLocalTargets: () => {},
      preflightMock: async () => preflight,
      executeMockSeed: async (input) => {
        if (!input.db) throw new Error('Mock execution requires a database');
        return seedFullLocalDatabase(input.db, {
          storage: input.storage,
          preflight: input.preflight,
          assertEnvironment: () => {},
          accountPassword: input.fixturePassword,
          tolerateExistingAccountDrift: true,
        });
      },
    },
  });
}

async function runLive(
  execute: boolean,
  extra: Record<string, string | undefined> = {},
) {
  const env = testEnv({
    BOOTSTRAP_LECTURER_EMAIL: LIVE_BOOTSTRAP.email,
    BOOTSTRAP_LECTURER_PASSWORD: LIVE_BOOTSTRAP.password,
    BOOTSTRAP_LECTURER_NAME: LIVE_BOOTSTRAP.name,
    ...extra,
  });
  const saved = {
    DATABASE_URL: process.env.DATABASE_URL,
    BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET,
    BETTER_AUTH_URL: process.env.BETTER_AUTH_URL,
  };
  process.env.DATABASE_URL = databaseUrl();
  process.env.BETTER_AUTH_SECRET ||=
    'test-secret-0123456789abcdef0123456789abcdef';
  process.env.BETTER_AUTH_URL ||= 'http://localhost:3000';
  try {
    return await runSeedProfile({
      profile: 'live',
      execute,
      bootstrapLecturer: true,
      deps: {
        env,
        client,
        store,
        bucket,
        storage,
      },
    });
  } finally {
    if (saved.DATABASE_URL === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = saved.DATABASE_URL;
    if (saved.BETTER_AUTH_SECRET === undefined)
      delete process.env.BETTER_AUTH_SECRET;
    else process.env.BETTER_AUTH_SECRET = saved.BETTER_AUTH_SECRET;
    if (saved.BETTER_AUTH_URL === undefined) delete process.env.BETTER_AUTH_URL;
    else process.env.BETTER_AUTH_URL = saved.BETTER_AUTH_URL;
  }
}

async function logicalCounts(): Promise<Record<string, number>> {
  const queries: Record<string, () => Promise<Array<{ count: number }>>> = {
    users: () =>
      sql<{ count: number }[]>`SELECT count(*)::int AS count FROM app.users`,
    profiles: () =>
      sql<
        { count: number }[]
      >`SELECT count(*)::int AS count FROM app.user_profiles`,
    accounts: () =>
      sql<{ count: number }[]>`SELECT count(*)::int AS count FROM app.accounts`,
    learning_units: () =>
      sql<
        { count: number }[]
      >`SELECT count(*)::int AS count FROM app.learning_units`,
    learning_unit_versions: () =>
      sql<
        { count: number }[]
      >`SELECT count(*)::int AS count FROM app.learning_unit_versions`,
    scenarios: () =>
      sql<
        { count: number }[]
      >`SELECT count(*)::int AS count FROM app.scenarios`,
    activity_configurations: () =>
      sql<
        { count: number }[]
      >`SELECT count(*)::int AS count FROM app.activity_configurations`,
    activity_configuration_versions: () =>
      sql<
        { count: number }[]
      >`SELECT count(*)::int AS count FROM app.activity_configuration_versions`,
    legal_documents: () =>
      sql<
        { count: number }[]
      >`SELECT count(*)::int AS count FROM app.legal_documents`,
    banners: () =>
      sql<{ count: number }[]>`SELECT count(*)::int AS count FROM app.banners`,
    learning_assets: () =>
      sql<
        { count: number }[]
      >`SELECT count(*)::int AS count FROM app.learning_assets`,
    practice_sessions: () =>
      sql<
        { count: number }[]
      >`SELECT count(*)::int AS count FROM app.practice_sessions`,
    assessment_results: () =>
      sql<
        { count: number }[]
      >`SELECT count(*)::int AS count FROM app.assessment_results`,
    assessment_dimension_results: () =>
      sql<
        { count: number }[]
      >`SELECT count(*)::int AS count FROM app.assessment_dimension_results`,
    research_consents: () =>
      sql<
        { count: number }[]
      >`SELECT count(*)::int AS count FROM app.research_consents`,
    synthetic_provenance: () =>
      sql<
        { count: number }[]
      >`SELECT count(*)::int AS count FROM app.synthetic_provenance`,
    ai_usage_records: () =>
      sql<
        { count: number }[]
      >`SELECT count(*)::int AS count FROM app.ai_usage_records`,
    rubric_versions: () =>
      sql<
        { count: number }[]
      >`SELECT count(*)::int AS count FROM app.rubric_versions`,
    ai_configuration_versions: () =>
      sql<
        { count: number }[]
      >`SELECT count(*)::int AS count FROM app.ai_configuration_versions`,
    student_statistics: () =>
      sql<
        { count: number }[]
      >`SELECT count(*)::int AS count FROM app.student_statistics`,
  };
  const result: Record<string, number> = {};
  for (const [name, query] of Object.entries(queries)) {
    const [row] = await query();
    result[name] = Number(row?.count ?? 0);
  }
  return result;
}

async function stableKeys() {
  const userRows = await sql<{ email: string }[]>`
    SELECT email FROM app.users ORDER BY email
  `;
  const profileRows = await sql<{ slug: string }[]>`
    SELECT slug FROM app.user_profiles ORDER BY slug
  `;
  const practiceRows = await sql<{ creation_key: string }[]>`
    SELECT creation_key FROM app.practice_sessions ORDER BY creation_key
  `;
  const legalRows = await sql<{ key: string }[]>`
    SELECT document_id || ':' || locale AS key
      FROM app.legal_documents
     ORDER BY key
  `;
  const assetRows = await sql<
    {
      id: string;
      object_key: string;
      kind: string;
      state: string;
      byte_size: number | null;
      sha256: string | null;
      source_digest: string | null;
    }[]
  >`
    SELECT id, object_key, kind, state, byte_size, sha256, source_digest
      FROM app.learning_assets
     ORDER BY id
  `;
  const questionAssetRows = await sql<
    { id: string; audio_asset_id: string | null }[]
  >`
    SELECT id, audio_asset_id
      FROM app.activity_questions
     ORDER BY id
  `;
  return {
    users: userRows.map((row) => row.email),
    profiles: profileRows.map((row) => row.slug),
    practiceKeys: practiceRows.map((row) => row.creation_key),
    legalKeys: legalRows.map((row) => row.key),
    assets: assetRows,
    questionAssets: questionAssetRows,
  };
}

describe('seed profile mock', () => {
  test('previews without writes and re-running preserves stable keys and edits', async () => {
    const preview = await runMock(false);
    expect(preview.status).toBe('preview');
    expect(preview.ownership.status).toBe('unowned');
    expect(preview.planned.inserts.fixture_accounts).toBeGreaterThan(0);
    expect((await logicalCounts()).users).toBe(0);
    expect((await logicalCounts()).legal_documents).toBe(0);
    expect((await logicalCounts()).practice_sessions).toBe(0);
    const [commentBefore] = await sql<{ comment: string | null }[]>`
      SELECT shobj_description(oid, 'pg_database') AS comment
        FROM pg_database
       WHERE datname = current_database()
    `;
    expect(commentBefore?.comment ?? null).toBeNull();
    expect(await storage.verifyObject(SEED_OWNER_OBJECT_KEY)).toEqual({
      exists: false,
      byteSize: null,
      sha256: null,
      contentType: null,
    });

    const first = await runMock(true);
    expect(first.status).toBe('executed');
    expect(first.markers).toEqual({ database: 'set', storage: 'set' });
    const firstCounts = await logicalCounts();
    const firstKeys = await stableKeys();
    expect(firstCounts.users).toBeGreaterThan(0);
    expect(firstCounts.practice_sessions).toBeGreaterThan(0);
    expect(firstCounts.legal_documents).toBeGreaterThan(0);

    const [databaseMarker] = await sql<{ comment: string | null }[]>`
      SELECT shobj_description(oid, 'pg_database') AS comment
        FROM pg_database
       WHERE datname = current_database()
    `;
    expect(
      parseDatabaseOwnershipMarker(databaseMarker?.comment ?? null),
    ).toEqual({ state: 'mock', profile: 'mock' });
    const object = await storage.getStoredObject(SEED_OWNER_OBJECT_KEY);
    expect(
      parseStorageOwnershipMarker(
        object ? new TextDecoder().decode(object.bytes) : null,
      ),
    ).toEqual({ state: 'mock', profile: 'mock' });

    const editedTitle = 'Lecturer edited Unit 2 draft title';
    // Sealed versions are immutable; a Lecturer edit creates a new draft
    // version that a repeated seed must preserve untouched.
    await sql`
      INSERT INTO app.learning_unit_versions (
        unit_id, version_no, title, objectives, materials, schema_version,
        sealed_at, created_at, updated_at
      )
      SELECT lu.id, latest.version_no + 1, ${editedTitle},
             latest.objectives, latest.materials, latest.schema_version,
             NULL, now(), now()
        FROM app.learning_units lu
        JOIN LATERAL (
          SELECT version_no, objectives, materials, schema_version
            FROM app.learning_unit_versions
           WHERE unit_id = lu.id
           ORDER BY version_no DESC
           LIMIT 1
        ) latest ON true
       WHERE lu.slug = 'menu-talk-and-order-taking'
    `;
    const changedPassword = 'Changed-Student-Pass-789';
    const changedHash = await hashPassword(changedPassword);
    await sql`
      UPDATE app.accounts
         SET password = ${changedHash}
       WHERE "providerId" = 'credential'
         AND "userId" = (
           SELECT id FROM app.users WHERE email = 'mahasiswa@example.com'
         )
    `;

    const countsAfterEdit = await logicalCounts();
    const second = await runMock(true);
    expect(second.status).toBe('executed');
    expect(second.markers).toEqual({
      database: 'preserved',
      storage: 'preserved',
    });
    expect(await logicalCounts()).toEqual(countsAfterEdit);
    expect(await stableKeys()).toEqual(firstKeys);
    const [storedTitle] = await sql<{ title: string }[]>`
      SELECT luv.title
        FROM app.learning_unit_versions luv
        JOIN app.learning_units lu ON lu.id = luv.unit_id
       WHERE lu.slug = 'menu-talk-and-order-taking'
         AND luv.sealed_at IS NULL
    `;
    expect(storedTitle?.title).toBe(editedTitle);
    const [credential] = await sql<{ password: string }[]>`
      SELECT a.password
        FROM app.accounts a
        JOIN app.users u ON u.id = a."userId"
       WHERE u.email = 'mahasiswa@example.com'
         AND a."providerId" = 'credential'
    `;
    expect(credential?.password).toBe(changedHash);
    expect(
      await verifyPassword({
        hash: credential!.password,
        password: changedPassword,
      }),
    ).toBe(true);
    expect(
      await verifyPassword({
        hash: credential!.password,
        password: FIXTURE_PASSWORD,
      }),
    ).toBe(false);
  }, 120_000);
});
describe('seed profile live', () => {
  test('empty target twice yields only legal documents and the authorized bootstrap Lecturer', async () => {
    const preview = await runLive(false);
    expect(preview.status).toBe('preview');
    expect(preview.validation.approvals.status).toBe('blocked');
    expect((await logicalCounts()).users).toBe(0);
    expect((await logicalCounts()).legal_documents).toBe(0);

    const first = await runLive(true);
    expect(first.status).toBe('executed');
    expect(first.markers).toEqual({ database: 'set', storage: 'set' });
    expect(JSON.stringify(first)).not.toContain(LIVE_BOOTSTRAP.password);
    expect(first.execution?.bootstrapLecturer).toMatchObject({
      status: 'created',
      email: LIVE_BOOTSTRAP.email,
    });
    expect(first.execution?.legalDocuments).toEqual({
      created: 4,
      existing: 0,
      total: 4,
    });
    const firstCounts = await logicalCounts();
    expect(firstCounts.users).toBe(1);
    expect(firstCounts.profiles).toBe(1);
    expect(firstCounts.accounts).toBe(1);
    expect(firstCounts.legal_documents).toBe(4);
    expect(firstCounts.learning_units).toBe(0);
    expect(firstCounts.banners).toBe(0);
    expect(firstCounts.practice_sessions).toBe(0);
    expect(firstCounts.assessment_results).toBe(0);
    expect(firstCounts.research_consents).toBe(0);
    expect(firstCounts.synthetic_provenance).toBe(0);
    expect(firstCounts.ai_usage_records).toBe(0);
    expect(firstCounts.rubric_versions).toBe(0);
    expect(firstCounts.ai_configuration_versions).toBe(0);

    const [lecturer] = await sql<
      { id: string; email: string; role: string; status: string }[]
    >`
      SELECT up.id, u.email, up.role, up.status
        FROM app.user_profiles up
        JOIN app.users u ON u.id = up.auth_user_id
    `;
    expect(lecturer).toMatchObject({
      email: LIVE_BOOTSTRAP.email,
      role: 'lecturer',
      status: 'active',
    });
    const [credential] = await sql<{ password: string }[]>`
      SELECT password FROM app.accounts WHERE "providerId" = 'credential'
    `;
    expect(credential?.password).not.toBe(FIXTURE_PASSWORD);
    expect(
      await verifyPassword({
        hash: credential!.password,
        password: LIVE_BOOTSTRAP.password,
      }),
    ).toBe(true);
    expect(
      await verifyPassword({
        hash: credential!.password,
        password: FIXTURE_PASSWORD,
      }),
    ).toBe(false);
    const legalOwners = await sql<{ updated_by: string }[]>`
      SELECT DISTINCT updated_by FROM app.legal_documents
    `;
    expect(legalOwners).toEqual([{ updated_by: lecturer!.id }]);
    const [databaseMarker] = await sql<{ comment: string | null }[]>`
      SELECT shobj_description(oid, 'pg_database') AS comment
        FROM pg_database
       WHERE datname = current_database()
    `;
    expect(
      parseDatabaseOwnershipMarker(databaseMarker?.comment ?? null),
    ).toEqual({ state: 'live', profile: 'live' });
    const object = await storage.getStoredObject(SEED_OWNER_OBJECT_KEY);
    expect(
      parseStorageOwnershipMarker(
        object ? new TextDecoder().decode(object.bytes) : null,
      ),
    ).toEqual({ state: 'live', profile: 'live' });

    const secondPreview = await runLive(false);
    expect(secondPreview.planned.preserved.legal_documents).toBe(4);
    expect(secondPreview.planned.preserved.bootstrap_lecturer).toBe(1);
    expect(secondPreview.planned.inserts).toEqual({});

    const second = await runLive(true);
    expect(second.status).toBe('executed');
    expect(second.markers).toEqual({
      database: 'preserved',
      storage: 'preserved',
    });
    expect(second.execution?.bootstrapLecturer).toMatchObject({
      status: 'existing',
      email: LIVE_BOOTSTRAP.email,
    });
    expect(second.execution?.legalDocuments).toEqual({
      created: 0,
      existing: 4,
      total: 4,
    });
    expect(await logicalCounts()).toEqual(firstCounts);
  }, 120_000);
});
describe('seed profile mock refusals', () => {
  test('refuses a contaminated participant/consent target before writes', async () => {
    const profile = await createProfile(sql, 'student');
    await sql`
      INSERT INTO app.research_consents
        (subject_profile_id, policy_version, scope, decision, recorded_by)
      VALUES (
        ${profile.profileId},
        'v1',
        'protected_processing',
        'granted',
        'test'
      )
    `;
    const before = await logicalCounts();
    let refusal: unknown;
    try {
      await runMock(true);
    } catch (error) {
      refusal = error;
    }
    expect(refusal).toBeInstanceOf(SeedProfileRefusal);
    expect((refusal as Error).message).toMatch(/participant or retained/);
    expect(await logicalCounts()).toEqual(before);
    const [comment] = await sql<{ comment: string | null }[]>`
      SELECT shobj_description(oid, 'pg_database') AS comment
        FROM pg_database
       WHERE datname = current_database()
    `;
    expect(comment?.comment ?? null).toBeNull();
    expect((await storage.verifyObject(SEED_OWNER_OBJECT_KEY)).exists).toBe(
      false,
    );
  }, 60_000);
  test('refuses a retained live-owned target before writes', async () => {
    await store.writeDatabaseMarker(formatDatabaseOwnershipMarker('live'));
    await bucket.writeMarker(formatStorageOwnershipMarker('live'));
    const before = await logicalCounts();
    let refusal: unknown;
    try {
      await runMock(true);
    } catch (error) {
      refusal = error;
    }
    expect(refusal).toBeInstanceOf(SeedProfileRefusal);
    expect((refusal as Error).message).toMatch(/owned by the live profile/);
    expect(await logicalCounts()).toEqual(before);
    const [comment] = await sql<{ comment: string | null }[]>`
      SELECT shobj_description(oid, 'pg_database') AS comment
        FROM pg_database
       WHERE datname = current_database()
    `;
    expect(parseDatabaseOwnershipMarker(comment?.comment ?? null)).toEqual({
      state: 'live',
      profile: 'live',
    });
    const object = await storage.getStoredObject(SEED_OWNER_OBJECT_KEY);
    expect(
      parseStorageOwnershipMarker(
        object ? new TextDecoder().decode(object.bytes) : null,
      ),
    ).toEqual({ state: 'live', profile: 'live' });
  }, 60_000);
});
