import { expect, test } from '@playwright/test';
import type { AccessSnapshot } from '../src/contracts/dto';
import { signIn } from './support/auth';
import { readDashboardFixtures } from './support/dashboard-fixtures';

test.describe('R01 fresh access validation API', () => {
  test('rejects unauthenticated access validation requests', async ({
    request,
  }) => {
    // Keep this probe standalone: the request fixture starts with an empty
    // cookie jar, so no sign-in setup can accidentally authenticate it.
    const response = await request.get('/api/v1/me/access');
    expect(response.status()).toBe(401);
    expect(response.headers()['cache-control']).toBe('no-store');
    expect(response.headers()['content-type']).toContain(
      'application/problem+json',
    );
    const problem = (await response.json()) as {
      status: number;
      code: string;
      title: string;
      instance: string;
      requestId: string;
    };
    expect(problem).toMatchObject({
      status: 401,
      code: 'UNAUTHENTICATED',
      title: 'Unauthorized',
      instance: '/api/v1/me/access',
    });
    expect(response.headers()['x-request-id']).toBe(problem.requestId);
  });

  test('validates scope and returns opaque unit/result availability only', async ({
    page,
  }) => {
    const fixtures = readDashboardFixtures();
    await page.goto('/login');
    await signIn(page, fixtures.studentA.email, fixtures.studentA.password);
    await expect(page).toHaveURL(/\/app(\?|$)/);

    const ok = await page.request.get(
      '/api/v1/me/access?unitSlugs=menu-talk,telephone-courtesy&resultSlugs=' +
        [
          fixtures.studentASessionSlugs.conversationLatestPending,
          fixtures.studentASessionSlugs.activityWithheld,
          fixtures.studentBSessionSlugs.conversationCompleted,
        ].join(','),
    );
    expect(ok.status()).toBe(200);
    expect(ok.headers()['cache-control']).toBe('no-store');
    const snapshot = (await ok.json()) as AccessSnapshot;
    expect(snapshot.scope.role).toBe('student');
    expect(snapshot.units).toEqual([
      expect.objectContaining({ slug: 'menu-talk', available: true }),
      expect.objectContaining({ slug: 'telephone-courtesy', available: true }),
    ]);
    for (const unit of snapshot.units) {
      expect(unit.revision).toBeTruthy();
    }
    // No content metadata leakage: only requested identifier + availability
    // + opaque revision are returned.
    expect(Object.keys(snapshot.units[0] ?? {}).sort()).toEqual([
      'available',
      'revision',
      'slug',
    ]);
    const pending = snapshot.results.find(
      (r) =>
        r.sessionSlug ===
        fixtures.studentASessionSlugs.conversationLatestPending,
    );
    const withheld = snapshot.results.find(
      (r) => r.sessionSlug === fixtures.studentASessionSlugs.activityWithheld,
    );
    const otherStudent = snapshot.results.find(
      (r) =>
        r.sessionSlug === fixtures.studentBSessionSlugs.conversationCompleted,
    );
    expect(pending).toMatchObject({
      available: true,
      finalized: false,
    });
    expect(withheld).toMatchObject({
      available: true,
      finalized: false,
    });
    // Student ownership is enforced without an existence oracle.
    expect(otherStudent).toEqual({
      sessionSlug: fixtures.studentBSessionSlugs.conversationCompleted,
      available: false,
      finalized: false,
      revision: null,
    });

    const unknown = await page.request.get(
      '/api/v1/me/access?unitSlugs=not-a-real-unit&resultSlugs=ses-aaaaaaaaaaaaaaaaaaaaaa',
    );
    expect(unknown.status()).toBe(200);
    const unknownSnapshot = (await unknown.json()) as AccessSnapshot;
    expect(unknownSnapshot.units).toEqual([
      { slug: 'not-a-real-unit', available: false, revision: null },
    ]);
    expect(unknownSnapshot.results).toEqual([
      {
        sessionSlug: 'ses-aaaaaaaaaaaaaaaaaaaaaa',
        available: false,
        finalized: false,
        revision: null,
      },
    ]);

    const malformed = await page.request.get(
      '/api/v1/me/access?unitSlugs=INVALID!',
    );
    expect(malformed.status()).toBe(422);
    const excessive = await page.request.get(
      `/api/v1/me/access?unitSlugs=${Array.from(
        { length: 21 },
        (_, i) => `unit-${i}`,
      ).join(',')}`,
    );
    expect(excessive.status()).toBe(422);
    const malformedResult = await page.request.get(
      '/api/v1/me/access?resultSlugs=not-a-session',
    );
    expect(malformedResult.status()).toBe(422);
  });
});
