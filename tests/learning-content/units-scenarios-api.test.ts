import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { SQL } from 'bun';
import {
  publicUnitPageSchema,
  readinessSchema,
  scenarioManagementSchema,
  scenarioPublicSchema,
  unitManagementPageSchema,
  unitManagementSchema,
  unitPublicSchema,
} from '../../src/contracts/dto';
import { assertIsolatedTestDatabase } from '../../scripts/database/guard';
import { runMigrations } from '../../scripts/database/migrate';
import { createProfile, createSealedAiBundle } from '../database/helpers';
import { closeAuth, getAuth } from '../../src/infrastructure/auth';

const BASE_URL = 'http://localhost:3000';
const originalDevUrl = process.env.DATABASE_URL;
const testUrl = process.env.TEST_DATABASE_URL;

if (!testUrl) throw new Error('TEST_DATABASE_URL is required');
if (!originalDevUrl) throw new Error('DATABASE_URL is required');
assertIsolatedTestDatabase(testUrl, originalDevUrl);

type UnitsRoute = typeof import('../../src/app/api/v1/units/route');
type UnitSlugRoute =
  typeof import('../../src/app/api/v1/units/[unitSlug]/route');
type UnitReadinessRoute =
  typeof import('../../src/app/api/v1/units/[unitSlug]/readiness/route');
type UnitPublishRoute =
  typeof import('../../src/app/api/v1/units/[unitSlug]/publish/route');
type UnitUnpublishRoute =
  typeof import('../../src/app/api/v1/units/[unitSlug]/unpublish/route');
type UnitDraftRoute =
  typeof import('../../src/app/api/v1/units/[unitSlug]/draft/route');
type ScenariosRoute =
  typeof import('../../src/app/api/v1/units/[unitSlug]/scenarios/route');
type ScenarioPublishRoute =
  typeof import('../../src/app/api/v1/units/[unitSlug]/scenarios/[scenarioSlug]/publish/route');
type ScenarioUnpublishRoute =
  typeof import('../../src/app/api/v1/units/[unitSlug]/scenarios/[scenarioSlug]/unpublish/route');
type ActivityTypeRoute =
  typeof import('../../src/app/api/v1/units/[unitSlug]/scenarios/[scenarioSlug]/activities/[activityType]/route');
type ActivityPublishRoute =
  typeof import('../../src/app/api/v1/units/[unitSlug]/scenarios/[scenarioSlug]/activities/[activityType]/publish/route');
type ActivityAvailRoute =
  typeof import('../../src/app/api/v1/units/[unitSlug]/scenarios/[scenarioSlug]/activities/[activityType]/availability/route');
type LearningUnitsRoute =
  typeof import('../../src/app/api/v1/learning/units/route');
type LearningUnitRoute =
  typeof import('../../src/app/api/v1/learning/units/[unitSlug]/route');
type LearningScenarioRoute =
  typeof import('../../src/app/api/v1/learning/units/[unitSlug]/scenarios/[scenarioSlug]/route');

let sql: SQL;
let unitsRoute: UnitsRoute;
let unitSlugRoute: UnitSlugRoute;
let unitReadinessRoute: UnitReadinessRoute;
let unitPublishRoute: UnitPublishRoute;
let unitUnpublishRoute: UnitUnpublishRoute;
let unitDraftRoute: UnitDraftRoute;
let scenariosRoute: ScenariosRoute;
let scenarioPublishRoute: ScenarioPublishRoute;
let scenarioUnpublishRoute: ScenarioUnpublishRoute;
let activityTypeRoute: ActivityTypeRoute;
let activityPublishRoute: ActivityPublishRoute;
let activityAvailRoute: ActivityAvailRoute;
let learningUnitsRoute: LearningUnitsRoute;
let learningUnitRoute: LearningUnitRoute;
let learningScenarioRoute: LearningScenarioRoute;

let studentCookie = '';
let lecturerCookie = '';
const password = 'Correct-Horse-Battery-9';

function cookieHeader(response: Response): string {
  return response.headers
    .getSetCookie()
    .map((value) => value.split(';', 1)[0])
    .filter(Boolean)
    .join('; ');
}

async function provisionUserCookie(
  role: 'student' | 'lecturer',
  email: string,
): Promise<string> {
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
  return cookieHeader(res);
}

beforeAll(async () => {
  process.env.DATABASE_URL = testUrl;
  await closeAuth();
  sql = new SQL(testUrl, { max: 2 });
  await sql`DROP SCHEMA IF EXISTS app CASCADE`;
  await sql`DROP SCHEMA IF EXISTS drizzle CASCADE`;
  await sql`DROP SCHEMA IF EXISTS pgboss CASCADE`;
  await runMigrations(testUrl);

  unitsRoute = await import('../../src/app/api/v1/units/route');
  unitSlugRoute = await import('../../src/app/api/v1/units/[unitSlug]/route');
  unitReadinessRoute =
    await import('../../src/app/api/v1/units/[unitSlug]/readiness/route');
  unitPublishRoute =
    await import('../../src/app/api/v1/units/[unitSlug]/publish/route');
  unitUnpublishRoute =
    await import('../../src/app/api/v1/units/[unitSlug]/unpublish/route');
  unitDraftRoute =
    await import('../../src/app/api/v1/units/[unitSlug]/draft/route');
  scenariosRoute =
    await import('../../src/app/api/v1/units/[unitSlug]/scenarios/route');
  scenarioPublishRoute =
    await import('../../src/app/api/v1/units/[unitSlug]/scenarios/[scenarioSlug]/publish/route');
  scenarioUnpublishRoute =
    await import('../../src/app/api/v1/units/[unitSlug]/scenarios/[scenarioSlug]/unpublish/route');
  activityTypeRoute =
    await import('../../src/app/api/v1/units/[unitSlug]/scenarios/[scenarioSlug]/activities/[activityType]/route');
  activityPublishRoute =
    await import('../../src/app/api/v1/units/[unitSlug]/scenarios/[scenarioSlug]/activities/[activityType]/publish/route');
  activityAvailRoute =
    await import('../../src/app/api/v1/units/[unitSlug]/scenarios/[scenarioSlug]/activities/[activityType]/availability/route');
  learningUnitsRoute =
    await import('../../src/app/api/v1/learning/units/route');
  learningUnitRoute =
    await import('../../src/app/api/v1/learning/units/[unitSlug]/route');
  learningScenarioRoute =
    await import('../../src/app/api/v1/learning/units/[unitSlug]/scenarios/[scenarioSlug]/route');

  const suffix = Date.now().toString(36);
  studentCookie = await provisionUserCookie(
    'student',
    `m02-s.${suffix}@example.test`,
  );
  lecturerCookie = await provisionUserCookie(
    'lecturer',
    `m02-l.${suffix}@example.test`,
  );
});

afterAll(async () => {
  await closeAuth();
  await sql.close();
  process.env.DATABASE_URL = originalDevUrl;
});

describe('M02 Units, Scenarios, and Student Learning Catalog API', () => {
  test('enforces lecturer vs student role boundaries', async () => {
    const unauth = await unitsRoute.GET(
      new Request(`${BASE_URL}/api/v1/units`),
    );
    expect(unauth.status).toBe(401);

    const studentForbidden = await unitsRoute.GET(
      new Request(`${BASE_URL}/api/v1/units`, {
        headers: { cookie: studentCookie },
      }),
    );
    expect(studentForbidden.status).toBe(403);

    const lecturerOnStudentCatalog = await learningUnitsRoute.GET(
      new Request(`${BASE_URL}/api/v1/learning/units`, {
        headers: { cookie: lecturerCookie },
      }),
    );
    expect(lecturerOnStudentCatalog.status).toBe(403);
  });

  test('unit & scenario draft/publish/auto-fork/unpublish/delete lifecycle and student projection redaction', async () => {
    // 1. Create unit with empty objectives -> readiness should fail
    const createRes = await unitsRoute.POST(
      new Request(`${BASE_URL}/api/v1/units`, {
        method: 'POST',
        headers: {
          origin: BASE_URL,
          cookie: lecturerCookie,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          slug: 'telephone-courtesy',
          title: '[SYNTHETIC] Telephone Courtesy',
          summary: 'Handling guest reservations by phone.',
          objectives: [],
          materials: {
            type: 'doc',
            content: [
              {
                type: 'paragraph',
                content: [{ type: 'text', text: 'Warm greeting protocol.' }],
              },
            ],
          },
        }),
      }),
    );
    expect(createRes.status).toBe(201);
    let unitEtag = createRes.headers.get('etag')!;
    expect(unitEtag).toBeTruthy();
    const createdUnit = unitManagementSchema.parse(await createRes.json());
    expect(createdUnit.status).toBe('draft');
    expect(createdUnit.slugLocked).toBe(false);

    // Duplicate slug -> 409 SLUG_CONFLICT
    const dupRes = await unitsRoute.POST(
      new Request(`${BASE_URL}/api/v1/units`, {
        method: 'POST',
        headers: {
          origin: BASE_URL,
          cookie: lecturerCookie,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          slug: 'telephone-courtesy',
          title: 'Dup',
          summary: null,
          objectives: [{ key: 'k1', text: 'obj' }],
          materials: { type: 'doc', content: [] },
        }),
      }),
    );
    expect(dupRes.status).toBe(409);

    // Readiness fails without objectives
    const badReadiness = await unitReadinessRoute.GET(
      new Request(`${BASE_URL}/api/v1/units/telephone-courtesy/readiness`, {
        headers: { cookie: lecturerCookie },
      }),
      { params: Promise.resolve({ unitSlug: 'telephone-courtesy' }) },
    );
    expect(badReadiness.status).toBe(200);
    expect(readinessSchema.parse(await badReadiness.json()).ready).toBe(false);

    // Missing If-Match -> 428; stale If-Match -> 412
    const noMatch = await unitSlugRoute.PATCH(
      new Request(`${BASE_URL}/api/v1/units/telephone-courtesy`, {
        method: 'PATCH',
        headers: {
          origin: BASE_URL,
          cookie: lecturerCookie,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ title: 'Updated' }),
      }),
      { params: Promise.resolve({ unitSlug: 'telephone-courtesy' }) },
    );
    expect(noMatch.status).toBe(428);

    const staleMatch = await unitSlugRoute.PATCH(
      new Request(`${BASE_URL}/api/v1/units/telephone-courtesy`, {
        method: 'PATCH',
        headers: {
          origin: BASE_URL,
          cookie: lecturerCookie,
          'if-match': '"stale"',
          'content-type': 'application/json',
        },
        body: JSON.stringify({ title: 'Updated' }),
      }),
      { params: Promise.resolve({ unitSlug: 'telephone-courtesy' }) },
    );
    expect(staleMatch.status).toBe(412);

    // Add objective and publish unit
    const patchRes = await unitSlugRoute.PATCH(
      new Request(`${BASE_URL}/api/v1/units/telephone-courtesy`, {
        method: 'PATCH',
        headers: {
          origin: BASE_URL,
          cookie: lecturerCookie,
          'if-match': unitEtag,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          objectives: [{ key: 'greet', text: 'Answer within 3 rings.' }],
        }),
      }),
      { params: Promise.resolve({ unitSlug: 'telephone-courtesy' }) },
    );
    expect(patchRes.status).toBe(200);
    unitEtag = patchRes.headers.get('etag')!;

    const pubUnitRes = await unitPublishRoute.POST(
      new Request(`${BASE_URL}/api/v1/units/telephone-courtesy/publish`, {
        method: 'POST',
        headers: {
          origin: BASE_URL,
          cookie: lecturerCookie,
          'if-match': unitEtag,
        },
      }),
      { params: Promise.resolve({ unitSlug: 'telephone-courtesy' }) },
    );
    expect(pubUnitRes.status).toBe(200);
    unitEtag = pubUnitRes.headers.get('etag')!;
    const pubUnit = unitManagementSchema.parse(await pubUnitRes.json());
    expect(pubUnit.status).toBe('published');
    expect(pubUnit.slugLocked).toBe(true);
    expect(pubUnit.draft).toBeNull();
    expect(pubUnit.published?.version).toBe(1);

    // Attempt slug rename after publish -> 409
    const renameBlocked = await unitSlugRoute.PATCH(
      new Request(`${BASE_URL}/api/v1/units/telephone-courtesy`, {
        method: 'PATCH',
        headers: {
          origin: BASE_URL,
          cookie: lecturerCookie,
          'if-match': unitEtag,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ slug: 'new-slug' }),
      }),
      { params: Promise.resolve({ unitSlug: 'telephone-courtesy' }) },
    );
    expect(renameBlocked.status).toBe(409);

    // PATCH on published unit auto-forks v2 draft without touching v1
    const forkRes = await unitSlugRoute.PATCH(
      new Request(`${BASE_URL}/api/v1/units/telephone-courtesy`, {
        method: 'PATCH',
        headers: {
          origin: BASE_URL,
          cookie: lecturerCookie,
          'if-match': unitEtag,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ title: '[SYNTHETIC] Telephone Courtesy v2' }),
      }),
      { params: Promise.resolve({ unitSlug: 'telephone-courtesy' }) },
    );
    expect(forkRes.status).toBe(200);
    unitEtag = forkRes.headers.get('etag')!;
    const forked = unitManagementSchema.parse(await forkRes.json());
    expect(forked.draft?.version).toBe(2);
    expect(forked.published?.version).toBe(1);
    expect(forked.published?.content.title).toBe(
      '[SYNTHETIC] Telephone Courtesy',
    );

    // Discard v2 draft
    const discardRes = await unitDraftRoute.DELETE(
      new Request(`${BASE_URL}/api/v1/units/telephone-courtesy/draft`, {
        method: 'DELETE',
        headers: {
          origin: BASE_URL,
          cookie: lecturerCookie,
          'if-match': unitEtag,
        },
      }),
      { params: Promise.resolve({ unitSlug: 'telephone-courtesy' }) },
    );
    expect(discardRes.status).toBe(204);

    // Refresh unit ETag and verify delete is blocked on ever-published unit
    const reloadUnit = await unitSlugRoute.GET(
      new Request(`${BASE_URL}/api/v1/units/telephone-courtesy`, {
        headers: { cookie: lecturerCookie },
      }),
      { params: Promise.resolve({ unitSlug: 'telephone-courtesy' }) },
    );
    unitEtag = reloadUnit.headers.get('etag')!;
    const deleteBlocked = await unitSlugRoute.DELETE(
      new Request(`${BASE_URL}/api/v1/units/telephone-courtesy`, {
        method: 'DELETE',
        headers: {
          origin: BASE_URL,
          cookie: lecturerCookie,
          'if-match': unitEtag,
        },
      }),
      { params: Promise.resolve({ unitSlug: 'telephone-courtesy' }) },
    );
    expect(deleteBlocked.status).toBe(409);

    // Student catalog is still empty because no scenario/activity is published & enabled
    const emptyCatalog = await learningUnitsRoute.GET(
      new Request(`${BASE_URL}/api/v1/learning/units`, {
        headers: { cookie: studentCookie },
      }),
    );
    expect(emptyCatalog.status).toBe(200);
    expect(publicUnitPageSchema.parse(await emptyCatalog.json()).items).toEqual(
      [],
    );

    // Create scenario with secret facts & notes
    const createScRes = await scenariosRoute.POST(
      new Request(`${BASE_URL}/api/v1/units/telephone-courtesy/scenarios`, {
        method: 'POST',
        headers: {
          origin: BASE_URL,
          cookie: lecturerCookie,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          slug: 'reservation-call',
          title: '[SYNTHETIC] Reservation Call',
          summary: 'Book a table for two.',
          objectives: [{ key: 'date', text: 'Confirm date and time.' }],
          context: {
            publicContext: {
              setting: 'Front desk phone',
              studentRole: 'Host',
              brief: 'Take a dinner reservation.',
            },
            facts: [
              {
                key: 'secret_table',
                description: 'SECRET_FACT_DO_NOT_LEAK',
                value: 'VIP-9',
              },
            ],
            notes: 'PRIVATE_LECTURER_NOTES',
          },
          materials: null,
        }),
      }),
      { params: Promise.resolve({ unitSlug: 'telephone-courtesy' }) },
    );
    expect(createScRes.status).toBe(201);
    const scEtag = createScRes.headers.get('etag')!;
    expect(scenarioManagementSchema.parse(await createScRes.json()).slug).toBe(
      'reservation-call',
    );

    // Publish scenario
    const pubScRes = await scenarioPublishRoute.POST(
      new Request(
        `${BASE_URL}/api/v1/units/telephone-courtesy/scenarios/reservation-call/publish`,
        {
          method: 'POST',
          headers: {
            origin: BASE_URL,
            cookie: lecturerCookie,
            'if-match': scEtag,
          },
        },
      ),
      {
        params: Promise.resolve({
          unitSlug: 'telephone-courtesy',
          scenarioSlug: 'reservation-call',
        }),
      },
    );
    expect(pubScRes.status).toBe(200);

    // Unpublishing a scenario restores its published content as a draft
    const unpubScRes = await scenarioUnpublishRoute.POST(
      new Request(
        `${BASE_URL}/api/v1/units/telephone-courtesy/scenarios/reservation-call/unpublish`,
        {
          method: 'POST',
          headers: {
            origin: BASE_URL,
            cookie: lecturerCookie,
            'if-match': pubScRes.headers.get('etag')!,
          },
        },
      ),
      {
        params: Promise.resolve({
          unitSlug: 'telephone-courtesy',
          scenarioSlug: 'reservation-call',
        }),
      },
    );
    expect(unpubScRes.status).toBe(200);
    const unpubSc = scenarioManagementSchema.parse(await unpubScRes.json());
    expect(unpubSc.status).toBe('draft');
    expect(unpubSc.published).toBeNull();
    expect(unpubSc.draft?.version).toBe(2);
    expect(unpubSc.draft?.content.title).toBe('[SYNTHETIC] Reservation Call');
    expect(unpubSc.draft?.content.objectives).toEqual([
      { key: 'date', text: 'Confirm date and time.' },
    ]);

    // Republishing seals the restored draft without losing content
    const repubScRes = await scenarioPublishRoute.POST(
      new Request(
        `${BASE_URL}/api/v1/units/telephone-courtesy/scenarios/reservation-call/publish`,
        {
          method: 'POST',
          headers: {
            origin: BASE_URL,
            cookie: lecturerCookie,
            'if-match': unpubScRes.headers.get('etag')!,
          },
        },
      ),
      {
        params: Promise.resolve({
          unitSlug: 'telephone-courtesy',
          scenarioSlug: 'reservation-call',
        }),
      },
    );
    expect(repubScRes.status).toBe(200);
    const repubSc = scenarioManagementSchema.parse(await repubScRes.json());
    expect(repubSc.status).toBe('published');
    expect(repubSc.published?.version).toBe(2);
    expect(repubSc.draft).toBeNull();

    // Create, publish, and enable conversation config
    const putConv = await activityTypeRoute.PUT(
      new Request(
        `${BASE_URL}/api/v1/units/telephone-courtesy/scenarios/reservation-call/activities/conversation`,
        {
          method: 'PUT',
          headers: {
            origin: BASE_URL,
            cookie: lecturerCookie,
            'if-none-match': '*',
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            activityType: 'conversation',
            configuration: {
              initiator: 'ai',
              referenceDialogues: [
                { speaker: 'guest', text: 'SECRET_DIALOGUE_DO_NOT_LEAK' },
              ],
              guestProfile: {
                name: 'Guest',
                personality: ['polite'],
                preferences: [],
                requirements: [],
                brief: null,
              },
              studentRole: 'Host',
              meaning: 'Confirm reservation',
              rules: [{ key: 'r1', text: 'SECRET_RULE_DO_NOT_LEAK' }],
              simulationFacts: [
                {
                  key: 'open_hours',
                  description: 'Hours',
                  value: '18:00-22:00',
                },
              ],
              simulationEvents: [],
              adaptivePrompts: [],
              objectiveRules: [
                { objectiveKey: 'date', rule: 'Ask date', required: true },
              ],
              expectedOutcome: null,
              inactivityLimitMs: '30000',
              maxDurationMs: '180000',
            },
          }),
        },
      ),
      {
        params: Promise.resolve({
          unitSlug: 'telephone-courtesy',
          scenarioSlug: 'reservation-call',
          activityType: 'conversation',
        }),
      },
    );
    expect(putConv.status).toBe(200);
    let convEtag = putConv.headers.get('etag')!;
    const conversationAi = await createSealedAiBundle(sql, 'conversation');
    await sql`
      UPDATE app.activity_configuration_versions acv
      SET ai_configuration_version_id = ${conversationAi.aiConfigurationVersionId}
      FROM app.activity_configurations ac, app.scenarios sc
      WHERE acv.configuration_id = ac.id
        AND ac.scenario_id = sc.id
        AND sc.slug = 'reservation-call'
        AND ac.activity_type = 'conversation'
        AND acv.sealed_at IS NULL
    `;
    const refreshedConv = await activityTypeRoute.GET(
      new Request(
        `${BASE_URL}/api/v1/units/telephone-courtesy/scenarios/reservation-call/activities/conversation`,
        { headers: { cookie: lecturerCookie } },
      ),
      {
        params: Promise.resolve({
          unitSlug: 'telephone-courtesy',
          scenarioSlug: 'reservation-call',
          activityType: 'conversation',
        }),
      },
    );
    expect(refreshedConv.status).toBe(200);
    convEtag = refreshedConv.headers.get('etag')!;

    const pubConv = await activityPublishRoute.POST(
      new Request(
        `${BASE_URL}/api/v1/units/telephone-courtesy/scenarios/reservation-call/activities/conversation/publish`,
        {
          method: 'POST',
          headers: {
            origin: BASE_URL,
            cookie: lecturerCookie,
            'if-match': convEtag,
          },
        },
      ),
      {
        params: Promise.resolve({
          unitSlug: 'telephone-courtesy',
          scenarioSlug: 'reservation-call',
          activityType: 'conversation',
        }),
      },
    );
    expect(pubConv.status).toBe(200);
    convEtag = pubConv.headers.get('etag')!;

    const enableConv = await activityAvailRoute.PATCH(
      new Request(
        `${BASE_URL}/api/v1/units/telephone-courtesy/scenarios/reservation-call/activities/conversation/availability`,
        {
          method: 'PATCH',
          headers: {
            origin: BASE_URL,
            cookie: lecturerCookie,
            'if-match': convEtag,
            'content-type': 'application/json',
          },
          body: JSON.stringify({ enabled: true }),
        },
      ),
      {
        params: Promise.resolve({
          unitSlug: 'telephone-courtesy',
          scenarioSlug: 'reservation-call',
          activityType: 'conversation',
        }),
      },
    );
    expect(enableConv.status).toBe(200);

    // Student catalog now shows the unit and scenario without leaking private fields
    const catalogRes = await learningUnitsRoute.GET(
      new Request(`${BASE_URL}/api/v1/learning/units`, {
        headers: { cookie: studentCookie },
      }),
    );
    expect(catalogRes.status).toBe(200);
    const catalog = publicUnitPageSchema.parse(await catalogRes.json());
    expect(catalog.items.map((i) => i.slug)).toEqual(['telephone-courtesy']);

    const unitPublicRes = await learningUnitRoute.GET(
      new Request(`${BASE_URL}/api/v1/learning/units/telephone-courtesy`, {
        headers: { cookie: studentCookie },
      }),
      { params: Promise.resolve({ unitSlug: 'telephone-courtesy' }) },
    );
    expect(unitPublicRes.status).toBe(200);
    const unitPub = unitPublicSchema.parse(await unitPublicRes.json());
    expect(unitPub.scenarios).toHaveLength(1);
    expect(unitPub.scenarios[0].activities).toEqual([
      { activityType: 'conversation', available: true },
      { activityType: 'activity', available: false },
      { activityType: 'vocab_focus', available: false },
    ]);

    const scPublicRes = await learningScenarioRoute.GET(
      new Request(
        `${BASE_URL}/api/v1/learning/units/telephone-courtesy/scenarios/reservation-call`,
        { headers: { cookie: studentCookie } },
      ),
      {
        params: Promise.resolve({
          unitSlug: 'telephone-courtesy',
          scenarioSlug: 'reservation-call',
        }),
      },
    );
    expect(scPublicRes.status).toBe(200);
    const rawScText = await scPublicRes.text();
    expect(rawScText).not.toContain('SECRET_FACT_DO_NOT_LEAK');
    expect(rawScText).not.toContain('PRIVATE_LECTURER_NOTES');
    expect(rawScText).not.toContain('SECRET_DIALOGUE_DO_NOT_LEAK');
    expect(rawScText).not.toContain('SECRET_RULE_DO_NOT_LEAK');
    const scPub = scenarioPublicSchema.parse(JSON.parse(rawScText));
    expect(scPub.context.studentRole).toBe('Host');

    // Unpublish parent unit -> student catalog hides it again
    const unpubRes = await unitUnpublishRoute.POST(
      new Request(`${BASE_URL}/api/v1/units/telephone-courtesy/unpublish`, {
        method: 'POST',
        headers: {
          origin: BASE_URL,
          cookie: lecturerCookie,
          'if-match': unitEtag,
        },
      }),
      { params: Promise.resolve({ unitSlug: 'telephone-courtesy' }) },
    );
    expect(unpubRes.status).toBe(200);
    const unpubUnit = unitManagementSchema.parse(await unpubRes.json());
    expect(unpubUnit.status).toBe('draft');
    expect(unpubUnit.published).toBeNull();
    expect(unpubUnit.draft?.version).toBe(2);
    expect(unpubUnit.draft?.content.title).toBe(
      '[SYNTHETIC] Telephone Courtesy',
    );
    expect(unpubUnit.draft?.content.objectives).toEqual([
      { key: 'greet', text: 'Answer within 3 rings.' },
    ]);
    expect(unpubUnit.draft?.content.materials).toEqual({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'text', text: 'Warm greeting protocol.' }],
        },
      ],
    });

    const hiddenUnitRes = await learningUnitRoute.GET(
      new Request(`${BASE_URL}/api/v1/learning/units/telephone-courtesy`, {
        headers: { cookie: studentCookie },
      }),
      { params: Promise.resolve({ unitSlug: 'telephone-courtesy' }) },
    );
    expect(hiddenUnitRes.status).toBe(404);

    // Never-published unit with omitted slug can be created and deleted cleanly
    const tempCreate = await unitsRoute.POST(
      new Request(`${BASE_URL}/api/v1/units`, {
        method: 'POST',
        headers: {
          origin: BASE_URL,
          cookie: lecturerCookie,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          title: 'Temporary Draft Unit',
          summary: null,
          objectives: [{ key: 'o1', text: 'Obj' }],
          materials: { type: 'doc', content: [] },
        }),
      }),
    );
    expect(tempCreate.status).toBe(201);
    const tempEtag = tempCreate.headers.get('etag')!;
    const tempDto = unitManagementSchema.parse(await tempCreate.json());
    expect(tempDto.slug).toBe('temporary-draft-unit');

    const tempDelete = await unitSlugRoute.DELETE(
      new Request(`${BASE_URL}/api/v1/units/${tempDto.slug}`, {
        method: 'DELETE',
        headers: {
          origin: BASE_URL,
          cookie: lecturerCookie,
          'if-match': tempEtag,
        },
      }),
      { params: Promise.resolve({ unitSlug: tempDto.slug }) },
    );
    expect(tempDelete.status).toBe(204);
  });
  test('unit list summary projection is bounded, filtered, authorized and matches stored aggregates', async () => {
    const invalidInclude = await unitsRoute.GET(
      new Request(`${BASE_URL}/api/v1/units?include=everything`, {
        headers: { cookie: lecturerCookie },
      }),
    );
    expect(invalidInclude.status).toBe(400);
    expect((await invalidInclude.json()).code).toBe('VALIDATION_FAILED');

    const forbidden = await unitsRoute.GET(
      new Request(`${BASE_URL}/api/v1/units?include=summary`, {
        headers: { cookie: studentCookie },
      }),
    );
    expect(forbidden.status).toBe(403);

    const plainRes = await unitsRoute.GET(
      new Request(`${BASE_URL}/api/v1/units?page=1&pageSize=2`, {
        headers: { cookie: lecturerCookie },
      }),
    );
    expect(plainRes.status).toBe(200);
    const plainPage = unitManagementPageSchema.parse(await plainRes.json());
    expect(plainPage.items.length).toBeGreaterThan(0);
    expect(plainPage.items[0]?.scenarioCount).toBeUndefined();

    const summaryRes = await unitsRoute.GET(
      new Request(
        `${BASE_URL}/api/v1/units?include=summary&page=1&pageSize=2&status=draft&sort=slug&direction=asc`,
        { headers: { cookie: lecturerCookie } },
      ),
    );
    expect(summaryRes.status).toBe(200);
    const summaryPage = unitManagementPageSchema.parse(await summaryRes.json());
    expect(summaryPage.items.length).toBeGreaterThan(0);
    expect(summaryPage.items.length).toBeLessThanOrEqual(2);
    expect(Number(summaryPage.pagination.total)).toBeGreaterThanOrEqual(
      summaryPage.items.length,
    );
    for (const item of summaryPage.items) {
      const [scenarioRow] = await sql`
        SELECT count(*)::int AS total
        FROM app.scenarios s
        JOIN app.learning_units u ON u.id = s.unit_id
        WHERE u.slug = ${item.slug}
      `;
      const [statRow] = await sql`
        SELECT source_session_count
        FROM app.unit_statistics us
        JOIN app.learning_units u ON u.id = us.unit_id
        WHERE u.slug = ${item.slug}
      `;
      expect(item.scenarioCount).toBe(Number(scenarioRow?.total ?? 0));
      expect(item.sourceSessionCount).toBe(
        statRow ? Number(statRow.source_session_count) : null,
      );
    }
    const nextPageRes = await unitsRoute.GET(
      new Request(
        `${BASE_URL}/api/v1/units?include=summary&page=2&pageSize=2&status=draft`,
        { headers: { cookie: lecturerCookie } },
      ),
    );
    const nextPage = unitManagementPageSchema.parse(await nextPageRes.json());
    expect(nextPage.items).toEqual([]);
    expect(nextPage.pagination.page).toBe(2);

    const createRes = await unitsRoute.POST(
      new Request(`${BASE_URL}/api/v1/units`, {
        method: 'POST',
        headers: {
          origin: BASE_URL,
          cookie: lecturerCookie,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          title: '[SYNTHETIC] Empty Summary Unit',
          summary: null,
          objectives: [{ key: 'o1', text: 'Obj' }],
          materials: { type: 'doc', content: [] },
        }),
      }),
    );
    expect(createRes.status).toBe(201);
    const created = unitManagementSchema.parse(await createRes.json());
    const createdEtag = createRes.headers.get('etag')!;
    const emptyRes = await unitsRoute.GET(
      new Request(
        `${BASE_URL}/api/v1/units?include=summary&search=${encodeURIComponent('empty summary')}`,
        { headers: { cookie: lecturerCookie } },
      ),
    );
    const emptyPage = unitManagementPageSchema.parse(await emptyRes.json());
    expect(emptyPage.items).toHaveLength(1);
    expect(emptyPage.items[0]?.slug).toBe(created.slug);
    expect(emptyPage.items[0]?.scenarioCount).toBe(0);
    expect(emptyPage.items[0]?.sourceSessionCount).toBeNull();
    const deleteRes = await unitSlugRoute.DELETE(
      new Request(`${BASE_URL}/api/v1/units/${created.slug}`, {
        method: 'DELETE',
        headers: {
          origin: BASE_URL,
          cookie: lecturerCookie,
          'if-match': createdEtag,
        },
      }),
      { params: Promise.resolve({ unitSlug: created.slug }) },
    );
    expect(deleteRes.status).toBe(204);
  });
});
