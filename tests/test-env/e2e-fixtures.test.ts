import { describe, expect, test } from 'bun:test';
import {
  E2E_FIXTURE_PROFILE_ENV,
  E2E_SPEC_FIXTURE_REQUIREMENTS,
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
