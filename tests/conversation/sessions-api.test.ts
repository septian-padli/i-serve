import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { SQL } from 'bun';
import {
  connectionTicketSchema,
  conversationSessionSchema,
  historyPageSchema,
  problemSchema,
  resultDetailSchema,
  sessionStatusSchema,
} from '../../src/contracts/dto';
import { assertIsolatedTestDatabase } from '../../scripts/database/guard';
import { runMigrations } from '../../scripts/database/migrate';
import { setMailer } from '../../src/infrastructure/email';
import { createProfile } from '../database/helpers';
import {
  SUPPLIED_CEFR_CRITERIA,
  createPublishedConversationFixture,
  type SealedConversationFixture,
} from './helpers/sealed-fixture';
import { markFixtureAccountVerified } from '../auth/support/verified-accounts';

const BASE_URL = 'http://localhost:3000';
const originalDevUrl = process.env.DATABASE_URL;
const testUrl = process.env.TEST_DATABASE_URL;

if (!testUrl) throw new Error('TEST_DATABASE_URL is required');
if (!originalDevUrl) throw new Error('DATABASE_URL is required');
assertIsolatedTestDatabase(testUrl, originalDevUrl);
process.env.DATABASE_URL = testUrl;

type AuthModule = typeof import('../../src/infrastructure/auth');
type AuthRoute = typeof import('../../src/app/api/auth/[...all]/route');
type SessionsRoute = typeof import('../../src/app/api/v1/sessions/route');
type SessionDetailRoute =
  typeof import('../../src/app/api/v1/sessions/[sessionSlug]/route');
type SessionStatusRoute =
  typeof import('../../src/app/api/v1/sessions/[sessionSlug]/status/route');
type FinishRoute =
  typeof import('../../src/app/api/v1/sessions/[sessionSlug]/finish/route');
type CancelRoute =
  typeof import('../../src/app/api/v1/sessions/[sessionSlug]/cancel/route');
type ResumeRoute =
  typeof import('../../src/app/api/v1/sessions/[sessionSlug]/resume/route');
type TicketRoute =
  typeof import('../../src/app/api/v1/sessions/[sessionSlug]/conversation/ticket/route');
type ResultRoute =
  typeof import('../../src/app/api/v1/sessions/[sessionSlug]/result/route');
type TicketService =
  typeof import('../../src/features/conversation/ticket-service');

let sql: SQL;
let auth: AuthModule;
let authRoute: AuthRoute;
let sessionsRoute: SessionsRoute;
let sessionDetailRoute: SessionDetailRoute;
let sessionStatusRoute: SessionStatusRoute;
let finishRoute: FinishRoute;
let cancelRoute: CancelRoute;
let resumeRoute: ResumeRoute;
let ticketRoute: TicketRoute;
let resultRoute: ResultRoute;
let ticketService: TicketService;

let student1Cookie = '';
let student2Cookie = '';
let inactiveStudentCookie = '';
let lecturerCookie = '';
let student1ProfileId = '';
let student2ProfileId = '';
let syntheticFixture: SealedConversationFixture;

const password = 'Correct-Horse-Battery-9';

function cookieHeader(response: Response): string {
  return response.headers
    .getSetCookie()
    .map((value) => value.split(';', 1)[0])
    .filter(Boolean)
    .join('; ');
}

async function signUpStudent(email: string, name: string) {
  const response = await authRoute.POST(
    new Request(`${BASE_URL}/api/auth/sign-up/email`, {
      method: 'POST',
      headers: {
        origin: BASE_URL,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ email, password, name }),
    }),
  );
  expect(response.status).toBe(200);
  expect(cookieHeader(response)).toBe('');
  await markFixtureAccountVerified(auth.getAuthDb(), email);
  // Registration issues no session until the address is verified.
  return signInUser(email);
}

async function signInUser(email: string) {
  const response = await authRoute.POST(
    new Request(`${BASE_URL}/api/auth/sign-in/email`, {
      method: 'POST',
      headers: {
        origin: BASE_URL,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ email, password }),
    }),
  );
  expect(response.status).toBe(200);
  return cookieHeader(response);
}

function slugContext(sessionSlug: string) {
  return { params: Promise.resolve({ sessionSlug }) };
}

beforeAll(async () => {
  sql = new SQL(testUrl, { max: 2 });
  await sql`DROP SCHEMA IF EXISTS app CASCADE`;
  await sql`DROP SCHEMA IF EXISTS drizzle CASCADE`;
  await sql`DROP SCHEMA IF EXISTS pgboss CASCADE`;
  await runMigrations(testUrl);

  auth = await import('../../src/infrastructure/auth');
  authRoute = await import('../../src/app/api/auth/[...all]/route');
  sessionsRoute = await import('../../src/app/api/v1/sessions/route');
  sessionDetailRoute =
    await import('../../src/app/api/v1/sessions/[sessionSlug]/route');
  sessionStatusRoute =
    await import('../../src/app/api/v1/sessions/[sessionSlug]/status/route');
  finishRoute =
    await import('../../src/app/api/v1/sessions/[sessionSlug]/finish/route');
  cancelRoute =
    await import('../../src/app/api/v1/sessions/[sessionSlug]/cancel/route');
  resumeRoute =
    await import('../../src/app/api/v1/sessions/[sessionSlug]/resume/route');
  ticketRoute =
    await import('../../src/app/api/v1/sessions/[sessionSlug]/conversation/ticket/route');
  resultRoute =
    await import('../../src/app/api/v1/sessions/[sessionSlug]/result/route');
  ticketService =
    await import('../../src/features/conversation/ticket-service');

  // Sign-up queues a verification mail. The fake keeps the suite offline and
  // preserves the 200 contract without requiring SMTP configuration in CI.
  setMailer({ async send() {} });

  const suffix = Date.now().toString(36);
  student1Cookie = await signUpStudent(
    `s1.${suffix}@example.test`,
    'Student One',
  );
  student2Cookie = await signUpStudent(
    `s2.${suffix}@example.test`,
    'Student Two',
  );
  inactiveStudentCookie = await signUpStudent(
    `s3.${suffix}@example.test`,
    'Inactive Student',
  );

  const profiles = await sql`
    SELECT p.id, u.email
      FROM app.user_profiles p
      JOIN app.users u ON u.id = p.auth_user_id
     WHERE u.email IN (${`s1.${suffix}@example.test`}, ${`s2.${suffix}@example.test`}, ${`s3.${suffix}@example.test`})
  `;
  for (const row of profiles) {
    if (row.email === `s1.${suffix}@example.test`) student1ProfileId = row.id;
    if (row.email === `s2.${suffix}@example.test`) student2ProfileId = row.id;
    if (row.email === `s3.${suffix}@example.test`) {
      await sql`
        UPDATE app.user_profiles SET status = 'inactive' WHERE id = ${row.id}
      `;
    }
  }

  // Create lecturer account via Better Auth password hash + active lecturer profile.
  const lecturerInfo = await createProfile(sql, 'lecturer');
  const lecturerEmail = `lect.${suffix}@example.test`;
  const { hashPassword } = await import('better-auth/crypto');
  await sql`
    UPDATE app.users SET email = ${lecturerEmail} WHERE id = ${lecturerInfo.authUserId}
  `;
  await sql`
    INSERT INTO app.accounts ("id", "accountId", "providerId", "userId", "password", "createdAt", "updatedAt")
    VALUES (${`acc_${crypto.randomUUID()}`}, ${lecturerInfo.authUserId}, 'credential', ${lecturerInfo.authUserId}, ${await hashPassword(password)}, now(), now())
  `;
  lecturerCookie = await signInUser(lecturerEmail);

  syntheticFixture = await createPublishedConversationFixture(sql, {
    synthetic: true,
    enabled: true,
    publishUnit: true,
    initiator: 'ai',
  });
}, 30_000);

afterAll(async () => {
  setMailer(null);
  await auth.closeAuth();
  await sql.close();
  process.env.DATABASE_URL = originalDevUrl;
});

describe('conversation REST session lifecycle', () => {
  test('enforces auth, role, inactive status, and origin gates on POST /sessions', async () => {
    const makePost = (
      cookie?: string,
      body: unknown = {
        unitSlug: syntheticFixture.unitSlug,
        scenarioSlug: syntheticFixture.scenarioSlug,
        activityType: 'conversation',
      },
      headers: Record<string, string> = {},
    ) =>
      sessionsRoute.POST(
        new Request(`${BASE_URL}/api/v1/sessions`, {
          method: 'POST',
          headers: {
            origin: BASE_URL,
            'content-type': 'application/json',
            'idempotency-key': `key-${crypto.randomUUID()}`,
            ...(cookie ? { cookie } : {}),
            ...headers,
          },
          body: JSON.stringify(body),
        }),
      );

    // Unauthenticated -> 401
    const unauth = await makePost(undefined);
    expect(unauth.status).toBe(401);
    expect(problemSchema.parse(await unauth.json()).code).toBe(
      'UNAUTHENTICATED',
    );

    // Inactive student -> 403 ACCOUNT_INACTIVE
    const inactive = await makePost(inactiveStudentCookie);
    expect(inactive.status).toBe(403);
    expect(problemSchema.parse(await inactive.json()).code).toBe(
      'ACCOUNT_INACTIVE',
    );

    // Lecturer cannot create student session -> 403 PERMISSION_DENIED
    const lecturer = await makePost(lecturerCookie);
    expect(lecturer.status).toBe(403);
    expect(problemSchema.parse(await lecturer.json()).code).toBe(
      'PERMISSION_DENIED',
    );

    // Untrusted origin -> 403 PERMISSION_DENIED
    const badOrigin = await makePost(student1Cookie, undefined, {
      origin: 'https://evil.example',
    });
    expect(badOrigin.status).toBe(403);
    expect(problemSchema.parse(await badOrigin.json()).code).toBe(
      'PERMISSION_DENIED',
    );

    // Unapproved rubric and missing in-app consent no longer block (ADR-118)
    const unapprovedFixture = await createPublishedConversationFixture(sql, {
      synthetic: false,
      enabled: true,
      publishUnit: true,
    });
    const allowed = await makePost(student1Cookie, {
      unitSlug: unapprovedFixture.unitSlug,
      scenarioSlug: unapprovedFixture.scenarioSlug,
      activityType: 'conversation',
    });
    expect(allowed.status, await allowed.clone().text()).toBe(201);

    // Disabled / unpublished content -> 409 CONTENT_NOT_AVAILABLE
    const disabledFixture = await createPublishedConversationFixture(sql, {
      synthetic: true,
      enabled: false,
      publishUnit: true,
    });
    const disabled = await makePost(student1Cookie, {
      unitSlug: disabledFixture.unitSlug,
      scenarioSlug: disabledFixture.scenarioSlug,
      activityType: 'conversation',
    });
    expect(disabled.status).toBe(409);
    expect(problemSchema.parse(await disabled.json()).code).toBe(
      'CONTENT_NOT_AVAILABLE',
    );
  });

  test('creates conversation session idempotently and rejects conflicting replay', async () => {
    const idempotencyKey = `idem-${crypto.randomUUID()}`;
    const payload = {
      unitSlug: syntheticFixture.unitSlug,
      scenarioSlug: syntheticFixture.scenarioSlug,
      activityType: 'conversation',
    };

    const res1 = await sessionsRoute.POST(
      new Request(`${BASE_URL}/api/v1/sessions`, {
        method: 'POST',
        headers: {
          origin: BASE_URL,
          cookie: student1Cookie,
          'content-type': 'application/json',
          'idempotency-key': idempotencyKey,
        },
        body: JSON.stringify(payload),
      }),
    );
    expect(res1.status).toBe(201);
    expect(res1.headers.get('cache-control')).toBe('no-store');
    expect(res1.headers.get('etag')).toMatch(/^"[A-Za-z0-9_-]+"$/);
    const body1 = conversationSessionSchema.parse(await res1.json());
    expect(body1.activityType).toBe('conversation');
    expect(body1.summary.status.interactionStatus).toBe('created');
    expect(body1.progress.initiator).toBe('ai');
    expect(body1.versions.rubricVersionId).toBe(
      syntheticFixture.rubricVersionId,
    );

    // Exact replay returns identical sessionSlug
    const res2 = await sessionsRoute.POST(
      new Request(`${BASE_URL}/api/v1/sessions`, {
        method: 'POST',
        headers: {
          origin: BASE_URL,
          cookie: student1Cookie,
          'content-type': 'application/json',
          'idempotency-key': idempotencyKey,
        },
        body: JSON.stringify(payload),
      }),
    );
    expect(res2.status).toBe(201);
    const body2 = conversationSessionSchema.parse(await res2.json());
    expect(body2.summary.status.sessionSlug).toBe(
      body1.summary.status.sessionSlug,
    );

    // Different intent under same key -> 409 IDEMPOTENCY_CONFLICT
    const otherFixture = await createPublishedConversationFixture(sql, {
      synthetic: true,
    });
    const conflict = await sessionsRoute.POST(
      new Request(`${BASE_URL}/api/v1/sessions`, {
        method: 'POST',
        headers: {
          origin: BASE_URL,
          cookie: student1Cookie,
          'content-type': 'application/json',
          'idempotency-key': idempotencyKey,
        },
        body: JSON.stringify({
          unitSlug: otherFixture.unitSlug,
          scenarioSlug: otherFixture.scenarioSlug,
          activityType: 'conversation',
        }),
      }),
    );
    expect(conflict.status).toBe(409);
    expect(problemSchema.parse(await conflict.json()).code).toBe(
      'IDEMPOTENCY_CONFLICT',
    );

    // Concurrent first-use requests with the same key (duplicate tab or
    // retried submission) must serialize and return one committed session.
    const concurrentKey = `idem-concurrent-${crypto.randomUUID()}`;
    const concurrentResponses = await Promise.all(
      Array.from({ length: 4 }, () =>
        sessionsRoute.POST(
          new Request(`${BASE_URL}/api/v1/sessions`, {
            method: 'POST',
            headers: {
              origin: BASE_URL,
              cookie: student1Cookie,
              'content-type': 'application/json',
              'idempotency-key': concurrentKey,
            },
            body: JSON.stringify(payload),
          }),
        ),
      ),
    );
    const concurrentSlugs = new Set<string>();
    for (const response of concurrentResponses) {
      expect(response.status).toBe(201);
      const parsed = conversationSessionSchema.parse(await response.json());
      concurrentSlugs.add(parsed.summary.status.sessionSlug);
    }
    expect(concurrentSlugs.size).toBe(1);
    const concurrentRows = (await sql`
      SELECT COUNT(*)::int AS count
        FROM app.practice_sessions
       WHERE student_id = ${student1ProfileId}
         AND creation_key = ${concurrentKey}
    `) as Array<{ count: number }>;
    expect(concurrentRows[0]?.count).toBe(1);
  });

  test('enforces ownership (IDOR -> 404), ETag If-Match (428/412), finish idempotency, and ticket consumption', async () => {
    const createdRes = await sessionsRoute.POST(
      new Request(`${BASE_URL}/api/v1/sessions`, {
        method: 'POST',
        headers: {
          origin: BASE_URL,
          cookie: student1Cookie,
          'content-type': 'application/json',
          'idempotency-key': `idem-${crypto.randomUUID()}`,
        },
        body: JSON.stringify({
          unitSlug: syntheticFixture.unitSlug,
          scenarioSlug: syntheticFixture.scenarioSlug,
          activityType: 'conversation',
        }),
      }),
    );
    expect(createdRes.status).toBe(201);
    const etag0 = createdRes.headers.get('etag')!;
    const created = conversationSessionSchema.parse(await createdRes.json());
    const slug = created.summary.status.sessionSlug;

    // Student 2 cannot read Student 1's session -> 404 RESOURCE_NOT_FOUND
    const idorGet = await sessionDetailRoute.GET(
      new Request(`${BASE_URL}/api/v1/sessions/${slug}`, {
        headers: { cookie: student2Cookie },
      }),
      slugContext(slug),
    );
    expect(idorGet.status).toBe(404);
    expect(problemSchema.parse(await idorGet.json()).code).toBe(
      'RESOURCE_NOT_FOUND',
    );

    // Issue WS connection ticket and verify single-use atomic consumption
    const ticketRes = await ticketRoute.POST(
      new Request(`${BASE_URL}/api/v1/sessions/${slug}/conversation/ticket`, {
        method: 'POST',
        headers: { origin: BASE_URL, cookie: student1Cookie },
      }),
      slugContext(slug),
    );
    expect(ticketRes.status).toBe(200);
    expect(ticketRes.headers.get('cache-control')).toBe('no-store');
    const ticket = connectionTicketSchema.parse(await ticketRes.json());
    const realtimeBase =
      process.env.REALTIME_PUBLIC_URL?.trim().replace(/\/+$/, '') ||
      'ws://localhost:3000';
    expect(ticket.url).toBe(`${realtimeBase}/ws/v1/conversation/${slug}`);

    const student1SessionRow = await sql`
      SELECT id FROM app.sessions WHERE "userId" = (
        SELECT auth_user_id FROM app.user_profiles WHERE id = ${student1ProfileId}
      ) LIMIT 1
    `;
    const authSessionId = student1SessionRow[0].id as string;
    const store = ticketService.getTicketStore();
    const firstConsume = await store.consume({
      token: ticket.ticket,
      sessionSlug: slug,
      authSessionId,
      origin: BASE_URL,
    });
    expect(firstConsume).not.toBeNull();
    const replayConsume = await store.consume({
      token: ticket.ticket,
      sessionSlug: slug,
      authSessionId,
      origin: BASE_URL,
    });
    expect(replayConsume).toBeNull();

    // Missing If-Match -> 428 PRECONDITION_REQUIRED
    const missingMatch = await finishRoute.POST(
      new Request(`${BASE_URL}/api/v1/sessions/${slug}/finish`, {
        method: 'POST',
        headers: {
          origin: BASE_URL,
          cookie: student1Cookie,
          'content-type': 'application/json',
        },
        body: '{}',
      }),
      slugContext(slug),
    );
    expect(missingMatch.status).toBe(428);
    expect(problemSchema.parse(await missingMatch.json()).code).toBe(
      'PRECONDITION_REQUIRED',
    );

    // Stale If-Match -> 412 STALE_VERSION
    const staleMatch = await finishRoute.POST(
      new Request(`${BASE_URL}/api/v1/sessions/${slug}/finish`, {
        method: 'POST',
        headers: {
          origin: BASE_URL,
          cookie: student1Cookie,
          'content-type': 'application/json',
          'if-match': '"staleEtagValue"',
        },
        body: '{}',
      }),
      slugContext(slug),
    );
    expect(staleMatch.status).toBe(412);
    expect(problemSchema.parse(await staleMatch.json()).code).toBe(
      'STALE_VERSION',
    );

    // Valid finish -> 202 Accepted + pending assessment + pollAfterMs
    const finishRes = await finishRoute.POST(
      new Request(`${BASE_URL}/api/v1/sessions/${slug}/finish`, {
        method: 'POST',
        headers: {
          origin: BASE_URL,
          cookie: student1Cookie,
          'content-type': 'application/json',
          'if-match': etag0,
        },
        body: '{}',
      }),
      slugContext(slug),
    );
    expect(finishRes.status).toBe(202);
    expect(finishRes.headers.get('retry-after')).toBe('1');
    const etag1 = finishRes.headers.get('etag')!;
    expect(etag1).not.toBe(etag0);
    const finishedStatus = sessionStatusSchema.parse(await finishRes.json());
    expect(finishedStatus.interactionStatus).toBe('finished');
    expect(finishedStatus.endReason).toBe('manual_finish');
    expect(finishedStatus.assessmentStatus).toBe('pending');
    expect(finishedStatus.pollAfterMs).toBe(1000);

    // Duplicate finish with updated ETag is idempotent
    const finishReplay = await finishRoute.POST(
      new Request(`${BASE_URL}/api/v1/sessions/${slug}/finish`, {
        method: 'POST',
        headers: {
          origin: BASE_URL,
          cookie: student1Cookie,
          'content-type': 'application/json',
          'if-match': etag1,
        },
        body: '{}',
      }),
      slugContext(slug),
    );
    expect(finishReplay.status).toBe(202);
    expect(
      sessionStatusSchema.parse(await finishReplay.json()).stateRevision,
    ).toBe(finishedStatus.stateRevision);

    // Poll GET /status
    const statusRes = await sessionStatusRoute.GET(
      new Request(`${BASE_URL}/api/v1/sessions/${slug}/status`, {
        headers: { cookie: student1Cookie },
      }),
      slugContext(slug),
    );
    expect(statusRes.status).toBe(200);
    expect(sessionStatusSchema.parse(await statusRes.json()).pollAfterMs).toBe(
      1000,
    );

    // Cannot cancel an already finished session -> 409 INVALID_TRANSITION
    const cancelFinished = await cancelRoute.POST(
      new Request(`${BASE_URL}/api/v1/sessions/${slug}/cancel`, {
        method: 'POST',
        headers: {
          origin: BASE_URL,
          cookie: student1Cookie,
          'if-match': etag1,
        },
      }),
      slugContext(slug),
    );
    expect(cancelFinished.status).toBe(409);
    expect(problemSchema.parse(await cancelFinished.json()).code).toBe(
      'INVALID_TRANSITION',
    );
  });

  test('supports cancel + evidence deletion and resume + expiry guards', async () => {
    // 1) Cancel path
    const create1 = await sessionsRoute.POST(
      new Request(`${BASE_URL}/api/v1/sessions`, {
        method: 'POST',
        headers: {
          origin: BASE_URL,
          cookie: student1Cookie,
          'content-type': 'application/json',
          'idempotency-key': `idem-${crypto.randomUUID()}`,
        },
        body: JSON.stringify({
          unitSlug: syntheticFixture.unitSlug,
          scenarioSlug: syntheticFixture.scenarioSlug,
          activityType: 'conversation',
        }),
      }),
    );
    const etag1 = create1.headers.get('etag')!;
    const slug1 = conversationSessionSchema.parse(await create1.json()).summary
      .status.sessionSlug;

    const cancelRes = await cancelRoute.POST(
      new Request(`${BASE_URL}/api/v1/sessions/${slug1}/cancel`, {
        method: 'POST',
        headers: {
          origin: BASE_URL,
          cookie: student1Cookie,
          'if-match': etag1,
        },
      }),
      slugContext(slug1),
    );
    expect(cancelRes.status).toBe(200);
    const cancelled = sessionStatusSchema.parse(await cancelRes.json());
    expect(cancelled.interactionStatus).toBe('cancelled');
    expect(cancelled.endReason).toBe('cancelled');

    // 2) Resume path (interrupted with valid evidence -> succeeds; expired evidence -> 409 EVIDENCE_EXPIRED)
    const create2 = await sessionsRoute.POST(
      new Request(`${BASE_URL}/api/v1/sessions`, {
        method: 'POST',
        headers: {
          origin: BASE_URL,
          cookie: student1Cookie,
          'content-type': 'application/json',
          'idempotency-key': `idem-${crypto.randomUUID()}`,
        },
        body: JSON.stringify({
          unitSlug: syntheticFixture.unitSlug,
          scenarioSlug: syntheticFixture.scenarioSlug,
          activityType: 'conversation',
        }),
      }),
    );
    const etag2 = create2.headers.get('etag')!;
    const slug2 = conversationSessionSchema.parse(await create2.json()).summary
      .status.sessionSlug;

    // Cannot resume from 'created'
    const badResume = await resumeRoute.POST(
      new Request(`${BASE_URL}/api/v1/sessions/${slug2}/resume`, {
        method: 'POST',
        headers: {
          origin: BASE_URL,
          cookie: student1Cookie,
          'if-match': etag2,
        },
      }),
      slugContext(slug2),
    );
    expect(badResume.status).toBe(409);
    expect(problemSchema.parse(await badResume.json()).code).toBe(
      'INVALID_TRANSITION',
    );

    // Transition to 'interrupted' with valid unexpired temporary evidence
    const [sessionRow] = await sql`
      SELECT id FROM app.practice_sessions WHERE slug = ${slug2}
    `;
    await sql`
      UPDATE app.practice_sessions
         SET interaction_status = 'interrupted',
             started_at = now(),
             state_revision = state_revision + 1
       WHERE id = ${sessionRow.id}
    `;
    await sql`
      INSERT INTO app.temporary_evidence_refs
        (session_id, kind, locator, state, expires_at)
      VALUES (
        ${sessionRow.id}, 'student_audio', ${`mem://${slug2}/seg-1.pcm`},
        'available', now() + interval '15 minutes'
      )
    `;
    const interruptedStatus = await sessionStatusRoute.GET(
      new Request(`${BASE_URL}/api/v1/sessions/${slug2}/status`, {
        headers: { cookie: student1Cookie },
      }),
      slugContext(slug2),
    );
    const interruptedEtag = interruptedStatus.headers.get('etag')!;

    const resumedRes = await resumeRoute.POST(
      new Request(`${BASE_URL}/api/v1/sessions/${slug2}/resume`, {
        method: 'POST',
        headers: {
          origin: BASE_URL,
          cookie: student1Cookie,
          'if-match': interruptedEtag,
        },
      }),
      slugContext(slug2),
    );
    expect(resumedRes.status).toBe(200);
    const resumedSession = conversationSessionSchema.parse(
      await resumedRes.json(),
    );
    expect(resumedSession.summary.status.interactionStatus).toBe('active');

    // Expire evidence and return to interrupted -> resume must fail with 409 EVIDENCE_EXPIRED
    await sql`
      UPDATE app.practice_sessions
         SET interaction_status = 'interrupted',
             state_revision = state_revision + 1
       WHERE id = ${sessionRow.id}
    `;
    await sql`
      UPDATE app.temporary_evidence_refs
         SET expires_at = created_at + interval '1 millisecond'
       WHERE session_id = ${sessionRow.id}
    `;
    const statusAfterExpiry = await sessionStatusRoute.GET(
      new Request(`${BASE_URL}/api/v1/sessions/${slug2}/status`, {
        headers: { cookie: student1Cookie },
      }),
      slugContext(slug2),
    );
    const expiredResume = await resumeRoute.POST(
      new Request(`${BASE_URL}/api/v1/sessions/${slug2}/resume`, {
        method: 'POST',
        headers: {
          origin: BASE_URL,
          cookie: student1Cookie,
          'if-match': statusAfterExpiry.headers.get('etag')!,
        },
      }),
      slugContext(slug2),
    );
    expect(expiredResume.status).toBe(409);
    expect(problemSchema.parse(await expiredResume.json()).code).toBe(
      'EVIDENCE_EXPIRED',
    );

    // After the sweep removed the refs, an idle session must stay expired.
    await sql`
      DELETE FROM app.temporary_evidence_refs WHERE session_id = ${sessionRow.id}
    `;
    await sql`
      UPDATE app.practice_sessions
         SET created_at = created_at - interval '1 hour',
             last_activity_at = now() - interval '16 minutes'
       WHERE id = ${sessionRow.id}
    `;
    const statusAfterSweep = await sessionStatusRoute.GET(
      new Request(`${BASE_URL}/api/v1/sessions/${slug2}/status`, {
        headers: { cookie: student1Cookie },
      }),
      slugContext(slug2),
    );
    const sweptResume = await resumeRoute.POST(
      new Request(`${BASE_URL}/api/v1/sessions/${slug2}/resume`, {
        method: 'POST',
        headers: {
          origin: BASE_URL,
          cookie: student1Cookie,
          'if-match': statusAfterSweep.headers.get('etag')!,
        },
      }),
      slugContext(slug2),
    );
    expect(sweptResume.status).toBe(409);
    expect(problemSchema.parse(await sweptResume.json()).code).toBe(
      'EVIDENCE_EXPIRED',
    );
    // Later tests in this file order sessions by creation time.
    await sql`
      UPDATE app.practice_sessions
         SET created_at = created_at + interval '1 hour',
             last_activity_at = now()
       WHERE id = ${sessionRow.id}
    `;
  });

  test('paginates own history with owner-bound cursors and projects ResultDetail without leaks across unpublish (RES-01)', async () => {
    // Create a session for Student 2 to verify isolation in Student 1's history
    await sessionsRoute.POST(
      new Request(`${BASE_URL}/api/v1/sessions`, {
        method: 'POST',
        headers: {
          origin: BASE_URL,
          cookie: student2Cookie,
          'content-type': 'application/json',
          'idempotency-key': `idem-${crypto.randomUUID()}`,
        },
        body: JSON.stringify({
          unitSlug: syntheticFixture.unitSlug,
          scenarioSlug: syntheticFixture.scenarioSlug,
          activityType: 'conversation',
        }),
      }),
    );

    const page1Res = await sessionsRoute.GET(
      new Request(`${BASE_URL}/api/v1/sessions?limit=2`, {
        headers: { cookie: student1Cookie },
      }),
    );
    expect(page1Res.status).toBe(200);
    const page1 = historyPageSchema.parse(await page1Res.json());
    expect(page1.items.length).toBe(2);
    expect(page1.pagination.hasMore).toBe(true);
    expect(page1.pagination.nextCursor).toBeString();

    // Student 2 cannot reuse Student 1's cursor -> 400 CURSOR_INVALID
    const stolenCursor = await sessionsRoute.GET(
      new Request(
        `${BASE_URL}/api/v1/sessions?limit=2&cursor=${encodeURIComponent(page1.pagination.nextCursor!)}`,
        { headers: { cookie: student2Cookie } },
      ),
    );
    expect(stolenCursor.status).toBe(400);
    expect(problemSchema.parse(await stolenCursor.json()).code).toBe(
      'CURSOR_INVALID',
    );

    // Tampered cursor -> 400 CURSOR_INVALID
    const tampered = await sessionsRoute.GET(
      new Request(
        `${BASE_URL}/api/v1/sessions?cursor=${encodeURIComponent(page1.pagination.nextCursor! + 'x')}`,
        { headers: { cookie: student1Cookie } },
      ),
    );
    expect(tampered.status).toBe(400);
    expect(problemSchema.parse(await tampered.json()).code).toBe(
      'CURSOR_INVALID',
    );

    // scenarioSlug without unitSlug -> 422 VALIDATION_FAILED
    const badFilter = await sessionsRoute.GET(
      new Request(
        `${BASE_URL}/api/v1/sessions?scenarioSlug=${syntheticFixture.scenarioSlug}`,
        { headers: { cookie: student1Cookie } },
      ),
    );
    expect(badFilter.status).toBe(422);

    // Completed result projection & RES-01 immutability after unpublishing unit
    const slugForResult = page1.items[0].status.sessionSlug;
    const [sessionRow] = await sql`
      SELECT id FROM app.practice_sessions WHERE slug = ${slugForResult}
    `;

    // Finish session if not already finished, then insert completed assessment & usage rows
    await sql`
      UPDATE app.practice_sessions
         SET interaction_status = 'finished',
             end_reason = 'manual_finish',
             started_at = COALESCE(started_at, created_at),
             ended_at = now(),
             last_activity_at = now()
       WHERE id = ${sessionRow.id}
    `;
    const [resultRow] = await sql`
      INSERT INTO app.assessment_results
        (session_id, rubric_version_id, ai_configuration_version_id,
         status, final_score, weighted_mean, cefr_level,
         feedback_status, feedback, feedback_language, assessed_at, feedback_at)
      VALUES (
        ${sessionRow.id},
        ${syntheticFixture.rubricVersionId},
        ${syntheticFixture.aiConfigurationVersionId},
        'completed',
        60.833333,
        3.65,
        'B2',
        'completed',
        'Synthetic B2 feedback.',
        'en',
        now(),
        now()
      )
      ON CONFLICT (session_id) DO UPDATE
        SET status = 'completed',
            final_score = 60.833333,
            weighted_mean = 3.65,
            cefr_level = 'B2',
            feedback_status = 'completed',
            feedback = 'Synthetic B2 feedback.',
            feedback_language = 'en',
            assessed_at = now(),
            feedback_at = now()
      RETURNING id
    `;

    const sampleRatings = [4, 3, 4, 3, 4, 4];
    for (let i = 0; i < SUPPLIED_CEFR_CRITERIA.length; i += 1) {
      const criterion = SUPPLIED_CEFR_CRITERIA[i];
      const rating = sampleRatings[i];
      await sql`
        INSERT INTO app.assessment_dimension_results
          (result_id, rubric_version_id, criterion_id, evidence_status, rating, weighted_score, feedback)
        VALUES (
          ${resultRow.id},
          ${syntheticFixture.rubricVersionId},
          ${syntheticFixture.criterionIds[criterion.key]},
          'rated',
          ${rating},
          ${((rating / 6) * Number(criterion.weight)).toFixed(6)},
          'Synthetic criterion feedback.'
        )
      `;
    }

    await sql`
      INSERT INTO app.speech_assessments
        (conversation_session_id, ai_configuration_version_id, segment_no,
         request_key, status, provider, actual_model, locale, assessment_mode,
         accuracy_score, fluency_score, prosody_score, pronunciation_score, audio_duration_ms)
      VALUES (
        ${sessionRow.id},
        ${syntheticFixture.aiConfigurationVersionId},
        1,
        ${`req-${crypto.randomUUID()}`},
        'valid',
        'azure',
        'azure-speech-v1',
        'en-US',
        'unscripted',
        85.5,
        82,
        80,
        83,
        4200
      )
    `;

    await sql`
      INSERT INTO app.ai_usage_records
        (session_id, ai_configuration_version_id, operation_key, capability,
         provider, actual_model, status, ended_at)
      VALUES (
        ${sessionRow.id},
        ${syntheticFixture.aiConfigurationVersionId},
        ${`op-${crypto.randomUUID()}`},
        'evaluator',
        'google',
        'synthetic-evaluator-model',
        'succeeded',
        now()
      )
    `;

    // Unpublish parent unit (RES-01): historical result must remain readable and pinned
    await sql`
      UPDATE app.learning_units
         SET published_version_id = NULL
       WHERE id = ${syntheticFixture.unitId}
    `;

    const resultRes = await resultRoute.GET(
      new Request(`${BASE_URL}/api/v1/sessions/${slugForResult}/result`, {
        headers: { cookie: student1Cookie },
      }),
      slugContext(slugForResult),
    );
    expect(resultRes.status).toBe(200);
    const rawJson = await resultRes.text();
    expect(rawJson).not.toContain('PRIVATE_SCENARIO_FACT_DO_NOT_LEAK');
    expect(rawJson).not.toContain('PRIVATE_REFERENCE_DIALOGUE');

    const result = resultDetailSchema.parse(JSON.parse(rawJson));
    expect(result.assessment?.status).toBe('completed');
    expect(result.assessment?.cefrLevel).toBe('B2');
    expect(result.assessment?.dimensions).toHaveLength(6);
    expect(result.speechMetrics).toHaveLength(1);
    expect(result.activityQuestions).toEqual([]);
    expect(result.vocabItems).toEqual([]);
    expect(result.provenance).toEqual({
      rubricLabel: expect.any(String),
      rubricVersion: expect.any(Number),
      aiConfigurationVersion: expect.any(Number),
    });
    expect('capabilities' in (result.provenance ?? {})).toBe(false);
    expect(student2ProfileId).toBeString();
  });
});
