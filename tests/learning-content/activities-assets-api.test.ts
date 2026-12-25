import { createHash } from 'node:crypto';
import { computeTtsSourceDigest } from '../../src/infrastructure/ai/tts/mock-tts-generator';
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { SQL } from 'bun';
import {
  assetAccessSchema,
  assetSchema,
  assetUploadSchema,
  configManagementSchema,
  questionAudioBatchResultSchema,
  questionAudioSummarySchema,
  questionBatchUpdateSchema,
  questionPageSchema,
  vocabReferencePageSchema,
  vocabReferenceSchema,
} from '../../src/contracts/dto';
import { assertIsolatedTestDatabase } from '../../scripts/database/guard';
import { runMigrations } from '../../scripts/database/migrate';
import { createProfile, createSealedAiBundle } from '../database/helpers';
import { closeAuth, getAuth } from '../../src/infrastructure/auth';

const BASE_URL = 'http://localhost:3000';
const originalDevUrl = process.env.DATABASE_URL;
const originalAuthUrl = process.env.BETTER_AUTH_URL;
const originalStorageDriver = process.env.ASSET_STORAGE_DRIVER;
process.env.BETTER_AUTH_URL = BASE_URL;
process.env.ASSET_STORAGE_DRIVER = 'mock';
const testUrl = process.env.TEST_DATABASE_URL;

if (!testUrl) throw new Error('TEST_DATABASE_URL is required');
if (!originalDevUrl) throw new Error('DATABASE_URL is required');
assertIsolatedTestDatabase(testUrl, originalDevUrl);

let sql: SQL;
let unitsRoute: typeof import('../../src/app/api/v1/units/route');
let unitPublishRoute: typeof import('../../src/app/api/v1/units/[unitSlug]/publish/route');
let scenariosRoute: typeof import('../../src/app/api/v1/units/[unitSlug]/scenarios/route');
let scenarioPublishRoute: typeof import('../../src/app/api/v1/units/[unitSlug]/scenarios/[scenarioSlug]/publish/route');
let activityTypeRoute: typeof import('../../src/app/api/v1/units/[unitSlug]/scenarios/[scenarioSlug]/activities/[activityType]/route');
let activityPublishRoute: typeof import('../../src/app/api/v1/units/[unitSlug]/scenarios/[scenarioSlug]/activities/[activityType]/publish/route');
let activityAvailRoute: typeof import('../../src/app/api/v1/units/[unitSlug]/scenarios/[scenarioSlug]/activities/[activityType]/availability/route');
let questionsRoute: typeof import('../../src/app/api/v1/units/[unitSlug]/scenarios/[scenarioSlug]/activities/activity/questions/route');
let questionKeyRoute: typeof import('../../src/app/api/v1/units/[unitSlug]/scenarios/[scenarioSlug]/activities/activity/questions/[questionKey]/route');
let questionGenAudioRoute: typeof import('../../src/app/api/v1/units/[unitSlug]/scenarios/[scenarioSlug]/activities/activity/questions/[questionKey]/generate-audio/route');
let questionSummaryRoute: typeof import('../../src/app/api/v1/units/[unitSlug]/scenarios/[scenarioSlug]/activities/activity/questions/audio-summary/route');
let questionBulkGenRoute: typeof import('../../src/app/api/v1/units/[unitSlug]/scenarios/[scenarioSlug]/activities/activity/questions/generate-missing-audio/route');
let questionBulkApproveRoute: typeof import('../../src/app/api/v1/units/[unitSlug]/scenarios/[scenarioSlug]/activities/activity/questions/approve-audio/route');
let vocabRefsRoute: typeof import('../../src/app/api/v1/units/[unitSlug]/scenarios/[scenarioSlug]/activities/vocab_focus/references/route');
let vocabGenAudioRoute: typeof import('../../src/app/api/v1/units/[unitSlug]/scenarios/[scenarioSlug]/activities/vocab_focus/references/[referenceKey]/generate-audio/route');
let assetsUploadRoute: typeof import('../../src/app/api/v1/assets/uploads/route');
let assetIdRoute: typeof import('../../src/app/api/v1/assets/[assetId]/route');
let assetCompleteRoute: typeof import('../../src/app/api/v1/assets/[assetId]/complete/route');
let assetReviewRoute: typeof import('../../src/app/api/v1/assets/[assetId]/review/route');
let assetAccessRoute: typeof import('../../src/app/api/v1/assets/[assetId]/access/route');
let assetMockUploadRoute: typeof import('../../src/app/api/v1/assets/[assetId]/mock-upload/route');
let assetMockContentRoute: typeof import('../../src/app/api/v1/assets/[assetId]/mock-content/route');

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

/**
 * Simulates pre-B03 writer rows: historical banks receive unclassified
 * questions through the historical schema path, never through the post-B03
 * create endpoint, which requires an explicit academic category.
 */
async function insertLegacyQuestions(
  unitSlug: string,
  scenarioSlug: string,
  specs: Array<{
    questionText: string;
    referenceAnswer: string;
    expectedPoints: string[];
    eligible: boolean;
    position: number;
  }>,
): Promise<{ questionKeys: string[]; etag: string }> {
  const [version] = await sql`
    SELECT acv.id
      FROM app.activity_configuration_versions acv
      JOIN app.activity_configurations ac ON ac.id = acv.configuration_id
      JOIN app.scenarios s ON s.id = ac.scenario_id
      JOIN app.learning_units u ON u.id = s.unit_id
     WHERE u.slug = ${unitSlug}
       AND s.slug = ${scenarioSlug}
       AND acv.sealed_at IS NULL
     LIMIT 1
  `;
  const questionKeys: string[] = [];
  for (const spec of specs) {
    const [row] = await sql`
      INSERT INTO app.activity_questions
        (configuration_version_id, question_text, reference_answer,
         expected_points, eligible, position)
      VALUES (
        ${version.id}, ${spec.questionText}, ${spec.referenceAnswer},
        ${spec.expectedPoints}, ${spec.eligible}, ${spec.position}
      )
      RETURNING question_key
    `;
    questionKeys.push(row.question_key);
  }
  const readRes = await activityTypeRoute.GET(
    new Request(
      `${BASE_URL}/api/v1/units/${unitSlug}/scenarios/${scenarioSlug}/activities/activity`,
      { headers: { cookie: lecturerCookie } },
    ),
    {
      params: Promise.resolve({
        unitSlug,
        scenarioSlug,
        activityType: 'activity',
      }),
    },
  );
  expect(readRes.status).toBe(200);
  return { questionKeys, etag: readRes.headers.get('etag')! };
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
  unitPublishRoute =
    await import('../../src/app/api/v1/units/[unitSlug]/publish/route');
  scenariosRoute =
    await import('../../src/app/api/v1/units/[unitSlug]/scenarios/route');
  scenarioPublishRoute =
    await import('../../src/app/api/v1/units/[unitSlug]/scenarios/[scenarioSlug]/publish/route');
  activityTypeRoute =
    await import('../../src/app/api/v1/units/[unitSlug]/scenarios/[scenarioSlug]/activities/[activityType]/route');
  activityPublishRoute =
    await import('../../src/app/api/v1/units/[unitSlug]/scenarios/[scenarioSlug]/activities/[activityType]/publish/route');
  activityAvailRoute =
    await import('../../src/app/api/v1/units/[unitSlug]/scenarios/[scenarioSlug]/activities/[activityType]/availability/route');
  questionsRoute =
    await import('../../src/app/api/v1/units/[unitSlug]/scenarios/[scenarioSlug]/activities/activity/questions/route');
  questionKeyRoute =
    await import('../../src/app/api/v1/units/[unitSlug]/scenarios/[scenarioSlug]/activities/activity/questions/[questionKey]/route');
  questionGenAudioRoute =
    await import('../../src/app/api/v1/units/[unitSlug]/scenarios/[scenarioSlug]/activities/activity/questions/[questionKey]/generate-audio/route');
  questionSummaryRoute =
    await import('../../src/app/api/v1/units/[unitSlug]/scenarios/[scenarioSlug]/activities/activity/questions/audio-summary/route');
  questionBulkGenRoute =
    await import('../../src/app/api/v1/units/[unitSlug]/scenarios/[scenarioSlug]/activities/activity/questions/generate-missing-audio/route');
  questionBulkApproveRoute =
    await import('../../src/app/api/v1/units/[unitSlug]/scenarios/[scenarioSlug]/activities/activity/questions/approve-audio/route');
  vocabRefsRoute =
    await import('../../src/app/api/v1/units/[unitSlug]/scenarios/[scenarioSlug]/activities/vocab_focus/references/route');
  vocabGenAudioRoute =
    await import('../../src/app/api/v1/units/[unitSlug]/scenarios/[scenarioSlug]/activities/vocab_focus/references/[referenceKey]/generate-audio/route');
  assetsUploadRoute = await import('../../src/app/api/v1/assets/uploads/route');
  assetIdRoute = await import('../../src/app/api/v1/assets/[assetId]/route');
  assetCompleteRoute =
    await import('../../src/app/api/v1/assets/[assetId]/complete/route');
  assetReviewRoute =
    await import('../../src/app/api/v1/assets/[assetId]/review/route');
  assetAccessRoute =
    await import('../../src/app/api/v1/assets/[assetId]/access/route');
  assetMockUploadRoute =
    await import('../../src/app/api/v1/assets/[assetId]/mock-upload/route');
  assetMockContentRoute =
    await import('../../src/app/api/v1/assets/[assetId]/mock-content/route');

  const suffix = Date.now().toString(36);
  studentCookie = await provisionUserCookie(
    'student',
    `m02-act-s.${suffix}@example.test`,
  );
  lecturerCookie = await provisionUserCookie(
    'lecturer',
    `m02-act-l.${suffix}@example.test`,
  );
});

afterAll(async () => {
  await closeAuth();
  await sql.close();
  process.env.DATABASE_URL = originalDevUrl;
  if (originalAuthUrl === undefined) delete process.env.BETTER_AUTH_URL;
  else process.env.BETTER_AUTH_URL = originalAuthUrl;
  if (originalStorageDriver === undefined)
    delete process.env.ASSET_STORAGE_DRIVER;
  else process.env.ASSET_STORAGE_DRIVER = originalStorageDriver;
});

describe('M02 Activity Configs, Question Bank (FR-207), Vocab References & Assets API', () => {
  test('asset upload, completion, linking, access authorization, and reference delete guard', async () => {
    const imageBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
    const sha256 = createHash('sha256').update(imageBytes).digest('hex');

    const reserveRes = await assetsUploadRoute.POST(
      new Request(`${BASE_URL}/api/v1/assets/uploads`, {
        method: 'POST',
        headers: {
          origin: BASE_URL,
          cookie: lecturerCookie,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          kind: 'image',
          contentType: 'image/png',
          byteSize: String(imageBytes.byteLength),
          sha256,
        }),
      }),
    );
    expect(reserveRes.status).toBe(201);
    const reserved = assetUploadSchema.parse(await reserveRes.json());
    const assetId = reserved.asset.assetId;

    // Upload mock bytes
    const putRes = await assetMockUploadRoute.PUT(
      new Request(reserved.uploadUrl, {
        method: 'PUT',
        headers: {
          origin: BASE_URL,
          cookie: lecturerCookie,
          'content-type': 'image/png',
        },
        body: imageBytes,
      }),
      { params: Promise.resolve({ assetId }) },
    );
    expect(putRes.status).toBe(204);

    // Complete upload
    const completeRes = await assetCompleteRoute.POST(
      new Request(`${BASE_URL}/api/v1/assets/${assetId}/complete`, {
        method: 'POST',
        headers: {
          origin: BASE_URL,
          cookie: lecturerCookie,
          'idempotency-key': 'complete-upload-key-0001',
        },
      }),
      { params: Promise.resolve({ assetId }) },
    );
    expect(completeRes.status).toBe(200);
    const assetEtag = completeRes.headers.get('etag')!;
    expect(assetSchema.parse(await completeRes.json()).state).toBe('ready');

    // Student cannot access unlinked asset
    const deniedAccess = await assetAccessRoute.GET(
      new Request(`${BASE_URL}/api/v1/assets/${assetId}/access`, {
        headers: { cookie: studentCookie },
      }),
      { params: Promise.resolve({ assetId }) },
    );
    expect(deniedAccess.status).toBe(403);

    // Create unit referencing the asset and publish it
    const createUnitRes = await unitsRoute.POST(
      new Request(`${BASE_URL}/api/v1/units`, {
        method: 'POST',
        headers: {
          origin: BASE_URL,
          cookie: lecturerCookie,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          slug: 'menu-talk',
          title: '[SYNTHETIC] Menu Talk',
          summary: 'Describing dishes.',
          objectives: [{ key: 'describe', text: 'Describe daily specials.' }],
          materials: {
            type: 'doc',
            content: [{ type: 'image', attrs: { assetId, alt: 'Menu card' } }],
          },
        }),
      }),
    );
    expect(createUnitRes.status).toBe(201);
    const unitEtag = createUnitRes.headers.get('etag')!;

    // Referenced asset cannot be deleted
    const deleteBlocked = await assetIdRoute.DELETE(
      new Request(`${BASE_URL}/api/v1/assets/${assetId}`, {
        method: 'DELETE',
        headers: {
          origin: BASE_URL,
          cookie: lecturerCookie,
          'if-match': assetEtag,
        },
      }),
      { params: Promise.resolve({ assetId }) },
    );
    expect(deleteBlocked.status).toBe(409);

    // Publish unit -> Student can now access the linked material image
    const pubUnitRes = await unitPublishRoute.POST(
      new Request(`${BASE_URL}/api/v1/units/menu-talk/publish`, {
        method: 'POST',
        headers: {
          origin: BASE_URL,
          cookie: lecturerCookie,
          'if-match': unitEtag,
        },
      }),
      { params: Promise.resolve({ unitSlug: 'menu-talk' }) },
    );
    expect(pubUnitRes.status).toBe(200);

    const allowedAccess = await assetAccessRoute.GET(
      new Request(`${BASE_URL}/api/v1/assets/${assetId}/access`, {
        headers: { cookie: studentCookie },
      }),
      { params: Promise.resolve({ assetId }) },
    );
    expect(allowedAccess.status).toBe(200);
    const access = assetAccessSchema.parse(await allowedAccess.json());
    expect(access.contentType).toBe('image/png');
    const contentParams = { params: Promise.resolve({ assetId }) };
    const contentRequest = (init?: RequestInit) =>
      new Request(access.url, {
        ...init,
        headers: { cookie: studentCookie, ...init?.headers },
      });
    const getRes = await assetMockContentRoute.GET(
      contentRequest(),
      contentParams,
    );
    expect(getRes.status).toBe(200);
    expect(getRes.headers.get('accept-ranges')).toBe('bytes');
    expect(getRes.headers.get('content-length')).toBe('8');
    expect(new Uint8Array(await getRes.arrayBuffer())).toEqual(imageBytes);
    const headRes = await assetMockContentRoute.HEAD(
      contentRequest({ method: 'HEAD' }),
      contentParams,
    );
    expect(headRes.status).toBe(200);
    expect(headRes.headers.get('content-length')).toBe('8');
    expect(await headRes.arrayBuffer()).toHaveProperty('byteLength', 0);
    const rangeRes = await assetMockContentRoute.GET(
      contentRequest({ headers: { range: 'bytes=2-5' } }),
      contentParams,
    );
    expect(rangeRes.status).toBe(206);
    expect(rangeRes.headers.get('content-range')).toBe('bytes 2-5/8');
    expect(rangeRes.headers.get('content-length')).toBe('4');
    expect(new Uint8Array(await rangeRes.arrayBuffer())).toEqual(
      imageBytes.subarray(2, 6),
    );
    for (const range of ['bytes=99-', 'bytes=5-2', 'bytes=-', 'items=0-1']) {
      const invalidRes = await assetMockContentRoute.GET(
        contentRequest({ headers: { range } }),
        contentParams,
      );
      expect(invalidRes.status).toBe(416);
      expect(invalidRes.headers.get('content-range')).toBe('bytes */8');
    }
  });

  test('FR-207 activity 5-question reviewed audio gate, mock TTS idempotency, auto-fork, and vocab focus', async () => {
    // Create & publish scenario under menu-talk
    const scRes = await scenariosRoute.POST(
      new Request(`${BASE_URL}/api/v1/units/menu-talk/scenarios`, {
        method: 'POST',
        headers: {
          origin: BASE_URL,
          cookie: lecturerCookie,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          slug: 'order-taking',
          title: '[SYNTHETIC] Order Taking',
          summary: 'Take guest dinner orders.',
          objectives: [{ key: 'order', text: 'Confirm allergies.' }],
          context: {
            publicContext: { setting: 'Dining room', studentRole: 'Server' },
            facts: [],
            notes: null,
          },
          materials: null,
        }),
      }),
      { params: Promise.resolve({ unitSlug: 'menu-talk' }) },
    );
    expect(scRes.status).toBe(201);
    const scEtag = scRes.headers.get('etag')!;
    const pubScRes = await scenarioPublishRoute.POST(
      new Request(
        `${BASE_URL}/api/v1/units/menu-talk/scenarios/order-taking/publish`,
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
          unitSlug: 'menu-talk',
          scenarioSlug: 'order-taking',
        }),
      },
    );
    expect(pubScRes.status).toBe(200);

    // Create activity config with If-None-Match: *
    const putAct = await activityTypeRoute.PUT(
      new Request(
        `${BASE_URL}/api/v1/units/menu-talk/scenarios/order-taking/activities/activity`,
        {
          method: 'PUT',
          headers: {
            origin: BASE_URL,
            cookie: lecturerCookie,
            'if-none-match': '*',
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            activityType: 'activity',
            configuration: {
              replayLimit: 2,
              showQuestionText: true,
              maxAnswerDurationMs: '30000',
              maxAnswerSubmissions: 2,
            },
          }),
        },
      ),
      {
        params: Promise.resolve({
          unitSlug: 'menu-talk',
          scenarioSlug: 'order-taking',
          activityType: 'activity',
        }),
      },
    );
    expect(putAct.status).toBe(200);
    let actEtag = putAct.headers.get('etag')!;
    const activityAi = await createSealedAiBundle(sql, 'activity');
    await sql`
      UPDATE app.activity_configuration_versions acv
      SET ai_configuration_version_id = ${activityAi.aiConfigurationVersionId}
      FROM app.activity_configurations ac, app.scenarios sc
      WHERE acv.configuration_id = ac.id
        AND ac.scenario_id = sc.id
        AND sc.slug = 'order-taking'
        AND ac.activity_type = 'activity'
        AND acv.sealed_at IS NULL
    `;
    const refreshedAct = await activityTypeRoute.GET(
      new Request(
        `${BASE_URL}/api/v1/units/menu-talk/scenarios/order-taking/activities/activity`,
        { headers: { cookie: lecturerCookie } },
      ),
      {
        params: Promise.resolve({
          unitSlug: 'menu-talk',
          scenarioSlug: 'order-taking',
          activityType: 'activity',
        }),
      },
    );
    expect(refreshedAct.status).toBe(200);
    actEtag = refreshedAct.headers.get('etag')!;

    // Cannot enable unpublished activity -> 409
    const enableBeforePub = await activityAvailRoute.PATCH(
      new Request(
        `${BASE_URL}/api/v1/units/menu-talk/scenarios/order-taking/activities/activity/availability`,
        {
          method: 'PATCH',
          headers: {
            origin: BASE_URL,
            cookie: lecturerCookie,
            'if-match': actEtag,
            'content-type': 'application/json',
          },
          body: JSON.stringify({ enabled: true }),
        },
      ),
      {
        params: Promise.resolve({
          unitSlug: 'menu-talk',
          scenarioSlug: 'order-taking',
          activityType: 'activity',
        }),
      },
    );
    expect(enableBeforePub.status).toBe(409);

    // Add 5 eligible historical (unclassified) questions.
    const legacyBank = await insertLegacyQuestions(
      'menu-talk',
      'order-taking',
      Array.from({ length: 5 }, (_, index) => ({
        questionText: `Question ${index + 1}: Would you like a starter?`,
        referenceAnswer: 'Yes, I would like the soup.',
        expectedPoints: ['offer starter'],
        eligible: true,
        position: index + 1,
      })),
    );
    const questionKeys = legacyBank.questionKeys;
    actEtag = legacyBank.etag;

    // Publish fails before TTS audio is generated & reviewed (FR-207)
    const pubWithoutAudio = await activityPublishRoute.POST(
      new Request(
        `${BASE_URL}/api/v1/units/menu-talk/scenarios/order-taking/activities/activity/publish`,
        {
          method: 'POST',
          headers: {
            origin: BASE_URL,
            cookie: lecturerCookie,
            'if-match': actEtag,
          },
        },
      ),
      {
        params: Promise.resolve({
          unitSlug: 'menu-talk',
          scenarioSlug: 'order-taking',
          activityType: 'activity',
        }),
      },
    );
    expect(pubWithoutAudio.status).toBe(409);

    // Generate TTS for all 5 questions (and verify idempotency replay on first question)
    const generatedAssetIds: string[] = [];
    for (let idx = 0; idx < questionKeys.length; idx += 1) {
      const qKey = questionKeys[idx]!;
      const idemKey = `gen-q-audio-key-000${idx + 1}`;
      const genRes = await questionGenAudioRoute.POST(
        new Request(
          `${BASE_URL}/api/v1/units/menu-talk/scenarios/order-taking/activities/activity/questions/${qKey}/generate-audio`,
          {
            method: 'POST',
            headers: {
              origin: BASE_URL,
              cookie: lecturerCookie,
              'if-match': actEtag,
              'idempotency-key': idemKey,
              'content-type': 'application/json',
            },
            body: JSON.stringify({}),
          },
        ),
        {
          params: Promise.resolve({
            unitSlug: 'menu-talk',
            scenarioSlug: 'order-taking',
            questionKey: qKey,
          }),
        },
      );
      expect(genRes.status).toBe(202);
      actEtag = genRes.headers.get('etag')!;
      const asset = assetSchema.parse(await genRes.json());
      generatedAssetIds.push(asset.assetId);

      if (idx === 0) {
        // Exact replay returns same asset
        const replayRes = await questionGenAudioRoute.POST(
          new Request(
            `${BASE_URL}/api/v1/units/menu-talk/scenarios/order-taking/activities/activity/questions/${qKey}/generate-audio`,
            {
              method: 'POST',
              headers: {
                origin: BASE_URL,
                cookie: lecturerCookie,
                'if-match': actEtag,
                'idempotency-key': idemKey,
                'content-type': 'application/json',
              },
              body: JSON.stringify({}),
            },
          ),
          {
            params: Promise.resolve({
              unitSlug: 'menu-talk',
              scenarioSlug: 'order-taking',
              questionKey: qKey,
            }),
          },
        );
        expect(replayRes.status).toBe(202);
        expect(assetSchema.parse(await replayRes.json()).assetId).toBe(
          asset.assetId,
        );
      }
    }

    // Student still cannot access question audio via generic /assets/{id}/access
    const audioStudentDenied = await assetAccessRoute.GET(
      new Request(`${BASE_URL}/api/v1/assets/${generatedAssetIds[0]}/access`, {
        headers: { cookie: studentCookie },
      }),
      { params: Promise.resolve({ assetId: generatedAssetIds[0]! }) },
    );
    expect(audioStudentDenied.status).toBe(403);

    // Review only 4 assets -> publish must still fail!
    for (let i = 0; i < 4; i += 1) {
      const aId = generatedAssetIds[i]!;
      const getAssetRes = await assetIdRoute.GET(
        new Request(`${BASE_URL}/api/v1/assets/${aId}`, {
          headers: { cookie: lecturerCookie },
        }),
        { params: Promise.resolve({ assetId: aId }) },
      );
      const aEtag = getAssetRes.headers.get('etag')!;
      const revRes = await assetReviewRoute.POST(
        new Request(`${BASE_URL}/api/v1/assets/${aId}/review`, {
          method: 'POST',
          headers: {
            origin: BASE_URL,
            cookie: lecturerCookie,
            'if-match': aEtag,
          },
        }),
        { params: Promise.resolve({ assetId: aId }) },
      );
      expect(revRes.status).toBe(200);
    }

    const pubFourReviewed = await activityPublishRoute.POST(
      new Request(
        `${BASE_URL}/api/v1/units/menu-talk/scenarios/order-taking/activities/activity/publish`,
        {
          method: 'POST',
          headers: {
            origin: BASE_URL,
            cookie: lecturerCookie,
            'if-match': actEtag,
          },
        },
      ),
      {
        params: Promise.resolve({
          unitSlug: 'menu-talk',
          scenarioSlug: 'order-taking',
          activityType: 'activity',
        }),
      },
    );
    expect(pubFourReviewed.status).toBe(409);

    // Review 5th audio -> publish succeeds!
    const fifthId = generatedAssetIds[4]!;
    const fifthGet = await assetIdRoute.GET(
      new Request(`${BASE_URL}/api/v1/assets/${fifthId}`, {
        headers: { cookie: lecturerCookie },
      }),
      { params: Promise.resolve({ assetId: fifthId }) },
    );
    const fifthRev = await assetReviewRoute.POST(
      new Request(`${BASE_URL}/api/v1/assets/${fifthId}/review`, {
        method: 'POST',
        headers: {
          origin: BASE_URL,
          cookie: lecturerCookie,
          'if-match': fifthGet.headers.get('etag')!,
        },
      }),
      { params: Promise.resolve({ assetId: fifthId }) },
    );
    expect(fifthRev.status).toBe(200);

    const pubSuccess = await activityPublishRoute.POST(
      new Request(
        `${BASE_URL}/api/v1/units/menu-talk/scenarios/order-taking/activities/activity/publish`,
        {
          method: 'POST',
          headers: {
            origin: BASE_URL,
            cookie: lecturerCookie,
            'if-match': actEtag,
          },
        },
      ),
      {
        params: Promise.resolve({
          unitSlug: 'menu-talk',
          scenarioSlug: 'order-taking',
          activityType: 'activity',
        }),
      },
    );
    expect(pubSuccess.status).toBe(200);
    actEtag = pubSuccess.headers.get('etag')!;
    const pubActDto = configManagementSchema.parse(await pubSuccess.json());
    expect(pubActDto.published?.aiConfigurationVersionId).toBeTruthy();

    // Auto-fork on editing question after publish preserves all 5 questions in v2 draft
    const editQ1 = await questionKeyRoute.PUT(
      new Request(
        `${BASE_URL}/api/v1/units/menu-talk/scenarios/order-taking/activities/activity/questions/${questionKeys[0]}`,
        {
          method: 'PUT',
          headers: {
            origin: BASE_URL,
            cookie: lecturerCookie,
            'if-match': actEtag,
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            questionText: 'Question 1 updated: May I offer an appetizer?',
            questionType: null,
            sourceKey: null,
            referenceAnswer: 'Yes, soup please.',
            expectedPoints: ['offer appetizer'],
            eligible: true,
            position: 1,
            audioAssetId: generatedAssetIds[0]!,
          }),
        },
      ),
      {
        params: Promise.resolve({
          unitSlug: 'menu-talk',
          scenarioSlug: 'order-taking',
          questionKey: questionKeys[0]!,
        }),
      },
    );
    expect(editQ1.status).toBe(200);

    const qListAfterFork = await questionsRoute.GET(
      new Request(
        `${BASE_URL}/api/v1/units/menu-talk/scenarios/order-taking/activities/activity/questions`,
        { headers: { cookie: lecturerCookie } },
      ),
      {
        params: Promise.resolve({
          unitSlug: 'menu-talk',
          scenarioSlug: 'order-taking',
        }),
      },
    );
    expect(qListAfterFork.status).toBe(200);
    expect(
      questionPageSchema.parse(await qListAfterFork.json()).items,
    ).toHaveLength(5);

    // Vocab Focus CRUD + TTS + publish + enable
    const putVocab = await activityTypeRoute.PUT(
      new Request(
        `${BASE_URL}/api/v1/units/menu-talk/scenarios/order-taking/activities/vocab_focus`,
        {
          method: 'PUT',
          headers: {
            origin: BASE_URL,
            cookie: lecturerCookie,
            'if-none-match': '*',
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            activityType: 'vocab_focus',
            configuration: {
              itemCount: 1,
              minimumScore: '70',
              maxAcademicAttempts: 3,
              selectionPolicy: null,
              progressionPolicy: null,
              referenceAudioEnabled: true,
              referenceAudioReplayLimit: 2,
            },
          }),
        },
      ),
      {
        params: Promise.resolve({
          unitSlug: 'menu-talk',
          scenarioSlug: 'order-taking',
          activityType: 'vocab_focus',
        }),
      },
    );
    expect(putVocab.status).toBe(200);
    let vocabEtag = putVocab.headers.get('etag')!;
    const vocabAi = await createSealedAiBundle(sql, 'vocab_focus');
    await sql`
      UPDATE app.activity_configuration_versions acv
      SET ai_configuration_version_id = ${vocabAi.aiConfigurationVersionId}
      FROM app.activity_configurations ac, app.scenarios sc
      WHERE acv.configuration_id = ac.id
        AND ac.scenario_id = sc.id
        AND sc.slug = 'order-taking'
        AND ac.activity_type = 'vocab_focus'
        AND acv.sealed_at IS NULL
    `;
    const refreshedVocab = await activityTypeRoute.GET(
      new Request(
        `${BASE_URL}/api/v1/units/menu-talk/scenarios/order-taking/activities/vocab_focus`,
        { headers: { cookie: lecturerCookie } },
      ),
      {
        params: Promise.resolve({
          unitSlug: 'menu-talk',
          scenarioSlug: 'order-taking',
          activityType: 'vocab_focus',
        }),
      },
    );
    expect(refreshedVocab.status).toBe(200);
    vocabEtag = refreshedVocab.headers.get('etag')!;

    const createVocab = await vocabRefsRoute.POST(
      new Request(
        `${BASE_URL}/api/v1/units/menu-talk/scenarios/order-taking/activities/vocab_focus/references`,
        {
          method: 'POST',
          headers: {
            origin: BASE_URL,
            cookie: lecturerCookie,
            'if-match': vocabEtag,
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            referenceText: 'chef special',
            textKind: 'phrase',
            eligible: true,
            position: 1,
            audioAssetId: null,
          }),
        },
      ),
      {
        params: Promise.resolve({
          unitSlug: 'menu-talk',
          scenarioSlug: 'order-taking',
        }),
      },
    );
    expect(createVocab.status).toBe(201);
    vocabEtag = createVocab.headers.get('etag')!;
    const refKey = vocabReferenceSchema.parse(
      await createVocab.json(),
    ).referenceKey;

    const genVocabAudio = await vocabGenAudioRoute.POST(
      new Request(
        `${BASE_URL}/api/v1/units/menu-talk/scenarios/order-taking/activities/vocab_focus/references/${refKey}/generate-audio`,
        {
          method: 'POST',
          headers: {
            origin: BASE_URL,
            cookie: lecturerCookie,
            'if-match': vocabEtag,
            'idempotency-key': 'gen-vocab-audio-key-0001',
            'content-type': 'application/json',
          },
          body: JSON.stringify({}),
        },
      ),
      {
        params: Promise.resolve({
          unitSlug: 'menu-talk',
          scenarioSlug: 'order-taking',
          referenceKey: refKey,
        }),
      },
    );
    expect(genVocabAudio.status).toBe(202);
    vocabEtag = genVocabAudio.headers.get('etag')!;
    const generatedVocabAsset = assetSchema.parse(await genVocabAudio.json());
    const [storedVocabAsset] = await sql`
      SELECT source_digest, sha256, byte_size, generation_metadata
        FROM app.learning_assets
       WHERE id = ${generatedVocabAsset.assetId}
    `;
    expect(storedVocabAsset.source_digest).toBe(
      computeTtsSourceDigest({
        text: 'chef special',
        kind: 'vocab_example_audio',
      }),
    );
    expect(storedVocabAsset.sha256).toBe(generatedVocabAsset.sha256);
    expect(Number(storedVocabAsset.byte_size)).toBeGreaterThan(44);
    const vocabAssetGet = await assetIdRoute.GET(
      new Request(`${BASE_URL}/api/v1/assets/${generatedVocabAsset.assetId}`, {
        headers: { cookie: lecturerCookie },
      }),
      { params: Promise.resolve({ assetId: generatedVocabAsset.assetId }) },
    );
    expect(vocabAssetGet.status).toBe(200);
    const vocabAssetEtag = vocabAssetGet.headers.get('etag')!;
    const vocabAssetReview = await assetReviewRoute.POST(
      new Request(
        `${BASE_URL}/api/v1/assets/${generatedVocabAsset.assetId}/review`,
        {
          method: 'POST',
          headers: {
            origin: BASE_URL,
            cookie: lecturerCookie,
            'if-match': vocabAssetEtag,
          },
        },
      ),
      { params: Promise.resolve({ assetId: generatedVocabAsset.assetId }) },
    );
    expect(vocabAssetReview.status).toBe(200);
    expect(
      assetSchema.parse(await vocabAssetReview.json()).reviewedAt,
    ).toBeTruthy();

    const listVocab = await vocabRefsRoute.GET(
      new Request(
        `${BASE_URL}/api/v1/units/menu-talk/scenarios/order-taking/activities/vocab_focus/references`,
        { headers: { cookie: lecturerCookie } },
      ),
      {
        params: Promise.resolve({
          unitSlug: 'menu-talk',
          scenarioSlug: 'order-taking',
        }),
      },
    );
    expect(listVocab.status).toBe(200);
    const parsedVocabList = vocabReferencePageSchema.parse(
      await listVocab.json(),
    );
    expect(parsedVocabList.items).toHaveLength(1);
    expect(parsedVocabList.items[0]?.audioAssetId).toBeTruthy();

    const pubVocab = await activityPublishRoute.POST(
      new Request(
        `${BASE_URL}/api/v1/units/menu-talk/scenarios/order-taking/activities/vocab_focus/publish`,
        {
          method: 'POST',
          headers: {
            origin: BASE_URL,
            cookie: lecturerCookie,
            'if-match': vocabEtag,
          },
        },
      ),
      {
        params: Promise.resolve({
          unitSlug: 'menu-talk',
          scenarioSlug: 'order-taking',
          activityType: 'vocab_focus',
        }),
      },
    );
    expect(pubVocab.status).toBe(200);
    vocabEtag = pubVocab.headers.get('etag')!;

    const enableVocab = await activityAvailRoute.PATCH(
      new Request(
        `${BASE_URL}/api/v1/units/menu-talk/scenarios/order-taking/activities/vocab_focus/availability`,
        {
          method: 'PATCH',
          headers: {
            origin: BASE_URL,
            cookie: lecturerCookie,
            'if-match': vocabEtag,
            'content-type': 'application/json',
          },
          body: JSON.stringify({ enabled: true }),
        },
      ),
      {
        params: Promise.resolve({
          unitSlug: 'menu-talk',
          scenarioSlug: 'order-taking',
          activityType: 'vocab_focus',
        }),
      },
    );
    expect(enableVocab.status).toBe(200);
  });

  test('question bank bulk save, missing-only TTS generation, bulk approval, and text invalidation', async () => {
    const unitSlug = 'bulk-bank';
    const scenarioSlug = 'bulk-dinner';

    const createUnitRes = await unitsRoute.POST(
      new Request(`${BASE_URL}/api/v1/units`, {
        method: 'POST',
        headers: {
          origin: BASE_URL,
          cookie: lecturerCookie,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          slug: unitSlug,
          title: '[SYNTHETIC] Bulk Bank',
          summary: 'Bulk question bank coverage.',
          objectives: [{ key: 'serve', text: 'Serve dinner politely.' }],
          materials: { type: 'doc', content: [] },
        }),
      }),
    );
    expect(createUnitRes.status).toBe(201);
    const unitEtag = createUnitRes.headers.get('etag')!;
    const pubUnit = await unitPublishRoute.POST(
      new Request(`${BASE_URL}/api/v1/units/${unitSlug}/publish`, {
        method: 'POST',
        headers: {
          origin: BASE_URL,
          cookie: lecturerCookie,
          'if-match': unitEtag,
        },
      }),
      { params: Promise.resolve({ unitSlug }) },
    );
    expect(pubUnit.status).toBe(200);

    const scRes = await scenariosRoute.POST(
      new Request(`${BASE_URL}/api/v1/units/${unitSlug}/scenarios`, {
        method: 'POST',
        headers: {
          origin: BASE_URL,
          cookie: lecturerCookie,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          slug: scenarioSlug,
          title: '[SYNTHETIC] Bulk Dinner',
          summary: 'Bulk operations scenario.',
          objectives: [{ key: 'order', text: 'Take the order.' }],
          context: {
            publicContext: { setting: 'Dining room', studentRole: 'Server' },
            facts: [],
            notes: null,
          },
          materials: null,
        }),
      }),
      { params: Promise.resolve({ unitSlug }) },
    );
    expect(scRes.status).toBe(201);
    const scEtag = scRes.headers.get('etag')!;
    const pubSc = await scenarioPublishRoute.POST(
      new Request(
        `${BASE_URL}/api/v1/units/${unitSlug}/scenarios/${scenarioSlug}/publish`,
        {
          method: 'POST',
          headers: {
            origin: BASE_URL,
            cookie: lecturerCookie,
            'if-match': scEtag,
          },
        },
      ),
      { params: Promise.resolve({ unitSlug, scenarioSlug }) },
    );
    expect(pubSc.status).toBe(200);

    const putAct = await activityTypeRoute.PUT(
      new Request(
        `${BASE_URL}/api/v1/units/${unitSlug}/scenarios/${scenarioSlug}/activities/activity`,
        {
          method: 'PUT',
          headers: {
            origin: BASE_URL,
            cookie: lecturerCookie,
            'if-none-match': '*',
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            activityType: 'activity',
            configuration: {
              replayLimit: 2,
              showQuestionText: true,
              maxAnswerDurationMs: '30000',
              maxAnswerSubmissions: 2,
            },
          }),
        },
      ),
      {
        params: Promise.resolve({
          unitSlug,
          scenarioSlug,
          activityType: 'activity',
        }),
      },
    );
    expect(putAct.status).toBe(200);
    let bankEtag = putAct.headers.get('etag')!;
    const legacyBank = await insertLegacyQuestions(
      unitSlug,
      scenarioSlug,
      Array.from({ length: 20 }, (_, index) => ({
        questionText: `Bulk question ${index + 1}: could I take your order?`,
        referenceAnswer: 'Yes, please.',
        expectedPoints: ['offer menu'],
        eligible: index + 1 <= 18,
        position: index + 1,
      })),
    );
    const questionKeys = legacyBank.questionKeys;
    bankEtag = legacyBank.etag;

    const initialAudioAssetIds: string[] = [];
    for (let index = 12; index < 20; index += 1) {
      const qKey = questionKeys[index]!;
      const genRes = await questionGenAudioRoute.POST(
        new Request(
          `${BASE_URL}/api/v1/units/${unitSlug}/scenarios/${scenarioSlug}/activities/activity/questions/${qKey}/generate-audio`,
          {
            method: 'POST',
            headers: {
              origin: BASE_URL,
              cookie: lecturerCookie,
              'if-match': bankEtag,
              'idempotency-key': `bulk-initial-gen-key-${index}`,
              'content-type': 'application/json',
            },
            body: JSON.stringify({}),
          },
        ),
        {
          params: Promise.resolve({
            unitSlug,
            scenarioSlug,
            questionKey: qKey,
          }),
        },
      );
      expect(genRes.status).toBe(202);
      bankEtag = genRes.headers.get('etag')!;
      initialAudioAssetIds.push(assetSchema.parse(await genRes.json()).assetId);
    }

    for (const assetId of initialAudioAssetIds.slice(0, 3)) {
      const getAssetRes = await assetIdRoute.GET(
        new Request(`${BASE_URL}/api/v1/assets/${assetId}`, {
          headers: { cookie: lecturerCookie },
        }),
        { params: Promise.resolve({ assetId }) },
      );
      const revRes = await assetReviewRoute.POST(
        new Request(`${BASE_URL}/api/v1/assets/${assetId}/review`, {
          method: 'POST',
          headers: {
            origin: BASE_URL,
            cookie: lecturerCookie,
            'if-match': getAssetRes.headers.get('etag')!,
          },
        }),
        { params: Promise.resolve({ assetId }) },
      );
      expect(revRes.status).toBe(200);
    }

    const summaryBefore = await questionSummaryRoute.GET(
      new Request(
        `${BASE_URL}/api/v1/units/${unitSlug}/scenarios/${scenarioSlug}/activities/activity/questions/audio-summary`,
        { headers: { cookie: lecturerCookie } },
      ),
      { params: Promise.resolve({ unitSlug, scenarioSlug }) },
    );
    expect(summaryBefore.status).toBe(200);
    expect(
      questionAudioSummarySchema.parse(await summaryBefore.json()),
    ).toEqual({
      total: 20,
      notGenerated: 12,
      awaitingApproval: 5,
      approved: 3,
      unprocessed: 0,
    });

    const listBefore = await questionsRoute.GET(
      new Request(
        `${BASE_URL}/api/v1/units/${unitSlug}/scenarios/${scenarioSlug}/activities/activity/questions?pageSize=100`,
        { headers: { cookie: lecturerCookie } },
      ),
      { params: Promise.resolve({ unitSlug, scenarioSlug }) },
    );
    expect(listBefore.status).toBe(200);
    const beforeItems = questionPageSchema.parse(await listBefore.json()).items;
    const beforeAudio = new Map(
      beforeItems.map((item) => [item.questionKey, item.audioAssetId]),
    );

    const genAll = await questionBulkGenRoute.POST(
      new Request(
        `${BASE_URL}/api/v1/units/${unitSlug}/scenarios/${scenarioSlug}/activities/activity/questions/generate-missing-audio`,
        {
          method: 'POST',
          headers: {
            origin: BASE_URL,
            cookie: lecturerCookie,
            'if-match': bankEtag,
            'idempotency-key': 'bulk-missing-audio-key-0001',
            'content-type': 'application/json',
          },
          body: JSON.stringify({}),
        },
      ),
      { params: Promise.resolve({ unitSlug, scenarioSlug }) },
    );
    expect(genAll.status).toBe(202);
    bankEtag = genAll.headers.get('etag')!;
    const genResult = questionAudioBatchResultSchema.parse(await genAll.json());
    expect(
      genResult.results.filter((item) => item.status === 'generated'),
    ).toHaveLength(12);
    expect(genResult.summary).toEqual({
      total: 20,
      notGenerated: 0,
      awaitingApproval: 17,
      approved: 3,
      unprocessed: 0,
    });

    const listAfter = await questionsRoute.GET(
      new Request(
        `${BASE_URL}/api/v1/units/${unitSlug}/scenarios/${scenarioSlug}/activities/activity/questions?pageSize=100`,
        { headers: { cookie: lecturerCookie } },
      ),
      { params: Promise.resolve({ unitSlug, scenarioSlug }) },
    );
    const afterItems = questionPageSchema.parse(await listAfter.json()).items;
    const afterAudio = new Map(
      afterItems.map((item) => [item.questionKey, item.audioAssetId]),
    );
    for (let index = 12; index < 20; index += 1) {
      const qKey = questionKeys[index]!;
      expect(afterAudio.get(qKey)).toBe(beforeAudio.get(qKey));
    }

    const genAgain = await questionBulkGenRoute.POST(
      new Request(
        `${BASE_URL}/api/v1/units/${unitSlug}/scenarios/${scenarioSlug}/activities/activity/questions/generate-missing-audio`,
        {
          method: 'POST',
          headers: {
            origin: BASE_URL,
            cookie: lecturerCookie,
            'if-match': bankEtag,
            'idempotency-key': 'bulk-missing-audio-key-0002',
            'content-type': 'application/json',
          },
          body: JSON.stringify({}),
        },
      ),
      { params: Promise.resolve({ unitSlug, scenarioSlug }) },
    );
    expect(genAgain.status).toBe(202);
    bankEtag = genAgain.headers.get('etag')!;
    const genAgainResult = questionAudioBatchResultSchema.parse(
      await genAgain.json(),
    );
    expect(
      genAgainResult.results.filter((item) => item.status === 'generated'),
    ).toHaveLength(0);
    expect(genAgainResult.summary.awaitingApproval).toBe(17);

    const approveAll = await questionBulkApproveRoute.POST(
      new Request(
        `${BASE_URL}/api/v1/units/${unitSlug}/scenarios/${scenarioSlug}/activities/activity/questions/approve-audio`,
        {
          method: 'POST',
          headers: {
            origin: BASE_URL,
            cookie: lecturerCookie,
            'if-match': bankEtag,
            'content-type': 'application/json',
          },
          body: JSON.stringify({}),
        },
      ),
      { params: Promise.resolve({ unitSlug, scenarioSlug }) },
    );
    expect(approveAll.status).toBe(200);
    const approveResult = questionAudioBatchResultSchema.parse(
      await approveAll.json(),
    );
    expect(
      approveResult.results.filter((item) => item.status === 'approved'),
    ).toHaveLength(17);
    expect(approveResult.summary).toEqual({
      total: 20,
      notGenerated: 0,
      awaitingApproval: 0,
      approved: 20,
      unprocessed: 0,
    });

    const approveAgain = await questionBulkApproveRoute.POST(
      new Request(
        `${BASE_URL}/api/v1/units/${unitSlug}/scenarios/${scenarioSlug}/activities/activity/questions/approve-audio`,
        {
          method: 'POST',
          headers: {
            origin: BASE_URL,
            cookie: lecturerCookie,
            'if-match': bankEtag,
            'content-type': 'application/json',
          },
          body: JSON.stringify({}),
        },
      ),
      { params: Promise.resolve({ unitSlug, scenarioSlug }) },
    );
    expect(approveAgain.status).toBe(200);
    expect(
      questionAudioBatchResultSchema.parse(await approveAgain.json()).results,
    ).toHaveLength(0);

    const staleEtag = bankEtag;
    const editedTextKey = questionKeys[12]!;
    const editedReferenceKey = questionKeys[13]!;
    const preservedAudio = afterAudio.get(editedReferenceKey);
    const batchSave = await questionsRoute.PUT(
      new Request(
        `${BASE_URL}/api/v1/units/${unitSlug}/scenarios/${scenarioSlug}/activities/activity/questions`,
        {
          method: 'PUT',
          headers: {
            origin: BASE_URL,
            cookie: lecturerCookie,
            'if-match': bankEtag,
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            updates: [
              {
                questionKey: editedTextKey,
                questionText:
                  'Changed bulk question text that needs new audio.',
                questionType: null,
                sourceKey: null,
                referenceAnswer: 'Yes, please.',
                expectedPoints: ['offer menu'],
                eligible: true,
                position: 13,
              },
              {
                questionKey: editedReferenceKey,
                questionText: beforeItems[13]!.questionText,
                questionType: null,
                sourceKey: null,
                referenceAnswer: 'Updated reference answer only.',
                expectedPoints: ['offer menu'],
                eligible: true,
                position: 14,
              },
            ],
          }),
        },
      ),
      { params: Promise.resolve({ unitSlug, scenarioSlug }) },
    );
    expect(batchSave.status).toBe(200);
    bankEtag = batchSave.headers.get('etag')!;
    const batchItems = questionBatchUpdateSchema.parse(
      await batchSave.json(),
    ).items;
    const byKey = new Map(batchItems.map((item) => [item.questionKey, item]));
    expect(byKey.get(editedTextKey)?.audioAssetId).toBeNull();
    expect(byKey.get(editedReferenceKey)?.audioAssetId).toBe(preservedAudio);

    const staleSave = await questionsRoute.PUT(
      new Request(
        `${BASE_URL}/api/v1/units/${unitSlug}/scenarios/${scenarioSlug}/activities/activity/questions`,
        {
          method: 'PUT',
          headers: {
            origin: BASE_URL,
            cookie: lecturerCookie,
            'if-match': staleEtag,
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            updates: [
              {
                questionKey: editedReferenceKey,
                questionText: 'Stale overwrite attempt.',
                questionType: null,
                sourceKey: null,
                referenceAnswer: null,
                expectedPoints: ['offer menu'],
                eligible: true,
                position: 14,
              },
            ],
          }),
        },
      ),
      { params: Promise.resolve({ unitSlug, scenarioSlug }) },
    );
    expect(staleSave.status).toBe(412);

    const duplicateKeys = await questionsRoute.PUT(
      new Request(
        `${BASE_URL}/api/v1/units/${unitSlug}/scenarios/${scenarioSlug}/activities/activity/questions`,
        {
          method: 'PUT',
          headers: {
            origin: BASE_URL,
            cookie: lecturerCookie,
            'if-match': bankEtag,
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            updates: [
              {
                questionKey: editedReferenceKey,
                questionText: 'Duplicate one.',
                questionType: null,
                sourceKey: null,
                referenceAnswer: null,
                expectedPoints: ['offer menu'],
                eligible: true,
                position: 14,
              },
              {
                questionKey: editedReferenceKey,
                questionText: 'Duplicate two.',
                questionType: null,
                sourceKey: null,
                referenceAnswer: null,
                expectedPoints: ['offer menu'],
                eligible: true,
                position: 14,
              },
            ],
          }),
        },
      ),
      { params: Promise.resolve({ unitSlug, scenarioSlug }) },
    );
    expect(duplicateKeys.status).toBe(422);

    const unknownKey = await questionsRoute.PUT(
      new Request(
        `${BASE_URL}/api/v1/units/${unitSlug}/scenarios/${scenarioSlug}/activities/activity/questions`,
        {
          method: 'PUT',
          headers: {
            origin: BASE_URL,
            cookie: lecturerCookie,
            'if-match': bankEtag,
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            updates: [
              {
                questionKey: '019b0000-0000-7000-8000-0000000000ff',
                questionText: 'Foreign question.',
                questionType: null,
                sourceKey: null,
                referenceAnswer: null,
                expectedPoints: ['offer menu'],
                eligible: true,
                position: 21,
              },
            ],
          }),
        },
      ),
      { params: Promise.resolve({ unitSlug, scenarioSlug }) },
    );
    expect(unknownKey.status).toBe(422);

    const positionCollision = await questionsRoute.PUT(
      new Request(
        `${BASE_URL}/api/v1/units/${unitSlug}/scenarios/${scenarioSlug}/activities/activity/questions`,
        {
          method: 'PUT',
          headers: {
            origin: BASE_URL,
            cookie: lecturerCookie,
            'if-match': bankEtag,
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            updates: [
              {
                questionKey: questionKeys[0],
                questionText: beforeItems[0]!.questionText,
                questionType: null,
                sourceKey: null,
                referenceAnswer: 'Yes, please.',
                expectedPoints: ['offer menu'],
                eligible: true,
                position: 2,
              },
            ],
          }),
        },
      ),
      { params: Promise.resolve({ unitSlug, scenarioSlug }) },
    );
    expect(positionCollision.status).toBe(409);

    const regenTargetKey = questionKeys[19]!;
    const oldAssetId = afterAudio.get(regenTargetKey)!;
    const regen = await questionGenAudioRoute.POST(
      new Request(
        `${BASE_URL}/api/v1/units/${unitSlug}/scenarios/${scenarioSlug}/activities/activity/questions/${regenTargetKey}/generate-audio`,
        {
          method: 'POST',
          headers: {
            origin: BASE_URL,
            cookie: lecturerCookie,
            'if-match': bankEtag,
            'idempotency-key': 'bulk-regenerate-key-0001',
            'content-type': 'application/json',
          },
          body: JSON.stringify({}),
        },
      ),
      {
        params: Promise.resolve({
          unitSlug,
          scenarioSlug,
          questionKey: regenTargetKey,
        }),
      },
    );
    expect(regen.status).toBe(202);
    bankEtag = regen.headers.get('etag')!;
    const newAsset = assetSchema.parse(await regen.json());
    expect(newAsset.assetId).not.toBe(oldAssetId);
    expect(newAsset.reviewedAt).toBeNull();
    const oldAssetStillThere = await assetIdRoute.GET(
      new Request(`${BASE_URL}/api/v1/assets/${oldAssetId}`, {
        headers: { cookie: lecturerCookie },
      }),
      { params: Promise.resolve({ assetId: oldAssetId }) },
    );
    expect(oldAssetStillThere.status).toBe(200);

    const studentAttempt = await questionBulkGenRoute.POST(
      new Request(
        `${BASE_URL}/api/v1/units/${unitSlug}/scenarios/${scenarioSlug}/activities/activity/questions/generate-missing-audio`,
        {
          method: 'POST',
          headers: {
            origin: BASE_URL,
            cookie: studentCookie,
            'if-match': bankEtag,
            'idempotency-key': 'student-bulk-attempt-key-0001',
            'content-type': 'application/json',
          },
          body: JSON.stringify({}),
        },
      ),
      { params: Promise.resolve({ unitSlug, scenarioSlug }) },
    );
    expect(studentAttempt.status).toBe(403);
  });
});
