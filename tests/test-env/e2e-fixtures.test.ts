import { describe, expect, test } from 'bun:test';
import {
  E2E_FIXTURE_PROFILE_ENV,
  E2E_SPEC_FIXTURE_REQUIREMENTS,
  assertManagedE2eWorkerArguments,
  executeFixturePreparation,
  fixtureProfileFromSelection,
  parseFixtureProfile,
  planFixturePreparation,
  resolveE2eFixtureSelection,
  resolveManagedFixtureProfile,
  type E2eFixtureSelection,
  type FixturePreparationAdapters,
  type FixturePreparationPlan,
} from '../../scripts/test/e2e-fixtures';
import {
  assertRunCookiePrefix,
  withFixtureAuthEnvironment,
} from '../../e2e/support/fixture-auth';

const cwd = process.cwd();
const repoOptions = { cwd };

function selectionFor(...args: string[]) {
  return resolveE2eFixtureSelection(args, repoOptions);
}

function expectFullSelection(selection: E2eFixtureSelection) {
  expect(selection.mode).toBe('full');
  expect([...selection.capabilities]).toEqual([
    'browser',
    'dashboard',
    'realtime',
  ]);
}

function createAdapters() {
  const calls: string[] = [];
  const cookie = 'e2e-student-session';
  const adapters: FixturePreparationAdapters = {
    verifyApplicationIdentity: async () => {
      calls.push('verifyApplicationIdentity');
    },
    ensureStudentAuth: async () => {
      calls.push('ensureStudentAuth');
      return cookie;
    },
    verifyRealtimeIdentity: async () => {
      calls.push('verifyRealtimeIdentity');
    },
    seedBrowserFixtures: async () => {
      calls.push('seedBrowserFixtures');
    },
    seedDashboardFixtures: async () => {
      calls.push('seedDashboardFixtures');
    },
  };
  return { adapters, calls };
}

function createFailingAdapters(failing: keyof FixturePreparationAdapters) {
  const { adapters, calls } = createAdapters();
  adapters[failing] = (async () => {
    calls.push(failing);
    throw new Error(`${failing} failed`);
  }) as never;
  return { adapters, calls };
}

function expectPlan(
  plan: FixturePreparationPlan,
  expected: Partial<FixturePreparationPlan>,
) {
  const keys: (keyof FixturePreparationPlan)[] = [
    'applicationIdentity',
    'studentAuth',
    'realtimeProbe',
    'browserFixtures',
    'dashboardFixtures',
  ];
  for (const key of keys) {
    expect(plan[key]).toBe(expected[key] ?? false);
  }
}

describe('E2E fixture selection', () => {
  test('keeps a verified minimal spec selected with no fixture capabilities', () => {
    const selection = selectionFor('e2e/banners.spec.ts');
    expect(selection.mode).toBe('selected');
    expect(selection.files).toHaveLength(1);
    expect(selection.files[0].endsWith('banners.spec.ts')).toBe(true);
    expect([...selection.capabilities]).toEqual([]);
    expect(fixtureProfileFromSelection(selection)).toBe('base');
  });

  test('derives capabilities from fixture-dependent specs', () => {
    expect([...selectionFor('e2e/route-matrix.spec.ts').capabilities]).toEqual([
      'browser',
    ]);
    expect([
      ...selectionFor('e2e/aa-dashboard-results.spec.ts').capabilities,
    ]).toEqual(['browser', 'dashboard']);
    expect([...selectionFor('e2e/remediation.spec.ts').capabilities]).toEqual([
      'browser',
      'dashboard',
    ]);
  });

  test('unions and canonicalizes capabilities from multiple specs', () => {
    const selection = selectionFor(
      'e2e/aa-dashboard-results.spec.ts',
      'e2e/route-matrix.spec.ts',
    );
    expect(selection.mode).toBe('selected');
    expect(selection.files).toHaveLength(2);
    expect([...selection.capabilities]).toEqual(['browser', 'dashboard']);
    expect(fixtureProfileFromSelection(selection)).toBe('browser,dashboard');
  });

  test('falls back to full for unknown, mixed, empty or broad selections', () => {
    for (const args of [
      ['e2e/not-a-spec.ts'],
      ['e2e/banners.spec.ts', 'e2e/not-a-spec.ts'],
      [],
      ['--project=chromium'],
      ['e2e/lecturer.spec.ts'],
    ]) {
      expectFullSelection(selectionFor(...args));
    }
  });
  test('resolves relative, ./ and absolute spec paths and -- separator', () => {
    const absolute = `${cwd}/e2e/banners.spec.ts`;
    for (const args of [
      ['./e2e/banners.spec.ts'],
      [absolute],
      ['--', 'e2e/banners.spec.ts'],
    ]) {
      const selection = selectionFor(...args);
      expect(selection.mode).toBe('selected');
      expect([...selection.capabilities]).toEqual([]);
    }
  });

  test('falls back to full for ambiguous patterns', () => {
    for (const pattern of [
      'banners',
      'banners.*spec',
      'e2e/banners.spec.ts:10',
    ]) {
      expectFullSelection(selectionFor(pattern));
    }
  });

  test('falls back to full for unsupported filters and flags', () => {
    for (const flag of [
      '--last-failed',
      '--only-changed',
      '--project=firefox',
      '--unknown-flag',
    ]) {
      expectFullSelection(selectionFor(flag));
    }
  });

  test('accepts grep, grep-invert, shard and supported projects with explicit specs', () => {
    const grepped = selectionFor(
      'e2e/banners.spec.ts',
      '-g',
      'Lecturer creates',
    );
    expect(grepped.mode).toBe('selected');
    expect([...grepped.capabilities]).toEqual([]);
    expect(fixtureProfileFromSelection(grepped)).toBe('base');

    const inverted = selectionFor(
      'e2e/route-matrix.spec.ts',
      '--grep-invert',
      'slow path',
    );
    expect(inverted.mode).toBe('selected');
    expect([...inverted.capabilities]).toEqual(['browser']);

    const sharded = selectionFor('e2e/route-matrix.spec.ts', '--shard=1/2');
    expect(sharded.mode).toBe('selected');
    expect([...sharded.capabilities]).toEqual(['browser']);

    const chromium = selectionFor(
      'e2e/route-matrix.spec.ts',
      '--project=chromium',
    );
    expect(chromium.mode).toBe('selected');
    expect([...chromium.capabilities]).toEqual(['browser']);
    const separateChromium = selectionFor(
      'e2e/route-matrix.spec.ts',
      '--project',
      'chromium',
    );
    expect(separateChromium.mode).toBe('selected');
    for (const args of [
      ['e2e/banners.spec.ts', '--shard=1/0'],
      ['e2e/banners.spec.ts', '-g'],
      ['e2e/banners.spec.ts', '--unknown-flag'],
    ]) {
      expectFullSelection(selectionFor(...args));
    }

    const multiple = selectionFor(
      'e2e/route-matrix.spec.ts',
      'e2e/aa-dashboard-results.spec.ts',
      '-g',
      'renders',
    );
    expect(multiple.mode).toBe('selected');
    expect([...multiple.capabilities]).toEqual(['browser', 'dashboard']);
  });
});

describe('managed E2E worker policy', () => {
  test('allows omitted or explicitly single workers', () => {
    for (const args of [
      [],
      ['e2e/banners.spec.ts'],
      ['e2e/banners.spec.ts', '--workers=1'],
      ['e2e/banners.spec.ts', '--workers', '1'],
      ['e2e/banners.spec.ts', '-j', '1'],
      ['e2e/banners.spec.ts', '-j=1'],
      ['e2e/banners.spec.ts', '-j1'],
    ]) {
      expect(() => assertManagedE2eWorkerArguments(args)).not.toThrow();
    }
  });

  test('fails closed for multi-worker or invalid worker counts', () => {
    for (const args of [
      ['e2e/banners.spec.ts', '--workers=2'],
      ['e2e/banners.spec.ts', '--workers', '2'],
      ['e2e/banners.spec.ts', '-j', '2'],
      ['e2e/banners.spec.ts', '-j=2'],
      ['e2e/banners.spec.ts', '-j2'],
      ['e2e/banners.spec.ts', '--workers=0'],
      ['e2e/banners.spec.ts', '--workers=auto'],
      ['e2e/banners.spec.ts', '--workers'],
    ]) {
      expect(() => assertManagedE2eWorkerArguments(args)).toThrow(/worker/i);
    }
    expect(() =>
      assertManagedE2eWorkerArguments(['--', '--workers=2']),
    ).not.toThrow();
  });
});

describe('E2E fixture profile parsing', () => {
  test('treats an absent profile as full and parses explicit profiles', () => {
    expect(parseFixtureProfile(undefined)).toBe('full');
    expect(parseFixtureProfile('full')).toBe('full');
    expect(parseFixtureProfile('base')).toEqual([]);
    expect(parseFixtureProfile('dashboard,browser')).toEqual([
      'browser',
      'dashboard',
    ]);
  });

  test('maps a full selection to the full profile', () => {
    const selection = resolveE2eFixtureSelection([], repoOptions);
    expect(selection.mode).toBe('full');
    expect(fixtureProfileFromSelection(selection)).toBe('full');
  });

  test('honours the managed profile environment override', () => {
    const base = resolveManagedFixtureProfile(['e2e/banners.spec.ts'], {}, cwd);
    expect(base.profile).toBe('base');
    expect(base.selection.mode).toBe('selected');

    const overridden = resolveManagedFixtureProfile(
      ['e2e/banners.spec.ts'],
      { [E2E_FIXTURE_PROFILE_ENV]: 'full' },
      cwd,
    );
    expect(overridden.profile).toBe('full');
    expect(overridden.selection.mode).toBe('full');

    const ignoredSubset = resolveManagedFixtureProfile(
      ['e2e/route-matrix.spec.ts'],
      { [E2E_FIXTURE_PROFILE_ENV]: 'base' },
      cwd,
    );
    expect(ignoredSubset.profile).toBe('browser');
    expect(ignoredSubset.selection.mode).toBe('selected');
  });

  test('exposes the verified spec requirement map', () => {
    expect(E2E_SPEC_FIXTURE_REQUIREMENTS['e2e/banners.spec.ts']).toEqual([]);
    expect(E2E_SPEC_FIXTURE_REQUIREMENTS['e2e/route-matrix.spec.ts']).toEqual([
      'browser',
    ]);
    expect(
      E2E_SPEC_FIXTURE_REQUIREMENTS['e2e/lecturer-journeys.spec.ts'],
    ).toEqual(['browser']);
    expect([
      ...(E2E_SPEC_FIXTURE_REQUIREMENTS['e2e/remediation.spec.ts'] ?? []),
    ]).toEqual(['browser', 'dashboard']);
    expect([
      ...(E2E_SPEC_FIXTURE_REQUIREMENTS['e2e/aa-dashboard-results.spec.ts'] ??
        []),
    ]).toEqual(['browser', 'dashboard']);
    for (const spec of [
      'e2e/b10-b11-finalization.spec.ts',
      'e2e/r01-access-api.spec.ts',
      'e2e/r01-caching.spec.ts',
      'e2e/r02-catalog.spec.ts',
    ]) {
      expect(E2E_SPEC_FIXTURE_REQUIREMENTS[spec]).toEqual(['dashboard']);
    }
    expect(
      E2E_SPEC_FIXTURE_REQUIREMENTS['e2e/student-journeys.spec.ts'],
    ).toEqual(['realtime']);
    expect(
      E2E_SPEC_FIXTURE_REQUIREMENTS['e2e/navigation-locale.spec.ts'],
    ).toEqual(['realtime']);
    expect(
      E2E_SPEC_FIXTURE_REQUIREMENTS['e2e/run-4-1-browser-acceptance.spec.ts'],
    ).toEqual(['browser', 'realtime']);
    expect(
      E2E_SPEC_FIXTURE_REQUIREMENTS['e2e/run-7-1-browser-lifecycle.spec.ts'],
    ).toEqual(['realtime']);
  });
});

describe('E2E fixture preparation plan', () => {
  test('always verifies application identity, even for minimal capabilities', () => {
    expect(planFixturePreparation([]).applicationIdentity).toBe(true);
    expect(planFixturePreparation(['browser']).applicationIdentity).toBe(true);
    expect(planFixturePreparation(['dashboard']).applicationIdentity).toBe(
      true,
    );
    expect(planFixturePreparation(['realtime']).applicationIdentity).toBe(true);
    expect(planFixturePreparation('full').applicationIdentity).toBe(true);
  });

  test('resolves transitive fixture dependencies', () => {
    expectPlan(planFixturePreparation(['realtime']), {
      applicationIdentity: true,
      studentAuth: true,
      realtimeProbe: true,
    });
    expectPlan(planFixturePreparation(['dashboard']), {
      applicationIdentity: true,
      dashboardFixtures: true,
    });
    expectPlan(planFixturePreparation(['browser']), {
      applicationIdentity: true,
      studentAuth: true,
      browserFixtures: true,
    });
  });

  test('enables every step for the full profile', () => {
    expectPlan(planFixturePreparation('full'), {
      applicationIdentity: true,
      studentAuth: true,
      realtimeProbe: true,
      browserFixtures: true,
      dashboardFixtures: true,
    });
  });
});

describe('E2E fixture preparation execution', () => {
  test('runs only the adapters a minimal plan requires', async () => {
    const { adapters, calls } = createAdapters();
    await executeFixturePreparation(planFixturePreparation([]), adapters);
    expect(calls).toEqual(['verifyApplicationIdentity']);
  });

  test('does not seed unrelated expensive fixtures', async () => {
    const browser = createAdapters();
    await executeFixturePreparation(
      planFixturePreparation(['browser']),
      browser.adapters,
    );
    expect(browser.calls).toEqual([
      'verifyApplicationIdentity',
      'ensureStudentAuth',
      'seedBrowserFixtures',
    ]);

    const dashboard = createAdapters();
    await executeFixturePreparation(
      planFixturePreparation(['dashboard']),
      dashboard.adapters,
    );
    expect(dashboard.calls).toEqual([
      'verifyApplicationIdentity',
      'seedDashboardFixtures',
    ]);

    const realtime = createAdapters();
    await executeFixturePreparation(
      planFixturePreparation(['realtime']),
      realtime.adapters,
    );
    expect(realtime.calls).toEqual([
      'verifyApplicationIdentity',
      'ensureStudentAuth',
      'verifyRealtimeIdentity',
    ]);
  });

  test('propagates each adapter failure and stops later adapters', async () => {
    const successful = createAdapters();
    await executeFixturePreparation(
      planFixturePreparation('full'),
      successful.adapters,
    );
    const order = [...successful.calls];
    expect(new Set(order).size).toBe(5);

    for (const failing of order) {
      const { adapters, calls } = createFailingAdapters(
        failing as keyof FixturePreparationAdapters,
      );
      await expect(
        executeFixturePreparation(planFixturePreparation('full'), adapters),
      ).rejects.toThrow(`${failing} failed`);
      expect(calls).toEqual(order.slice(0, order.indexOf(failing) + 1));
    }
  });
});

describe('E2E fixture in-process auth environment', () => {
  test('scopes production parity env and restores it on exit', async () => {
    const keys = [
      'NODE_ENV',
      'DATABASE_URL',
      'BETTER_AUTH_URL',
      'BETTER_AUTH_SECRET',
      'BETTER_AUTH_COOKIE_PREFIX',
      'TRUSTED_CLIENT_IP_HEADER',
      'LOG_LEVEL',
      'ASSET_STORAGE_DRIVER',
      'ISERVE_E2E_SPEECH_FIXTURES',
      'ENABLE_QUEUE_DISPATCH',
      'AI_ALLOW_SYNTHETIC_IN_PRODUCTION',
      'AI_PROVIDER_MODE',
      'AI_LIVE_MODE',
      'AI_EVALUATOR_MODE',
      'AI_SPEECH_MODE',
      'AI_TTS_MODE',
      'GEMINI_API_KEY',
      'GEMINI_LIVE_MODEL',
      'GEMINI_EVALUATOR_MODEL',
      'GEMINI_TTS_MODEL',
      'AZURE_SPEECH_KEY',
      'AZURE_SPEECH_REGION',
      'AZURE_SPEECH_ENDPOINT',
      'SMTP_HOST',
      'SMTP_PORT',
      'SMTP_SECURE',
      'SMTP_USER',
      'SMTP_PASSWORD',
      'EMAIL_FROM_NAME',
      'EMAIL_FROM_ADDRESS',
    ] as const;
    const original = new Map<(typeof keys)[number], string | undefined>();
    for (const key of keys) original.set(key, process.env[key]);
    const restore = (key: (typeof keys)[number], value: string | undefined) => {
      if (value === undefined) delete process.env[key];
      else (process.env as Record<string, string | undefined>)[key] = value;
    };
    const databaseUrl =
      'postgresql://fixture:fixture@127.0.0.1:5434/iserve_e2e_test';
    const devDatabaseUrl = 'postgresql://dev:dev@127.0.0.1:5432/iserve_dev';
    const baseUrl = 'http://127.0.0.1:3100';
    try {
      restore('NODE_ENV', 'test');
      restore('DATABASE_URL', devDatabaseUrl);
      restore('BETTER_AUTH_URL', 'http://localhost:3000');
      restore('BETTER_AUTH_SECRET', 'fixture-secret-fixture-secret-1234');
      restore('BETTER_AUTH_COOKIE_PREFIX', 'iserve-e2e-run');
      restore('TRUSTED_CLIENT_IP_HEADER', 'cf-connecting-ip');
      restore('LOG_LEVEL', 'trace');
      restore('ASSET_STORAGE_DRIVER', 's3');
      restore('ISERVE_E2E_SPEECH_FIXTURES', 'false');
      restore('ENABLE_QUEUE_DISPATCH', 'true');
      restore('AI_ALLOW_SYNTHETIC_IN_PRODUCTION', 'false');
      restore('AI_PROVIDER_MODE', 'real');
      restore('AI_LIVE_MODE', 'real');
      restore('AI_EVALUATOR_MODE', 'real');
      restore('AI_SPEECH_MODE', 'real');
      restore('AI_TTS_MODE', 'real');
      restore('GEMINI_API_KEY', 'ambient-key');
      restore('GEMINI_LIVE_MODEL', 'ambient-live');
      restore('GEMINI_EVALUATOR_MODEL', 'ambient-eval');
      restore('GEMINI_TTS_MODEL', 'ambient-tts');
      restore('AZURE_SPEECH_KEY', 'ambient-azure-key');
      restore('AZURE_SPEECH_REGION', 'ambient-region');
      restore('AZURE_SPEECH_ENDPOINT', 'https://ambient.example.test');
      restore('SMTP_HOST', undefined);
      restore('SMTP_PORT', undefined);
      restore('SMTP_SECURE', undefined);
      restore('SMTP_USER', undefined);
      restore('SMTP_PASSWORD', undefined);
      restore('EMAIL_FROM_NAME', undefined);
      restore('EMAIL_FROM_ADDRESS', undefined);

      const before = new Map<(typeof keys)[number], string | undefined>();
      for (const key of keys) before.set(key, process.env[key]);
      let observed: Record<string, string | undefined> = {};
      await withFixtureAuthEnvironment(databaseUrl, baseUrl, async () => {
        observed = {
          NODE_ENV: process.env.NODE_ENV,
          DATABASE_URL: process.env.DATABASE_URL,
          BETTER_AUTH_URL: process.env.BETTER_AUTH_URL,
          BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET,
          BETTER_AUTH_COOKIE_PREFIX: process.env.BETTER_AUTH_COOKIE_PREFIX,
          TRUSTED_CLIENT_IP_HEADER: process.env.TRUSTED_CLIENT_IP_HEADER,
          LOG_LEVEL: process.env.LOG_LEVEL,
          AI_ALLOW_SYNTHETIC_IN_PRODUCTION:
            process.env.AI_ALLOW_SYNTHETIC_IN_PRODUCTION,
          AI_PROVIDER_MODE: process.env.AI_PROVIDER_MODE,
          GEMINI_API_KEY: process.env.GEMINI_API_KEY,
          SMTP_HOST: process.env.SMTP_HOST,
          SMTP_PORT: process.env.SMTP_PORT,
          SMTP_SECURE: process.env.SMTP_SECURE,
          SMTP_USER: process.env.SMTP_USER,
          SMTP_PASSWORD: process.env.SMTP_PASSWORD,
          EMAIL_FROM_NAME: process.env.EMAIL_FROM_NAME,
          EMAIL_FROM_ADDRESS: process.env.EMAIL_FROM_ADDRESS,
        };
      });
      expect(observed).toEqual({
        NODE_ENV: 'production',
        DATABASE_URL: databaseUrl,
        BETTER_AUTH_URL: baseUrl,
        BETTER_AUTH_SECRET: 'fixture-secret-fixture-secret-1234',
        BETTER_AUTH_COOKIE_PREFIX: 'iserve-e2e-run',
        TRUSTED_CLIENT_IP_HEADER: 'cf-connecting-ip',
        LOG_LEVEL: 'silent',
        AI_ALLOW_SYNTHETIC_IN_PRODUCTION: 'true',
        AI_PROVIDER_MODE: 'mock',
        GEMINI_API_KEY: '',
        SMTP_HOST: '127.0.0.1',
        SMTP_PORT: '1',
        SMTP_SECURE: 'false',
        SMTP_USER: 'e2e',
        SMTP_PASSWORD: 'e2e',
        EMAIL_FROM_NAME: 'i-serve e2e',
        EMAIL_FROM_ADDRESS: 'noreply@example.test',
      });
      for (const key of keys) {
        expect(process.env[key]).toBe(before.get(key));
      }

      await expect(
        withFixtureAuthEnvironment(databaseUrl, baseUrl, async () => {
          throw new Error('fixture auth failed');
        }),
      ).rejects.toThrow('fixture auth failed');
      for (const key of keys) {
        expect(process.env[key]).toBe(before.get(key));
      }
    } finally {
      for (const key of keys) {
        restore(key, original.get(key));
      }
    }
  });
  test('asserts the run cookie prefix for fixture sessions', () => {
    const previous = process.env.BETTER_AUTH_COOKIE_PREFIX;
    try {
      process.env.BETTER_AUTH_COOKIE_PREFIX = 'iserve-e2e-run';
      expect(() =>
        assertRunCookiePrefix(
          'iserve-e2e-run.session_token=abc; Path=/; HttpOnly',
          'Dashboard fixture',
        ),
      ).not.toThrow();
      expect(() =>
        assertRunCookiePrefix(
          'better-auth.session_token=abc; Path=/; HttpOnly',
          'Dashboard fixture',
        ),
      ).toThrow(/cookie prefix/);
      delete process.env.BETTER_AUTH_COOKIE_PREFIX;
      expect(() =>
        assertRunCookiePrefix('anything=value', 'Dashboard fixture'),
      ).not.toThrow();
    } finally {
      if (previous === undefined) delete process.env.BETTER_AUTH_COOKIE_PREFIX;
      else process.env.BETTER_AUTH_COOKIE_PREFIX = previous;
    }
  });
});
