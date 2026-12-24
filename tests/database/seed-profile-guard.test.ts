import { describe, expect, test } from 'bun:test';
import { LOCAL_FIXTURE_ACCOUNTS } from '../../scripts/database/fixtures/accounts';
import { SEED_BANNERS } from '../../scripts/database/seed-banners';
import { SEED_LEGAL_DOCUMENTS } from '../../scripts/database/seed-legal-documents';
import {
  assertLiveSeedEnvironment,
  assertMockSeedEnvironment,
  buildSeedProfileReport,
  buildSeedTarget,
  EXPECTED_MOCK_PRACTICE_SESSIONS,
  formatDatabaseOwnershipMarker,
  formatStorageOwnershipMarker,
  inspectSeedProfile,
  LIVE_UNRESOLVED_APPROVALS,
  parseDatabaseOwnershipMarker,
  parseStorageOwnershipMarker,
  resolveBootstrapLecturerInput,
  resolveOwnership,
  SeedProfileRefusal,
  type BootstrapLecturerInput,
  type SeedEnvironment,
  type SeedProfileBucket,
  type SeedProfileSnapshot,
  type SeedProfileStore,
} from '../../scripts/database/seed-profile-guard';
import { runSeedProfile } from '../../scripts/database/seed-profile';

const mockEnv: SeedEnvironment = {
  DATABASE_URL: 'postgresql://iserve:local@127.0.0.1:5434/iserve',
  POSTGRES_DB: 'iserve',
  POSTGRES_DEV_PORT: '5434',
  POSTGRES_USER: 'iserve',
  ASSET_STORAGE_DRIVER: 's3',
  S3_ENDPOINT: 'http://127.0.0.1:3900',
  GARAGE_S3_PORT: '3900',
  S3_BUCKET: 'iserve-dev-assets',
  AI_PROVIDER_MODE: 'mock',
  LOCAL_SEED_ACCOUNT_PASSWORD: 'Fixture-Local-Rehearsal-42',
};

const liveEnv: SeedEnvironment = {
  DATABASE_URL: 'postgresql://app:db-password@127.0.0.1:5433/iserve_test',
  ASSET_STORAGE_DRIVER: 's3',
  S3_ENDPOINT: 'http://127.0.0.1:3900',
  S3_BUCKET: 'iserve-test-assets',
  S3_ACCESS_KEY_ID: 'test-access-key',
  S3_SECRET_ACCESS_KEY: 'test-secret-key',
};

const validBootstrap: BootstrapLecturerInput = {
  email: 'lead.lecturer@example.test',
  password: 'Strong-Lecturer-Pass-42',
  name: 'Lead Lecturer',
};

function cleanSnapshot(
  overrides: Partial<SeedProfileSnapshot> = {},
): SeedProfileSnapshot {
  return {
    databaseComment: null,
    schemaReady: true,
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
    ...overrides,
  };
}

function bootstrapEnv(
  overrides: Record<string, string | undefined> = {},
): SeedEnvironment {
  return {
    ...liveEnv,
    BOOTSTRAP_LECTURER_EMAIL: validBootstrap.email,
    BOOTSTRAP_LECTURER_PASSWORD: validBootstrap.password,
    BOOTSTRAP_LECTURER_NAME: validBootstrap.name,
    ...overrides,
  };
}

function expectRefusal(fn: () => unknown, pattern: RegExp): void {
  let caught: unknown;
  try {
    fn();
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(SeedProfileRefusal);
  expect((caught as Error).message).toMatch(pattern);
}

describe('seed profile environment guards', () => {
  test('mock profile accepts the local Compose database, Garage bucket and mock AI', () => {
    expect(() => assertMockSeedEnvironment(mockEnv)).not.toThrow();
  });

  test.each([
    [{ ...mockEnv, AI_SPEECH_MODE: 'real' }, /mock mode/],
    [{ ...mockEnv, NODE_ENV: 'production' }, /production/],
    [
      {
        ...mockEnv,
        DATABASE_URL: 'postgresql://iserve:local@db.example.com/iserve',
      },
      /database/,
    ],
    [
      {
        ...mockEnv,
        DATABASE_URL: 'postgresql://iserve:local@127.0.0.1:5434/iserve_test',
      },
      /database/,
    ],
    [{ ...mockEnv, S3_ENDPOINT: 'https://storage.example.com' }, /Garage/],
    [{ ...mockEnv, S3_BUCKET: 'production-assets' }, /Garage/],
  ])(
    'mock profile rejects unsafe environment configuration',
    (env, pattern) => {
      expectRefusal(() => assertMockSeedEnvironment(env), pattern);
    },
  );

  test('live profile accepts a test database with persistent S3 configuration', () => {
    expect(() => assertLiveSeedEnvironment(liveEnv)).not.toThrow();
  });

  test.each([
    [{ ...liveEnv, DATABASE_URL: undefined }, /DATABASE_URL/],
    [
      { ...liveEnv, DATABASE_URL: 'mysql://app:pass@localhost:3306/iserve' },
      /postgres/,
    ],
    [{ ...liveEnv, ASSET_STORAGE_DRIVER: 'mock' }, /s3 asset storage/],
    [{ ...liveEnv, S3_ENDPOINT: undefined }, /S3_ENDPOINT/],
    [{ ...liveEnv, S3_BUCKET: undefined }, /S3_BUCKET/],
    [{ ...liveEnv, S3_ACCESS_KEY_ID: undefined }, /S3_ACCESS_KEY_ID/],
    [{ ...liveEnv, S3_SECRET_ACCESS_KEY: undefined }, /S3_SECRET_ACCESS_KEY/],
  ])(
    'live profile rejects incomplete or non-persistent storage',
    (env, pattern) => {
      expectRefusal(() => assertLiveSeedEnvironment(env), pattern);
    },
  );
});

describe('seed target fingerprint redaction', () => {
  test('never exposes credentials while staying deterministic for the same target', () => {
    const target = buildSeedTarget({
      ...liveEnv,
      DATABASE_URL:
        'postgresql://secret-user:super-secret-db-password@db.internal.example:5432/iserve_prod',
      S3_ENDPOINT:
        'https://endpoint-user:endpoint-secret@storage.example.com:9000',
      S3_BUCKET: 'prod-assets',
      S3_ACCESS_KEY_ID: 'secret-access-key-id',
      S3_SECRET_ACCESS_KEY: 'secret-access-key-value',
    });
    const serialized = JSON.stringify(target);
    expect(target.fingerprint).toMatch(/^[0-9a-f]{24}$/);
    expect(serialized).not.toContain('super-secret-db-password');
    expect(serialized).not.toContain('secret-user');
    expect(serialized).not.toContain('endpoint-user');
    expect(serialized).not.toContain('endpoint-secret');
    expect(serialized).not.toContain('secret-access-key-id');
    expect(serialized).not.toContain('secret-access-key-value');
    expect(target.display).toContain('db.internal.example:5432/iserve_prod');
    expect(target.display).toContain('prod-assets');
    const sameTargetDifferentCredentials = buildSeedTarget({
      ...liveEnv,
      DATABASE_URL:
        'postgresql://other-user:other-password@db.internal.example:5432/iserve_prod',
      S3_ENDPOINT:
        'https://endpoint-user:endpoint-secret@storage.example.com:9000',
      S3_BUCKET: 'prod-assets',
      S3_ACCESS_KEY_ID: 'other-key',
      S3_SECRET_ACCESS_KEY: 'other-secret',
    });
    expect(sameTargetDifferentCredentials.fingerprint).toBe(target.fingerprint);
    const differentBucket = buildSeedTarget({
      ...liveEnv,
      DATABASE_URL:
        'postgresql://secret-user:super-secret-db-password@db.internal.example:5432/iserve_prod',
      S3_ENDPOINT:
        'https://endpoint-user:endpoint-secret@storage.example.com:9000',
      S3_BUCKET: 'prod-assets-v2',
      S3_ACCESS_KEY_ID: 'secret-access-key-id',
      S3_SECRET_ACCESS_KEY: 'secret-access-key-value',
    });
    expect(differentBucket.fingerprint).not.toBe(target.fingerprint);
  });
});

describe('ownership marker guards', () => {
  test('parses only exact profile markers', () => {
    expect(parseDatabaseOwnershipMarker(null)).toEqual({
      state: 'none',
      profile: null,
    });
    expect(parseDatabaseOwnershipMarker('ordinary comment')).toEqual({
      state: 'none',
      profile: null,
    });
    expect(
      parseDatabaseOwnershipMarker(formatDatabaseOwnershipMarker('mock')),
    ).toEqual({ state: 'mock', profile: 'mock' });
    expect(parseDatabaseOwnershipMarker('iserve.seed-owner/v1:other')).toEqual({
      state: 'invalid',
      profile: null,
    });
    expect(
      parseStorageOwnershipMarker(formatStorageOwnershipMarker('live')),
    ).toEqual({ state: 'live', profile: 'live' });
    expect(parseStorageOwnershipMarker('{"profile":"mock"}')).toEqual({
      state: 'invalid',
      profile: null,
    });
  });

  test('requires both database and asset namespace markers to agree', () => {
    expect(resolveOwnership(null, null, 'mock').status).toBe('unowned');
    expect(
      resolveOwnership(
        formatDatabaseOwnershipMarker('mock'),
        formatStorageOwnershipMarker('mock'),
        'mock',
      ),
    ).toEqual({
      status: 'owned',
      profile: 'mock',
      database: 'mock',
      storage: 'mock',
    });
    expectRefusal(
      () =>
        resolveOwnership(
          formatDatabaseOwnershipMarker('live'),
          formatStorageOwnershipMarker('live'),
          'mock',
        ),
      /owned by the live profile/,
    );
    expectRefusal(
      () =>
        resolveOwnership(
          formatDatabaseOwnershipMarker('mock'),
          formatStorageOwnershipMarker('mock'),
          'live',
        ),
      /contaminated target with the mock ownership marker/,
    );
    expectRefusal(
      () =>
        resolveOwnership(
          formatDatabaseOwnershipMarker('mock'),
          formatStorageOwnershipMarker('live'),
          'mock',
        ),
      /mismatch/,
    );
    expectRefusal(
      () =>
        resolveOwnership(formatDatabaseOwnershipMarker('mock'), null, 'mock'),
      /Incomplete ownership markers/,
    );
    expectRefusal(
      () => resolveOwnership('iserve.seed-owner/v1:bogus', null, 'mock'),
      /unrecognized/,
    );
  });
});

describe('bootstrap Lecturer validation', () => {
  test('requires all three variables only when requested', () => {
    expect(resolveBootstrapLecturerInput({}, false)).toBeNull();
    expectRefusal(
      () => resolveBootstrapLecturerInput({}, true),
      /BOOTSTRAP_LECTURER_EMAIL/,
    );
    expectRefusal(
      () =>
        resolveBootstrapLecturerInput(
          bootstrapEnv({ BOOTSTRAP_LECTURER_PASSWORD: undefined }),
          true,
        ),
      /BOOTSTRAP_LECTURER_PASSWORD/,
    );
  });

  test('rejects default passwords, fixture emails and invalid credentials', () => {
    expectRefusal(
      () =>
        resolveBootstrapLecturerInput(
          bootstrapEnv({ BOOTSTRAP_LECTURER_PASSWORD: 'password123' }),
          true,
        ),
      /default or fixture password/,
    );
    expectRefusal(
      () =>
        resolveBootstrapLecturerInput(
          bootstrapEnv({ BOOTSTRAP_LECTURER_EMAIL: 'dosen@example.com' }),
          true,
        ),
      /fixture account/,
    );
    expectRefusal(
      () =>
        resolveBootstrapLecturerInput(
          bootstrapEnv({ BOOTSTRAP_LECTURER_PASSWORD: 'short' }),
          true,
        ),
      /8 to 128/,
    );
    const resolved = resolveBootstrapLecturerInput(bootstrapEnv(), true);
    expect(resolved).toEqual(validBootstrap);
  });
});

describe('profile contamination and plan shape', () => {
  test('mock profile refuses participant, consent and non-fixture session data', () => {
    for (const overrides of [
      { consentRowCount: 1 },
      { nonFixtureUserCount: 1 },
      { nonFixturePracticeSessionCount: 1 },
    ]) {
      expectRefusal(
        () =>
          inspectSeedProfile({
            profile: 'mock',
            env: mockEnv,
            snapshot: cleanSnapshot(overrides),
            bucketMarker: null,
            bootstrap: null,
          }),
        /participant or retained target/,
      );
    }
  });

  const liveContaminationCases: Array<Partial<SeedProfileSnapshot>> = [
    { fixtureAccountEmails: ['dosen@example.com'] },
    { fixturePracticeSessionCount: 1 },
    { syntheticProvenanceCount: 1 },
    { syntheticUnitVersionCount: 1 },
    { syntheticAiConfigCount: 1 },
    { syntheticRubricCount: 1 },
    { syntheticBannerIds: [SEED_BANNERS[0]!.bannerId] },
  ];
  test.each(liveContaminationCases)(
    'live profile refuses contaminated target',
    (overrides) => {
      expectRefusal(
        () =>
          inspectSeedProfile({
            profile: 'live',
            env: liveEnv,
            snapshot: cleanSnapshot(overrides),
            bucketMarker: null,
            bootstrap: validBootstrap,
          }),
        /contaminated target/,
      );
    },
  );

  test('refuses an uninitialized schema before any plan', () => {
    expectRefusal(
      () =>
        inspectSeedProfile({
          profile: 'mock',
          env: mockEnv,
          snapshot: cleanSnapshot({ schemaReady: false }),
          bucketMarker: null,
          bootstrap: null,
        }),
      /not initialized/,
    );
  });

  test('mock plan reports insert, update, preserved and conflict shape', () => {
    const snapshot = cleanSnapshot({
      fixtureAccountEmails: LOCAL_FIXTURE_ACCOUNTS.slice(0, 2).map(
        (account) => account.email,
      ),
      fixtureAccountConflicts: [LOCAL_FIXTURE_ACCOUNTS[1]!.email],
      unitSlugs: ['menu-talk-and-order-taking'],
      legalDocuments: [
        {
          documentId: 'privacy',
          locale: 'en',
          content: { type: 'doc', content: [] },
        },
      ],
      fixturePracticeSessionCount: 7,
    });
    const inspection = inspectSeedProfile({
      profile: 'mock',
      env: mockEnv,
      snapshot,
      bucketMarker: null,
      bootstrap: null,
    });
    expect(inspection.target.isolated).toBe(false);
    expect(inspection.plan.executable).toBe(true);
    expect(inspection.plan.updates).toEqual({});
    expect(inspection.plan.inserts.fixture_accounts).toBe(
      LOCAL_FIXTURE_ACCOUNTS.length - 2,
    );
    expect(inspection.plan.preserved.fixture_accounts).toBe(2);
    expect(inspection.plan.inserts.learning_units).toBe(1);
    expect(inspection.plan.preserved.learning_units).toBe(1);
    expect(inspection.plan.inserts.legal_documents).toBe(
      SEED_LEGAL_DOCUMENTS.length - 1,
    );
    expect(inspection.plan.preserved.legal_documents).toBe(1);
    expect(inspection.plan.inserts.practice_sessions).toBe(
      EXPECTED_MOCK_PRACTICE_SESSIONS - 7,
    );
    expect(inspection.plan.preserved.practice_sessions).toBe(7);
    expect(inspection.plan.inserts.banners).toBe(SEED_BANNERS.length);
    expect(inspection.plan.conflicts).toContain(
      `fixture_accounts:${LOCAL_FIXTURE_ACCOUNTS[1]!.email}:modified-preserved`,
    );
    expect(inspection.plan.conflicts).toContain(
      'legal_documents:privacy:en:edited-preserved',
    );
  });

  test('live plan seeds only legal documents and requested bootstrap Lecturer, reporting blocked approvals', () => {
    const inspection = inspectSeedProfile({
      profile: 'live',
      env: bootstrapEnv(),
      snapshot: cleanSnapshot(),
      bucketMarker: null,
      bootstrap: validBootstrap,
    });
    expect(inspection.plan.executable).toBe(true);
    expect(inspection.plan.inserts).toEqual({
      bootstrap_lecturer: 1,
      legal_documents: SEED_LEGAL_DOCUMENTS.length,
    });
    expect(inspection.plan.updates).toEqual({});
    expect(inspection.plan.preserved).toEqual({});
    expect(inspection.liveDecision).toEqual({
      action: 'create',
      lecturerId: null,
      bootstrapEmail: validBootstrap.email,
    });
    const report = buildSeedProfileReport({
      mode: 'preview',
      profile: 'live',
      inspection,
    });
    expect(report.validation.approvals.status).toBe('blocked');
    expect(report.blocked).toHaveLength(LIVE_UNRESOLVED_APPROVALS.length);
    expect(report.blocked.join(' ')).toContain('O-03');
    expect(report.blocked.join(' ')).toContain('O-05');
    expect(report.blocked.join(' ')).toContain('O-07');
    const serialized = JSON.stringify(report);
    expect(serialized).not.toContain(validBootstrap.password);
    expect(report.bootstrapLecturer).toEqual({
      requested: true,
      email: validBootstrap.email,
      name: validBootstrap.name,
    });
  });

  test('live plan preserves edited legal copy and blocks conflicting bootstrap', () => {
    const edited = inspectSeedProfile({
      profile: 'live',
      env: bootstrapEnv(),
      snapshot: cleanSnapshot({
        legalDocuments: [
          {
            documentId: 'privacy',
            locale: 'en',
            content: {
              type: 'doc',
              content: [
                {
                  type: 'paragraph',
                  content: [{ type: 'text', text: 'Edited copy' }],
                },
              ],
            },
          },
        ],
      }),
      bucketMarker: null,
      bootstrap: validBootstrap,
    });
    expect(edited.plan.executable).toBe(true);
    expect(edited.plan.preserved.legal_documents).toBe(1);
    expect(edited.plan.inserts.legal_documents).toBe(
      SEED_LEGAL_DOCUMENTS.length - 1,
    );
    expect(edited.plan.conflicts).toContain(
      'legal_documents:privacy:en:edited-preserved',
    );

    const conflicting = inspectSeedProfile({
      profile: 'live',
      env: bootstrapEnv(),
      snapshot: cleanSnapshot({
        lecturers: [
          {
            id: 'other-lecturer',
            email: 'other@example.test',
            status: 'active',
          },
        ],
      }),
      bucketMarker: null,
      bootstrap: { ...validBootstrap, email: 'new@example.test' },
    });
    expect(conflicting.plan.executable).toBe(false);
    expect(conflicting.plan.conflicts.join(' ')).toContain(
      'bootstrap_lecturer',
    );
  });

  test('live profile requires explicit matching fingerprint for non-isolated targets', () => {
    const nonIsolatedEnv: SeedEnvironment = {
      ...bootstrapEnv(),
      DATABASE_URL: 'postgresql://app:pass@db.internal.example:5432/iserve',
      S3_ENDPOINT: 'https://assets.internal.example',
    };
    const target = buildSeedTarget(nonIsolatedEnv);
    expect(target.isolated).toBe(false);
    const snapshot = cleanSnapshot({
      lecturers: [
        { id: 'lect-1', email: 'lead@example.test', status: 'active' },
      ],
    });
    expectRefusal(
      () =>
        inspectSeedProfile({
          profile: 'live',
          env: nonIsolatedEnv,
          snapshot,
          bucketMarker: null,
          bootstrap: null,
        }),
      /non-isolated/,
    );
    expectRefusal(
      () =>
        inspectSeedProfile({
          profile: 'live',
          env: nonIsolatedEnv,
          snapshot,
          bucketMarker: null,
          bootstrap: null,
          confirmFingerprint: 'wrong-fingerprint',
        }),
      /non-isolated/,
    );
    const confirmed = inspectSeedProfile({
      profile: 'live',
      env: nonIsolatedEnv,
      snapshot,
      bucketMarker: null,
      bootstrap: null,
      confirmFingerprint: target.fingerprint,
    });
    expect(confirmed.plan.executable).toBe(true);
    expect(confirmed.plan.inserts.legal_documents).toBe(
      SEED_LEGAL_DOCUMENTS.length,
    );
  });
});

describe('preview and execute write boundaries', () => {
  function createFakes() {
    const markerWrites: string[] = [];
    const databaseWrites: string[] = [];
    const executeCalls: unknown[] = [];
    const reads = { snapshot: 0, bucket: 0 };
    const snapshot = cleanSnapshot();
    const store: SeedProfileStore = {
      async readSnapshot() {
        reads.snapshot += 1;
        return snapshot;
      },
      async writeDatabaseMarker(marker) {
        databaseWrites.push(marker);
      },
    };
    const bucket: SeedProfileBucket = {
      async readMarker() {
        reads.bucket += 1;
        return null;
      },
      async writeMarker(marker) {
        markerWrites.push(marker);
      },
    };
    return { markerWrites, databaseWrites, executeCalls, reads, store, bucket };
  }

  test('preview reads the target but never writes database, bucket or seed records', async () => {
    const fakes = createFakes();
    const report = await runSeedProfile({
      profile: 'mock',
      execute: false,
      deps: {
        env: mockEnv,
        store: fakes.store,
        bucket: fakes.bucket,
        verifyEnvironment: () => {},
        verifyMockLocalTargets: () => {},
        preflightMock: async () => ({
          byteSize: 1,
          sha256: 'a'.repeat(64),
          durationMs: 10,
        }),
        executeMockSeed: async (input) => {
          fakes.executeCalls.push(input);
          return {};
        },
      },
    });
    expect(report.mode).toBe('preview');
    expect(report.status).toBe('preview');
    expect(report.planned.inserts.fixture_accounts).toBe(
      LOCAL_FIXTURE_ACCOUNTS.length,
    );
    expect(report.planned.updates).toEqual({});
    expect(report.planned.conflicts).toEqual([]);
    expect(report.validation.passed).toBe(true);
    expect(report.target.fingerprint).toMatch(/^[0-9a-f]{24}$/);
    expect(JSON.stringify(report)).not.toContain('local@');
    expect(fakes.reads).toEqual({ snapshot: 1, bucket: 1 });
    expect(fakes.markerWrites).toEqual([]);
    expect(fakes.databaseWrites).toEqual([]);
    expect(fakes.executeCalls).toEqual([]);
  });

  test('execute writes both ownership markers and invokes the seed exactly once', async () => {
    const fakes = createFakes();
    const report = await runSeedProfile({
      profile: 'mock',
      execute: true,
      deps: {
        env: mockEnv,
        store: fakes.store,
        bucket: fakes.bucket,
        verifyEnvironment: () => {},
        verifyMockLocalTargets: () => {},
        preflightMock: async () => ({
          byteSize: 1,
          sha256: 'a'.repeat(64),
          durationMs: 10,
        }),
        executeMockSeed: async (input) => {
          fakes.executeCalls.push({ plan: input.plan });
          return { seeded: true };
        },
      },
    });
    expect(report.status).toBe('executed');
    expect(report.markers).toEqual({ database: 'set', storage: 'set' });
    expect(report.execution).toEqual({ seeded: true });
    expect(fakes.markerWrites).toEqual([formatStorageOwnershipMarker('mock')]);
    expect(fakes.databaseWrites).toEqual([
      formatDatabaseOwnershipMarker('mock'),
    ]);
    expect(fakes.executeCalls).toHaveLength(1);
  });
});
