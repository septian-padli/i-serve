import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { SQL } from 'bun';
import type { AccessSnapshot } from '../../src/contracts/dto';
import type { Profile } from '../../src/contracts/dto/profile';
import type { AppDatabase } from '../../src/infrastructure/database/client';
import { assertIsolatedTestDatabase } from '../../scripts/database/guard';
import { runMigrations } from '../../scripts/database/migrate';
import {
  createConversationSession,
  createProfile,
  createSealedAiBundle,
  createSealedScenario,
  createSealedUnit,
  newSessionSlug,
} from '../database/helpers';
import { closeAuth, getAuth } from '../../src/infrastructure/auth';

const BASE_URL = 'http://localhost:3000';
const originalDevUrl = process.env.DATABASE_URL;
const testUrl = process.env.TEST_DATABASE_URL;

if (!testUrl) throw new Error('TEST_DATABASE_URL is required');
if (!originalDevUrl) throw new Error('DATABASE_URL is required');
assertIsolatedTestDatabase(testUrl, originalDevUrl);

type AccessRoute = typeof import('../../src/app/api/v1/me/access/route');
type AccessService =
  typeof import('../../src/features/access/access-service');
type DatabaseClientModule =
  typeof import('../../src/infrastructure/database/client');

let sql: SQL;
let accessRoute: AccessRoute;
let getAccessSnapshot: AccessService['getAccessSnapshot'];
let createDatabaseClient: DatabaseClientModule['createDatabaseClient'];

let studentCookie = '';
let lecturerCookie = '';
let inactiveCookie = '';
let studentProfileId = '';
let lecturerProfileId = '';
let otherStudentProfileId = '';

const password = 'Correct-Horse-Battery-9';

const ids = {
  unit: { alpha: '', beta: '', gamma: '', delta: '', zeta: '' },
  unitVersion: { alpha: '', beta: '', gamma: '', delta: '', zeta: '' },
  scenario: {
    alphaOne: '',
    alphaHidden: '',
    alphaDraft: '',
    deltaOne: '',
    zetaOne: '',
  },
  scenarioVersion: {
    alphaOne: '',
    alphaHidden: '',
    alphaDraft: '',
    deltaOne: '',
    zetaOne: '',
  },
  activityConfig: { zetaConversation: '', zetaActivity: '' },
  banner: { active: '', inactive: '', unknown: '' },
  session: {
    ownPending: '',
    ownCompleted: '',
    ownWithheld: '',
    otherCompleted: '',
    unknown: '',
  },
};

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
  const res = await getAuth().api.signInEmail({
    body: { email, password },
    asResponse: true,
  });
  expect(res.status).toBe(200);
  return { cookie: cookieHeader(res), profileId: info.profileId };
}

async function createPublishedUnit(
  slug: string,
): Promise<{ unitId: string; unitVersionId: string }> {
  const unit = await createSealedUnit(sql, slug);
  await sql`
    UPDATE app.learning_units
       SET published_version_id = ${unit.unitVersionId}, slug_locked_at = now()
     WHERE id = ${unit.unitId}
  `;
  return unit;
}

async function createDraftUnit(
  slug: string,
): Promise<{ unitId: string; unitVersionId: string }> {
  return createSealedUnit(sql, slug);
}

async function createPublishedScenario(
  unitId: string,
  slug: string,
): Promise<{ scenarioId: string; scenarioVersionId: string }> {
  const scenario = await createSealedScenario(sql, unitId, slug);
  await sql`
    UPDATE app.scenarios
       SET published_version_id = ${scenario.scenarioVersionId}, slug_locked_at = now()
     WHERE id = ${scenario.scenarioId}
  `;
  return scenario;
}

async function createDraftScenario(
  unitId: string,
  slug: string,
): Promise<{ scenarioId: string; scenarioVersionId: string }> {
  return createSealedScenario(sql, unitId, slug);
}

async function createActivity(
  scenarioId: string,
  activityType: 'conversation' | 'activity' | 'vocab_focus',
  options: { enabled: boolean },
): Promise<string> {
  const ai = await createSealedAiBundle(sql, activityType);
  const [config] = await sql`
    INSERT INTO app.activity_configurations (scenario_id, activity_type)
    VALUES (${scenarioId}, ${activityType})
    RETURNING id
  `;
  const [version] = await sql`
    INSERT INTO app.activity_configuration_versions
      (configuration_id, version_no, activity_type, ai_configuration_version_id)
    VALUES (${config.id}, 1, ${activityType}, ${ai.aiConfigurationVersionId})
    RETURNING id
  `;
  if (activityType === 'conversation') {
    await sql`
      INSERT INTO app.conversation_configurations
        (configuration_version_id, initiator, guest_profile, student_role)
      VALUES (
        ${version.id}, 'ai', ${{ name: '[SYNTHETIC] Guest' }}::jsonb, 'waiter'
      )
    `;
  } else if (activityType === 'activity') {
    await sql`
      INSERT INTO app.spoken_activity_configurations (configuration_version_id)
      VALUES (${version.id})
    `;
  } else {
    await sql`
      INSERT INTO app.vocab_configurations (configuration_version_id)
      VALUES (${version.id})
    `;
  }
  await sql`
    UPDATE app.activity_configuration_versions SET sealed_at = now()
     WHERE id = ${version.id}
  `;
  await sql`
    UPDATE app.activity_configurations
       SET enabled = ${options.enabled}, published_version_id = ${version.id}
     WHERE id = ${config.id}
  `;
  return config.id;
}

async function createBanner(
  lecturerId: string,
  isActive: boolean,
): Promise<string> {
  const [row] = await sql`
    INSERT INTO app.banners (
      position, is_active, tone, action_kind, action_route, action_custom_href,
      image_asset_id, created_by, updated_by
    )
    VALUES (
      0, ${isActive}, 'fuchsia', 'none', NULL, NULL, NULL,
      ${lecturerId}, ${lecturerId}
    )
    RETURNING id
  `;
  return row.id as string;
}

async function createSessionFixture(
  studentId: string,
  slug: string,
): Promise<{ sessionId: string; aiConfigurationVersionId: string }> {
  const [version] = await sql`
    SELECT v.id, v.ai_configuration_version_id
      FROM app.activity_configurations c
      JOIN app.activity_configuration_versions v
        ON v.id = c.published_version_id
     WHERE c.scenario_id = ${ids.scenario.alphaOne}
       AND c.activity_type = 'conversation'
  `;
  const sessionId = await createConversationSession(
    sql,
    {
      studentId,
      unitVersionId: ids.unitVersion.alpha,
      scenarioVersionId: ids.scenarioVersion.alphaOne,
      activityConfigurationVersionId: version.id,
      aiConfigurationVersionId: version.ai_configuration_version_id,
    },
    slug,
  );
  return {
    sessionId,
    aiConfigurationVersionId: version.ai_configuration_version_id,
  };
}

async function finishSession(sessionId: string, endReason: string) {
  await sql`
    UPDATE app.practice_sessions
       SET interaction_status = 'finished',
           end_reason = ${endReason},
           started_at = created_at + interval '1 second',
           ended_at = created_at + interval '2 seconds',
           last_activity_at = created_at + interval '2 seconds'
     WHERE id = ${sessionId}
  `;
}

async function insertAssessment(
  sessionId: string,
  aiConfigurationVersionId: string,
  status: 'completed' | 'withheld',
) {
  const [ai] = await sql`
    SELECT rubric_version_id FROM app.ai_configuration_versions
     WHERE id = ${aiConfigurationVersionId}
  `;
  if (status === 'completed') {
    await sql`
      INSERT INTO app.assessment_results (
        session_id, rubric_version_id, ai_configuration_version_id, status,
        final_score, weighted_mean, cefr_level, feedback_status, feedback,
        feedback_language, assessed_at, feedback_at
      )
      VALUES (
        ${sessionId}, ${ai.rubric_version_id}, ${aiConfigurationVersionId},
        'completed', '84.5', '84.5', 'B2', 'completed',
        '[SYNTHETIC] Access fixture feedback.', 'en', now(), now()
      )
    `;
  } else {
    await sql`
      INSERT INTO app.assessment_results (
        session_id, rubric_version_id, ai_configuration_version_id, status,
        feedback_status, assessed_at, feedback_at
      )
      VALUES (
        ${sessionId}, ${ai.rubric_version_id}, ${aiConfigurationVersionId},
        'withheld', 'not_applicable', now(), now()
      )
    `;
  }
}

function accessRequest(query: string, cookie?: string): Request {
  return new Request(`${BASE_URL}/api/v1/me/access?${query}`, {
    headers: cookie ? { cookie } : {},
  });
}

async function snapshot(query: string, cookie = studentCookie) {
  const response = await accessRoute.GET(accessRequest(query, cookie));
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('no-store');
  return (await response.json()) as AccessSnapshot;
}

function countingDatabase(
  db: AppDatabase,
  counter: { selects: number },
): AppDatabase {
  return new Proxy(db, {
    get(target, property, receiver) {
      if (property === 'select') {
        const select = target.select.bind(target);
        return (...args: never[]) => {
          counter.selects += 1;
          return (select as (...inner: never[]) => unknown)(...args);
        };
      }
      const value = Reflect.get(target, property, receiver);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  }) as AppDatabase;
}

beforeAll(async () => {
  process.env.DATABASE_URL = testUrl;
  await closeAuth();
  sql = new SQL(testUrl, { max: 2 });
  await sql`DROP SCHEMA IF EXISTS app CASCADE`;
  await sql`DROP SCHEMA IF EXISTS drizzle CASCADE`;
  await sql`DROP SCHEMA IF EXISTS pgboss CASCADE`;
  await runMigrations(testUrl);

  accessRoute = await import('../../src/app/api/v1/me/access/route');
  ({ getAccessSnapshot } = await import(
    '../../src/features/access/access-service'
  ));
  ({ createDatabaseClient } = await import(
    '../../src/infrastructure/database/client'
  ));

  const suffix = Date.now().toString(36);
  const student = await provisionUser('student', `access-s.${suffix}@example.test`);
  studentCookie = student.cookie;
  studentProfileId = student.profileId;
  const lecturer = await provisionUser(
    'lecturer',
    `access-l.${suffix}@example.test`,
  );
  lecturerCookie = lecturer.cookie;
  lecturerProfileId = lecturer.profileId;
  const inactive = await provisionUser(
    'student',
    `access-i.${suffix}@example.test`,
  );
  inactiveCookie = inactive.cookie;
  await sql`
    UPDATE app.user_profiles SET status = 'inactive'
     WHERE id = ${inactive.profileId}
  `;

  const other = await createProfile(sql, 'student');
  otherStudentProfileId = other.profileId;

  const alpha = await createPublishedUnit('alpha-unit');
  ids.unit.alpha = alpha.unitId;
  ids.unitVersion.alpha = alpha.unitVersionId;
  const alphaOne = await createPublishedScenario(alpha.unitId, 'alpha-one');
  ids.scenario.alphaOne = alphaOne.scenarioId;
  ids.scenarioVersion.alphaOne = alphaOne.scenarioVersionId;
  await createActivity(alphaOne.scenarioId, 'conversation', { enabled: true });
  await createActivity(alphaOne.scenarioId, 'vocab_focus', { enabled: true });
  const alphaHidden = await createPublishedScenario(
    alpha.unitId,
    'alpha-hidden',
  );
  ids.scenario.alphaHidden = alphaHidden.scenarioId;
  ids.scenarioVersion.alphaHidden = alphaHidden.scenarioVersionId;
  await createActivity(alphaHidden.scenarioId, 'conversation', {
    enabled: false,
  });
  const alphaDraft = await createDraftScenario(alpha.unitId, 'alpha-draft');
  ids.scenario.alphaDraft = alphaDraft.scenarioId;
  ids.scenarioVersion.alphaDraft = alphaDraft.scenarioVersionId;
  await createActivity(alphaDraft.scenarioId, 'conversation', { enabled: true });

  const beta = await createPublishedUnit('beta-unit');
  ids.unit.beta = beta.unitId;
  ids.unitVersion.beta = beta.unitVersionId;

  const gamma = await createDraftUnit('gamma-unit');
  ids.unit.gamma = gamma.unitId;
  ids.unitVersion.gamma = gamma.unitVersionId;

  const delta = await createPublishedUnit('delta-unit');
  ids.unit.delta = delta.unitId;
  ids.unitVersion.delta = delta.unitVersionId;
  const deltaOne = await createPublishedScenario(delta.unitId, 'delta-one');
  ids.scenario.deltaOne = deltaOne.scenarioId;
  ids.scenarioVersion.deltaOne = deltaOne.scenarioVersionId;
  await createActivity(deltaOne.scenarioId, 'conversation', { enabled: false });

  const zeta = await createPublishedUnit('zeta-unit');
  ids.unit.zeta = zeta.unitId;
  ids.unitVersion.zeta = zeta.unitVersionId;
  const zetaOne = await createPublishedScenario(zeta.unitId, 'zeta-one');
  ids.scenario.zetaOne = zetaOne.scenarioId;
  ids.scenarioVersion.zetaOne = zetaOne.scenarioVersionId;
  ids.activityConfig.zetaConversation = await createActivity(
    zetaOne.scenarioId,
    'conversation',
    { enabled: true },
  );
  ids.activityConfig.zetaActivity = await createActivity(
    zetaOne.scenarioId,
    'vocab_focus',
    { enabled: true },
  );

  ids.banner.active = await createBanner(lecturerProfileId, true);
  ids.banner.inactive = await createBanner(lecturerProfileId, false);
  const removedBanner = await createBanner(lecturerProfileId, true);
  await sql`DELETE FROM app.banners WHERE id = ${removedBanner}`;
  ids.banner.unknown = removedBanner;

  ids.session.ownPending = newSessionSlug();
  await createSessionFixture(studentProfileId, ids.session.ownPending);

  ids.session.ownCompleted = newSessionSlug();
  const completed = await createSessionFixture(
    studentProfileId,
    ids.session.ownCompleted,
  );
  await finishSession(completed.sessionId, 'manual_finish');
  await insertAssessment(
    completed.sessionId,
    completed.aiConfigurationVersionId,
    'completed',
  );

  ids.session.ownWithheld = newSessionSlug();
  const withheld = await createSessionFixture(
    studentProfileId,
    ids.session.ownWithheld,
  );
  await finishSession(withheld.sessionId, 'manual_finish');
  await insertAssessment(
    withheld.sessionId,
    withheld.aiConfigurationVersionId,
    'withheld',
  );

  ids.session.otherCompleted = newSessionSlug();
  const otherSession = await createSessionFixture(
    otherStudentProfileId,
    ids.session.otherCompleted,
  );
  await finishSession(otherSession.sessionId, 'manual_finish');
  await insertAssessment(
    otherSession.sessionId,
    otherSession.aiConfigurationVersionId,
    'completed',
  );

  ids.session.unknown = newSessionSlug();
});

afterAll(async () => {
  await closeAuth();
  await sql.close();
  process.env.DATABASE_URL = originalDevUrl;
});

describe('GET /api/v1/me/access resource validation', () => {
  test('denies unauthenticated and inactive callers without caching', async () => {
    const unauth = await accessRoute.GET(
      accessRequest('unitSlugs=alpha-unit'),
    );
    expect(unauth.status).toBe(401);
    expect(unauth.headers.get('cache-control')).toBe('no-store');
    expect(unauth.headers.get('content-type')).toContain(
      'application/problem+json',
    );

    const inactive = await accessRoute.GET(
      accessRequest('unitSlugs=alpha-unit', inactiveCookie),
    );
    expect(inactive.status).toBe(403);
    const problem = (await inactive.json()) as { code: string };
    expect(problem.code).toBe('ACCOUNT_INACTIVE');
  });

  test('authorizes both student and lecturer scopes', async () => {
    const student = await snapshot('unitSlugs=alpha-unit');
    expect(student.scope.role).toBe('student');
    const lecturer = await snapshot('unitSlugs=alpha-unit', lecturerCookie);
    expect(lecturer.scope.role).toBe('lecturer');
  });

  test('validates every category with mixed permitted, denied, unknown, unpublished and disabled identifiers', async () => {
    const body = await snapshot(
      [
        'unitSlugs=gamma-unit,alpha-unit,beta-unit,alpha-unit',
        'scenarioRefs=alpha-unit/alpha-one,alpha-unit/alpha-hidden,alpha-unit/alpha-draft,alpha-unit/alpha-one,delta-unit/delta-one,unknown-unit/unknown-scenario,alpha-one/alpha-unit',
        `bannerIds=${ids.banner.inactive},${ids.banner.active},${ids.banner.unknown}`,
        `resultSlugs=${ids.session.otherCompleted},${ids.session.ownWithheld},${ids.session.ownPending},${ids.session.ownCompleted},${ids.session.unknown}`,
      ].join('&'),
    );

    expect(body.units.map((entry) => entry.slug)).toEqual([
      'alpha-unit',
      'beta-unit',
      'gamma-unit',
    ]);
    expect(body.units[0]).toMatchObject({ available: true });
    expect(body.units[0]!.revision).toBeTruthy();
    expect(body.units[1]).toMatchObject({ available: true });
    expect(body.units[1]!.revision).toBeTruthy();
    expect(body.units[2]).toEqual({
      slug: 'gamma-unit',
      available: false,
      revision: null,
    });

    expect(
      body.scenarios.map((entry) => `${entry.unitSlug}/${entry.slug}`),
    ).toEqual([
      'alpha-one/alpha-unit',
      'alpha-unit/alpha-draft',
      'alpha-unit/alpha-hidden',
      'alpha-unit/alpha-one',
      'delta-unit/delta-one',
      'unknown-unit/unknown-scenario',
    ]);
    const byRef = new Map(
      body.scenarios.map((entry) => [
        `${entry.unitSlug}/${entry.slug}`,
        entry,
      ]),
    );
    expect(byRef.get('alpha-unit/alpha-one')).toMatchObject({
      available: true,
    });
    expect(byRef.get('alpha-unit/alpha-one')!.revision).toBeTruthy();
    for (const ref of [
      'alpha-one/alpha-unit',
      'alpha-unit/alpha-draft',
      'alpha-unit/alpha-hidden',
      'delta-unit/delta-one',
      'unknown-unit/unknown-scenario',
    ]) {
      expect(byRef.get(ref)).toEqual({
        unitSlug: ref.split('/')[0]!,
        slug: ref.split('/')[1]!,
        available: false,
        revision: null,
      });
    }

    expect(body.banners).toEqual([
      { id: ids.banner.active, available: true },
      { id: ids.banner.inactive, available: false },
      { id: ids.banner.unknown, available: false },
    ]);

    const results = new Map(
      body.results.map((entry) => [entry.sessionSlug, entry]),
    );
    expect(results.get(ids.session.ownPending)).toMatchObject({
      available: true,
      finalized: false,
    });
    expect(results.get(ids.session.ownCompleted)).toMatchObject({
      available: true,
      finalized: true,
    });
    expect(results.get(ids.session.ownWithheld)).toMatchObject({
      available: true,
      finalized: false,
    });
    expect(results.get(ids.session.otherCompleted)).toEqual({
      sessionSlug: ids.session.otherCompleted,
      available: false,
      finalized: false,
      revision: null,
    });
    expect(results.get(ids.session.unknown)).toEqual({
      sessionSlug: ids.session.unknown,
      available: false,
      finalized: false,
      revision: null,
    });
  });

  test('lecturer sees other students results while student ownership stays opaque', async () => {
    const query = `resultSlugs=${ids.session.otherCompleted}`;
    const student = await snapshot(query);
    expect(student.results[0]).toEqual({
      sessionSlug: ids.session.otherCompleted,
      available: false,
      finalized: false,
      revision: null,
    });
    const lecturer = await snapshot(query, lecturerCookie);
    expect(lecturer.results[0]).toMatchObject({
      sessionSlug: ids.session.otherCompleted,
      available: true,
      finalized: true,
    });
    expect(lecturer.results[0]!.revision).toBeTruthy();
  });

  test('combined unit and scenario request matches separate requests exactly', async () => {
    const unitOnly = await snapshot('unitSlugs=alpha-unit');
    const scenarioOnly = await snapshot(
      'scenarioRefs=alpha-unit/alpha-one',
    );
    const combined = await snapshot(
      'unitSlugs=alpha-unit&scenarioRefs=alpha-unit/alpha-one',
    );
    expect(combined.units).toEqual(unitOnly.units);
    expect(combined.scenarios).toEqual(scenarioOnly.scenarios);
  });

  test('revision changes when activity availability changes', async () => {
    const unitBefore = (await snapshot('unitSlugs=zeta-unit')).units[0]!;
    const scenarioBefore = (
      await snapshot('scenarioRefs=zeta-unit/zeta-one')
    ).scenarios[0]!;
    expect(unitBefore.available).toBe(true);
    expect(scenarioBefore.available).toBe(true);

    await sql`
      UPDATE app.activity_configurations SET enabled = false
       WHERE id = ${ids.activityConfig.zetaConversation}
    `;
    const unitAfter = (await snapshot('unitSlugs=zeta-unit')).units[0]!;
    const scenarioAfter = (
      await snapshot('scenarioRefs=zeta-unit/zeta-one')
    ).scenarios[0]!;
    expect(unitAfter.available).toBe(true);
    expect(scenarioAfter.available).toBe(true);
    expect(unitAfter.revision).not.toBe(unitBefore.revision);
    expect(scenarioAfter.revision).not.toBe(scenarioBefore.revision);

    await sql`
      UPDATE app.activity_configurations SET enabled = false
       WHERE id = ${ids.activityConfig.zetaActivity}
    `;
    const unitHidden = (await snapshot('unitSlugs=zeta-unit')).units[0]!;
    const scenarioHidden = (
      await snapshot('scenarioRefs=zeta-unit/zeta-one')
    ).scenarios[0]!;
    expect(unitHidden.available).toBe(true);
    expect(unitHidden.revision).not.toBe(unitAfter.revision);
    expect(scenarioHidden).toEqual({
      unitSlug: 'zeta-unit',
      slug: 'zeta-one',
      available: false,
      revision: null,
    });
  });

  test('rejects malformed, oversized and over-limit identifier groups', async () => {
    const cases: Array<[string, string]> = [
      ['unitSlugs=INVALID!', 'Malformed unitSlugs identifier'],
      ['scenarioRefs=alpha-unit', 'Malformed scenarioRefs identifier'],
      ['bannerIds=not-a-uuid', 'Malformed bannerIds identifier'],
      ['resultSlugs=not-a-session', 'Malformed resultSlugs identifier'],
      [
        `unitSlugs=${Array.from({ length: 21 }, (_, i) => `unit-${i}`).join(',')}`,
        'unitSlugs exceeds 20 identifiers',
      ],
      [
        `scenarioRefs=${Array.from({ length: 21 }, (_, i) => `unit-${i}/scenario-${i}`).join(',')}`,
        'scenarioRefs exceeds 20 identifiers',
      ],
      [`unitSlugs=${'a'.repeat(513)}`, 'unitSlugs exceeds 512 characters'],
    ];
    for (const [query, detail] of cases) {
      const response = await accessRoute.GET(
        accessRequest(query, studentCookie),
      );
      expect(response.status).toBe(422);
      expect(response.headers.get('cache-control')).toBe('no-store');
      const problem = (await response.json()) as {
        code: string;
        detail?: string;
      };
      expect(problem.code).toBe('VALIDATION_FAILED');
      expect(problem.detail).toContain(detail);
    }

    const boundary = await snapshot(`unitSlugs=${'a'.repeat(512)}`);
    expect(boundary.units[0]).toEqual({
      slug: 'a'.repeat(512),
      available: false,
      revision: null,
    });
  });

  test('loads shared content rows once per request', async () => {
    const client = createDatabaseClient(testUrl, { max: 2 });
    const counter = { selects: 0 };
    const db = countingDatabase(client.db, counter);
    const profile = { slug: 'usr-access-test', role: 'student' } as Profile;
    const counts: Record<string, number> = {};
    const run = async (
      label: string,
      params: Parameters<AccessService['getAccessSnapshot']>[3],
    ) => {
      counter.selects = 0;
      await getAccessSnapshot(db, profile, studentProfileId, params);
      counts[label] = counter.selects;
    };
    try {
      await run('unitOnly', {
        unitSlugs: ['alpha-unit'],
        scenarios: [],
        bannerIds: [],
        resultSlugs: [],
      });
      await run('scenarioOnly', {
        unitSlugs: [],
        scenarios: [{ unitSlug: 'alpha-unit', scenarioSlug: 'alpha-one' }],
        bannerIds: [],
        resultSlugs: [],
      });
      await run('combined', {
        unitSlugs: ['alpha-unit'],
        scenarios: [{ unitSlug: 'alpha-unit', scenarioSlug: 'alpha-one' }],
        bannerIds: [],
        resultSlugs: [],
      });
      await run('bannerOnly', {
        unitSlugs: [],
        scenarios: [],
        bannerIds: [ids.banner.active],
        resultSlugs: [],
      });
      await run('resultOnly', {
        unitSlugs: [],
        scenarios: [],
        bannerIds: [],
        resultSlugs: [ids.session.ownPending],
      });
      await run('allGroups', {
        unitSlugs: ['alpha-unit'],
        scenarios: [{ unitSlug: 'alpha-unit', scenarioSlug: 'alpha-one' }],
        bannerIds: [ids.banner.active],
        resultSlugs: [ids.session.ownPending],
      });
      await run('empty', {
        unitSlugs: [],
        scenarios: [],
        bannerIds: [],
        resultSlugs: [],
      });
    } finally {
      await client.close();
    }
    // Pre-refactor baseline measured on the same fixture: unitOnly 3,
    // scenarioOnly 2, combined 5, bannerOnly 1, resultOnly 1, allGroups 7,
    // empty 0.
    expect(counts).toEqual({
      unitOnly: 2,
      scenarioOnly: 2,
      combined: 2,
      bannerOnly: 1,
      resultOnly: 1,
      allGroups: 4,
      empty: 0,
    });
  });

  test('keeps opaque revisions identical to the pre-refactor implementation', async () => {
    const units = await snapshot('unitSlugs=alpha-unit,beta-unit');
    expect(units.units).toEqual([
      {
        slug: 'alpha-unit',
        available: true,
        revision: '50oiA5-DK0RuPwYcxcj6vo3k_kwrMHCc',
      },
      {
        slug: 'beta-unit',
        available: true,
        revision: '2Dl1PIKGsOjrRb2Eeu0X1CZFY2yi1x0u',
      },
    ]);
    const scenarios = await snapshot('scenarioRefs=alpha-unit/alpha-one');
    expect(scenarios.scenarios).toEqual([
      {
        unitSlug: 'alpha-unit',
        slug: 'alpha-one',
        available: true,
        revision: '8nSSPOjAGeLN2kY4Qaqtl2C8S4U7A03h',
      },
    ]);
  });
  test('catalog context returns a page-scoped revision matching the card endpoint', async () => {
    const withoutCatalog = await snapshot('unitSlugs=alpha-unit');
    expect(withoutCatalog.catalog).toBeUndefined();
    const rawCatalog = 'page=1&pageSize=6&sort=title&direction=asc&search=';
    const withCatalog = await snapshot(
      `unitSlugs=alpha-unit&catalog=${encodeURIComponent(rawCatalog)}`,
    );
    expect(withCatalog.catalog?.revision).toBeTruthy();
    expect(withCatalog.units).toEqual(withoutCatalog.units);
    const dbClient = createDatabaseClient(testUrl!, { max: 1 });
    try {
      const { listPublishedUnitCards } = await import(
        '../../src/features/learning-content/student-catalog'
      );
      const { normalizeStudentCatalogQuery } = await import(
        '../../src/features/learning-content/catalog-query'
      );
      const query = normalizeStudentCatalogQuery({
        page: 1,
        pageSize: 6,
        sort: 'title',
        direction: 'asc',
        search: '',
      });
      const page = await listPublishedUnitCards(
        dbClient.db,
        new URLSearchParams({
          page: String(query.page),
          pageSize: String(query.pageSize),
          sort: query.sort,
          direction: query.direction,
          view: 'card',
        }),
      );
      expect(page.ok).toBe(true);
      if (page.ok) {
        expect(page.page.revision).toBe(withCatalog.catalog?.revision);
      }
    } finally {
      await dbClient.close();
    }
  });
  test('catalog revision changes with visible card metadata and validates malformed context', async () => {
    const rawCatalog = 'page=1&pageSize=6&sort=title&direction=asc&search=';
    const before = await snapshot(`catalog=${encodeURIComponent(rawCatalog)}`);
    await sql`
      UPDATE app.activity_configurations
         SET enabled = true
       WHERE id = ${ids.activityConfig.zetaConversation}
    `;
    try {
      const after = await snapshot(
        `catalog=${encodeURIComponent(rawCatalog)}`,
      );
      expect(after.catalog?.revision).not.toBe(before.catalog?.revision);
      expect(after.catalog?.revision).toBeTruthy();
    } finally {
      await sql`
        UPDATE app.activity_configurations
           SET enabled = false
         WHERE id = ${ids.activityConfig.zetaConversation}
      `;
    }
    for (const invalid of ['page=0', 'pageSize=101', 'sort=nope', 'direction=up']) {
      const response = await accessRoute.GET(
        accessRequest(
          `catalog=${encodeURIComponent(invalid)}`,
          studentCookie,
        ),
      );
      expect(response.status).toBe(422);
      const problem = (await response.json()) as { code: string };
      expect(problem.code).toBe('VALIDATION_FAILED');
    }
    const oversized = await accessRoute.GET(
      accessRequest(
        `catalog=${encodeURIComponent('search=' + 'a'.repeat(2050))}`,
        studentCookie,
      ),
    );
    expect(oversized.status).toBe(422);
  });
});
