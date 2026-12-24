import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { e2eDatabaseUrl } from '../../tests/integration/helpers';
import { findAuthUserId, markEmailVerified } from './db';
import {
  assertRunCookiePrefix,
  fixtureAuthRequest,
  withFixtureAuthEnvironment,
} from './fixture-auth';
import { e2eOutputPath } from './output';

export const E2E_FIXTURE_STUDENT = {
  name: 'QA Fixture Student',
  email: 'e2e-fixture-student@example.test',
  password: 'QaFixture!Passw0rd-2026',
} as const;

export interface E2eBrowserFixtures {
  student: typeof E2E_FIXTURE_STUDENT;
  conversationSessionSlug: string;
  activitySessionSlug: string;
}

export const E2E_FIXTURES_PATH = e2eOutputPath('.e2e-fixtures.json');

function readCookieHeader(response: Response): string {
  const cookies =
    typeof response.headers.getSetCookie === 'function'
      ? response.headers.getSetCookie()
      : [];
  const raw = cookies.length
    ? cookies
    : [response.headers.get('set-cookie') ?? ''].filter(Boolean);
  return raw
    .map((cookie) => cookie.split(';')[0]?.trim() ?? '')
    .filter(Boolean)
    .join('; ');
}

export async function ensureFixtureStudent(baseUrl: string): Promise<string> {
  const databaseUrl = e2eDatabaseUrl();
  const existing = (await findAuthUserId(E2E_FIXTURE_STUDENT.email)) !== null;
  if (!existing) {
    const signup = await withFixtureAuthEnvironment(databaseUrl, baseUrl, () =>
      fixtureAuthRequest(baseUrl, '/sign-up/email', {
        name: E2E_FIXTURE_STUDENT.name,
        email: E2E_FIXTURE_STUDENT.email,
        password: E2E_FIXTURE_STUDENT.password,
      }),
    );
    if (!signup.ok) {
      throw new Error(
        `E2E fixture Student sign-up failed with status ${signup.status}`,
      );
    }
  }
  // Sign-up does not issue a session while verification is required, so the
  // fixture identity is verified (or repaired) directly in the e2e database
  // before signing in, including a pre-existing unverified account.
  const verified = await markEmailVerified(E2E_FIXTURE_STUDENT.email);
  if (verified !== 1) {
    throw new Error('E2E fixture Student was not created in the e2e database');
  }
  const { response, cookie } = await withFixtureAuthEnvironment(
    databaseUrl,
    baseUrl,
    async () => {
      const signinResponse = await fixtureAuthRequest(
        baseUrl,
        '/sign-in/email',
        {
          email: E2E_FIXTURE_STUDENT.email,
          password: E2E_FIXTURE_STUDENT.password,
        },
      );
      const sessionCookie = readCookieHeader(signinResponse);
      if (signinResponse.ok && sessionCookie) {
        assertRunCookiePrefix(sessionCookie, 'Fixture Student');
      }
      return { response: signinResponse, cookie: sessionCookie };
    },
  );
  if (!response.ok || !cookie) {
    throw new Error(
      `E2E fixture Student authentication failed with status ${response.status}`,
    );
  }
  return cookie;
}

async function createSession(
  baseUrl: string,
  cookie: string,
  activityType: 'conversation' | 'activity',
  finish = false,
): Promise<string> {
  const response = await fetch(`${baseUrl}/api/v1/sessions`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: baseUrl,
      cookie,
      'idempotency-key': `e2e-fixture-${activityType}-session-v1`,
    },
    body: JSON.stringify({
      unitSlug: 'telephone-courtesy',
      scenarioSlug: 'reservation-call',
      activityType,
    }),
  });
  const body = (await response.json()) as {
    summary?: { status?: { sessionSlug?: string } };
  };
  const slug = body.summary?.status?.sessionSlug;
  if (!response.ok || !slug) {
    throw new Error(
      `E2E fixture ${activityType} session creation failed with status ${response.status}`,
    );
  }
  if (finish) {
    const detail = await fetch(`${baseUrl}/api/v1/sessions/${slug}`, {
      headers: { cookie, origin: baseUrl },
    });
    const etag = detail.headers.get('etag');
    if (etag) {
      const finished = await fetch(
        `${baseUrl}/api/v1/sessions/${slug}/finish`,
        {
          method: 'POST',
          headers: {
            cookie,
            origin: baseUrl,
            'content-type': 'application/json',
            'if-match': etag,
          },
          body: '{}',
        },
      );
      if (!finished.ok) {
        throw new Error(
          `E2E fixture ${activityType} session finish failed with status ${finished.status}`,
        );
      }
    }
  }
  return slug;
}

/**
 * Provisions the synthetic Student and one conversation plus one activity
 * session used by Lecturer result views. Fixture auth uses the application's
 * auth handler in-process; session APIs still run against the started server.
 */
export async function seedBrowserFixtures(
  baseUrl: string,
  existingCookie?: string,
): Promise<E2eBrowserFixtures> {
  const cookie = existingCookie ?? (await ensureFixtureStudent(baseUrl));
  const fixtures: E2eBrowserFixtures = {
    student: E2E_FIXTURE_STUDENT,
    conversationSessionSlug: await createSession(
      baseUrl,
      cookie,
      'conversation',
      true,
    ),
    activitySessionSlug: await createSession(baseUrl, cookie, 'activity'),
  };

  mkdirSync(path.dirname(E2E_FIXTURES_PATH), { recursive: true });
  writeFileSync(E2E_FIXTURES_PATH, `${JSON.stringify(fixtures, null, 2)}\n`);
  return fixtures;
}

/** Fixture slugs written by global setup, shared across E2E spec files. */
export function readBrowserFixtures(): E2eBrowserFixtures {
  return JSON.parse(
    readFileSync(E2E_FIXTURES_PATH, 'utf8'),
  ) as E2eBrowserFixtures;
}

/**
 * Creates a practice session for the signed-in Student through the real API.
 * The returned slug is canonical (`ses-…`) and safe to use in history routes.
 */
export async function createPracticeSession(
  page: Page,
  activityType: 'conversation' | 'activity' | 'vocab_focus',
  idempotencyKey: string,
  options: { unitSlug?: string; scenarioSlug?: string } = {},
): Promise<string> {
  const response = await page.request.post('/api/v1/sessions', {
    headers: { 'idempotency-key': idempotencyKey },
    data: {
      unitSlug: options.unitSlug ?? 'telephone-courtesy',
      scenarioSlug: options.scenarioSlug ?? 'reservation-call',
      activityType,
    },
  });
  const body = (await response.json()) as {
    summary?: { status?: { sessionSlug?: string } };
  };
  const slug = body.summary?.status?.sessionSlug;
  if (response.status() !== 201 || !slug) {
    throw new Error(
      `Practice session creation failed with status ${response.status()}`,
    );
  }
  return slug;
}
