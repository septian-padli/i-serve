import { describe, expect, test } from 'bun:test';
import { resolve } from 'node:path';
import { main, parseCliArgs } from '../../scripts/test/scheduler/cli';
import {
  DEFAULT_MAX_WORKERS,
  PlanError,
  formatPlanOutput,
  plan,
  planDetailed,
  validateJobs,
} from '../../scripts/test/scheduler/plan';
import { SelectionError } from '../../scripts/test/scheduler/inventory';
import {
  MANIFEST,
  MANIFEST_BY_FILE,
  type ManifestEntry,
} from '../../scripts/test/auto-suite';
import type { Job } from '../../scripts/test/scheduler/types';

const REPO_ROOT = resolve(import.meta.dir, '../..');

test('startup is opt-in and never runs during planning', async () => {
  const file = 'tests/banners/banners-service.test.ts';
  expect(parseCliArgs([file], {}).autoStart).toBe(false);
  const args = [
    '--auto-start',
    '--plan',
    '--max-workers=1',
    '--wait-timeout',
    '25',
    file,
  ];
  const env = { ISE_TEST_ENV: 't2' };
  expect(parseCliArgs(args, env)).toMatchObject({
    autoStart: true,
    plan: true,
    maxWorkers: 1,
    waitTimeout: 25,
    slot: 't2',
  });
  const output: string[] = [];
  expect(
    await main(args, env, {
      stdout: (line) => output.push(line),
      stderr: (line) => {
        throw Error(line);
      },
    }),
  ).toBe(0);
  expect(JSON.parse(output[0]).files).toEqual([file]);
  for (const arg of [
    '--auto-start=false',
    '--changed',
    '--max-workers=25',
    '--wait-timeout=0',
  ]) {
    expect(() => parseCliArgs([arg, file], {})).toThrow();
  }
  expect(() => parseCliArgs([file], { ISE_TEST_ENV: 't3' })).toThrow();
});
const GROUPABLE_FAST = [
  'tests/realtime/binary-frame.test.ts',
  'tests/realtime/objective-evaluator.test.ts',
  'tests/test-env/e2e-managed.test.ts',
  'tests/test-env/ports.test.ts',
] as const;
const LIFECYCLE_FAST = [
  'tests/test-env/locking-concurrency.test.ts',
  'tests/test-env/runner-shutdown.test.ts',
] as const;
const CONSERVATIVE_FAST = 'src/lib/query/access-batch.test.ts';

function makeJob(
  overrides: Partial<Job> & Pick<Job, 'id' | 'files' | 'backend'>,
): Job {
  return {
    weight: 1,
    workers: 1,
    scopes: [],
    needsSlot: overrides.backend !== 'fast',
    garage: false,
    realtime: false,
    ...overrides,
  };
}

describe('scheduler plan fast grouping', () => {
  test('groups only proven-safe groupable fast files and splits deterministically', () => {
    const files = [...GROUPABLE_FAST, CONSERVATIVE_FAST];
    const two = planDetailed(files, { maxWorkers: 2 });
    expect(two.files).toEqual([...files].sort());
    const sortedGroupable = [...GROUPABLE_FAST].sort();
    const groups = two.jobs
      .filter((job) => job.files.length > 1)
      .map((job) => job.files);
    expect(groups).toEqual([
      sortedGroupable.slice(0, 2),
      sortedGroupable.slice(2, 4),
    ]);
    const conservative = two.jobs.find((job) =>
      job.files.includes(CONSERVATIVE_FAST),
    );
    expect(conservative?.files).toEqual([CONSERVATIVE_FAST]);
    expect(conservative?.scopes).toEqual([]);
    expect(two.jobs.every((job) => job.workers === 1)).toBe(true);
    expect(two.jobs.every((job) => job.backend === 'fast')).toBe(true);
    expect(two.jobs.every((job) => !job.needsSlot)).toBe(true);
    expect(two.jobs.every((job) => job.weight === 1)).toBe(true);
    const planned = two.jobs.flatMap((job) => job.files);
    expect(planned).toHaveLength(files.length);
    expect(new Set(planned).size).toBe(files.length);
    expect([...planned].sort()).toEqual(two.files);

    const three = planDetailed(GROUPABLE_FAST, { maxWorkers: 3 });
    expect(
      three.jobs.map((job) => job.files.length).sort((a, b) => a - b),
    ).toEqual([1, 1, 2]);
    expect(three.jobs.map((job) => job.files)).toEqual([
      sortedGroupable.slice(0, 2),
      sortedGroupable.slice(2, 3),
      sortedGroupable.slice(3, 4),
    ]);
    const one = planDetailed(GROUPABLE_FAST, { maxWorkers: 1 });
    expect(one.jobs).toHaveLength(1);
    expect(one.jobs[0]?.files).toEqual(sortedGroupable);
    expect(plan([...GROUPABLE_FAST])).toEqual(
      planDetailed([...GROUPABLE_FAST]).jobs,
    );
    expect(DEFAULT_MAX_WORKERS).toBe(2);
  });

  test('keeps subprocess-heavy fast lifecycle files standalone serial host:lifecycle', () => {
    for (const file of LIFECYCLE_FAST) {
      const entry = MANIFEST_BY_FILE.get(file);
      expect(entry?.backend).toBe('fast');
      expect(entry?.executionCategory).toBe('lifecycle_exclusive');
      expect(entry?.parallelSafety).toBe('conservative_serial');
      expect(entry?.groupable).toBe(false);
      expect(entry?.needsSlot).toBe(false);
      expect(entry?.requiredResources).toContain('subprocess');
      expect(entry?.processIsolation).toBe('required');
      expect(entry?.weight).toBe(1);
    }
    const selected = [...GROUPABLE_FAST.slice(0, 2), ...LIFECYCLE_FAST];
    const details = planDetailed(selected, { maxWorkers: 1 });
    const lifecycleJobs = details.jobs.filter((job) =>
      job.files.some((file) =>
        (LIFECYCLE_FAST as readonly string[]).includes(file),
      ),
    );
    expect(lifecycleJobs).toHaveLength(2);
    for (const job of lifecycleJobs) {
      expect(job.backend).toBe('fast');
      expect(job.files).toHaveLength(1);
      expect(
        (LIFECYCLE_FAST as readonly string[]).includes(job.files[0] ?? ''),
      ).toBe(true);
      expect(job.scopes).toEqual(['host:lifecycle']);
      expect(job.needsSlot).toBe(false);
      expect(job.weight).toBe(1);
      expect(job.workers).toBe(1);
    }
    const batch = details.jobs.find((job) => job.files.length > 1);
    expect(batch?.files).toEqual([...GROUPABLE_FAST.slice(0, 2)].sort());
    expect(batch?.scopes).toEqual([]);
    const allFiles = details.jobs.flatMap((job) => job.files);
    expect(allFiles).toHaveLength(selected.length);
    expect(new Set(allFiles).size).toBe(selected.length);
    expect([...allFiles].sort()).toEqual([...selected].sort());
  });
});

describe('scheduler plan non-fast routing', () => {
  test('routes DB work without shared "none" scope and disjoint DB slots share nothing', () => {
    const files = [
      'tests/auth/auth.test.ts',
      'tests/database/database.test.ts',
    ];
    const details = planDetailed(files);
    expect(details.jobs).toHaveLength(2);
    for (const job of details.jobs) {
      expect(job.backend).toBe('unit');
      expect(job.files).toHaveLength(1);
      expect(job.needsSlot).toBe(true);
      expect(job.weight).toBe(2);
      expect(job.scopes).toEqual([]);
      expect(job.scopes).not.toContain('none');
      expect(job.garage).toBe(false);
      expect(job.realtime).toBe(false);
    }
    const [first, second] = details.jobs;
    expect(
      first && second
        ? first.scopes.filter((scope) => second.scopes.includes(scope))
        : [],
    ).toEqual([]);
  });

  test('routes pure suite, integration, garage and realtime requirements', () => {
    const files = [
      'tests/conversation/client-helpers.test.ts',
      'tests/integration/ws-loopback.test.ts',
      'tests/garage/lifecycle.test.ts',
      'tests/garage/audio-pipeline.test.ts',
      'tests/realtime/gateway.test.ts',
    ];
    const details = planDetailed(files);
    const byFile = new Map(
      details.jobs.map((job) => [job.files[0] ?? '', job] as const),
    );
    const pure = byFile.get('tests/conversation/client-helpers.test.ts');
    expect(pure?.backend).toBe('unit');
    expect(pure?.needsSlot).toBe(true);
    expect(pure?.scopes).toEqual([]);
    expect(pure?.weight).toBe(2);
    const integration = byFile.get('tests/integration/ws-loopback.test.ts');
    expect(integration?.backend).toBe('integration');
    expect(integration?.needsSlot).toBe(true);
    expect(integration?.scopes).toEqual([]);
    expect(integration?.weight).toBe(2);
    for (const file of [
      'tests/garage/lifecycle.test.ts',
      'tests/garage/audio-pipeline.test.ts',
    ]) {
      const job = byFile.get(file);
      expect(job?.scopes).toEqual(['host:docker']);
      expect(job?.garage).toBe(true);
      expect(job?.needsSlot).toBe(true);
      expect(job?.weight).toBe(4);
    }
    const gateway = byFile.get('tests/realtime/gateway.test.ts');
    expect(gateway?.realtime).toBe(true);
    expect(gateway?.needsSlot).toBe(true);
    expect(gateway?.scopes).toEqual([]);
    for (const job of details.jobs) {
      expect(job.scopes).not.toContain('none');
    }
  });
});

describe('scheduler plan E2E and effective realtime', () => {
  test('all 14 full fixture profiles reserve effective realtime in E2E jobs', () => {
    const fullProfiles = MANIFEST.filter(
      (entry) => entry.backend === 'e2e' && entry.fixtureProfile === 'e2e_full',
    );
    expect(fullProfiles).toHaveLength(14);
    for (const entry of fullProfiles) {
      expect(entry.effectiveRealtime).toBe(true);
      const details = planDetailed([entry.file], { maxWorkers: 1 });
      expect(details.jobs).toHaveLength(1);
      const job = details.jobs[0] as Job;
      expect(job.backend).toBe('e2e');
      expect(job.files).toEqual([entry.file]);
      expect(job.realtime).toBe(true);
      expect(job.weight).toBe(10);
      expect(job.scopes).toEqual(['artifact', 'lane:e2e']);
      expect(job.needsSlot).toBe(true);
      expect(job.garage).toBe(false);
    }
  });

  test('serializes selected E2E specs into one invocation and preserves base weight', () => {
    const mix = planDetailed(
      [
        'e2e/navigation-locale.spec.ts',
        'e2e/banners.spec.ts',
        'e2e/audio-player.spec.ts',
      ],
      { maxWorkers: 2 },
    );
    expect(mix.jobs).toHaveLength(1);
    const job = mix.jobs[0] as Job;
    expect(job.backend).toBe('e2e');
    expect(job.files).toEqual([
      'e2e/audio-player.spec.ts',
      'e2e/banners.spec.ts',
      'e2e/navigation-locale.spec.ts',
    ]);
    expect(job.realtime).toBe(true);
    expect(job.weight).toBe(10);
    expect(job.scopes).toEqual(['artifact', 'lane:e2e']);
    const base = planDetailed(['e2e/banners.spec.ts'], { maxWorkers: 2 })
      .jobs[0] as Job;
    expect(base.backend).toBe('e2e');
    expect(base.realtime).toBe(false);
    expect(base.weight).toBe(8);
    expect(base.scopes).toEqual(['artifact', 'lane:e2e']);
  });
});

describe('scheduler plan selection and output', () => {
  test('normalizes aliases once and refuses explicit special QA', () => {
    const file = 'tests/realtime/binary-frame.test.ts';
    const details = planDetailed(['./' + file, file, resolve(REPO_ROOT, file)]);
    expect(details.files).toEqual([file]);
    expect(details.jobs).toHaveLength(1);
    expect(details.jobs[0]?.files).toEqual([file]);
    expect(details.jobs[0]?.id).toContain('fast-');
    expect(() =>
      planDetailed(['tests/database/full-seed-integrity.test.ts']),
    ).toThrow(SelectionError);
    try {
      planDetailed(['tests/database/full-seed-integrity.test.ts']);
      throw new Error('expected SelectionError');
    } catch (error) {
      expect(error).toBeInstanceOf(SelectionError);
      expect((error as SelectionError).code).toBe('special-qa');
    }
  });

  test('reports exclusions and preserves selected cases exactly once', () => {
    const details = planDetailed(['tests/database'], { maxWorkers: 2 });
    const special = 'tests/database/full-seed-integrity.test.ts';
    expect(details.files).not.toContain(special);
    expect(details.excluded).toEqual([
      expect.objectContaining({
        file: special,
        explicit: false,
        safeCommand:
          'SEED_INTEGRITY_QA=1 bun test tests/database/full-seed-integrity.test.ts',
      }),
    ]);
    const planned = details.jobs.flatMap((job) => job.files);
    expect(planned).not.toContain(special);
    expect(planned).toHaveLength(details.files.length);
    expect(new Set(planned).size).toBe(planned.length);
    expect([...planned].sort()).toEqual(details.files);
    const parsed = JSON.parse(formatPlanOutput(details)) as {
      mode: string;
      files: string[];
      jobs: Array<{ id: string; scopes: string[] }>;
      excluded: Array<{ file: string; reason: string; safeCommand: string }>;
      blockers: Array<{ file: string; reason: string; safeCommand: string }>;
      conflicts: unknown[];
    };
    expect(parsed.mode).toBe('plan');
    expect(parsed.files).toEqual(details.files);
    expect(parsed.excluded[0]?.file).toBe(special);
    expect(parsed.blockers[0]?.file).toBe(special);
    expect(parsed.conflicts).toEqual([]);
    for (const job of parsed.jobs) {
      expect(job.scopes).not.toContain('none');
    }
  });
});

describe('scheduler plan validation guards', () => {
  test('rejects maxWorkers outside 1..24', () => {
    const file = 'tests/realtime/binary-frame.test.ts';
    for (const maxWorkers of [0, 25, 1.5, Number.NaN]) {
      expect(() => planDetailed([file], { maxWorkers })).toThrow(PlanError);
    }
    expect(planDetailed([file], { maxWorkers: 1 }).jobs.length).toBeGreaterThan(
      0,
    );
    expect(
      planDetailed([file], { maxWorkers: 24 }).jobs.length,
    ).toBeGreaterThan(0);
  });

  test('rejects invalid jobs, shared none scope, grouped lifecycle and unsafe selectors', () => {
    const fast = 'tests/realtime/binary-frame.test.ts';
    const auth = 'tests/auth/auth.test.ts';
    const db = 'tests/database/database.test.ts';
    const lockFile = LIFECYCLE_FAST[0];
    const shutdownFile = LIFECYCLE_FAST[1];
    expect(() =>
      validateJobs(
        [
          makeJob({
            id: 'bad-none',
            files: [auth],
            backend: 'unit',
            scopes: ['none'],
          }),
        ],
        [auth],
      ),
    ).toThrow(/none/);
    expect(() =>
      validateJobs(
        [
          makeJob({
            id: 'bad-unsafe',
            files: ['../escape.test.ts'],
            backend: 'unit',
          }),
        ],
        ['../escape.test.ts'],
      ),
    ).toThrow(/unsafe selector/);
    expect(() =>
      validateJobs(
        [
          makeJob({ id: 'dup-id', files: [auth], backend: 'unit' }),
          makeJob({ id: 'dup-id', files: [db], backend: 'unit' }),
        ],
        [auth, db],
      ),
    ).toThrow(/duplicate job id/);
    expect(() =>
      validateJobs(
        [
          makeJob({ id: 'dup-file-a', files: [auth], backend: 'unit' }),
          makeJob({ id: 'dup-file-b', files: [auth], backend: 'unit' }),
        ],
        [auth],
      ),
    ).toThrow(/selected more than once/);
    expect(() =>
      validateJobs(
        [makeJob({ id: 'missing', files: [auth], backend: 'unit' })],
        [auth, db],
      ),
    ).toThrow(/missing from the plan/);
    expect(() =>
      validateJobs(
        [
          makeJob({ id: 'selected-a', files: [auth], backend: 'unit' }),
          makeJob({ id: 'selected-b', files: [db], backend: 'unit' }),
        ],
        [auth],
      ),
    ).toThrow(/was not selected/);
    expect(() =>
      validateJobs(
        [
          makeJob({
            id: 'bad-weight',
            files: [fast],
            backend: 'fast',
            weight: 0,
          }),
        ],
        [fast],
      ),
    ).toThrow(/invalid weight/);
    expect(() =>
      validateJobs(
        [
          makeJob({
            id: 'bad-workers',
            files: [fast],
            backend: 'fast',
            workers: 2,
          }),
        ],
        [fast],
      ),
    ).toThrow(/one leaf worker/);
    expect(() =>
      validateJobs(
        [
          makeJob({
            id: 'bad-slot',
            files: [auth],
            backend: 'unit',
            needsSlot: false,
          }),
        ],
        [auth],
      ),
    ).toThrow(/inconsistent slot requirement/);
    expect(() =>
      validateJobs(
        [
          makeJob({
            id: 'bad-scope-dupe',
            files: [auth],
            backend: 'unit',
            scopes: ['host:docker', 'host:docker'],
          }),
        ],
        [auth],
      ),
    ).toThrow(/duplicate scopes/);
    expect(() =>
      validateJobs(
        [makeJob({ id: 'bad-e2e', files: [auth], backend: 'e2e' })],
        [auth],
      ),
    ).toThrow(/non-E2E/);
    expect(() =>
      validateJobs(
        [
          makeJob({
            id: 'bad-fast-batch',
            files: [fast, CONSERVATIVE_FAST],
            backend: 'fast',
          }),
        ],
        [fast, CONSERVATIVE_FAST],
      ),
    ).toThrow(/non-groupable/);
    expect(() =>
      validateJobs(
        [
          makeJob({
            id: 'bad-lifecycle',
            files: [lockFile],
            backend: 'fast',
            scopes: [],
          }),
        ],
        [lockFile],
      ),
    ).toThrow(/host:lifecycle/);
    expect(() =>
      validateJobs(
        [
          makeJob({
            id: 'ok-lifecycle',
            files: [lockFile],
            backend: 'fast',
            scopes: ['host:lifecycle'],
          }),
        ],
        [lockFile],
      ),
    ).not.toThrow();
    const lockEntry = MANIFEST_BY_FILE.get(lockFile) as ManifestEntry;
    const shutdownEntry = MANIFEST_BY_FILE.get(shutdownFile) as ManifestEntry;
    const crafted = new Map(MANIFEST_BY_FILE);
    crafted.set(lockFile, {
      ...lockEntry,
      parallelSafety: 'proven_safe',
      groupable: true,
      processIsolation: 'not_required',
    });
    crafted.set(shutdownFile, {
      ...shutdownEntry,
      parallelSafety: 'proven_safe',
      groupable: true,
      processIsolation: 'not_required',
    });
    expect(() =>
      validateJobs(
        [
          makeJob({
            id: 'grouped-lifecycle',
            files: [lockFile, shutdownFile],
            backend: 'fast',
            scopes: ['host:lifecycle'],
          }),
        ],
        [lockFile, shutdownFile],
        crafted,
      ),
    ).toThrow(/standalone single-file/);
  });
});
