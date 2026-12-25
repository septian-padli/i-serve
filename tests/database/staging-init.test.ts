import { describe, expect, test } from 'bun:test';
import { hashPassword, verifyPassword } from 'better-auth/crypto';
import {
  formatDatabaseOwnershipMarker,
  formatStorageOwnershipMarker,
  buildSeedTarget,
  isKnownWeakPassword,
  KNOWN_WEAK_PASSWORDS,
  SeedProfileRefusal,
  type SeedEnvironment,
} from '../../scripts/database/seed-profile-guard';
import {
  STAGING_QA_ACCOUNTS,
  STAGING_QA_PASSWORD_ENV,
} from '../../scripts/database/qa-accounts';
import {
  runStagingInit,
  inspectStagingInit,
  type StagingInitSnapshot,
  type StagingInitStore,
} from '../../scripts/database/staging-init';
import {
  STAGING_QA_HISTORY_FIELDS,
  STAGING_QA_UNIT_SLUGS,
  StagingQaContentConflictError,
  type StagingQaContentConflict,
  type StagingQaContentReadiness,
  type StagingQaInitializationReport,
} from '../../scripts/database/staging-content';
import { SEED_LEGAL_DOCUMENTS } from '../../scripts/database/seed-legal-documents';
import { SEED_UNITS } from '../../scripts/database/seed-content';

const LECTURER_PASSWORD = 'Staging-QA-Lecturer-42';
const STUDENT_PASSWORD = 'Staging-QA-Student-43';
const STAGING_ENV: SeedEnvironment = {
  NODE_ENV: 'production',
  ISERVE_DEPLOYMENT_PROFILE: 'client',
  DATABASE_URL: 'postgresql://iserve:secret-db-pass@db:5432/iserve_staging',
  ASSET_STORAGE_DRIVER: 's3',
  S3_ENDPOINT: 'http://garage:3900',
  S3_BUCKET: 'iserve-staging-assets',
  S3_ACCESS_KEY_ID: 'staging-access-key',
  S3_SECRET_ACCESS_KEY: 'staging-secret-key',
  [STAGING_QA_PASSWORD_ENV.lecturer]: LECTURER_PASSWORD,
  [STAGING_QA_PASSWORD_ENV.student]: STUDENT_PASSWORD,
};

function stagingEnv(
  overrides: Record<string, string | undefined> = {},
): SeedEnvironment {
  return { ...STAGING_ENV, ...overrides };
}

function localRehearsalEnv(
  overrides: Record<string, string | undefined> = {},
): SeedEnvironment {
  return stagingEnv({
    NODE_ENV: 'test',
    ISERVE_DEPLOYMENT_PROFILE: 'local',
    ISERVE_LOCAL_REHEARSAL_ACK: '1',
    DATABASE_URL: 'postgresql://local:secret@127.0.0.1:5434/iserve_test',
    S3_ENDPOINT: 'http://127.0.0.1:3900',
    S3_BUCKET: 'iserve-test-assets',
    ...overrides,
  });
}

function fakeHistory(): StagingQaInitializationReport['historyBefore'] {
  const counts = Object.fromEntries(
    STAGING_QA_HISTORY_FIELDS.map((field) => [field, 0]),
  );
  return counts as unknown as StagingQaInitializationReport['historyBefore'];
}

interface FakeAccount {
  userId: string;
  email: string;
  name: string;
  emailVerified: boolean;
  role: string;
  status: string;
  slug: string;
  profileId: string;
  preferredLocale: string | null;
  preferredTheme: string;
  passwordHash: string;
}

class FakeInitWorld {
  databaseComment: string | null = null;
  storageMarker: string | null = null;
  accounts: FakeAccount[] = [];
  units = new Set<string>();
  legal = new Map<string, unknown>();
  practiceSessionCount = 3;
  bannerCount = 1;
  failContentOnce = false;
  failLegalOnce = false;
  previewConflicts: StagingQaContentConflict[] = [];
  calls: string[] = [];
  readonly bucket = {
    readMarker: async () => {
      this.calls.push('read-storage-marker');
      return this.storageMarker;
    },
    writeMarker: async (marker: string) => {
      this.calls.push(`write-storage-marker:${marker}`);
      this.storageMarker = marker;
    },
  };
  readonly store: StagingInitStore = {
    readSnapshot: async () => this.snapshot(),
    writeDatabaseMarker: async (marker) => {
      this.calls.push(`write-db-marker:${marker}`);
      this.databaseComment = marker;
    },
    createQaAccount: async ({ account, passwordHash }) => {
      this.calls.push(`create-account:${account.email}`);
      const userId = `user-${this.accounts.length + 1}`;
      const profileId = `profile-${this.accounts.length + 1}`;
      const slug = `usr-${String(this.accounts.length + 1).padStart(32, 'a')}`;
      this.accounts.push({
        userId,
        email: account.email,
        name: account.name,
        emailVerified: account.emailVerified,
        role: account.role,
        status: account.status,
        slug,
        profileId,
        preferredLocale: account.preferredLocale,
        preferredTheme: account.preferredTheme,
        passwordHash,
      });
      return { userId, profileId, slug };
    },
    previewContent: () => this.previewContent(),
    seedLegalDocuments: async (lecturerId) => {
      this.calls.push(`seed-legal:${lecturerId}`);
      if (this.failLegalOnce) {
        this.failLegalOnce = false;
        throw new Error('simulated legal failure');
      }
      let created = 0;
      for (const spec of SEED_LEGAL_DOCUMENTS) {
        const key = `${spec.documentId}:${spec.locale}`;
        if (!this.legal.has(key)) {
          this.legal.set(key, structuredClone(spec.content));
          created += 1;
        }
      }
      return {
        created,
        existing: SEED_LEGAL_DOCUMENTS.length - created,
        total: SEED_LEGAL_DOCUMENTS.length,
      };
    },
    seedBanners: async (lecturerId) => {
      this.calls.push(`seed-banners:${lecturerId}`);
      const created = this.bannerCount === 0 ? 3 : 0;
      this.bannerCount += created;
      return { created };
    },
    seedContent: async () => {
      this.calls.push('seed-content');
      if (this.failContentOnce) {
        this.failContentOnce = false;
        throw new Error('simulated content failure');
      }
      const seededUnits: string[] = [];
      const existingUnits: string[] = [];
      for (const unit of SEED_UNITS) {
        if (this.units.has(unit.slug)) existingUnits.push(unit.slug);
        else {
          this.units.add(unit.slug);
          seededUnits.push(unit.slug);
        }
      }
      return {
        mode: 'execute',
        ok: this.previewConflicts.length === 0,
        seededUnits,
        existingUnits,
        scenarios: 0,
        publishedActivities: 0,
        draftActivities: 0,
        units: STAGING_QA_UNIT_SLUGS.map((slug) => ({
          unitSlug: slug,
          action: seededUnits.includes(slug)
            ? ('create' as const)
            : ('preserve' as const),
          conflicts: [],
        })),
        conflicts: [...this.previewConflicts],
        recovery: [],
        historyBefore: fakeHistory(),
        historyAfter: fakeHistory(),
        readiness: this.buildContentReadiness(),
      };
    },
  };

  async previewContent(): Promise<StagingQaInitializationReport> {
    this.calls.push('preview-content');
    const conflicts = [...this.previewConflicts];
    const conflictSlugs = new Set(
      conflicts.map((conflict) => conflict.unitSlug),
    );
    return {
      mode: 'preview',
      ok: conflicts.length === 0,
      seededUnits: [],
      existingUnits: STAGING_QA_UNIT_SLUGS.filter((slug) =>
        this.units.has(slug),
      ),
      scenarios: 0,
      publishedActivities: 0,
      draftActivities: 0,
      units: STAGING_QA_UNIT_SLUGS.map((slug) => ({
        unitSlug: slug,
        action: conflictSlugs.has(slug)
          ? ('conflict' as const)
          : this.units.has(slug)
            ? ('preserve' as const)
            : ('create' as const),
        conflicts: conflicts.filter((conflict) => conflict.unitSlug === slug),
      })),
      conflicts,
      recovery: conflicts.length > 0 ? ['Repair the existing Unit'] : [],
      historyBefore: fakeHistory(),
      historyAfter: fakeHistory(),
      readiness: this.buildContentReadiness(conflicts),
    };
  }

  buildContentReadiness(
    conflicts: readonly StagingQaContentConflict[] = [],
  ): StagingQaContentReadiness {
    const expectedSpecs = SEED_UNITS.filter((unit) =>
      STAGING_QA_UNIT_SLUGS.includes(
        unit.slug as (typeof STAGING_QA_UNIT_SLUGS)[number],
      ),
    );
    const expectedScenarios = expectedSpecs.flatMap((unit) => unit.scenarios);
    const conflictSlugs = new Set(
      conflicts.map((conflict) => conflict.unitSlug),
    );
    const completeSpecs = expectedSpecs.filter(
      (unit) => this.units.has(unit.slug) && !conflictSlugs.has(unit.slug),
    );
    const presentScenarios = completeSpecs.flatMap((unit) => unit.scenarios);
    const inventory = {
      units: completeSpecs.length,
      scenarios: presentScenarios.length,
      activities: presentScenarios.reduce(
        (total, scenario) =>
          total +
          (scenario.conversation ? 1 : 0) +
          (scenario.activity ? 1 : 0) +
          (scenario.vocabFocus ? 1 : 0),
        0,
      ),
      publishedConversations: presentScenarios.filter(
        (scenario) => scenario.conversation !== undefined,
      ).length,
      draftCatchThePointBanks: presentScenarios.filter(
        (scenario) => scenario.activity !== undefined,
      ).length,
      draftVocabFocusPools: presentScenarios.filter(
        (scenario) => scenario.vocabFocus !== undefined,
      ).length,
      totalQuestions: presentScenarios.reduce(
        (total, scenario) => total + (scenario.activity?.questions.length ?? 0),
        0,
      ),
      totalVocabReferences: presentScenarios.reduce(
        (total, scenario) =>
          total + (scenario.vocabFocus?.references.length ?? 0),
        0,
      ),
      byUnit: {},
      byScenario: {},
      expected: {
        units: expectedSpecs.length,
        scenarios: expectedScenarios.length,
        activities: expectedScenarios.reduce(
          (total, scenario) =>
            total +
            (scenario.conversation ? 1 : 0) +
            (scenario.activity ? 1 : 0) +
            (scenario.vocabFocus ? 1 : 0),
          0,
        ),
        questionsPerScenario: null,
        questionsPerUnit: null,
        totalQuestions: 0,
        totalVocabReferences: 0,
        byUnit: {},
        byScenario: {},
      },
    };
    return {
      ready:
        completeSpecs.length === expectedSpecs.length && conflicts.length === 0,
      qaRunnable: false,
      participantReady: false,
      units: STAGING_QA_UNIT_SLUGS.map((slug) => ({
        unitSlug: slug,
        present: this.units.has(slug),
        errors:
          this.units.has(slug) && conflictSlugs.has(slug)
            ? ['Simulated existing Unit conflict']
            : [],
        existingReadinessIssues: [],
        scenarios: [],
      })),
      matrix: [],
      catalog: {
        listOk: true,
        publishedSlugs: [],
        expectedUnitSlugs: [...STAGING_QA_UNIT_SLUGS],
        discoverableUnitSlugs: [],
        retrievableUnitSlugs: [],
        retrievableScenarioKeys: [],
        errors: [],
      },
      inventory,
      audio: {
        totalAssets: 0,
        readyAssets: 0,
        reviewedAssets: 0,
        pendingAssets: 0,
        failedAssets: 0,
        byKind: {},
        reviewedQuestionAudioCount: 0,
        reviewedVocabAudioCount: 0,
      },
      history: fakeHistory(),
      openPolicyDecisions: [],
      errors: [],
    } as unknown as StagingQaContentReadiness;
  }

  addAccount(input: {
    email: string;
    name: string;
    role: 'lecturer' | 'student';
    status?: 'active' | 'inactive';
    emailVerified?: boolean;
    password: string;
    preferredLocale?: string;
    preferredTheme?: string;
  }): FakeAccount {
    const index = this.accounts.length + 1;
    const slug = `usr-${String(index).padStart(32, 'b')}`;
    const account: FakeAccount = {
      userId: `user-${index}`,
      email: input.email,
      name: input.name,
      emailVerified: input.emailVerified ?? true,
      role: input.role,
      status: input.status ?? 'active',
      slug,
      profileId: `profile-${index}`,
      preferredLocale: input.preferredLocale ?? 'id',
      preferredTheme: input.preferredTheme ?? 'dark',
      passwordHash: '',
    };
    this.accounts.push(account);
    return account;
  }

  async snapshot(): Promise<StagingInitSnapshot> {
    const qaEmails = new Set(
      STAGING_QA_ACCOUNTS.map((account) => account.email.toLowerCase()),
    );
    const qaUsers = this.accounts
      .filter((account) => qaEmails.has(account.email.toLowerCase()))
      .map((account) => ({
        id: account.userId,
        email: account.email,
        name: account.name,
        emailVerified: account.emailVerified,
        profile: {
          id: account.profileId,
          slug: account.slug,
          role: account.role,
          status: account.status,
          preferredLocale: account.preferredLocale,
          preferredTheme: account.preferredTheme,
        },
        credential: { password: account.passwordHash },
      }));
    return {
      databaseComment: this.databaseComment,
      schemaReady: true,
      qaUsers,
      otherLecturers: this.accounts
        .filter(
          (account) =>
            account.role === 'lecturer' &&
            !qaEmails.has(account.email.toLowerCase()),
        )
        .map((account) => ({
          id: account.profileId,
          email: account.email,
          status: account.status,
        })),
      legalDocuments: [...this.legal.entries()].map(([key, content]) => {
        const [documentId, locale] = key.split(':') as [string, string];
        return { documentId, locale, content };
      }),
      unitSlugs: [...this.units],
      practiceSessionCount: this.practiceSessionCount,
      bannerCount: this.bannerCount,
    };
  }
}

async function seededWorld(
  password: string,
  account: (typeof STAGING_QA_ACCOUNTS)[number],
  world: FakeInitWorld,
) {
  const created = world.addAccount({
    email: account.email,
    name: account.name,
    role: account.role,
    password,
    preferredLocale: account.preferredLocale,
    preferredTheme: account.preferredTheme,
  });
  created.passwordHash = await hashPassword(password);
  return created;
}

describe('staging init guards', () => {
  test('empty target previews without writes and reports no credentials', async () => {
    const world = new FakeInitWorld();
    const report = await runStagingInit({
      env: STAGING_ENV,
      execute: false,
      deps: { store: world.store, bucket: world.bucket },
    });
    expect(report.mode).toBe('plan');
    expect(report.status).toBe('planned');
    expect(report.executable).toBe(true);
    expect(report.ownership.status).toBe('unowned');
    expect(report.planned.inserts.qa_accounts).toBe(2);
    expect(report.planned.inserts.learning_units).toBe(
      STAGING_QA_UNIT_SLUGS.length,
    );
    expect(report.planned.inserts.legal_documents).toBe(
      SEED_LEGAL_DOCUMENTS.length,
    );
    expect(report.planned.preserved.practice_sessions).toBe(3);
    expect(report.planned.preserved.banners).toBe(1);
    expect(report.contentReadiness.blockedApprovals.map((a) => a.id)).toEqual([
      'O-03',
      'O-05',
      'O-07',
    ]);
    expect(report.qaAccounts).toEqual([
      {
        email: 'dosen@example.com',
        role: 'lecturer',
        status: 'active',
        slug: null,
        credentialState: 'create',
      },
      {
        email: 'mahasiswa@example.com',
        role: 'student',
        status: 'active',
        slug: null,
        credentialState: 'create',
      },
    ]);
    expect(report.markers).toBeUndefined();
    expect(report.execution).toBeUndefined();
    expect(world.databaseComment).toBeNull();
    expect(world.storageMarker).toBeNull();
    expect(world.accounts).toEqual([]);
    expect(world.units.size).toBe(0);
    expect(world.legal.size).toBe(0);
    expect(world.calls.filter((call) => call.includes('write'))).toEqual([]);
    const serialized = JSON.stringify(report);
    expect(serialized).not.toContain(LECTURER_PASSWORD);
    expect(serialized).not.toContain(STUDENT_PASSWORD);
    expect(serialized).not.toContain('secret-db-pass');
    expect(serialized).not.toContain('staging-secret-key');
    expect(serialized).not.toContain('staging-access-key');
    expect(report.target.fingerprint).toBe(
      buildSeedTarget(STAGING_ENV).fingerprint,
    );
  });

  test.each([
    [
      { ISERVE_DEPLOYMENT_PROFILE: undefined },
      /ISERVE_DEPLOYMENT_PROFILE=client/,
    ],
    [{ ISERVE_DEPLOYMENT_PROFILE: 'demo' }, /ISERVE_DEPLOYMENT_PROFILE=client/],
    [
      { ISERVE_DEPLOYMENT_PROFILE: 'local' },
      /ISERVE_DEPLOYMENT_PROFILE=client/,
    ],
    [{ NODE_ENV: 'development' }, /NODE_ENV=production/],
    [
      { DATABASE_URL: 'postgresql://u:p@db:5432/iserve' },
      /refuse target|iserve_staging/,
    ],
    [
      { DATABASE_URL: 'postgresql://u:p@other:5432/iserve_staging' },
      /refuse target/,
    ],
    [
      { DATABASE_URL: 'postgresql://u:p@db:5433/iserve_staging' },
      /refuse target/,
    ],
    [{ ASSET_STORAGE_DRIVER: 'mock' }, /s3 asset storage|persistent/],
    [{ S3_ENDPOINT: 'http://127.0.0.1:3900' }, /non-loopback/],
    [{ S3_BUCKET: undefined }, /S3_BUCKET/],
    [{ S3_ACCESS_KEY_ID: undefined }, /S3_ACCESS_KEY_ID/],
    [{ S3_SECRET_ACCESS_KEY: undefined }, /S3_SECRET_ACCESS_KEY/],
  ])('refuses unsafe staging environment %j', async (overrides, pattern) => {
    const world = new FakeInitWorld();
    let caught: unknown;
    try {
      await runStagingInit({
        env: stagingEnv(overrides),
        execute: false,
        deps: { store: world.store, bucket: world.bucket },
      });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(SeedProfileRefusal);
    expect((caught as Error).message).toMatch(pattern);
    expect(world.calls).toEqual([]);
  });

  test('requires explicit fingerprint on execute and rejects wrong fingerprint', async () => {
    const world = new FakeInitWorld();
    const target = buildSeedTarget(STAGING_ENV);
    let caught: unknown;
    try {
      await runStagingInit({
        env: STAGING_ENV,
        execute: true,
        deps: { store: world.store, bucket: world.bucket },
      });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(SeedProfileRefusal);
    expect((caught as Error).message).toMatch(/--confirm-fingerprint/);

    caught = undefined;
    try {
      await runStagingInit({
        env: STAGING_ENV,
        execute: true,
        confirmFingerprint: '0'.repeat(24),
        deps: { store: world.store, bucket: world.bucket },
      });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(SeedProfileRefusal);
    expect((caught as Error).message).toMatch(/Fingerprint mismatch/);
    expect(world.calls).toEqual([]);
    expect(target.fingerprint).toMatch(/^[0-9a-f]{24}$/);
  });

  test('local rehearsal requires explicit acknowledgement and safe loopback targets', async () => {
    const world = new FakeInitWorld();
    let caught: unknown;
    try {
      await runStagingInit({
        env: localRehearsalEnv({ ISERVE_LOCAL_REHEARSAL_ACK: undefined }),
        execute: false,
        localRehearsal: true,
        deps: { store: world.store, bucket: world.bucket },
      });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(SeedProfileRefusal);
    expect((caught as Error).message).toMatch(/ISERVE_LOCAL_REHEARSAL_ACK/);

    caught = undefined;
    try {
      await runStagingInit({
        env: localRehearsalEnv({ NODE_ENV: 'production' }),
        execute: false,
        localRehearsal: true,
        deps: { store: world.store, bucket: world.bucket },
      });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(SeedProfileRefusal);
    expect((caught as Error).message).toMatch(/production/);

    caught = undefined;
    try {
      await runStagingInit({
        env: localRehearsalEnv({
          DATABASE_URL: 'postgresql://u:p@127.0.0.1:5434/iserve',
        }),
        execute: false,
        localRehearsal: true,
        deps: { store: world.store, bucket: world.bucket },
      });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(SeedProfileRefusal);
    expect((caught as Error).message).toMatch(/test-named database/);

    caught = undefined;
    try {
      await runStagingInit({
        env: localRehearsalEnv({
          S3_ENDPOINT: 'https://storage.example.com',
        }),
        execute: false,
        localRehearsal: true,
        deps: { store: world.store, bucket: world.bucket },
      });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(SeedProfileRefusal);
    expect((caught as Error).message).toMatch(/loopback s3 storage/);

    const env = localRehearsalEnv();
    const target = buildSeedTarget(env);
    const report = await runStagingInit({
      env,
      execute: false,
      localRehearsal: true,
      deps: { store: world.store, bucket: world.bucket },
    });
    expect(report.localRehearsal).toBe(true);
    expect(report.target.isolated).toBe(true);
    expect(report.target.fingerprint).toBe(target.fingerprint);
  });

  test('marker mismatches, incomplete or mock markers fail closed before writes', async () => {
    const cases: Array<{
      comment: string | null;
      marker: string | null;
      pattern: RegExp;
    }> = [
      {
        comment: formatDatabaseOwnershipMarker('mock'),
        marker: formatStorageOwnershipMarker('mock'),
        pattern: /contaminated target with the mock ownership marker/,
      },
      {
        comment: formatDatabaseOwnershipMarker('live'),
        marker: null,
        pattern: /Incomplete ownership markers/,
      },
      {
        comment: null,
        marker: formatStorageOwnershipMarker('live'),
        pattern: /Incomplete ownership markers/,
      },
      {
        comment: formatDatabaseOwnershipMarker('live'),
        marker: formatStorageOwnershipMarker('mock'),
        pattern: /mismatch/,
      },
      {
        comment: 'iserve.seed-owner/v1:bogus',
        marker: formatStorageOwnershipMarker('live'),
        pattern: /unrecognized/,
      },
      {
        comment: formatDatabaseOwnershipMarker('live'),
        marker: '{"schema":"iserve.seed-owner/v1","profile":"other"}',
        pattern: /unrecognized/,
      },
    ];
    for (const item of cases) {
      const world = new FakeInitWorld();
      world.databaseComment = item.comment;
      world.storageMarker = item.marker;
      let caught: unknown;
      try {
        await runStagingInit({
          env: STAGING_ENV,
          execute: true,
          confirmFingerprint: buildSeedTarget(STAGING_ENV).fingerprint,
          deps: { store: world.store, bucket: world.bucket },
        });
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(SeedProfileRefusal);
      expect((caught as Error).message).toMatch(item.pattern);
      expect(world.accounts).toEqual([]);
      expect(world.units.size).toBe(0);
      expect(world.legal.size).toBe(0);
      expect(world.calls.filter((call) => call.includes('write'))).toEqual([]);
    }
  });

  test('missing or invalid QA password injection fails closed', async () => {
    const world = new FakeInitWorld();
    for (const env of [
      stagingEnv({ [STAGING_QA_PASSWORD_ENV.lecturer]: undefined }),
      stagingEnv({ [STAGING_QA_PASSWORD_ENV.student]: 'short' }),
      stagingEnv({ [STAGING_QA_PASSWORD_ENV.student]: ' '.repeat(12) }),
      stagingEnv({ [STAGING_QA_PASSWORD_ENV.lecturer]: 'x'.repeat(129) }),
    ]) {
      let caught: unknown;
      try {
        await runStagingInit({
          env,
          execute: false,
          deps: { store: world.store, bucket: world.bucket },
        });
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(SeedProfileRefusal);
      expect((caught as Error).message).toMatch(
        /STAGING_QA_(LECTURER|STUDENT)_PASSWORD/,
      );
    }
  });

  test('refuses uninitialized schema before writes', async () => {
    const world = new FakeInitWorld();
    const store: StagingInitStore = {
      ...world.store,
      readSnapshot: async () => ({
        ...(await world.snapshot()),
        schemaReady: false,
      }),
    };
    let caught: unknown;
    try {
      await runStagingInit({
        env: STAGING_ENV,
        execute: false,
        deps: { store, bucket: world.bucket },
      });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(SeedProfileRefusal);
    expect((caught as Error).message).toMatch(/schema is not initialized/);
  });
});

describe('staging init execution and idempotency', () => {
  test('executes from an empty target, sets live markers and creates only QA base records', async () => {
    const world = new FakeInitWorld();
    const target = buildSeedTarget(STAGING_ENV);
    const report = await runStagingInit({
      env: STAGING_ENV,
      execute: true,
      confirmFingerprint: target.fingerprint,
      now: new Date('2026-12-25T00:00:00.000Z'),
      deps: { store: world.store, bucket: world.bucket },
    });
    expect(report.mode).toBe('execute');
    expect(report.status).toBe('executed');
    expect(report.markers).toEqual({ database: 'set', storage: 'set' });
    expect(world.databaseComment).toBe(formatDatabaseOwnershipMarker('live'));
    expect(world.storageMarker).toBe(formatStorageOwnershipMarker('live'));
    expect(world.accounts).toHaveLength(2);
    expect(world.units.size).toBe(STAGING_QA_UNIT_SLUGS.length);
    expect(world.legal.size).toBe(SEED_LEGAL_DOCUMENTS.length);
    const lecturer = world.accounts.find(
      (account) => account.email === 'dosen@example.com',
    )!;
    const student = world.accounts.find(
      (account) => account.email === 'mahasiswa@example.com',
    )!;
    expect(lecturer).toMatchObject({
      name: 'Dewi Lestari',
      role: 'lecturer',
      status: 'active',
      emailVerified: true,
    });
    expect(student).toMatchObject({
      name: 'Alya Putri',
      role: 'student',
      status: 'active',
      emailVerified: true,
    });
    expect(
      await verifyPassword({
        hash: lecturer.passwordHash,
        password: LECTURER_PASSWORD,
      }),
    ).toBe(true);
    expect(
      await verifyPassword({
        hash: lecturer.passwordHash,
        password: STUDENT_PASSWORD,
      }),
    ).toBe(false);
    expect(
      await verifyPassword({
        hash: student.passwordHash,
        password: STUDENT_PASSWORD,
      }),
    ).toBe(true);
    expect(world.calls).toContain(`seed-legal:${lecturer.profileId}`);
    expect(report.execution?.accounts.created).toEqual([
      'dosen@example.com',
      'mahasiswa@example.com',
    ]);
    expect(report.execution?.accounts.preserved).toEqual([]);
    expect(report.execution?.legalDocuments).toEqual({
      created: SEED_LEGAL_DOCUMENTS.length,
      existing: 0,
      total: SEED_LEGAL_DOCUMENTS.length,
    });
    expect(report.execution?.content.seededUnits.sort()).toEqual(
      [...STAGING_QA_UNIT_SLUGS].sort(),
    );
    expect(report.execution?.content).toMatchObject({
      mode: 'execute',
      ok: true,
      conflicts: [],
    });
    expect(report.execution?.content.readiness).not.toBeNull();
    expect(report.contentReadiness.ok).toBe(true);
    expect(report.contentReadiness.readiness).not.toBeNull();
    expect(report.contentReadiness.units.present.sort()).toEqual(
      [...STAGING_QA_UNIT_SLUGS].sort(),
    );
    expect(report.contentReadiness.units.missing).toEqual([]);
    expect(report.contentReadiness.scenarios).toMatchObject({
      expected: 4,
      knownFromPreview: true,
      present: 4,
      conversationPublished: 4,
      activityDraft: 4,
      vocabFocusDraft: 4,
    });
    expect(report.qaAccounts.map((account) => account.credentialState)).toEqual(
      ['created', 'created'],
    );
    expect(report.planned.preserved.practice_sessions).toBe(3);
    expect(
      report.qaAccounts.every((account) => account.slug?.startsWith('usr-')),
    ).toBe(true);
    const serialized = JSON.stringify(report);
    expect(serialized).not.toContain(LECTURER_PASSWORD);
    expect(serialized).not.toContain(STUDENT_PASSWORD);
    expect(serialized).not.toContain('secret-db-pass');
  });

  test('rerun preserves markers and creates nothing new', async () => {
    const world = new FakeInitWorld();
    const target = buildSeedTarget(STAGING_ENV);
    await runStagingInit({
      env: STAGING_ENV,
      execute: true,
      confirmFingerprint: target.fingerprint,
      deps: { store: world.store, bucket: world.bucket },
    });
    const snapshotBefore = JSON.stringify(await world.snapshot());
    world.calls = [];
    const second = await runStagingInit({
      env: STAGING_ENV,
      execute: true,
      confirmFingerprint: target.fingerprint,
      deps: { store: world.store, bucket: world.bucket },
    });
    expect(second.executable).toBe(true);
    expect(second.planned.inserts).toEqual({});
    expect(second.planned.conflicts).toEqual([]);
    expect(second.markers).toEqual({
      database: 'preserved',
      storage: 'preserved',
    });
    expect(second.execution?.accounts.created).toEqual([]);
    expect(second.execution?.accounts.preserved).toEqual([
      'dosen@example.com',
      'mahasiswa@example.com',
    ]);
    expect(second.execution?.legalDocuments).toEqual({
      created: 0,
      existing: SEED_LEGAL_DOCUMENTS.length,
      total: SEED_LEGAL_DOCUMENTS.length,
    });
    expect(second.qaAccounts.map((account) => account.credentialState)).toEqual(
      ['present', 'present'],
    );
    expect(JSON.stringify(await world.snapshot())).toBe(snapshotBefore);
    expect(world.calls.filter((call) => call.startsWith('write-'))).toEqual([]);
  });

  test('preserves edited accounts, credentials and legal copy while reporting conflicts', async () => {
    const world = new FakeInitWorld();
    const target = buildSeedTarget(STAGING_ENV);
    await runStagingInit({
      env: STAGING_ENV,
      execute: true,
      confirmFingerprint: target.fingerprint,
      deps: { store: world.store, bucket: world.bucket },
    });
    const lecturer = world.accounts.find(
      (account) => account.email === 'dosen@example.com',
    )!;
    const student = world.accounts.find(
      (account) => account.email === 'mahasiswa@example.com',
    )!;
    lecturer.name = 'Edited Lecturer Name';
    const rotatedHash = await hashPassword('Rotated-Student-Pass-999');
    student.passwordHash = rotatedHash;
    const editedLegal = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'text', text: 'Lecturer edited legal copy' }],
        },
      ],
    };
    world.legal.set('privacy:en', editedLegal);

    const rerun = await runStagingInit({
      env: STAGING_ENV,
      execute: true,
      confirmFingerprint: target.fingerprint,
      deps: { store: world.store, bucket: world.bucket },
    });
    expect(rerun.executable).toBe(true);
    expect(rerun.planned.conflicts).toContain(
      'qa_accounts:dosen@example.com:name-modified-preserved',
    );
    expect(rerun.planned.conflicts).toContain(
      'qa_accounts:mahasiswa@example.com:credential-mismatch-preserved',
    );
    expect(rerun.planned.conflicts).toContain(
      'legal_documents:privacy:en:edited-preserved',
    );
    expect(rerun.qaAccounts).toContainEqual({
      email: 'mahasiswa@example.com',
      role: 'student',
      status: 'active',
      slug: student.slug,
      credentialState: 'mismatch-preserved',
    });
    expect(lecturer.name).toBe('Edited Lecturer Name');
    expect(student.passwordHash).toBe(rotatedHash);
    expect(world.legal.get('privacy:en')).toEqual(editedLegal);
    expect(
      await verifyPassword({
        hash: student.passwordHash,
        password: 'Rotated-Student-Pass-999',
      }),
    ).toBe(true);
    expect(
      await verifyPassword({
        hash: student.passwordHash,
        password: STUDENT_PASSWORD,
      }),
    ).toBe(false);
  });

  test('preserves active practice sessions and public non-QA accounts without rejecting', async () => {
    const world = new FakeInitWorld();
    world.practiceSessionCount = 7;
    world.bannerCount = 2;
    world.addAccount({
      email: 'public.student@example.com',
      name: 'Public Student',
      role: 'student',
      password: 'Public-Student-Pass-123',
    });
    const report = await runStagingInit({
      env: STAGING_ENV,
      execute: true,
      confirmFingerprint: buildSeedTarget(STAGING_ENV).fingerprint,
      deps: { store: world.store, bucket: world.bucket },
    });
    expect(report.executable).toBe(true);
    expect(report.planned.preserved.practice_sessions).toBe(7);
    expect(report.planned.preserved.banners).toBe(2);
    expect(report.planned.inserts.qa_accounts).toBe(2);
    expect(world.practiceSessionCount).toBe(7);
    expect(world.bannerCount).toBe(2);
    expect(
      world.accounts.some(
        (account) => account.email === 'public.student@example.com',
      ),
    ).toBe(true);
  });

  test('seeds the demonstration banners once on an empty banner table', async () => {
    const world = new FakeInitWorld();
    world.bannerCount = 0;
    const input = {
      env: STAGING_ENV,
      execute: true,
      confirmFingerprint: buildSeedTarget(STAGING_ENV).fingerprint,
      deps: { store: world.store, bucket: world.bucket },
    };
    const first = await runStagingInit(input);
    expect(first.planned.inserts.banners).toBe(3);
    expect(first.execution?.banners).toEqual({ created: 3 });
    const rerun = await runStagingInit(input);
    expect(rerun.planned.inserts.banners).toBeUndefined();
    expect(rerun.execution?.banners).toEqual({ created: 0 });
    expect(world.bannerCount).toBe(3);
  });

  test('allows an extra Lecturer when the QA Lecturer already exists compatibly', async () => {
    const world = new FakeInitWorld();
    await seededWorld(LECTURER_PASSWORD, STAGING_QA_ACCOUNTS[0]!, world);
    world.addAccount({
      email: 'other.lecturer@example.com',
      name: 'Other Lecturer',
      role: 'lecturer',
      password: 'Other-Lecturer-Pass-42',
    });
    const report = await runStagingInit({
      env: STAGING_ENV,
      execute: false,
      deps: { store: world.store, bucket: world.bucket },
    });
    expect(report.executable).toBe(true);
    expect(report.planned.conflicts).toEqual([]);
    expect(report.planned.preserved.qa_accounts).toBe(1);
  });

  test.each<[string, (world: FakeInitWorld) => Promise<void>, RegExp]>([
    [
      'wrong role at QA Lecturer email',
      async (world) => {
        world.addAccount({
          email: 'dosen@example.com',
          name: 'Dewi Lestari',
          role: 'student',
          password: LECTURER_PASSWORD,
        }).passwordHash = await hashPassword(LECTURER_PASSWORD);
      },
      /role-conflict/,
    ],
    [
      'inactive QA Student',
      async (world) => {
        const account = await seededWorld(
          STUDENT_PASSWORD,
          STAGING_QA_ACCOUNTS[1]!,
          world,
        );
        account.status = 'inactive';
      },
      /status-conflict/,
    ],
    [
      'duplicate QA identities',
      async (world) => {
        await seededWorld(LECTURER_PASSWORD, STAGING_QA_ACCOUNTS[0]!, world);
        const duplicate = await seededWorld(
          LECTURER_PASSWORD,
          STAGING_QA_ACCOUNTS[0]!,
          world,
        );
        duplicate.email = 'Dosen@example.com';
      },
      /duplicate-identity/,
    ],
    [
      'existing other Lecturer when QA Lecturer is absent',
      async (world) => {
        world.addAccount({
          email: 'existing.lecturer@example.com',
          name: 'Existing Lecturer',
          role: 'lecturer',
          password: 'Existing-Lecturer-42',
        });
      },
      /existing-other-lecturer/,
    ],
    [
      'missing credential at QA Student',
      async (world) => {
        const account = await seededWorld(
          STUDENT_PASSWORD,
          STAGING_QA_ACCOUNTS[1]!,
          world,
        );
        account.passwordHash = '';
      },
      /credential-missing/,
    ],
  ])(
    'blocks incompatible identity: %s without overwriting or writing markers',
    async (_label, setup, pattern) => {
      const world = new FakeInitWorld();
      await setup(world);
      const before = JSON.stringify(await world.snapshot());
      let caught: unknown;
      try {
        await runStagingInit({
          env: STAGING_ENV,
          execute: true,
          confirmFingerprint: buildSeedTarget(STAGING_ENV).fingerprint,
          deps: { store: world.store, bucket: world.bucket },
        });
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(SeedProfileRefusal);
      expect((caught as Error).message).toMatch(pattern);
      expect(JSON.stringify(await world.snapshot())).toBe(before);
      expect(world.databaseComment).toBeNull();
      expect(world.storageMarker).toBeNull();
    },
  );

  test('recovers after a partial failure once markers and accounts are already set', async () => {
    const world = new FakeInitWorld();
    const target = buildSeedTarget(STAGING_ENV);
    world.failContentOnce = true;
    let failure: unknown;
    try {
      await runStagingInit({
        env: STAGING_ENV,
        execute: true,
        confirmFingerprint: target.fingerprint,
        deps: { store: world.store, bucket: world.bucket },
      });
    } catch (error) {
      failure = error;
    }
    expect(failure).toBeInstanceOf(Error);
    expect((failure as Error).message).toMatch(/simulated content failure/);
    expect(world.databaseComment).toBe(formatDatabaseOwnershipMarker('live'));
    expect(world.storageMarker).toBe(formatStorageOwnershipMarker('live'));
    expect(world.accounts).toHaveLength(2);
    expect(world.legal.size).toBe(SEED_LEGAL_DOCUMENTS.length);
    expect(world.units.size).toBe(0);

    const resumed = await runStagingInit({
      env: STAGING_ENV,
      execute: true,
      confirmFingerprint: target.fingerprint,
      deps: { store: world.store, bucket: world.bucket },
    });
    expect(resumed.executable).toBe(true);
    expect(resumed.markers).toEqual({
      database: 'preserved',
      storage: 'preserved',
    });
    expect(resumed.execution?.accounts.created).toEqual([]);
    expect(resumed.execution?.accounts.preserved).toEqual([
      'dosen@example.com',
      'mahasiswa@example.com',
    ]);
    expect(resumed.execution?.legalDocuments.created).toBe(0);
    expect(resumed.execution?.content.seededUnits.sort()).toEqual(
      [...STAGING_QA_UNIT_SLUGS].sort(),
    );
    expect(world.accounts).toHaveLength(2);
    expect(world.units.size).toBe(STAGING_QA_UNIT_SLUGS.length);
    expect(world.legal.size).toBe(SEED_LEGAL_DOCUMENTS.length);
  });

  test('content preview reports actual counts and blocks corrupt existing Unit content', async () => {
    const world = new FakeInitWorld();
    const empty = await runStagingInit({
      env: STAGING_ENV,
      execute: false,
      deps: { store: world.store, bucket: world.bucket },
    });
    expect(empty.executable).toBe(true);
    expect(empty.contentReadiness.ok).toBe(true);
    expect(empty.contentReadiness.readiness).not.toBeNull();
    expect(empty.contentReadiness.units).toMatchObject({
      present: [],
      missing: [...STAGING_QA_UNIT_SLUGS],
      conflicts: [],
    });
    expect(empty.contentReadiness.scenarios).toMatchObject({
      expected: 4,
      knownFromPreview: true,
      present: 0,
      conversationPublished: 0,
      activityDraft: 0,
      vocabFocusDraft: 0,
    });

    const partialSlug = STAGING_QA_UNIT_SLUGS[0];
    world.units.add(partialSlug);
    world.previewConflicts = [
      {
        unitSlug: partialSlug,
        code: 'UNIT_VERSION_MISSING',
        path: `units/${partialSlug}/publishedVersionId`,
        message: 'Existing Unit is missing its published version',
        recovery: 'Repair the partial Unit or reset the isolated database.',
      },
    ];
    const conflicts = await runStagingInit({
      env: STAGING_ENV,
      execute: false,
      deps: { store: world.store, bucket: world.bucket },
    });
    expect(conflicts.executable).toBe(false);
    expect(conflicts.contentReadiness.ok).toBe(false);
    expect(conflicts.contentReadiness.conflicts).toHaveLength(1);
    expect(conflicts.contentReadiness.units.conflicts).toEqual([partialSlug]);
    expect(conflicts.planned.conflicts.join(' ')).toContain(
      `content:${partialSlug}:UNIT_VERSION_MISSING:units/${partialSlug}/publishedVersionId`,
    );
    const before = JSON.stringify(await world.snapshot());
    let caught: unknown;
    try {
      await runStagingInit({
        env: STAGING_ENV,
        execute: true,
        confirmFingerprint: buildSeedTarget(STAGING_ENV).fingerprint,
        deps: { store: world.store, bucket: world.bucket },
      });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(SeedProfileRefusal);
    expect((caught as Error).message).toMatch(/content:.*UNIT_VERSION_MISSING/);
    expect(JSON.stringify(await world.snapshot())).toBe(before);
    expect(world.databaseComment).toBeNull();
    expect(world.storageMarker).toBeNull();
  });

  test('content preview conflict errors become blocking plan conflicts', async () => {
    const world = new FakeInitWorld();
    const conflicts: StagingQaContentConflict[] = [
      {
        unitSlug: STAGING_QA_UNIT_SLUGS[1],
        code: 'SCENARIO_MISSING',
        path: `units/${STAGING_QA_UNIT_SLUGS[1]}/scenarios/example`,
        message: 'Expected Scenario is missing',
        recovery: 'Repair the partial Unit or reset the isolated database.',
      },
    ];
    const store: StagingInitStore = {
      ...world.store,
      previewContent: async () => {
        throw new StagingQaContentConflictError(conflicts);
      },
    };
    const plan = await runStagingInit({
      env: STAGING_ENV,
      execute: false,
      deps: { store, bucket: world.bucket },
    });
    expect(plan.executable).toBe(false);
    expect(plan.contentReadiness.ok).toBe(false);
    expect(plan.contentReadiness.conflicts).toEqual(conflicts);
    expect(plan.planned.conflicts.join(' ')).toContain(
      `content:${STAGING_QA_UNIT_SLUGS[1]}:SCENARIO_MISSING`,
    );
  });

  test('records non-blocking weak QA password risk without exposing values', async () => {
    const weakPassword = KNOWN_WEAK_PASSWORDS[0]!;
    expect(isKnownWeakPassword(weakPassword)).toBe(true);
    const env = stagingEnv({
      [STAGING_QA_PASSWORD_ENV.lecturer]: weakPassword,
    });
    const world = new FakeInitWorld();
    const plan = await runStagingInit({
      env,
      execute: false,
      deps: { store: world.store, bucket: world.bucket },
    });
    expect(plan.executable).toBe(true);
    expect(plan.securityWarnings).toEqual([
      'qa_passwords:known-weak-password-selected-owner-risk',
    ]);
    expect(JSON.stringify(plan)).not.toContain(weakPassword);

    const executed = await runStagingInit({
      env,
      execute: true,
      confirmFingerprint: buildSeedTarget(env).fingerprint,
      deps: { store: world.store, bucket: world.bucket },
    });
    expect(executed.executable).toBe(true);
    expect(executed.securityWarnings).toEqual([
      'qa_passwords:known-weak-password-selected-owner-risk',
    ]);
    expect(JSON.stringify(executed)).not.toContain(weakPassword);
  });

  test('inspectStagingInit accepts fake snapshots and requires matching fingerprint on demand', async () => {
    const world = new FakeInitWorld();
    const snapshot = await world.snapshot();
    const plan = await inspectStagingInit({
      env: STAGING_ENV,
      snapshot,
      bucketMarker: null,
    });
    expect(plan.executable).toBe(true);
    const target = buildSeedTarget(STAGING_ENV);
    await expect(
      inspectStagingInit({
        env: STAGING_ENV,
        snapshot,
        bucketMarker: null,
        confirmFingerprint: target.fingerprint,
        requireFingerprint: true,
      }),
    ).resolves.toMatchObject({ executable: true });
    await expect(
      inspectStagingInit({
        env: STAGING_ENV,
        snapshot,
        bucketMarker: null,
        confirmFingerprint: 'f'.repeat(24),
        requireFingerprint: true,
      }),
    ).rejects.toBeInstanceOf(SeedProfileRefusal);
  });

  test('inspectStagingInit accepts injectable preview content', async () => {
    const world = new FakeInitWorld();
    const snapshot = await world.snapshot();
    const plan = await inspectStagingInit({
      env: STAGING_ENV,
      snapshot,
      bucketMarker: null,
      previewContent: () => world.previewContent(),
    });
    expect(plan.contentReadiness.scenarios).toMatchObject({
      knownFromPreview: true,
      present: 0,
      conversationPublished: 0,
    });
  });
});
