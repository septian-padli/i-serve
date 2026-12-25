import { expect, test, type Page } from '@playwright/test';
import {
  LECTURER_EMAIL,
  LECTURER_PASSWORD,
  requireEnv,
} from './support/accounts';
import {
  expectOnLogin,
  registerStudent,
  sessionIsEmpty,
  signIn,
  uniqueStudentEmail,
} from './support/auth';
import {
  deleteAuthUser,
  deleteProfileOnly,
  setStudentStatus,
} from './support/db';

interface StoredCookie {
  name: string;
  value: string;
  domain: string;
  path: string;
  expires: number;
  httpOnly: boolean;
  secure: boolean;
  sameSite: 'Strict' | 'Lax' | 'None';
}

let studentCookies: StoredCookie[] = [];
let studentEmail = '';
let orphanCookies: StoredCookie[] = [];
let orphanEmail = '';

function requireStudentCookies(): StoredCookie[] {
  if (studentCookies.length === 0) {
    throw new Error('Student cookies were not captured by registration');
  }
  return studentCookies;
}

async function expectAccessDenied(page: Page): Promise<void> {
  await expect(
    page.getByRole('heading', { name: 'Access denied', exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
  await expect(page.getByRole('navigation')).toHaveCount(0);
}

test.describe.serial('authentication and authorization boundary', () => {
  test('anonymous visitors are redirected before any protected content renders', async ({
    page,
  }) => {
    const routes = [
      '/app',
      '/app/learning/telephone-courtesy/reservation-call/activity',
      '/app/history/sess-demo-zero',
      '/admin',
      '/admin/learning/create',
      '/admin/results/sess-demo-zero',
    ];
    for (const route of routes) {
      await page.goto(route);
      await expectOnLogin(page);
      await expect(page.getByRole('navigation')).toHaveCount(0);
      await expect(
        page.getByRole('heading', { name: 'Access denied', exact: true }),
      ).toHaveCount(0);
    }
    expect(await sessionIsEmpty(page)).toBe(true);
  });

  test('a real Student registration yields a real session and Student content', async ({
    page,
  }) => {
    studentEmail = uniqueStudentEmail();
    await registerStudent(page, 'QA Guard Student', studentEmail);
    await expect(page).toHaveURL(/\/app(\?|$)/);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect(await sessionIsEmpty(page)).toBe(false);
    studentCookies = (await page.context().storageState()).cookies;
  });
  test('a signed-in Student sees the dashboard entry and loses the auth screens', async ({
    page,
  }) => {
    await page.context().addCookies(requireStudentCookies());
    await page.goto('/');
    const dashboardLink = page
      .getByRole('navigation', { name: 'Primary navigation' })
      .getByRole('link', { name: 'Go to dashboard', exact: true });
    await expect(dashboardLink).toBeVisible();
    await expect(dashboardLink).toHaveAttribute('href', '/app?locale=en');
    await expect(
      page.getByRole('link', { name: 'Student registration', exact: true }),
    ).toHaveCount(0);
    for (const route of [
      '/login',
      '/register',
      '/forgot-password',
      '/reset-password?token=synthetic-token',
      '/invite?token=synthetic-token',
    ]) {
      await page.goto(route);
      await expect(page).toHaveURL(/\/app(\?|$)/);
    }
  });

  test('Student sessions are denied every Lecturer route, including deep routes', async ({
    page,
  }) => {
    await page.context().addCookies(requireStudentCookies());
    for (const route of [
      '/admin',
      '/admin/learning',
      '/admin/learning/create',
      '/admin/users/usr-demo-student',
      '/admin/results/sess-demo-zero',
      '/admin/settings',
    ]) {
      await page.goto(route);
      await expect(page).toHaveURL(
        new RegExp(`${route.replace(/\//g, '\\/')}`),
      );
      await expectAccessDenied(page);
      await expect(
        page.getByRole('heading', { name: 'Learning Management', exact: true }),
      ).toHaveCount(0);
    }
  });

  test('the real Lecturer session is denied every Student route', async ({
    page,
  }) => {
    await page.goto('/login');
    await signIn(
      page,
      requireEnv(LECTURER_EMAIL, 'BOOTSTRAP_LECTURER_EMAIL'),
      requireEnv(LECTURER_PASSWORD, 'BOOTSTRAP_LECTURER_PASSWORD'),
    );
    await expect(page).toHaveURL(/\/admin(\?|$)/);
    for (const route of [
      '/app',
      '/app/learning/telephone-courtesy/reservation-call/conversation',
      '/app/learning/telephone-courtesy/reservation-call/conversation/live',
      '/app/history/sess-demo-conversation',
      '/app/settings',
    ]) {
      await page.goto(route);
      await expectAccessDenied(page);
      await expect(
        page.getByRole('heading', { name: 'Learning Catalog', exact: true }),
      ).toHaveCount(0);
    }
    await page.goto('/app');
    await expectAccessDenied(page);
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/login(\?|$)/);
    const marker = await page.evaluate(() =>
      window.localStorage.getItem('iserve:session-sync'),
    );
    expect(marker).not.toBeNull();
    expect(JSON.parse(marker ?? '{}')).toMatchObject({
      version: 1,
      type: 'logout',
      eventId: expect.any(String),
    });
  });
  test('a signed-in Lecturer sees the Lecturer dashboard entry and cannot open auth screens', async ({
    page,
  }) => {
    await page.goto('/login');
    await signIn(
      page,
      requireEnv(LECTURER_EMAIL, 'BOOTSTRAP_LECTURER_EMAIL'),
      requireEnv(LECTURER_PASSWORD, 'BOOTSTRAP_LECTURER_PASSWORD'),
    );
    await expect(page).toHaveURL(/\/admin(\?|$)/);
    await page.goto('/');
    const dashboardLink = page
      .getByRole('navigation', { name: 'Primary navigation' })
      .getByRole('link', { name: 'Go to dashboard', exact: true });
    await expect(dashboardLink).toHaveAttribute('href', '/admin?locale=en');
    await page.goto('/login');
    await expect(page).toHaveURL(/\/admin(\?|$)/);
  });

  test('an inactive Student is denied even with a valid session and recovers when reactivated', async ({
    page,
  }) => {
    await page.context().addCookies(requireStudentCookies());
    expect(studentEmail).toContain('@example.test');
    expect(await setStudentStatus(studentEmail, 'inactive')).toBe(1);
    try {
      await page.goto('/app');
      await expect(page).toHaveURL(/\/app(\?|$)/);
      await expectAccessDenied(page);
      await page.goto('/app/history/sess-demo-zero');
      await expectAccessDenied(page);
    } finally {
      expect(await setStudentStatus(studentEmail, 'active')).toBe(1);
    }
    await page.goto('/app');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Access denied', exact: true }),
    ).toHaveCount(0);
  });

  test('a valid auth identity without an application profile fails closed', async ({
    page,
  }) => {
    orphanEmail = uniqueStudentEmail();
    await registerStudent(page, 'QA Orphan Student', orphanEmail);
    orphanCookies = (await page.context().storageState()).cookies;
    expect(await deleteProfileOnly(orphanEmail)).toBe(1);
    await page.context().addCookies(orphanCookies);
    await page.goto('/app');
    await expectAccessDenied(page);
    await page.goto('/app/history');
    await expectAccessDenied(page);
    expect(await deleteAuthUser(orphanEmail)).toBe(1);
  });
});
