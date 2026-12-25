import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { SQL } from 'bun';
import {
  accessSnapshotSchema,
  publicUnitPageSchema,
  unitCardPageSchema,
  type AccessSnapshot,
  type PublicUnitPage,
  type UnitCardPage,
  type UnitPublic,
} from '../../src/contracts/dto';
import { serializeStudentCatalogQuery } from '../../src/features/learning-content/catalog-query';
import { closeAuth, getAuth } from '../../src/infrastructure/auth';
import { runMigrations } from '../../scripts/database/migrate';
import { createProfile } from '../database/helpers';
import {
  cardFromPublicUnit,
  expectedCard,
  expectedListSummary,
  isEligibleUnit,
  scenarioSpec,
  activitySpec,
  unitSpec,
  type FixtureUnitSpec,
} from '../fixtures/r02-catalog-fixtures';
import { qaDatabaseUrl } from './helpers';
import {
  publishNewUnitVersion,
  seedCatalogFixtures,
  setActivityAvailability,
  setScenarioPublication,
  setUnitPublication,
  unpublishCatalogFixtures,
  type SeededCatalog,
} from './r02-catalog-db';

const BASE_URL = 'http://localhost:3000';
const originalDevUrl = process.env.DATABASE_URL;
const testUrl = qaDatabaseUrl();

if (!originalDevUrl) throw new Error('DATABASE_URL is required');
if (originalDevUrl === testUrl) {
  throw new Error('DATABASE_URL must differ from TEST_DATABASE_URL');
}

type UnitsRoute = typeof import('../../src/app/api/v1/learning/units/route');
type UnitDetailRoute =
  typeof import('../../src/app/api/v1/learning/units/[unitSlug]/route');
type AccessRoute = typeof import('../../src/app/api/v1/me/access/route');

let sql: SQL;
let unitsRoute: UnitsRoute;
let unitDetailRoute: UnitDetailRoute;
let accessRoute: AccessRoute;
let catalog: SeededCatalog;

// Probed at module load: `test.skipIf` is evaluated while collecting tests,
// before any beforeAll hook can run.
const instrumentationProbe = new SQL(testUrl, { max: 1 });
let statementInstrumentation = false;
try {
  statementInstrumentation =
    (
      await instrumentationProbe`
        SELECT 1 FROM pg_extension WHERE extname = 'pg_stat_statements'
      `
    ).length > 0;
} finally {
  await instrumentationProbe.close({ timeout: 1 });
}

let studentCookie = '';
let lecturerCookie = '';
let inactiveCookie = '';
let lecturerProfileId = '';

const password = 'Correct-Horse-Battery-9';

const objective = (index: number) => ({
  key: `objective-${index}`,
  text: `Synthetic objective ${index}.`,
});

/**
 * Publication matrix. Every combination the old detail path could see is
 * represented: draft unit, draft scenario, missing/disabled/unpublished
 * configs, partial configs, duplicate activities, zero/many objectives and
 * search edge cases.
 */
const MATRIX: FixtureUnitSpec[] = [
  unitSpec({
    slug: 'alpha-full',
    title: 'Alpha Full Unit',
    objectives: [objective(1), objective(2)],
    scenarios: [
      scenarioSpec({
        slug: 'alpha-full-s1',
        title: 'Alpha Scenario One',
        activities: [
          activitySpec('conversation'),
          activitySpec('vocab_focus', { enabled: false }),
        ],
      }),
    ],
  }),
  unitSpec({
    slug: 'bravo-zero-objectives',
    title: 'Bravo Zero Objectives',
    objectives: [],
    scenarios: [
      scenarioSpec({
        slug: 'bravo-s1',
        activities: [activitySpec('conversation')],
      }),
    ],
  }),
  unitSpec({
    slug: 'charlie-many-objectives',
    title: 'Charlie Many Objectives',
    objectives: [objective(1), objective(2), objective(3), objective(4)],
    scenarios: [
      scenarioSpec({
        slug: 'charlie-s1',
        activities: [activitySpec('vocab_focus')],
      }),
    ],
  }),
  unitSpec({
    slug: 'delta-multi-scenario',
    title: 'Delta Multi Scenario',
    objectives: [objective(1)],
    scenarios: [
      scenarioSpec({
        slug: 'delta-s1',
        activities: [activitySpec('conversation')],
      }),
      scenarioSpec({
        slug: 'delta-s2',
        activities: [activitySpec('vocab_focus'), activitySpec('conversation')],
      }),
      scenarioSpec({
        slug: 'delta-hidden',
        activities: [activitySpec('conversation', { enabled: false })],
      }),
    ],
  }),
  unitSpec({
    slug: 'echo-draft-unit',
    title: 'Echo Draft Unit',
    published: false,
    scenarios: [
      scenarioSpec({
        slug: 'echo-s1',
        activities: [activitySpec('conversation')],
      }),
    ],
  }),
  unitSpec({
    slug: 'foxtrot-draft-scenario',
    title: 'Foxtrot Draft Scenario',
    scenarios: [
      scenarioSpec({
        slug: 'foxtrot-s1',
        published: false,
        activities: [activitySpec('conversation')],
      }),
    ],
  }),
  unitSpec({
    slug: 'golf-no-config',
    title: 'Golf No Config',
    scenarios: [scenarioSpec({ slug: 'golf-s1' })],
  }),
  unitSpec({
    slug: 'hotel-disabled-config',
    title: 'Hotel Disabled Config',
    scenarios: [
      scenarioSpec({
        slug: 'hotel-s1',
        activities: [activitySpec('conversation', { enabled: false })],
      }),
    ],
  }),
  unitSpec({
    slug: 'india-unpublished-config-version',
    title: 'India Unpublished Config',
    scenarios: [
      scenarioSpec({
        slug: 'india-s1',
        activities: [activitySpec('conversation', { published: false })],
      }),
    ],
  }),
  unitSpec({
    slug: 'juliet-duplicate-activities',
    title: 'Juliet Duplicate Activities',
    objectives: [objective(1)],
    scenarios: [
      scenarioSpec({
        slug: 'juliet-s1',
        activities: [activitySpec('conversation'), activitySpec('vocab_focus')],
      }),
      scenarioSpec({
        slug: 'juliet-s2',
        activities: [activitySpec('conversation'), activitySpec('vocab_focus')],
      }),
    ],
  }),
  unitSpec({
    slug: 'kilo-partial-configs',
    title: 'Kilo Partial Configs',
    scenarios: [
      scenarioSpec({
        slug: 'kilo-s1',
        activities: [activitySpec('conversation')],
      }),
      scenarioSpec({
        slug: 'kilo-s2',
        activities: [activitySpec('conversation', { enabled: false })],
      }),
      scenarioSpec({
        slug: 'kilo-s3',
        activities: [activitySpec('vocab_focus')],
      }),
    ],
  }),
  unitSpec({
    slug: 'lima-activity-type',
    title: 'Lima Activity Type',
    scenarios: [
      scenarioSpec({
        slug: 'lima-s1',
        activities: [
          activitySpec('activity'),
          activitySpec('conversation', { enabled: false }),
        ],
      }),
    ],
  }),
  unitSpec({
    slug: 'zulu-shared-title-a',
    title: 'Zulu Shared Title',
    objectives: [objective(1)],
    scenarios: [
      scenarioSpec({
        slug: 'zulu-a-s1',
        activities: [activitySpec('conversation')],
      }),
    ],
  }),
  unitSpec({
    slug: 'zulu-shared-title-b',
    title: 'Zulu Shared Title',
    objectives: [objective(1), objective(2)],
    scenarios: [
      scenarioSpec({
        slug: 'zulu-b-s1',
        activities: [activitySpec('vocab_focus')],
      }),
    ],
  }),
  unitSpec({
    slug: 'percent-marker',
    title: 'Percent Marker',
    summary: 'Save 100% today',
    scenarios: [
      scenarioSpec({
        slug: 'percent-s1',
        activities: [activitySpec('conversation')],
      }),
    ],
  }),
  unitSpec({
    slug: 'cafe-reservation',
    title: 'Café Réservation',
    summary: 'Résumé spécial',
    scenarios: [
      scenarioSpec({
        slug: 'cafe-s1',
        activities: [activitySpec('conversation')],
      }),
    ],
  }),
  unitSpec({
    slug: 'null-summary',
    title: 'Null Summary Unit',
    summary: null,
    scenarios: [
      scenarioSpec({
        slug: 'null-s1',
        activities: [activitySpec('conversation')],
      }),
    ],
  }),
  unitSpec({
    slug: 'backslash-marker',
    title: 'Backslash Marker',
    summary: 'Path C:\\hotel\\desk',
    scenarios: [
      scenarioSpec({
        slug: 'backslash-s1',
        activities: [activitySpec('conversation')],
      }),
    ],
  }),
  unitSpec({
    slug: 'oscar-search-unit',
    title: 'Oscar Search Unit',
    summary: 'Mixed CASE Summary',
    scenarios: [
      scenarioSpec({
        slug: 'oscar-s1',
        activities: [activitySpec('conversation')],
      }),
    ],
  }),
];

function cookieHeader(response: Response): string {
  return response.headers
    .getSetCookie()
    .map((value) => value.split(';', 1)[0])
    .filter(Boolean)
    .join('; ');
}

async function provisionUser(
  role: 'student' | 'lecturer',
  email: string,
): Promise<{ cookie: string; profileId: string }> {
  const info = await createProfile(sql, role);
  const { hashPassword } = await import('better-auth/crypto');
  await sql`
    UPDATE app.users SET email = ${email} WHERE id = ${info.authUserId}
  `;
  await sql`
    INSERT INTO app.accounts ("id", "accountId", "providerId", "userId", "password", "createdAt", "updatedAt")
    VALUES (${`acc_${crypto.randomUUID()}`}, ${info.authUserId}, 'credential', ${info.authUserId}, ${await hashPassword(password)}, now(), now())
  `;
  const response = await getAuth().api.signInEmail({
    body: { email, password },
    asResponse: true,
  });
  expect(response.status).toBe(200);
  return { cookie: cookieHeader(response), profileId: info.profileId };
}

function request(path: string, cookie = studentCookie): Request {
  return new Request(`${BASE_URL}${path}`, {
    headers: cookie ? { cookie } : {},
  });
}

function catalogQueryString(
  overrides: Partial<{
    page: number;
    pageSize: number;
    sort: 'title' | 'slug';
    direction: 'asc' | 'desc';
    search: string;
  }> = {},
): string {
  const params = new URLSearchParams();
  if (overrides.page !== undefined) params.set('page', String(overrides.page));
  if (overrides.pageSize !== undefined) {
    params.set('pageSize', String(overrides.pageSize));
  }
  if (overrides.sort !== undefined) params.set('sort', overrides.sort);
  if (overrides.direction !== undefined) {
    params.set('direction', overrides.direction);
  }
  if (overrides.search !== undefined) params.set('search', overrides.search);
  return params.toString();
}

async function defaultPage(
  overrides: Parameters<typeof catalogQueryString>[0] = {},
  cookie = studentCookie,
): Promise<PublicUnitPage> {
  const response = await unitsRoute.GET(
    request(`/api/v1/learning/units?${catalogQueryString(overrides)}`, cookie),
  );
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('no-store');
  return publicUnitPageSchema.parse(await response.json());
}

async function cardPage(
  overrides: Parameters<typeof catalogQueryString>[0] = {},
  cookie = studentCookie,
): Promise<UnitCardPage> {
  const query = catalogQueryString(overrides);
  const response = await unitsRoute.GET(
    request(
      `/api/v1/learning/units?${query ? `${query}&` : ''}view=card`,
      cookie,
    ),
  );
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('no-store');
  return unitCardPageSchema.parse(await response.json());
}

async function detail(slug: string): Promise<UnitPublic> {
  const response = await unitDetailRoute.GET(
    request(`/api/v1/learning/units/${slug}`),
    { params: Promise.resolve({ unitSlug: slug }) },
  );
  expect(response.status).toBe(200);
  return (await response.json()) as UnitPublic;
}

async function accessSnapshot(
  query = '',
  cookie = studentCookie,
): Promise<AccessSnapshot> {
  const response = await accessRoute.GET(
    request(`/api/v1/me/access${query ? `?${query}` : ''}`, cookie),
  );
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('no-store');
  return accessSnapshotSchema.parse(await response.json());
}

const FULL_CONTEXT = {
  page: 1,
  pageSize: 6,
  sort: 'title' as const,
  direction: 'asc' as const,
  search: '',
};

function catalogParam(
  overrides: Parameters<typeof catalogQueryString>[0] = {},
): string {
  return serializeStudentCatalogQuery({ ...FULL_CONTEXT, ...overrides });
}

function accessCatalogQuery(
  overrides: Parameters<typeof catalogQueryString>[0] = {},
): string {
  return new URLSearchParams({ catalog: catalogParam(overrides) }).toString();
}

/** Card page revision and the access revision for the exact same context. */
async function revisionPair(
  overrides: Parameters<typeof catalogQueryString>[0] = {},
): Promise<string> {
  const context = { ...FULL_CONTEXT, ...overrides };
  const card = await cardPage(context);
  const access = await accessSnapshot(accessCatalogQuery(overrides));
  expect(access.catalog).toEqual({ revision: card.revision });
  return card.revision;
}

async function statementCalls(): Promise<Map<string, number>> {
  const rows = (await sql`
    SELECT queryid::text AS query_id, calls
      FROM pg_stat_statements
     WHERE dbid = (SELECT oid FROM pg_database WHERE datname = current_database())
       AND query NOT ILIKE '%pg_stat_statements%'
  `) as Array<{ query_id: string; calls: number }>;
  return new Map(rows.map((row) => [row.query_id, Number(row.calls)]));
}

async function countStatements(work: () => Promise<unknown>): Promise<number> {
  const before = await statementCalls();
  await work();
  const after = await statementCalls();
  let total = 0;
  for (const [queryId, calls] of after) {
    total += calls - (before.get(queryId) ?? 0);
  }
  return total;
}

beforeAll(async () => {
  process.env.DATABASE_URL = testUrl;
  await closeAuth();
  sql = new SQL(testUrl, { max: 2 });
  await sql`DROP SCHEMA IF EXISTS app CASCADE`;
  await sql`DROP SCHEMA IF EXISTS drizzle CASCADE`;
  await sql`DROP SCHEMA IF EXISTS pgboss CASCADE`;
  await runMigrations(testUrl);

  unitsRoute = await import('../../src/app/api/v1/learning/units/route');
  unitDetailRoute =
    await import('../../src/app/api/v1/learning/units/[unitSlug]/route');
  accessRoute = await import('../../src/app/api/v1/me/access/route');

  const suffix = Date.now().toString(36);
  const student = await provisionUser(
    'student',
    `catalog-s.${suffix}@example.test`,
  );
  studentCookie = student.cookie;
  const lecturer = await provisionUser(
    'lecturer',
    `catalog-l.${suffix}@example.test`,
  );
  lecturerCookie = lecturer.cookie;
  lecturerProfileId = lecturer.profileId;
  const inactive = await provisionUser(
    'student',
    `catalog-i.${suffix}@example.test`,
  );
  inactiveCookie = inactive.cookie;
  await sql`
    UPDATE app.user_profiles SET status = 'inactive'
     WHERE id = ${inactive.profileId}
  `;

  catalog = await seedCatalogFixtures(sql, MATRIX, { lecturerProfileId });
});

afterAll(async () => {
  await closeAuth();
  await sql.close();
  process.env.DATABASE_URL = originalDevUrl;
});

describe('GET /api/v1/learning/units authorization', () => {
  test('rejects unauthenticated, inactive and lecturer callers', async () => {
    const unauthenticated = await unitsRoute.GET(
      request('/api/v1/learning/units?view=card', ''),
    );
    expect(unauthenticated.status).toBe(401);
    expect(unauthenticated.headers.get('cache-control')).toBe('no-store');

    const inactive = await unitsRoute.GET(
      request('/api/v1/learning/units?view=card', inactiveCookie),
    );
    expect(inactive.status).toBe(403);

    const lecturer = await unitsRoute.GET(
      request('/api/v1/learning/units?view=card', lecturerCookie),
    );
    expect(lecturer.status).toBe(403);
  });
});

describe('default list response oracle (old behaviour preserved)', () => {
  test('matches the deterministic old-semantics fixture oracle', async () => {
    const body = await defaultPage({ pageSize: 100 });
    const eligible = MATRIX.filter(isEligibleUnit);
    expect(Number(body.pagination.total)).toBe(eligible.length);
    expect(new Set(body.items.map((item) => item.slug))).toEqual(
      new Set(eligible.map((unit) => unit.slug)),
    );
    for (const item of body.items) {
      const spec = MATRIX.find((unit) => unit.slug === item.slug)!;
      expect(item).toEqual(expectedListSummary(spec));
    }
  });

  test('keeps offset pagination and total consistent across pages', async () => {
    const total = Number((await defaultPage({ pageSize: 4 })).pagination.total);
    const seen: string[] = [];
    for (let page = 1; page <= Math.ceil(total / 4); page += 1) {
      const body = await defaultPage({ page, pageSize: 4 });
      expect(body.pagination).toMatchObject({
        page,
        pageSize: 4,
        total: String(total),
      });
      seen.push(...body.items.map((item) => item.slug));
    }
    expect(seen).toHaveLength(total);
    expect(new Set(seen).size).toBe(total);
    const beyond = await defaultPage({ page: 999, pageSize: 4 });
    expect(beyond.items).toEqual([]);
    expect(beyond.pagination.total).toBe(String(total));
  });

  test('search keeps literal substring semantics', async () => {
    const bySearch = async (search: string) =>
      (await defaultPage({ search, pageSize: 100 })).items.map(
        (item) => item.slug,
      );
    expect(await bySearch('percent')).toEqual(['percent-marker']);
    expect(await bySearch('%')).toEqual(['percent-marker']);
    expect(await bySearch('_')).toEqual([]);
    expect(await bySearch('\\')).toEqual(['backslash-marker']);
    expect(await bySearch('  CAFÉ  ')).toEqual(['cafe-reservation']);
    expect(await bySearch('mixed case')).toEqual(['oscar-search-unit']);
    expect(await bySearch('zzz-no-such-entry')).toEqual([]);
  });
});

describe('card page oracle (detail old semantics)', () => {
  test('every publication combination agrees with the detail path', async () => {
    const page = await cardPage({ pageSize: 100 });
    const cardsBySlug = new Map(page.items.map((card) => [card.slug, card]));
    const defaultSlugs = new Set(
      (await defaultPage({ pageSize: 100 })).items.map((item) => item.slug),
    );
    expect(new Set(cardsBySlug.keys())).toEqual(defaultSlugs);

    for (const spec of MATRIX) {
      const card = cardsBySlug.get(spec.slug);
      if (!spec.published) {
        const response = await unitDetailRoute.GET(
          request(`/api/v1/learning/units/${spec.slug}`),
          { params: Promise.resolve({ unitSlug: spec.slug }) },
        );
        expect(response.status).toBe(404);
        expect(card).toBeUndefined();
        continue;
      }
      const publicUnit = await detail(spec.slug);
      if (defaultSlugs.has(spec.slug)) {
        expect(card).toEqual(cardFromPublicUnit(publicUnit));
        expect(card).toEqual(expectedCard(spec)!);
      } else {
        expect(card).toBeUndefined();
      }
    }
  });

  test('preview caps at two objectives and keeps the full count', async () => {
    const page = await cardPage({ pageSize: 100 });
    const many = page.items.find(
      (card) => card.slug === 'charlie-many-objectives',
    )!;
    expect(many.objectives).toHaveLength(2);
    expect(many.objectiveCount).toBe(4);
    const zero = page.items.find(
      (card) => card.slug === 'bravo-zero-objectives',
    )!;
    expect(zero.objectives).toEqual([]);
    expect(zero.objectiveCount).toBe(0);
  });

  test('scenario count and activity union avoid JOIN duplication', async () => {
    const page = await cardPage({ pageSize: 100 });
    const bySlug = new Map(page.items.map((card) => [card.slug, card]));
    const duplicate = bySlug.get('juliet-duplicate-activities')!;
    expect(duplicate.scenarioCount).toBe(2);
    expect(duplicate.availableActivities).toEqual([
      'conversation',
      'vocab_focus',
    ]);
    const partial = bySlug.get('kilo-partial-configs')!;
    expect(partial.scenarioCount).toBe(2);
    expect(partial.availableActivities).toEqual([
      'conversation',
      'vocab_focus',
    ]);
    const activity = bySlug.get('lima-activity-type')!;
    expect(activity.availableActivities).toEqual(['activity']);
  });

  test('card payload is private-data free and schema-strict', async () => {
    const page = await cardPage({ pageSize: 100 });
    const serialized = JSON.stringify(page);
    for (const marker of [
      '"materials"',
      'PRIVATE-MATERIAL',
      '"context"',
      'guest_profile',
      'student-a',
      'scenario-objective',
      'Echo Draft Unit',
      'Foxtrot Draft Scenario',
    ]) {
      expect(serialized).not.toContain(marker);
    }
    for (const card of page.items) {
      expect(Object.keys(card).sort()).toEqual([
        'availableActivities',
        'objectiveCount',
        'objectives',
        'scenarioCount',
        'slug',
        'summary',
        'title',
        'version',
      ]);
      expect(card.availableActivities.length).toBeLessThanOrEqual(3);
      expect(card.objectives.length).toBeLessThanOrEqual(2);
    }
    expect(unitCardPageSchema.safeParse(page).success).toBe(true);
    const extraField = {
      ...page,
      items: [{ ...page.items[0]!, materials: { type: 'doc', content: [] } }],
    };
    expect(unitCardPageSchema.safeParse(extraField).success).toBe(false);
  });
});

describe('card query parameters', () => {
  test.each([
    ['view=bogus', 'view'],
    ['page=0', 'page'],
    ['page=-1', 'page'],
    ['page=1.5', 'page'],
    ['page=abc', 'page'],
    ['pageSize=0', 'pageSize'],
    ['pageSize=101', 'pageSize'],
    ['pageSize=abc', 'pageSize'],
    ['sort=summary', 'sort'],
    ['direction=sideways', 'direction'],
  ])('rejects %s with a problem response', async (query) => {
    const view = query.startsWith('view=') ? '' : '&view=card';
    const response = await unitsRoute.GET(
      request(`/api/v1/learning/units?${query}${view}`),
    );
    expect(response.status).toBe(400);
    expect(response.headers.get('content-type')).toContain(
      'application/problem+json',
    );
    expect(response.headers.get('cache-control')).toBe('no-store');
    const problem = (await response.json()) as { code: string };
    expect(problem.code).toBe('VALIDATION_FAILED');
  });

  test('keeps empty and out-of-range pages consistent', async () => {
    const first = await cardPage({ page: 1, pageSize: 6 });
    const beyond = await cardPage({ page: 999, pageSize: 6 });
    expect(beyond.items).toEqual([]);
    expect(beyond.pagination).toEqual({
      page: 999,
      pageSize: 6,
      total: first.pagination.total,
    });
    const empty = await cardPage({ search: 'zzz-no-such-entry' });
    expect(empty.items).toEqual([]);
    expect(empty.pagination.total).toBe('0');
  });

  test('total and membership stay consistent for every supported pageSize', async () => {
    for (const pageSize of [1, 2, 6, 20, 100]) {
      const first = await cardPage({ pageSize });
      const total = Number(first.pagination.total);
      const slugs: string[] = [];
      for (let page = 1; page <= Math.ceil(total / pageSize); page += 1) {
        const body = await cardPage({ page, pageSize });
        expect(body.pagination.total).toBe(String(total));
        expect(body.items.length).toBeLessThanOrEqual(pageSize);
        slugs.push(...body.items.map((card) => card.slug));
      }
      expect(slugs).toHaveLength(total);
      expect(new Set(slugs).size).toBe(total);
    }
  });

  test('search keeps literal, Unicode, trim and null-summary parity', async () => {
    const search = async (value: string) =>
      (await cardPage({ search: value, pageSize: 100 })).items.map(
        (card) => card.slug,
      );
    expect(await search('%')).toEqual(['percent-marker']);
    expect(await search('_')).toEqual([]);
    expect(await search('\\')).toEqual(['backslash-marker']);
    expect(await search('  CAFÉ  ')).toEqual(['cafe-reservation']);
    expect(await search('MIXED case')).toEqual(['oscar-search-unit']);
    expect(await search('null-summary')).toEqual(['null-summary']);
    expect(await search('zzz-no-such-entry')).toEqual([]);
  });

  test('search, sort and page changes are reflected', async () => {
    const all = await cardPage({ pageSize: 100 });
    const searched = await cardPage({ search: 'marker', pageSize: 100 });
    expect(Number(searched.pagination.total)).toBeLessThan(
      Number(all.pagination.total),
    );
    expect(searched.items.map((card) => card.slug).sort()).toEqual([
      'backslash-marker',
      'percent-marker',
    ]);

    const bySlugAsc = await cardPage({
      sort: 'slug',
      direction: 'asc',
      pageSize: 100,
    });
    const bySlugDesc = await cardPage({
      sort: 'slug',
      direction: 'desc',
      pageSize: 100,
    });
    expect(bySlugAsc.items.map((card) => card.slug)).toEqual(
      [...bySlugAsc.items.map((card) => card.slug)].sort(),
    );
    expect(bySlugDesc.items.map((card) => card.slug)).toEqual(
      [...bySlugDesc.items.map((card) => card.slug)].sort().reverse(),
    );

    const pageTwo = await cardPage({ page: 2 });
    expect(pageTwo.pagination.page).toBe(2);
    expect(pageTwo.items.map((card) => card.slug)).not.toEqual(
      (await cardPage({ page: 1 })).items.map((card) => card.slug),
    );
  });

  test('title ordering is monotonic and duplicate-title ties are deterministic', async () => {
    // The default list is the old title ordering: use it as the collation
    // oracle instead of duplicating PostgreSQL locale rules in JavaScript.
    const oldOrder = (await defaultPage({ pageSize: 100 })).items.map(
      (item) => item.title,
    );
    const titleRank = new Map<string, number>();
    for (const title of oldOrder) {
      if (!titleRank.has(title)) titleRank.set(title, titleRank.size);
    }
    const first = await cardPage({
      pageSize: 100,
      sort: 'title',
      direction: 'asc',
    });
    let previousRank = -1;
    for (const card of first.items) {
      const rank = titleRank.get(card.title)!;
      expect(rank).toBeGreaterThanOrEqual(previousRank);
      previousRank = rank;
    }
    const second = await cardPage({
      pageSize: 100,
      sort: 'title',
      direction: 'asc',
    });
    expect(second.items.map((card) => card.slug)).toEqual(
      first.items.map((card) => card.slug),
    );
    const zulu = first.items
      .filter((card) => card.title === 'Zulu Shared Title')
      .map((card) => card.slug);
    expect(zulu).toHaveLength(2);
    expect([...zulu].sort()).toEqual(zulu);

    const descending = await cardPage({
      pageSize: 100,
      sort: 'title',
      direction: 'desc',
    });
    expect(descending.items.map((card) => card.title)).toEqual(
      [...first.items.map((card) => card.title)].reverse(),
    );
  });
});

describe('SQL statement count', () => {
  const cases = [1, 2, 6, 20, 100] as const;

  test.skipIf(!statementInstrumentation)(
    'default list stays constant across page sizes',
    async () => {
      await defaultPage({ pageSize: 6 }); // warm up lazy auth/query setup
      const counts: number[] = [];
      for (const pageSize of cases) {
        counts.push(await countStatements(() => defaultPage({ pageSize })));
      }
      expect(counts[0]).toBeGreaterThan(0);
      expect(new Set(counts).size).toBe(1);
    },
  );

  test.skipIf(!statementInstrumentation)(
    'card page never fans out per card',
    async () => {
      await cardPage({ pageSize: 6 }); // warm up
      const counts: number[] = [];
      for (const pageSize of cases) {
        counts.push(await countStatements(() => cardPage({ pageSize })));
      }
      expect(counts[0]).toBeGreaterThan(0);
      expect(new Set(counts).size).toBe(1);
      // Six cards is the UI page; one card must not cost less SQL.
      expect(counts[cases.indexOf(6)]).toBe(counts[cases.indexOf(1)]);
    },
  );
});

describe('collection revision through /api/v1/me/access', () => {
  test('is returned only when requested and equals the card page revision', async () => {
    const card = await cardPage(FULL_CONTEXT);
    const requested = await accessSnapshot(accessCatalogQuery());
    expect(requested.catalog?.revision).toBe(card.revision);
    const unrequested = await accessSnapshot();
    expect(unrequested).not.toHaveProperty('catalog');
  });

  test('is stable while the page is unchanged and page-scoped', async () => {
    const first = await revisionPair();
    const second = await revisionPair();
    expect(second).toBe(first);
    const pageTwo = await revisionPair({ page: 2 });
    expect(pageTwo).not.toBe(first);
  });

  test('rejects malformed catalog contexts', async () => {
    for (const catalogValue of [
      'page=0',
      'pageSize=101',
      'sort=summary',
      'direction=sideways',
      `search=${'a'.repeat(2049)}`,
    ]) {
      const response = await accessRoute.GET(
        request(
          `/api/v1/me/access?${new URLSearchParams({ catalog: catalogValue }).toString()}`,
        ),
      );
      expect(response.status).toBe(422);
      const problem = (await response.json()) as { code: string };
      expect(problem.code).toBe('VALIDATION_FAILED');
    }
  });

  test('keeps authorization unchanged with a catalog context', async () => {
    const unauthenticated = await accessRoute.GET(
      request(`/api/v1/me/access?${accessCatalogQuery()}`, ''),
    );
    expect(unauthenticated.status).toBe(401);
    const inactive = await accessRoute.GET(
      request(`/api/v1/me/access?${accessCatalogQuery()}`, inactiveCookie),
    );
    expect(inactive.status).toBe(403);
    const lecturer = await accessSnapshot(accessCatalogQuery(), lecturerCookie);
    expect(lecturer.scope.role).toBe('lecturer');
    expect(lecturer.catalog).toBeDefined();
  });

  test('tracks page-scoped collection mutations and stays stable otherwise', async () => {
    const juliet = catalog.get('juliet-duplicate-activities')!;

    // A page-2 change leaves page 1 untouched (same total, same members).
    const pageOneBefore = await revisionPair({ page: 1 });
    await publishNewUnitVersion(sql, juliet, {
      title: 'Juliet Duplicate Activities Renamed',
    });
    expect(await revisionPair({ page: 1 })).toBe(pageOneBefore);
    expect(await revisionPair({ page: 2 })).not.toBe(pageOneBefore);

    // Summary, objective and version changes are all bound by the revision.
    const summaryBefore = await revisionPair({ page: 2 });
    await publishNewUnitVersion(sql, juliet, {
      summary: 'Changed summary for revision.',
    });
    expect(await revisionPair({ page: 2 })).not.toBe(summaryBefore);
    const objectiveBefore = await revisionPair({ page: 2 });
    await publishNewUnitVersion(sql, juliet, {
      objectives: [{ key: 'changed', text: 'Changed objective.' }],
    });
    expect(await revisionPair({ page: 2 })).not.toBe(objectiveBefore);
    const versionBefore = await revisionPair({ page: 2 });
    await publishNewUnitVersion(sql, juliet, {});
    expect(await revisionPair({ page: 2 })).not.toBe(versionBefore);

    // Scenario publication changes the scenario count.
    const scenarioBefore = await revisionPair({ page: 2 });
    await setScenarioPublication(sql, juliet.scenarios[1]!, false);
    expect(await revisionPair({ page: 2 })).not.toBe(scenarioBefore);

    // Activity disable removes the last available activity of a unit.
    const lima = catalog.get('lima-activity-type')!;
    const disableBefore = await revisionPair({ page: 2 });
    await setActivityAvailability(sql, lima.scenarios[0]!.activities[0]!, {
      enabled: false,
      published: true,
    });
    expect(await revisionPair({ page: 2 })).not.toBe(disableBefore);

    // Unit unpublish and publish both change membership and total.
    const unpublishBefore = await revisionPair({ page: 1 });
    await setUnitPublication(sql, catalog.get('alpha-full')!, false);
    expect(await revisionPair({ page: 1 })).not.toBe(unpublishBefore);
    const publishBefore = await revisionPair({ page: 1 });
    await setUnitPublication(sql, catalog.get('echo-draft-unit')!, true);
    expect(await revisionPair({ page: 1 })).not.toBe(publishBefore);

    // Reordering moves a member between pages.
    const reorderBefore = await revisionPair({ page: 1 });
    await publishNewUnitVersion(sql, catalog.get('kilo-partial-configs')!, {
      title: 'AAA Reordered Unit',
    });
    expect(await revisionPair({ page: 1 })).not.toBe(reorderBefore);

    // Empty page becomes filled: empty page 3 first, then one new member.
    // total is 13 here; removing one member leaves page 3 (offset 12) empty.
    await setUnitPublication(sql, catalog.get('zulu-shared-title-a')!, false);
    const emptyPage = await cardPage({ page: 3, pageSize: 6 });
    expect(emptyPage.items).toEqual([]);
    const emptyBefore = await revisionPair({ page: 3 });
    await setActivityAvailability(
      sql,
      catalog.get('india-unpublished-config-version')!.scenarios[0]!
        .activities[0]!,
      { enabled: true, published: true },
    );
    const filledPage = await cardPage({ page: 3, pageSize: 6 });
    expect(filledPage.items.length).toBeGreaterThan(0);
    expect(await revisionPair({ page: 3 })).not.toBe(emptyBefore);
  });
});

describe('cleanup contract', () => {
  test('fixture cleanup removes catalog visibility', async () => {
    const scratch = await seedCatalogFixtures(
      sql,
      [unitSpec({ slug: 'scratch-unit', title: 'Scratch Unit' })],
      { lecturerProfileId },
    );
    await unpublishCatalogFixtures(sql, scratch);
    const rows = await sql`
      SELECT published_version_id FROM app.learning_units
       WHERE slug = 'scratch-unit'
    `;
    expect(rows).toHaveLength(1);
    expect(rows[0]!.published_version_id).toBeNull();
  });
});
