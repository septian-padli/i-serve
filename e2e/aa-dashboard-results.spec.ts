import { expect, test, type Page } from '@playwright/test';
import {
  LECTURER_EMAIL,
  LECTURER_PASSWORD,
  requireEnv,
} from './support/accounts';
import {
  clearBrowserCookies,
  registerStudent,
  signIn,
  uniqueStudentEmail,
} from './support/auth';
import { readDashboardFixtures } from './support/dashboard-fixtures';
import {
  createFixtureBanner,
  deleteFixtureBannerByCurrentState,
  lecturerCookie,
} from './support/banners';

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

let studentACookies: StoredCookie[] = [];
let lecturerCookies: StoredCookie[] = [];

async function signInStudent(
  page: Page,
  account: { email: string; password: string },
): Promise<void> {
  await page.goto('/login');
  await signIn(page, account.email, account.password);
  await expect(page).toHaveURL(/\/app(\?|$)/);
}

async function ensureStudentA(page: Page): Promise<void> {
  if (studentACookies.length > 0) {
    await page.context().addCookies(studentACookies);
    return;
  }
  const fixtures = readDashboardFixtures();
  await signInStudent(page, fixtures.studentA);
  studentACookies = (await page.context().storageState()).cookies;
}

async function ensureLecturer(page: Page): Promise<void> {
  if (lecturerCookies.length > 0) {
    await page.context().addCookies(lecturerCookies);
    return;
  }
  await page.goto('/login');
  await signIn(
    page,
    requireEnv(LECTURER_EMAIL, 'BOOTSTRAP_LECTURER_EMAIL'),
    requireEnv(LECTURER_PASSWORD, 'BOOTSTRAP_LECTURER_PASSWORD'),
  );
  await expect(page).toHaveURL(/\/admin(\?|$)/);
  lecturerCookies = (await page.context().storageState()).cookies;
}

const LOOKUP_FILTER: Record<string, true> = {
  Student: true,
  Unit: true,
  Scenario: true,
};

async function selectFilter(
  page: Page,
  label: string,
  optionName: string,
): Promise<void> {
  if (LOOKUP_FILTER[label]) {
    await page.getByRole('button', { name: label, exact: true }).click();
    await page.getByRole('menuitem', { name: optionName }).click();
    return;
  }
  const trigger = page.getByRole('combobox', { name: label });
  await trigger.click();
  await page.getByRole('option', { name: optionName }).click();
}

test.describe.serial('B08/B09 persisted dashboard integration', () => {
  test('Student dashboard shows persisted progress, unit coverage, latest attempt and banner', async ({
    page,
  }) => {
    const bannerTitle = `E2E Dashboard Banner ${Date.now()}`;
    const bannerCookie = await lecturerCookie();
    const banner = await createFixtureBanner(bannerCookie, bannerTitle, true);
    try {
      await ensureStudentA(page);
      await page.goto('/app');
      await expect(
        page.getByRole('heading', {
          level: 1,
          name: 'Welcome, QA Dashboard Student A',
        }),
      ).toBeVisible();
      const continueSection = page.getByRole('region', {
        name: 'Continue learning',
      });
      await expect(
        continueSection.getByText('4 of 4 available activities completed', {
          exact: true,
        }),
      ).toBeVisible();
      const overallProgress = continueSection.getByRole('progressbar', {
        name: 'Learning progress',
        exact: true,
      });
      await expect(overallProgress).toHaveAttribute('aria-valuenow', '100');
      await expect(
        overallProgress.locator('..').getByText('100%', { exact: true }),
      ).toBeVisible();
      await expect(
        continueSection.getByRole('heading', {
          level: 4,
          name: 'Telephone Courtesy',
        }),
      ).toBeVisible();
      await expect(
        continueSection.getByRole('heading', {
          level: 4,
          name: 'Menu Talk',
        }),
      ).toBeVisible();
      await expect(
        continueSection.getByRole('heading', {
          level: 4,
          name: 'Catch the Point Lab',
        }),
      ).toBeVisible();
      await expect(
        continueSection.getByText('Synthetic', { exact: true }),
      ).toHaveCount(0);
      await expect(continueSection).not.toContainText('[SYNTHETIC]');
      await expect(
        continueSection.getByText('2 / 2 activities completed', {
          exact: true,
        }),
      ).toBeVisible();
      await expect(
        continueSection
          .getByText('1 / 1 activities completed', { exact: true })
          .first(),
      ).toBeVisible();
      await expect(
        page.getByText('dashboard-unpublished-unit', { exact: true }),
      ).toHaveCount(0);
      await expect(
        page.getByText('dashboard-unpublished-scenario', { exact: true }),
      ).toHaveCount(0);
      // The newest Telephone Courtesy conversation attempt is pending and must
      // not show the older score as if it belonged to the latest attempt.
      const recentSection = page.locator('section').filter({
        has: page.getByRole('heading', { name: 'Recent practice attempts' }),
      });
      const recentCards = recentSection.getByRole('listitem');
      await expect(recentCards).toHaveCount(3);
      await expect(recentCards.first()).toContainText('Assessment pending');
      await expect(recentCards.first()).toContainText('No score recorded');
      await expect(recentCards.first()).not.toContainText('84.5');
      await expect(
        recentSection.getByText(
          /Showing the latest 3 of \d+ practice attempts/,
        ),
      ).toBeVisible();
      await expect(
        recentSection.getByRole('link', { name: 'View full history' }).first(),
      ).toBeVisible();
      // Banner carousel remains independent of dashboard data loading.
      await expect(
        page.getByRole('region', { name: 'Featured learning banners' }),
      ).toBeVisible();
      await expect(page.getByText(bannerTitle).first()).toBeVisible();

      await page.goto('/app?locale=id');
      await expect(
        page.getByText('4 dari 4 aktivitas tersedia selesai', {
          exact: true,
        }),
      ).toBeVisible();
    } finally {
      await deleteFixtureBannerByCurrentState(bannerCookie, banner.id);
    }
  });

  test('Student history keeps repeated attempts and protects another student record', async ({
    page,
  }) => {
    const fixtures = readDashboardFixtures();
    await ensureStudentA(page);
    await page.goto('/app/history');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Learning History' }),
    ).toBeVisible();
    await expect(
      page.getByText(
        'Meet the Guest, Catch the Point, and Language Boost remain independent. No combined score is computed.',
        { exact: true },
      ),
    ).toBeVisible();

    await page.goto(
      `/app/history/${fixtures.studentASessionSlugs.conversationLatestPending}`,
    );
    await expect(
      page.getByRole('heading', { name: 'Taking a Reservation by Phone' }),
    ).toBeVisible();
    await expect(
      page.getByText(
        'Assessment is pending or still processing. No score has been computed.',
        { exact: true },
      ),
    ).toBeVisible();
    await expect(page.getByText('84.5', { exact: true })).toHaveCount(0);

    await page.goto(
      `/app/history/${fixtures.studentASessionSlugs.conversationOld}`,
    );
    await expect(
      page.getByRole('heading', { name: 'Taking a Reservation by Phone' }),
    ).toBeVisible();
    await expect(page.getByText('84.5', { exact: true }).first()).toBeVisible();
    await expect(
      page.getByText('CEFR estimate', { exact: true }).first(),
    ).toBeVisible();
    await expect(page.getByText('B2', { exact: true }).first()).toBeVisible();

    await page.goto(
      `/app/history/${fixtures.studentASessionSlugs.activityWithheld}`,
    );
    await expect(
      page.getByText(
        'Assessment is withheld because there is not enough evidence for a reliable score.',
        { exact: true },
      ),
    ).toBeVisible();
    await expect(
      page.getByText('Withheld (NE)', { exact: true }).first(),
    ).toBeVisible();
    await expect(
      page.getByText(
        'Numeric 0 is an assessed result and remains distinct from withheld, pending, or failed outcomes.',
        {
          exact: true,
        },
      ),
    ).toHaveCount(0);

    await page.goto(
      `/app/history/${fixtures.studentASessionSlugs.conversationCancelled}`,
    );
    await expect(
      page.getByText(
        'This session was cancelled before completion and is not academically scored.',
        { exact: true },
      ),
    ).toBeVisible();

    const foreignApi = await page.request.get(
      `/api/v1/sessions/${fixtures.studentBSessionSlugs.conversationCompleted}`,
    );
    expect(foreignApi.status()).not.toBe(200);
    await page.goto(
      `/app/history/${fixtures.studentBSessionSlugs.conversationCompleted}`,
    );
    await expect(
      page.getByText('Session or result not found', { exact: true }).first(),
    ).toBeVisible();
  });

  test('new Student dashboard shows truthful empty progress in both locales', async ({
    page,
  }) => {
    await page.goto('/register');
    await registerStudent(
      page,
      'QA Empty Dashboard Student',
      uniqueStudentEmail(),
    );
    await expect(
      page.getByRole('heading', {
        level: 1,
        name: /Welcome, QA Empty Dashboard Student/,
      }),
    ).toBeVisible();
    const continueSection = page.getByRole('region', {
      name: 'Continue learning',
    });
    await expect(
      continueSection.getByText('0 of 4 available activities completed', {
        exact: true,
      }),
    ).toBeVisible();
    const overallProgress = continueSection.getByRole('progressbar', {
      name: 'Learning progress',
      exact: true,
    });
    await expect(overallProgress).toHaveAttribute('aria-valuenow', '0');
    await expect(
      overallProgress.locator('..').getByText('0%', { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText('No attempts recorded yet', { exact: true }),
    ).toBeVisible();
    await page.goto('/app?locale=id');
    await expect(
      page.getByText('0 dari 4 aktivitas tersedia selesai', {
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      page.getByText('Belum ada percobaan tercatat', { exact: true }),
    ).toBeVisible();
  });

  test('Lecturer dashboard renders persisted metrics and keeps score series separate', async ({
    page,
  }) => {
    await ensureLecturer(page);
    await page.goto('/admin');
    await expect(
      page.getByRole('heading', { level: 1, name: /Signed in as/ }),
    ).toBeVisible();
    const pageHeader = page
      .locator('.border-b.border-border')
      .filter({ has: page.getByRole('heading', { level: 1 }) })
      .first();
    await expect(pageHeader.locator('button, a')).toHaveCount(0);
    await expect(page.getByText('Alya Putri', { exact: true })).toHaveCount(0);

    const resultsRes = await page.request.get('/api/v1/results?pageSize=100');
    expect(resultsRes.ok()).toBe(true);
    const results = (await resultsRes.json()) as {
      items: Array<{
        studentSlug: string;
        session: {
          status: {
            interactionStatus: string;
            endReason: string | null;
          };
        };
      }>;
      pagination: { total: string };
    };
    const distinctParticipants = new Set(
      results.items.map((row) => row.studentSlug),
    ).size;
    const completedInteractions = results.items.filter(
      (row) =>
        row.session.status.interactionStatus === 'finished' &&
        row.session.status.endReason !== null &&
        !['cancelled', 'technical_failure', 'inactivity'].includes(
          row.session.status.endReason,
        ),
    ).length;
    const overall = page
      .locator('[aria-labelledby]')
      .filter({
        has: page.getByRole('heading', { name: 'Pilot session volume' }),
      })
      .first();
    await expect(overall).toContainText('Participating students');
    await expect(overall).toContainText(
      new RegExp(`Participating students\\s*${distinctParticipants}`),
    );
    await expect(overall).toContainText(
      new RegExp(`Total sessions\\s*${results.pagination.total}`),
    );
    await expect(overall).toContainText(
      `${completedInteractions} completed interactions`,
    );
    await expect(overall).toContainText('Calculated at');

    // TanStack Charts render SVG visualizations for trend, outcomes, score series, and unit volume.
    await expect(
      page.getByRole('heading', { name: 'Daily session trend' }),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Session & assessment outcomes' }),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Comparable score series' }),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Workspace capacity' }),
    ).toBeVisible();
    await expect(
      page.getByRole('img', {
        name: 'Stacked bar chart showing daily sessions by speaking activity in WITA',
      }),
    ).toBeVisible();

    // Tabbed unit & participant monitoring switches cleanly between TanStack tables and supports sorting.
    await expect(
      page.getByRole('tab', { name: /Learning units/ }),
    ).toHaveAttribute('aria-selected', 'true');
    const sessionsHeader = page.getByRole('columnheader', {
      name: /Sessions/i,
    });
    await sessionsHeader.getByRole('button').click();
    await expect(sessionsHeader).toHaveAttribute('aria-sort', 'descending');
    await sessionsHeader.getByRole('button').click();
    await expect(sessionsHeader).toHaveAttribute('aria-sort', 'ascending');
    await page.getByRole('tab', { name: /Participants/ }).click();
    await expect(
      page.getByRole('tab', { name: /Participants/ }),
    ).toHaveAttribute('aria-selected', 'true');
    await expect(
      page.getByRole('columnheader', { name: /Participant/i }),
    ).toBeVisible();

    // Period presets update the active period filter.
    await page
      .getByRole('button', { name: 'Last 7 days', exact: true })
      .click();
    await expect(
      page.getByRole('button', { name: 'Last 7 days', exact: true }),
    ).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'All time', exact: true }).click();
    await expect(
      page.getByRole('button', { name: 'All time', exact: true }),
    ).toHaveAttribute('aria-pressed', 'true');

    const activitySection = page
      .locator('[aria-labelledby]')
      .filter({
        has: page.getByRole('heading', {
          name: 'Independent activity statistics',
        }),
      })
      .first();
    await expect(activitySection).toContainText('Meet the Guest');
    await expect(activitySection).toContainText('Catch the Point');
    await expect(activitySection).toContainText('Language Boost');
    await expect(activitySection).toContainText(
      'e2e-synthetic-activity-rubric:v1:cefr-weighted-v1:0-100',
    );
    await expect(activitySection).toContainText(
      'e2e-synthetic-activity-rubric:v2:cefr-weighted-v1:0-10',
    );
    await expect(activitySection).not.toContainText('Practice series');
    await expect(activitySection).not.toContainText('Synthetic series');
    await expect(activitySection).not.toContainText(':synthetic');

    const statsRes = await page.request.get('/api/v1/statistics');
    expect(statsRes.ok()).toBe(true);
    const stats = (await statsRes.json()) as {
      activities: Array<{
        activityType: string;
        statistics: {
          aggregate: {
            definitionVersion: string;
            scoredSessionCount: string;
            scoreSeries: Array<{
              comparisonKey: string;
              averageScore: string;
              eligibleCount: string;
              synthetic: boolean;
            }>;
          } | null;
        };
      }>;
    };
    const activityAggregate = stats.activities.find(
      (entry) => entry.activityType === 'activity',
    )?.statistics.aggregate;
    expect(activityAggregate?.definitionVersion).toBe('synthetic-v1');
    expect(activityAggregate?.scoredSessionCount).toBe('2');
    const v1Series = activityAggregate?.scoreSeries.find((series) =>
      series.comparisonKey.includes('e2e-synthetic-activity-rubric:v1'),
    );
    const v2Series = activityAggregate?.scoreSeries.find((series) =>
      series.comparisonKey.includes('e2e-synthetic-activity-rubric:v2'),
    );
    expect(v1Series?.averageScore).toBe('0');
    expect(v2Series?.averageScore).toBe('6');
    expect(v1Series?.synthetic).toBe(false);
    expect(v2Series?.comparisonKey).not.toBe(v1Series?.comparisonKey);
    const conversationAggregate = stats.activities.find(
      (entry) => entry.activityType === 'conversation',
    )?.statistics.aggregate;
    const conversationSeries = conversationAggregate?.scoreSeries.find(
      (series) =>
        series.comparisonKey.includes('e2e-synthetic-conversation-rubric:v1'),
    );
    expect(conversationSeries?.averageScore).toBe('78.5');
    expect(conversationSeries?.eligibleCount).toBe('2');
    const vocabAggregate = stats.activities.find(
      (entry) => entry.activityType === 'vocab_focus',
    )?.statistics.aggregate;
    expect(vocabAggregate?.scoredSessionCount).toBe('0');
    expect(vocabAggregate?.scoreSeries).toEqual([]);
  });

  test('Lecturer results filters, date boundaries, pagination and detail use persisted data', async ({
    page,
  }) => {
    const fixtures = readDashboardFixtures();
    await ensureLecturer(page);
    await page.goto('/admin/results');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Learning Results' }),
    ).toBeVisible();
    await expect(
      page.getByText(
        'Counts reflect matching sessions only. Failed, cancelled, pending, and withheld attempts stay distinct from zero scores.',
        { exact: true },
      ),
    ).toBeVisible();
    // All-time default shows all seeded sessions and stable pagination.
    await expect(page.getByText(/Page 1 of 2/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Next' })).toBeEnabled();

    await selectFilter(page, 'Student', fixtures.studentB.name);
    await expect(
      page.getByRole('link', { name: fixtures.studentB.name }).first(),
    ).toBeVisible();
    await expect(
      page.getByRole('link', { name: fixtures.studentA.name }),
    ).toHaveCount(0);
    await page.getByRole('button', { name: 'Reset filters' }).first().click();

    await selectFilter(page, 'Unit', 'Telephone Courtesy');
    await selectFilter(page, 'Scenario', 'Taking a Reservation by Phone');
    await selectFilter(page, 'Activity', 'Catch the Point');
    await expect(
      page.getByRole('link', { name: fixtures.studentB.name }).first(),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Reset filters' }).first().click();

    await selectFilter(page, 'Interaction status', 'Cancelled');
    await expect(
      page.getByRole('link', { name: fixtures.studentA.name }).first(),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Reset filters' }).first().click();

    await selectFilter(page, 'Assessment status', 'Withheld (NE)');
    await expect(
      page.getByRole('link', { name: fixtures.studentA.name }).first(),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Reset filters' }).first().click();

    await page.getByLabel('From date (WITA)').fill('2026-12-10');
    await page.getByLabel('To date (WITA, inclusive)').fill('2026-12-11');
    await expect(page.getByText('Page 1 of 1')).toBeVisible();
    await expect(page.getByText('(2 items)')).toBeVisible();
    await expect(
      page.getByRole('link', { name: fixtures.studentA.name }).first(),
    ).toBeVisible();
    await expect(
      page.getByRole('link', { name: fixtures.studentB.name }).first(),
    ).toBeVisible();
    await page.getByLabel('From date (WITA)').fill('2030-01-01');
    await page.getByLabel('To date (WITA, inclusive)').fill('2030-01-01');
    await expect(
      page.getByText('No results match these filters', { exact: true }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Reset filters' }).first().click();

    await selectFilter(page, 'Student', fixtures.studentB.name);
    await page
      .getByRole('link', { name: 'Inspect', exact: true })
      .first()
      .click();
    await expect(
      page.getByRole('heading', { name: 'Taking a Reservation by Phone' }),
    ).toBeVisible();
    await expect(
      page.getByText('QA Dashboard Student B', { exact: true }).first(),
    ).toBeVisible();
    await expect(
      page.getByText('Final score', { exact: true }).first(),
    ).toBeVisible();

    await page.goto(
      `/admin/results/${fixtures.studentASessionSlugs.activityWithheld}`,
    );
    await expect(
      page.getByText('Withheld', { exact: true }).first(),
    ).toBeVisible();
    await expect(
      page.getByText('No score recorded', { exact: true }).first(),
    ).toBeVisible();
    await expect(page.getByText('null', { exact: true })).toHaveCount(0);

    // Student role cannot read lecturer results through the API or UI.
    await clearBrowserCookies(page);
    await ensureStudentA(page);
    const forbidden = await page.request.get('/api/v1/results');
    expect(forbidden.status()).toBe(403);
    await page.goto('/admin/results');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Learning Results' }),
    ).toHaveCount(0);
  });

  for (const elapsed of [0, 300]) {
    test(`Pending results search debounce then browser Back at ${elapsed}ms clears draft search`, async ({
      page,
    }) => {
      await ensureLecturer(page);
      await page.goto('/admin/results');
      await expect(
        page.getByRole('heading', { level: 1, name: 'Learning Results' }),
      ).toBeVisible();
      await expect(page.getByText(/Page 1 of 2/)).toBeVisible();

      const searchInput = page.getByPlaceholder('Name, unit, scenario', {
        exact: true,
      });
      await expect(searchInput).toBeVisible();
      await expect(searchInput).toHaveValue('');

      // Let the App Router track the new entry without remounting the page.
      await page.evaluate(() => {
        window.history.pushState(
          null,
          '',
          `${window.location.pathname}?page=2`,
        );
      });
      await expect(page).toHaveURL(/\/admin\/results\?page=2$/);
      await expect(page.getByText(/Page 2 of 2/)).toBeVisible();

      const now = Date.now();
      await page.clock.install({ time: now });
      await page.clock.pauseAt(now + 10_000);
      await searchInput.fill('pending search');
      // Back can arrive during either the toolbar timer or the URL hook timer.
      if (elapsed) await page.clock.runFor(elapsed);
      await expect(page).toHaveURL(/\/admin\/results\?page=2$/);

      await page.goBack();
      await expect(page).toHaveURL(/\/admin\/results$/);

      await page.clock.runFor(1_000);
      await expect(page).toHaveURL(/\/admin\/results$/);
      await expect(searchInput).toHaveValue('');
      await expect(page.getByText(/Page 1 of 2/)).toBeVisible();
    });
  }
});
