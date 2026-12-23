import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { SQL } from 'bun';
import { assertIsolatedTestDatabase } from '../../scripts/database/guard';
import { runMigrations } from '../../scripts/database/migrate';
import { eq } from 'drizzle-orm';
import { createDatabaseClient } from '../../src/infrastructure/database/client';
import { users } from '../../src/infrastructure/database/schema';
import {
  PROTECTED_PROCESSING_CONSENT_SCOPE,
  RESEARCH_CONSENT_POLICY_TEXT_EN_ENV,
  RESEARCH_CONSENT_POLICY_TEXT_ID_ENV,
  RESEARCH_CONSENT_POLICY_VERSION_ENV,
  evaluateResearchConsent,
  readResearchConsentRecords,
  recordResearchConsent,
  requireActiveResearchConsent,
} from '../../src/features/privacy/research-consent';
import { getResearchConsentStatus } from '../../src/features/privacy/consent-status';
// Auth and route modules are imported after DATABASE_URL is bound to the
// isolated test database; their module initialisation reads the environment.
type AuthModule = typeof import('../../src/infrastructure/auth');
type ConsentRoute = typeof import('../../src/app/api/v1/privacy/consent/route');

const originalDevUrl = process.env.DATABASE_URL;
const originalEnv = {
  version: process.env[RESEARCH_CONSENT_POLICY_VERSION_ENV],
  en: process.env[RESEARCH_CONSENT_POLICY_TEXT_EN_ENV],
  id: process.env[RESEARCH_CONSENT_POLICY_TEXT_ID_ENV],
  authSecret: process.env.BETTER_AUTH_SECRET,
  authUrl: process.env.BETTER_AUTH_URL,
};
const testUrl = process.env.TEST_DATABASE_URL!;
if (!originalDevUrl) throw new Error('DATABASE_URL is required');
assertIsolatedTestDatabase(testUrl, originalDevUrl);
process.env.DATABASE_URL = testUrl;
process.env.BETTER_AUTH_SECRET = 'test-secret-at-least-32-characters-long';
process.env.BETTER_AUTH_URL = 'http://localhost:3000';

let sql: SQL;
let auth: AuthModule;
let consentRoute: ConsentRoute;
const POLICY = '2026-12-24-v1';
const EN_TEXT = 'Approved research participation policy (EN).';
const ID_TEXT = 'Kebijakan partisipasi riset yang disetujui (ID).';
const password = 'Correct-Horse-Battery-9';

function configurePolicy(policyVersion = POLICY): void {
  process.env[RESEARCH_CONSENT_POLICY_VERSION_ENV] = policyVersion;
  process.env[RESEARCH_CONSENT_POLICY_TEXT_EN_ENV] = EN_TEXT;
  process.env[RESEARCH_CONSENT_POLICY_TEXT_ID_ENV] = ID_TEXT;
}

function clearPolicy(): void {
  delete process.env[RESEARCH_CONSENT_POLICY_VERSION_ENV];
  delete process.env[RESEARCH_CONSENT_POLICY_TEXT_EN_ENV];
  delete process.env[RESEARCH_CONSENT_POLICY_TEXT_ID_ENV];
}

function failureOf(outcome: { ok: boolean; failure?: unknown }) {
  if (outcome.ok) throw new Error('expected failure');
  return outcome.failure as { status: number; code: string; detail: string };
}

function cookieHeader(response: Response): string {
  return response.headers
    .getSetCookie()
    .map((value) => value.split(';', 1)[0])
    .filter((value) => value.includes('='))
    .join('; ');
}

async function createUser(
  role: 'student' | 'lecturer',
  label: string,
): Promise<{ profileId: string; authUserId: string; cookie: string }> {
  const email = `${label}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}@example.test`;
  const signUp = await auth.getAuth().api.signUpEmail({
    body: { email, password, name: `Fixture ${label}` },
    asResponse: true,
  });
  expect(signUp.status).toBe(200);
  await auth
    .getAuthDb()
    .update(users)
    .set({ emailVerified: true, updatedAt: new Date() })
    .where(eq(users.email, email));
  const signedIn = await auth.getAuth().api.signInEmail({
    body: { email, password },
    asResponse: true,
  });
  expect(signedIn.status).toBe(200);
  const [user] = await sql`SELECT id FROM app.users WHERE email = ${email}`;
  const [profile] = await sql`
    UPDATE app.user_profiles SET role = ${role}
     WHERE auth_user_id = ${user.id} RETURNING id
  `;
  if (!profile) throw new Error('Profile not provisioned');
  return {
    profileId: profile.id,
    authUserId: user.id,
    cookie: cookieHeader(signedIn),
  };
}

function requestConsent(
  cookie: string,
  options: {
    method?: 'GET' | 'POST';
    body?: unknown;
    origin?: string;
  } = {},
): Promise<Response> {
  const method = options.method ?? 'GET';
  return consentRoute.GET === undefined
    ? Promise.reject(new Error('route not loaded'))
    : method === 'GET'
      ? consentRoute.GET(
          new Request('http://localhost:3000/api/v1/privacy/consent', {
            headers: cookie ? { cookie } : {},
          }),
        )
      : consentRoute.POST(
          new Request('http://localhost:3000/api/v1/privacy/consent', {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              origin: options.origin ?? 'http://localhost:3000',
              ...(cookie ? { cookie } : {}),
            },
            body: JSON.stringify(options.body),
          }),
        );
}

beforeAll(async () => {
  process.env.DATABASE_URL = testUrl;
  auth = await import('../../src/infrastructure/auth');
  await auth.closeAuth();
  sql = new SQL(testUrl, { max: 4 });
  await sql`DROP SCHEMA IF EXISTS app CASCADE`;
  await sql`DROP SCHEMA IF EXISTS drizzle CASCADE`;
  await sql`DROP SCHEMA IF EXISTS pgboss CASCADE`;
  await runMigrations(testUrl);
  consentRoute = await import('../../src/app/api/v1/privacy/consent/route');
  configurePolicy();
}, 30_000);

afterAll(async () => {
  await auth.closeAuth();
  await sql.close();
  for (const [key, value] of Object.entries(originalEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  process.env.DATABASE_URL = originalDevUrl;
}, 30_000);

describe('consent API and malformed-subject DB safety', () => {
  test('malformed subject never reaches PostgreSQL and returns controlled failure', async () => {
    const client = createDbClient();
    try {
      configurePolicy();
      for (const bad of [
        'not-a-uuid',
        "'; DROP TABLE app.research_consents; --",
        '019b1c2d-3e4f-7a8b-9c0d-1e2f3a4b5c6',
      ]) {
        expect(
          failureOf(
            await requireActiveResearchConsent(client.db, {
              subjectProfileId: bad,
            }),
          ),
        ).toMatchObject({ status: 422, code: 'VALIDATION_FAILED' });
        expect(
          failureOf(
            await recordResearchConsent(client.db, {
              subjectProfileId: bad,
              policyVersion: POLICY,
              scope: PROTECTED_PROCESSING_CONSENT_SCOPE,
              decision: 'granted',
              recordedBy: 'student:self-service',
            }),
          ),
        ).toMatchObject({ status: 422, code: 'VALIDATION_FAILED' });
        expect(
          await readResearchConsentRecords(client.db, {
            subjectProfileId: bad,
          }),
        ).toEqual([]);
      }
      const remaining =
        await sql`SELECT count(*)::int AS n FROM app.research_consents`;
      expect(remaining[0]!.n).toBe(0);
    } finally {
      await client.close();
    }
  });

  test('GET and POST require an active student identity', async () => {
    const unauthGet = await requestConsent('');
    expect(unauthGet.status).toBe(401);
    const unauthPost = await requestConsent('', {
      method: 'POST',
      body: { decision: 'granted' },
    });
    expect(unauthPost.status).toBe(401);
    const lecturer = await createUser('lecturer', 'lecturer');
    expect((await requestConsent(lecturer.cookie)).status).toBe(403);
    expect(
      (
        await requestConsent(lecturer.cookie, {
          method: 'POST',
          body: { decision: 'granted' },
        })
      ).status,
    ).toBe(403);
  });

  test('student can only read and decide own consent; spoof fields are ignored', async () => {
    const student = await createUser('student', 'student');
    const other = await createUser('student', 'other');
    configurePolicy();
    const initial = await requestConsent(student.cookie);
    expect(initial.status).toBe(200);
    expect(await initial.json()).toEqual({
      policy: {
        configured: true,
        version: POLICY,
        scope: PROTECTED_PROCESSING_CONSENT_SCOPE,
        text: { en: EN_TEXT, id: ID_TEXT },
      },
      consent: {
        active: false,
        state: 'missing',
        effectiveRecordId: null,
        effectiveDecision: null,
        effectivePolicyVersion: null,
        recordedAt: null,
      },
    });

    const spoof = await requestConsent(student.cookie, {
      method: 'POST',
      body: {
        decision: 'granted',
        subjectProfileId: other.profileId,
        policyVersion: 'stale-version',
        recordedBy: 'admin',
      },
    });
    expect(spoof.status).toBe(422);
    expect(await spoof.json()).toMatchObject({
      status: 422,
      code: 'VALIDATION_FAILED',
    });
    const rows =
      await sql`SELECT subject_profile_id FROM app.research_consents`;
    expect(rows).toHaveLength(0);

    const grant = await requestConsent(student.cookie, {
      method: 'POST',
      body: { decision: 'granted' },
    });
    expect(grant.status).toBe(200);
    const grantBody = await grant.json();
    expect(grantBody.policy).toEqual({
      configured: true,
      version: POLICY,
      scope: PROTECTED_PROCESSING_CONSENT_SCOPE,
      text: { en: EN_TEXT, id: ID_TEXT },
    });
    expect(grantBody.consent).toMatchObject({
      active: true,
      state: 'active',
      effectiveDecision: 'granted',
      effectivePolicyVersion: POLICY,
    });
    const recorded = await sql`
      SELECT subject_profile_id, policy_version, decision, recorded_by
        FROM app.research_consents
    `;
    expect(recorded).toHaveLength(1);
    expect(recorded[0]).toMatchObject({
      subject_profile_id: student.profileId,
      policy_version: POLICY,
      decision: 'granted',
      recorded_by: 'student:self-service',
    });
    expect(
      (
        await requestConsent(other.cookie, { method: 'GET' }).then((r) =>
          r.json(),
        )
      ).consent.state,
    ).toBe('missing');
  });

  test('unconfigured policy fails closed and never fabricates policy copy', async () => {
    const student = await createUser('student', 'unconfigured');
    clearPolicy();
    const get = await requestConsent(student.cookie);
    expect(get.status).toBe(200);
    expect(await get.json()).toEqual({
      policy: {
        configured: false,
        version: null,
        scope: PROTECTED_PROCESSING_CONSENT_SCOPE,
        text: null,
      },
      consent: {
        active: false,
        state: 'invalid',
        effectiveRecordId: null,
        effectiveDecision: null,
        effectivePolicyVersion: null,
        recordedAt: null,
      },
    });
    const post = await requestConsent(student.cookie, {
      method: 'POST',
      body: { decision: 'granted' },
    });
    expect(post.status).toBe(403);
    expect(await post.json()).toMatchObject({
      code: 'PRIVACY_APPROVAL_REQUIRED',
    });
  });

  test('stale version cannot authorize; withdrawal blocks consent and keeps ledger', async () => {
    const student = await createUser('student', 'withdraw');
    configurePolicy();
    const grant = await requestConsent(student.cookie, {
      method: 'POST',
      body: { decision: 'granted' },
    });
    expect(grant.status).toBe(200);
    const client = createDbClient();
    try {
      expect(
        (
          await requireActiveResearchConsent(client.db, {
            subjectProfileId: student.profileId,
          })
        ).ok,
      ).toBe(true);

      configurePolicy('2026-12-25-v2');
      const stale = await requireActiveResearchConsent(client.db, {
        subjectProfileId: student.profileId,
      });
      expect(failureOf(stale)).toMatchObject({
        status: 403,
        code: 'PRIVACY_APPROVAL_REQUIRED',
      });
      expect(
        (await getResearchConsentStatus(client.db, student.profileId)).consent
          .state,
      ).toBe('stale_policy');
      // Client cannot present an arbitrary policyVersion to the API.
      const badVersion = await requestConsent(student.cookie, {
        method: 'POST',
        body: { decision: 'granted', policyVersion: '2026-12-25-v2' },
      });
      expect(badVersion.status).toBe(422);

      configurePolicy();
      const withdraw = await requestConsent(student.cookie, {
        method: 'POST',
        body: { decision: 'withdrawn' },
      });
      expect(withdraw.status).toBe(200);
      expect(await withdraw.json()).toMatchObject({
        consent: {
          active: false,
          state: 'withdrawn',
          effectiveDecision: 'withdrawn',
          effectivePolicyVersion: POLICY,
        },
      });
      expect(
        failureOf(
          await requireActiveResearchConsent(client.db, {
            subjectProfileId: student.profileId,
          }),
        ),
      ).toMatchObject({ status: 403, code: 'PRIVACY_APPROVAL_REQUIRED' });

      const rows = await sql`
        SELECT decision FROM app.research_consents
         WHERE subject_profile_id = ${student.profileId}
         ORDER BY recorded_at ASC, id ASC
      `;
      expect(rows.map((row: { decision: string }) => row.decision)).toEqual([
        'granted',
        'withdrawn',
      ]);
    } finally {
      await client.close();
    }
  });

  test('concurrent grant and withdrawal append every row; effective decision is deterministic', async () => {
    const student = await createUser('student', 'concurrent');
    configurePolicy();
    const responses = await Promise.all([
      requestConsent(student.cookie, {
        method: 'POST',
        body: { decision: 'granted' },
      }),
      requestConsent(student.cookie, {
        method: 'POST',
        body: { decision: 'withdrawn' },
      }),
      requestConsent(student.cookie, {
        method: 'POST',
        body: { decision: 'granted' },
      }),
    ]);
    expect(responses.map((response) => response.status)).toEqual([
      200, 200, 200,
    ]);
    const rows = await sql`
      SELECT id, subject_profile_id, policy_version, scope, decision,
             recorded_by, recorded_at
        FROM app.research_consents
       WHERE subject_profile_id = ${student.profileId}
    `;
    expect(rows).toHaveLength(3);
    expect(new Set(rows.map((row: { id: string }) => row.id)).size).toBe(3);
    expect(
      rows.map((row: { decision: string }) => row.decision).sort(),
    ).toEqual(['granted', 'granted', 'withdrawn']);
    const client = createDbClient();
    try {
      const status = await getResearchConsentStatus(
        client.db,
        student.profileId,
      );
      const expected = evaluateResearchConsent({
        records: readRowsAsRecords(rows),
        policyVersion: POLICY,
        scope: PROTECTED_PROCESSING_CONSENT_SCOPE,
      });
      expect(status.consent.active).toBe(expected.active);
      expect(status.consent.state).toBe(expected.state);
      expect(status.consent.effectiveRecordId).toBe(expected.effectiveRecordId);
      const effectiveId = expected.effectiveRecordId;
      if (effectiveId === null) {
        throw new Error('Expected an effective consent record');
      }
      const typedRows: Array<{ id: string; decision: string }> = rows;
      const effectiveRow = typedRows.find((row) => row.id === effectiveId);
      expect(status.consent.effectiveDecision).toBe(
        effectiveRow
          ? (effectiveRow.decision as 'granted' | 'withdrawn')
          : null,
      );
    } finally {
      await client.close();
    }
  });
});

function createDbClient() {
  return createDatabaseClient(testUrl);
}

function readRowsAsRecords(
  rows: Array<{
    id: string;
    subject_profile_id: string;
    policy_version: string;
    scope: string;
    decision: string;
    recorded_by: string;
    recorded_at: Date;
  }>,
) {
  return rows.map((row) => ({
    id: row.id,
    subjectProfileId: row.subject_profile_id,
    policyVersion: row.policy_version,
    scope: row.scope,
    decision: row.decision,
    recordedBy: row.recorded_by,
    recordedAt: row.recorded_at,
  }));
}
