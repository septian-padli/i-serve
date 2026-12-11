import { expect, test, type Page } from '@playwright/test';
import {
  LECTURER_EMAIL,
  LECTURER_NAME,
  LECTURER_PASSWORD,
  requireEnv,
} from './support/accounts';
import { registerStudent, signIn, uniqueStudentEmail } from './support/auth';
import {
  createPracticeSession,
  readBrowserFixtures,
} from './support/browser-fixtures';
import { assertNoHorizontalOverflow, assertPageStructure } from './support/ui';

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

const STUDENT_NAME = 'QA Student';
let studentEmail = '';
let studentSessionSlug = '';
let studentCookies: StoredCookie[] = [];
let lecturerCookies: StoredCookie[] = [];

function expandRoutes(routes: readonly RouteCase[]): RouteCase[] {
  const fixtures = readBrowserFixtures();
  return routes.map((route) => {
    if (route.path.includes('__student_session__')) {
      return {
        ...route,
        path: route.path.replace('__student_session__', studentSessionSlug),
      };
    }
    if (route.path.includes('__fixture_conversation__')) {
      return {
        ...route,
        path: route.path.replace(
          '__fixture_conversation__',
          fixtures.conversationSessionSlug,
        ),
      };
    }
    return route;
  });
}

function requireStudentCookies(): StoredCookie[] {
  if (studentCookies.length === 0) {
    throw new Error('Student cookies were not captured by registration');
  }
  return studentCookies;
}

function requireLecturerCookies(): StoredCookie[] {
  if (lecturerCookies.length === 0) {
    throw new Error('Lecturer cookies were not captured by sign-in');
  }
  return lecturerCookies;
}

interface RouteCase {
  path: string;
  heading: string | RegExp;
}

const PUBLIC_EN: RouteCase[] = [
  {
    path: '/',
    heading: 'Go beyond the menu.',
  },
  { path: '/login', heading: 'Sign in to i-serve' },
  { path: '/register', heading: 'Create Student account' },
  { path: '/forgot-password', heading: 'Recover your password' },
  { path: '/reset-password', heading: 'Choose a new password' },
  { path: '/invite', heading: 'Lecturer invitation' },
];

const PUBLIC_ID: RouteCase[] = [
  {
    path: '/?locale=id',
    heading: 'Melampaui sekadar menu.',
  },
  { path: '/login?locale=id', heading: 'Masuk ke i-serve' },
  { path: '/register?locale=id', heading: 'Buat akun Mahasiswa' },
  { path: '/forgot-password?locale=id', heading: 'Pulihkan kata sandi' },
  { path: '/reset-password?locale=id', heading: 'Pilih kata sandi baru' },
  { path: '/invite?locale=id', heading: 'Undangan Dosen' },
];

const STUDENT_EN: RouteCase[] = [
  { path: '/app', heading: `Welcome, ${STUDENT_NAME}` },
  { path: '/app/learning', heading: 'Learning Catalog' },
  {
    path: '/app/learning/telephone-courtesy',
    heading: '[SYNTHETIC] Telephone Courtesy',
  },
  {
    path: '/app/learning/telephone-courtesy/reservation-call/conversation',
    heading: 'Taking a Reservation by Phone',
  },
  {
    path: '/app/learning/telephone-courtesy/reservation-call/activity',
    heading: 'Taking a Reservation by Phone',
  },
  {
    path: '/app/learning/menu-talk/menu-explanation/vocab-focus',
    heading: 'Explaining Daily Specials',
  },
  { path: '/app/history', heading: 'Learning History' },
  {
    path: '/app/history/__student_session__',
    heading: 'Taking a Reservation by Phone',
  },
  { path: '/app/settings', heading: 'Account Settings' },
];

const STUDENT_ID: RouteCase[] = [
  { path: '/app?locale=id', heading: `Selamat datang, ${STUDENT_NAME}` },
  { path: '/app/learning?locale=id', heading: 'Katalog Pembelajaran' },
  {
    path: '/app/learning/telephone-courtesy?locale=id',
    heading: '[SYNTHETIC] Telephone Courtesy',
  },
  {
    path: '/app/learning/telephone-courtesy/reservation-call/conversation?locale=id',
    heading: 'Taking a Reservation by Phone',
  },
  {
    path: '/app/learning/telephone-courtesy/reservation-call/activity?locale=id',
    heading: 'Taking a Reservation by Phone',
  },
  {
    path: '/app/learning/menu-talk/menu-explanation/vocab-focus?locale=id',
    heading: 'Explaining Daily Specials',
  },
  { path: '/app/history?locale=id', heading: 'Riwayat Pembelajaran' },
  {
    path: '/app/history/__student_session__?locale=id',
    heading: 'Taking a Reservation by Phone',
  },
  { path: '/app/settings?locale=id', heading: 'Pengaturan Akun' },
];

let lecturerUserRoutePathEn = '/admin/users';
let lecturerUserRoutePathId = '/admin/users?locale=id';
let lecturerUserRouteHeading = LECTURER_NAME;

async function resolveLecturerTargetUser(page: Page): Promise<void> {
  const usersRes = await page.request.get('/api/v1/users?page=1&pageSize=1');
  if (usersRes.ok()) {
    const body = (await usersRes.json()) as {
      items?: Array<{ slug: string; name: string }>;
    };
    const first = body.items?.[0];
    if (first) {
      lecturerUserRoutePathEn = `/admin/users/${first.slug}`;
      lecturerUserRoutePathId = `/admin/users/${first.slug}?locale=id`;
      lecturerUserRouteHeading = first.name;
      return;
    }
  }
  const meRes = await page.request.get('/api/v1/me');
  if (meRes.ok()) {
    const me = (await meRes.json()) as { slug: string; name: string };
    lecturerUserRoutePathEn = `/admin/users/${me.slug}`;
    lecturerUserRoutePathId = `/admin/users/${me.slug}?locale=id`;
    lecturerUserRouteHeading = me.name;
  }
}

const LECTURER_EN: RouteCase[] = [
  { path: '/admin', heading: `Signed in as ${LECTURER_NAME}` },
  { path: '/admin/learning', heading: 'Learning Management' },
  { path: '/admin/learning/create', heading: 'Create Unit' },
  {
    path: '/admin/learning/telephone-courtesy',
    heading: '[SYNTHETIC] Telephone Courtesy',
  },
  {
    path: '/admin/learning/telephone-courtesy/scenarios/create',
    heading: 'Create Scenario',
  },
  {
    path: '/admin/learning/telephone-courtesy/scenarios/reservation-call',
    heading: 'Taking a Reservation by Phone',
  },
  { path: '/admin/users', heading: 'User Management' },
  { path: '/admin/users/usr-demo-student', heading: 'Alya Putri' },
  { path: '/admin/results', heading: 'Learning Results' },
  {
    path: '/admin/results/__fixture_conversation__',
    heading: '[SYNTHETIC] Telephone Courtesy: Taking a Reservation by Phone',
  },
  { path: '/admin/settings', heading: 'Account Settings' },
];

const LECTURER_ID: RouteCase[] = [
  { path: '/admin?locale=id', heading: `Masuk sebagai ${LECTURER_NAME}` },
  { path: '/admin/learning?locale=id', heading: 'Pengelolaan Pembelajaran' },
  { path: '/admin/learning/create?locale=id', heading: 'Buat Unit' },
  {
    path: '/admin/learning/telephone-courtesy?locale=id',
    heading: '[SYNTHETIC] Telephone Courtesy',
  },
  {
    path: '/admin/learning/telephone-courtesy/scenarios/create?locale=id',
    heading: 'Buat Skenario',
  },
  {
    path: '/admin/learning/telephone-courtesy/scenarios/reservation-call?locale=id',
    heading: 'Taking a Reservation by Phone',
  },
  { path: '/admin/users?locale=id', heading: 'Pengelolaan Pengguna' },
  { path: '/admin/users/usr-demo-student?locale=id', heading: 'Alya Putri' },
  { path: '/admin/results?locale=id', heading: 'Hasil Pembelajaran' },
  {
    path: '/admin/results/__fixture_conversation__?locale=id',
    heading: '[SYNTHETIC] Telephone Courtesy: Taking a Reservation by Phone',
  },
  { path: '/admin/settings?locale=id', heading: 'Pengaturan Akun' },
];

const observedEnTitles = new Map<string, string>();
const observedIdTitles = new Map<string, string>();

async function visitRoute(
  page: Page,
  route: RouteCase,
  locale: 'en' | 'id',
): Promise<string> {
  const response = await page.goto(route.path);
  expect(response?.status(), `status for ${route.path}`).toBe(200);
  await assertPageStructure(page, route.heading);
  await expect(page.locator('html')).toHaveAttribute('lang', locale);
  await expect(
    page.getByRole('heading', { name: 'Access denied', exact: true }),
  ).toHaveCount(0);
  const title = (await page.title()).trim();
  expect(title.length, `non-empty title for ${route.path}`).toBeGreaterThan(0);
  expect(title, `route-specific title for ${route.path}`).not.toBe('i-serve');
  return title;
}

function assertDistinctTitles(
  titles: Map<string, string>,
  expectedCount: number,
  label: string,
): void {
  expect(titles.size, `${label} route count`).toBe(expectedCount);
  expect(new Set(titles.values()).size, `${label} distinct title count`).toBe(
    expectedCount,
  );
}

test.describe.serial('26 sitemap route types', () => {
  test('public routes render in EN and ID', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    for (const route of PUBLIC_EN) {
      observedEnTitles.set(route.path, await visitRoute(page, route, 'en'));
    }
    assertDistinctTitles(observedEnTitles, PUBLIC_EN.length, 'public EN');
    for (const route of PUBLIC_ID) {
      observedIdTitles.set(route.path, await visitRoute(page, route, 'id'));
    }
    assertDistinctTitles(observedIdTitles, PUBLIC_ID.length, 'public ID');
    expect(pageErrors).toEqual([]);
  });

  test('reset and invite routes report missing, malformed and unverifiable links honestly', async ({
    page,
  }) => {
    await page.goto('/reset-password');
    await expect(
      page.getByText(
        'This page received no reset token. Open the link from a recovery email once recovery delivery is available.',
        { exact: true },
      ),
    ).toBeVisible();
    await page.goto('/reset-password?token=short');
    await expect(
      page.getByText(
        'The token in this link has an unexpected format. Request a new link when recovery delivery is available.',
        { exact: true },
      ),
    ).toBeVisible();
    await page.goto(`/reset-password?token=${'a'.repeat(32)}`);
    await expect(
      page.getByRole('textbox', { name: /^new password/i }).first(),
    ).toBeVisible();
    await expect(
      page.getByText(
        'Recovery tokens cannot be verified or consumed in this foundation build. No password was changed and no request was sent.',
        { exact: true },
      ),
    ).toBeVisible();
    await page.goto('/invite');
    await expect(
      page.getByText('Invitation link invalid', { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText(
        'The link is missing or malformed, so no invitation can be shown. Invitation acceptance is not enabled in this foundation.',
        { exact: true },
      ),
    ).toBeVisible();
  });

  test('all nine Student route types render in EN at desktop width', async ({
    page,
  }) => {
    const email = uniqueStudentEmail();
    studentEmail = email;
    await registerStudent(page, STUDENT_NAME, email);
    studentCookies = (await page.context().storageState()).cookies;
    studentSessionSlug = await createPracticeSession(
      page,
      'conversation',
      `route-matrix-student-en-${Date.now()}`,
    );
    const routes = expandRoutes(STUDENT_EN);
    for (const route of routes) {
      observedEnTitles.set(route.path, await visitRoute(page, route, 'en'));
      await assertNoHorizontalOverflow(page);
    }
    assertDistinctTitles(
      observedEnTitles,
      PUBLIC_EN.length + routes.length,
      'public + student EN',
    );
  });

  test('all nine Student route types render in ID and at mobile width', async ({
    page,
  }) => {
    await page.context().addCookies(requireStudentCookies());
    const routesId = expandRoutes(STUDENT_ID);
    for (const route of routesId) {
      observedIdTitles.set(route.path, await visitRoute(page, route, 'id'));
    }
    assertDistinctTitles(
      observedIdTitles,
      PUBLIC_ID.length + routesId.length,
      'public + student ID',
    );
    await page.setViewportSize({ width: 390, height: 844 });
    for (const route of expandRoutes(STUDENT_EN)) {
      const response = await page.goto(route.path);
      expect(response?.status(), `status for ${route.path}`).toBe(200);
      await assertPageStructure(page, route.heading);
      await assertNoHorizontalOverflow(page);
    }
  });

  test('all eleven Lecturer route types render in EN at desktop width', async ({
    page,
  }) => {
    await page.goto('/login');
    await signIn(
      page,
      requireEnv(LECTURER_EMAIL, 'BOOTSTRAP_LECTURER_EMAIL'),
      requireEnv(LECTURER_PASSWORD, 'BOOTSTRAP_LECTURER_PASSWORD'),
    );
    await expect(page).toHaveURL(/\/admin(\?|$)/);
    lecturerCookies = (await page.context().storageState()).cookies;
    await resolveLecturerTargetUser(page);
    const routesEn = expandRoutes(
      LECTURER_EN.map((route) =>
        route.path === '/admin/users/usr-demo-student'
          ? {
              path: lecturerUserRoutePathEn,
              heading: lecturerUserRouteHeading,
            }
          : route,
      ),
    );
    for (const route of routesEn) {
      observedEnTitles.set(route.path, await visitRoute(page, route, 'en'));
      await assertNoHorizontalOverflow(page);
    }
    assertDistinctTitles(
      observedEnTitles,
      PUBLIC_EN.length + STUDENT_EN.length + routesEn.length,
      'all 26 EN routes',
    );
  });

  test('all eleven Lecturer route types render in ID and at mobile width', async ({
    page,
  }) => {
    await page.context().addCookies(requireLecturerCookies());
    const routesId = expandRoutes(
      LECTURER_ID.map((route) =>
        route.path === '/admin/users/usr-demo-student?locale=id'
          ? {
              path: lecturerUserRoutePathId,
              heading: lecturerUserRouteHeading,
            }
          : route,
      ),
    );
    for (const route of routesId) {
      observedIdTitles.set(route.path, await visitRoute(page, route, 'id'));
    }
    assertDistinctTitles(
      observedIdTitles,
      PUBLIC_ID.length + STUDENT_ID.length + routesId.length,
      'all 26 ID routes',
    );
    await page.setViewportSize({ width: 390, height: 844 });
    const routesEnMobile = expandRoutes(
      LECTURER_EN.map((route) =>
        route.path === '/admin/users/usr-demo-student'
          ? {
              path: lecturerUserRoutePathEn,
              heading: lecturerUserRouteHeading,
            }
          : route,
      ),
    );
    for (const route of routesEnMobile) {
      const response = await page.goto(route.path);
      expect(response?.status(), `status for ${route.path}`).toBe(200);
      await assertPageStructure(page, route.heading);
      await assertNoHorizontalOverflow(page);
    }
  });

  test('Student self-registration keeps the account free of Lecturer access', async ({
    page,
  }) => {
    await page.context().addCookies(requireStudentCookies());
    await page.goto('/admin');
    await expect(
      page.getByRole('heading', { name: 'Access denied', exact: true }),
    ).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    expect(studentEmail).toContain('@example.test');
  });
});
